import os from 'node:os';
import { createEmptyBucket, toLocalDateKey } from '../scanner/transcriptScanner';
import type {
  ConversationDetail,
  ConversationStats,
  ConversationSummary,
  ModelPricingRate,
  ModelSummary,
  QuotaResetSchedule,
  SubagentChildSummary,
  SurfaceSummary,
  SurfaceType,
  TimeRangeKey,
  TokenBucket,
  UsageSnapshot,
  WorkspaceFolderInfo,
  WorkspaceSummary
} from '../scanner/types';
import { matchConversationWorkspace } from '../scanner/workspaceMatcher';
import { attachModelCosts, estimateModelsCost } from './costEstimator';
import { analyzeConversationSpikes, summarizeSpikes } from './spikeDetector';
import {
  computeBurnRate,
  computeDailySeries,
  computeHeatmapAndStreaks,
  computeHourly24hSeries,
  computePeriodStats,
  detectAuto5hSessionWindow,
  findOldestStepInWindow,
  resolveQuotaWindow
} from './timeWindows';

export interface AggregateOptions {
  openWorkspaces: WorkspaceFolderInfo[];
  prioritizeWorkspaceChat: boolean;
  spikeThresholdTokens: number;
  scannedFiles: number;
  discoveredFiles: number;
  scanDurationMs: number;
  now?: Date;
  homeDir?: string;
  quotaResetSchedule?: QuotaResetSchedule;
  quotaResetHour?: number;
  quotaResetMinute?: number;
  quotaResetWeekday?: number;
  quotaCycleHours?: number;
  manualResetAtMs?: number | null;
  quotaAnchorMs?: number | null;
  modelPricing?: Record<string, Partial<ModelPricingRate>>;
  searchedRoots?: string[];
}

function mergeBucket(target: TokenBucket, src: TokenBucket): void {
  target.steps += src.steps;
  target.inputTokens += src.inputTokens;
  target.cacheReadTokens += src.cacheReadTokens;
  target.outputTokens += src.outputTokens;
}

function sortModelMap(mapObj: Record<string, TokenBucket>): ModelSummary[] {
  return Object.entries(mapObj)
    .map(([model, b]) => ({
      model,
      steps: b.steps,
      inputTokens: b.inputTokens,
      cacheReadTokens: b.cacheReadTokens,
      outputTokens: b.outputTokens
    }))
    .sort(
      (a, b) =>
        b.inputTokens + b.outputTokens + b.cacheReadTokens -
        (a.inputTokens + a.outputTokens + a.cacheReadTokens)
    );
}

interface SubagentRollup {
  parentConversationId: string | null;
  subagentCount: number;
  subagentNewTokens: number;
  subagentTotalTokens: number;
}

function buildSubagentRollupMap(conversations: ConversationStats[]): Map<string, SubagentRollup> {
  const byId = new Map<string, ConversationStats>();
  for (const c of conversations) {
    byId.set(c.id, c);
  }

  const parentByChild = new Map<string, string>();
  for (const c of conversations) {
    for (const childId of c.childConversationIds ?? []) {
      if (!parentByChild.has(childId) && childId !== c.id) {
        parentByChild.set(childId, c.id);
      }
    }
  }

  const result = new Map<string, SubagentRollup>();
  for (const c of conversations) {
    let subagentCount = 0;
    let subagentNewTokens = 0;
    let subagentTotalTokens = 0;

    for (const childId of c.childConversationIds ?? []) {
      const child = byId.get(childId);
      if (!child || child.steps === 0) continue;
      subagentCount += 1;
      const newTok = child.inputTokens + child.outputTokens;
      subagentNewTokens += newTok;
      subagentTotalTokens += newTok + child.cacheReadTokens;
    }

    result.set(c.id, {
      parentConversationId: parentByChild.get(c.id) ?? null,
      subagentCount,
      subagentNewTokens,
      subagentTotalTokens
    });
  }

  return result;
}

function toSummary(
  c: ConversationStats,
  openWorkspaces: WorkspaceFolderInfo[],
  spikeThresholdTokens: number,
  homeDir: string,
  rollup: SubagentRollup
): ConversationSummary {
  const ws = matchConversationWorkspace(
    c.userWorkspaceHints,
    c.toolWorkspaceHints,
    openWorkspaces,
    homeDir
  );
  const spikeSummary = summarizeSpikes(c, spikeThresholdTokens);

  return {
    id: c.id,
    source: c.source,
    surface: c.surface,
    title: c.title || `Conversation ${c.id.slice(0, 8)}`,
    steps: c.steps,
    inputTokens: c.inputTokens,
    cacheReadTokens: c.cacheReadTokens,
    outputTokens: c.outputTokens,
    lastContextTokens: c.lastContextTokens,
    lastModel: c.lastModel,
    lastStepAtMs: c.lastStepAtMs,
    lastUpdatedMs: c.lastUpdatedMs,
    workspaceName: ws.workspaceName,
    workspacePath: ws.workspacePath,
    matchesCurrentWorkspace: ws.matchesCurrentWorkspace,
    peakContextTokens: spikeSummary.peakContextTokens || c.lastContextTokens,
    spikeCount: spikeSummary.spikeCount,
    largestSpikeDelta: spikeSummary.largestSpikeDelta,
    parentConversationId: rollup.parentConversationId,
    subagentCount: rollup.subagentCount,
    subagentNewTokens: rollup.subagentNewTokens,
    subagentTotalTokens: rollup.subagentTotalTokens
  };
}

export function aggregateSnapshot(
  conversations: ConversationStats[],
  options: AggregateOptions
): UsageSnapshot {
  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  const homeDir = options.homeDir ?? os.homedir();
  const todayKey = toLocalDateKey(now);
  const modelPricing = options.modelPricing ?? {};

  const sorted = [...conversations]
    .filter((c) => c.steps > 0)
    .sort((a, b) => b.lastUpdatedMs - a.lastUpdatedMs);

  const rollupMap = buildSubagentRollupMap(conversations);
  const summaries = sorted.map((c) =>
    toSummary(
      c,
      options.openWorkspaces,
      options.spikeThresholdTokens,
      homeDir,
      rollupMap.get(c.id) ?? {
        parentConversationId: null,
        subagentCount: 0,
        subagentNewTokens: 0,
        subagentTotalTokens: 0
      }
    )
  );

  const globalActive = summaries.length > 0 ? summaries[0] : null;
  const workspaceActive = summaries.find((s) => s.matchesCurrentWorkspace) ?? null;

  let active: ConversationSummary | null = null;
  let activeScope: 'workspace' | 'global' | 'none' = 'none';

  if (options.prioritizeWorkspaceChat && options.openWorkspaces.length > 0 && workspaceActive) {
    active = workspaceActive;
    activeScope = 'workspace';
  } else if (globalActive) {
    active = globalActive;
    activeScope = 'global';
  }

  const last7Keys = new Set<string>();
  for (let i = 0; i < 7; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    last7Keys.add(toLocalDateKey(d));
  }

  const today = createEmptyBucket();
  const last7Days = createEmptyBucket();
  const allTime = createEmptyBucket();
  const modelAllMap: Record<string, TokenBucket> = Object.create(null);
  const modelTodayMap: Record<string, TokenBucket> = Object.create(null);
  const surfaceMap = new Map<SurfaceType, SurfaceSummary>();
  const workspaceMap = new Map<string, WorkspaceSummary>();

  for (let idx = 0; idx < sorted.length; idx++) {
    const conv = sorted[idx];
    const summary = summaries[idx];

    allTime.steps += conv.steps;
    allTime.inputTokens += conv.inputTokens;
    allTime.cacheReadTokens += conv.cacheReadTokens;
    allTime.outputTokens += conv.outputTokens;

    let surfEntry = surfaceMap.get(conv.surface);
    if (!surfEntry) {
      surfEntry = {
        surface: conv.surface,
        conversations: 0,
        ...createEmptyBucket()
      };
      surfaceMap.set(conv.surface, surfEntry);
    }
    surfEntry.conversations += 1;
    surfEntry.steps += conv.steps;
    surfEntry.inputTokens += conv.inputTokens;
    surfEntry.cacheReadTokens += conv.cacheReadTokens;
    surfEntry.outputTokens += conv.outputTokens;

    const wsKey = summary.workspaceName ?? 'Unassigned';
    let wsEntry = workspaceMap.get(wsKey);
    if (!wsEntry) {
      wsEntry = {
        workspaceName: wsKey,
        matchesCurrentWorkspace: summary.matchesCurrentWorkspace,
        conversations: 0,
        ...createEmptyBucket()
      };
      workspaceMap.set(wsKey, wsEntry);
    }
    wsEntry.conversations += 1;
    wsEntry.matchesCurrentWorkspace =
      wsEntry.matchesCurrentWorkspace || summary.matchesCurrentWorkspace;
    wsEntry.steps += conv.steps;
    wsEntry.inputTokens += conv.inputTokens;
    wsEntry.cacheReadTokens += conv.cacheReadTokens;
    wsEntry.outputTokens += conv.outputTokens;

    for (const [model, b] of Object.entries(conv.byModel)) {
      if (!modelAllMap[model]) modelAllMap[model] = createEmptyBucket();
      mergeBucket(modelAllMap[model], b);
    }

    for (const [dayKey, b] of Object.entries(conv.byDay)) {
      if (dayKey === todayKey) {
        mergeBucket(today, b);
      }
      if (last7Keys.has(dayKey)) {
        mergeBucket(last7Days, b);
      }
    }

    if (conv.byDayModel[todayKey]) {
      for (const [model, b] of Object.entries(conv.byDayModel[todayKey])) {
        if (!modelTodayMap[model]) modelTodayMap[model] = createEmptyBucket();
        mergeBucket(modelTodayMap[model], b);
      }
    }
  }

  const byModelAllTime = attachModelCosts(sortModelMap(modelAllMap), modelPricing);
  const byModelToday = attachModelCosts(sortModelMap(modelTodayMap), modelPricing);

  const daily30dSeries = computeDailySeries(sorted, 30, now);
  const dailySeries = daily30dSeries.slice(-14);
  const hourly24hSeries = computeHourly24hSeries(sorted, now);
  const burnRate = computeBurnRate(sorted, nowMs);
  const heatmap = computeHeatmapAndStreaks(sorted, now);

  const schedule = options.quotaResetSchedule ?? 'auto5h';
  const oldestStepIn5hMs =
    schedule === 'rolling5h' ? findOldestStepInWindow(sorted, nowMs - 5 * 3_600_000, nowMs) : null;
  const auto5hSession =
    schedule === 'auto5h' ? detectAuto5hSessionWindow(sorted, nowMs) : null;
  const quotaWindow = resolveQuotaWindow({
    schedule,
    resetHour: options.quotaResetHour ?? 0,
    resetMinute: options.quotaResetMinute ?? 0,
    resetWeekday: options.quotaResetWeekday ?? 1,
    cycleHours: options.quotaCycleHours ?? 5,
    manualResetAtMs: options.manualResetAtMs ?? null,
    quotaAnchorMs: options.quotaAnchorMs ?? null,
    now,
    oldestStepIn5hMs,
    auto5hSession
  });

  const startOfTodayMs = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0
  ).getTime();
  const startOf7dMs = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 6,
    0,
    0,
    0,
    0
  ).getTime();
  const startOf30dMs = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 29,
    0,
    0,
    0,
    0
  ).getTime();

  const periods: Record<TimeRangeKey, UsageSnapshot['periods'][TimeRangeKey]> = {
    sinceReset: computePeriodStats(
      sorted,
      'sinceReset',
      'Since Reset',
      quotaWindow.windowStartMs,
      modelPricing
    ),
    last5h: computePeriodStats(sorted, 'last5h', 'Last 5h', nowMs - 5 * 3_600_000, modelPricing),
    today: computePeriodStats(sorted, 'today', 'Today', startOfTodayMs, modelPricing),
    last7d: computePeriodStats(sorted, 'last7d', 'Last 7d', startOf7dMs, modelPricing),
    last30d: computePeriodStats(sorted, 'last30d', 'Last 30d', startOf30dMs, modelPricing),
    allTime: {
      key: 'allTime',
      label: 'All Time',
      bucket: allTime,
      conversations: sorted.length,
      byModel: byModelAllTime,
      cost: estimateModelsCost(byModelAllTime, modelPricing)
    }
  };

  const bySurface = Array.from(surfaceMap.values()).sort(
    (a, b) => b.inputTokens + b.outputTokens - (a.inputTokens + a.outputTokens)
  );

  const byWorkspace = Array.from(workspaceMap.values()).sort((a, b) => {
    if (a.matchesCurrentWorkspace !== b.matchesCurrentWorkspace) {
      return a.matchesCurrentWorkspace ? -1 : 1;
    }
    return b.inputTokens + b.outputTokens - (a.inputTokens + a.outputTokens);
  });

  return {
    active,
    activeScope,
    currentWorkspaceNames: options.openWorkspaces.map((w) => w.name),
    todayKey,
    today,
    last7Days,
    allTime,
    quotaWindow,
    periods,
    burnRate,
    hourly24hSeries,
    dailySeries,
    daily30dSeries,
    heatmap,
    byModelAllTime,
    byModelToday,
    bySurface,
    byWorkspace,
    conversations: summaries.slice(0, 100),
    totalConversations: summaries.length,
    scannedFiles: options.scannedFiles,
    discoveredFiles: options.discoveredFiles,
    scanDurationMs: options.scanDurationMs,
    updatedAtMs: Date.now(),
    searchedRoots: options.searchedRoots ?? []
  };
}

export function buildConversationDetail(
  stats: ConversationStats,
  openWorkspaces: WorkspaceFolderInfo[],
  spikeThresholdTokens: number,
  allConversationsById?: Map<string, ConversationStats>,
  homeDir = os.homedir()
): ConversationDetail {
  const subagentChildren: SubagentChildSummary[] = [];
  let subagentNewTokens = 0;
  let subagentTotalTokens = 0;

  if (allConversationsById) {
    for (const childId of stats.childConversationIds ?? []) {
      const child = allConversationsById.get(childId);
      if (!child || child.steps === 0) continue;
      const newTok = child.inputTokens + child.outputTokens;
      subagentNewTokens += newTok;
      subagentTotalTokens += newTok + child.cacheReadTokens;
      subagentChildren.push({
        id: child.id,
        title: child.title || `Subagent ${child.id.slice(0, 8)}`,
        steps: child.steps,
        inputTokens: child.inputTokens,
        cacheReadTokens: child.cacheReadTokens,
        outputTokens: child.outputTokens,
        lastModel: child.lastModel
      });
    }
  }

  let parentConversationId: string | null = null;
  if (allConversationsById) {
    for (const candidate of allConversationsById.values()) {
      if (candidate.id !== stats.id && candidate.childConversationIds?.includes(stats.id)) {
        parentConversationId = candidate.id;
        break;
      }
    }
  }

  const summary = toSummary(stats, openWorkspaces, spikeThresholdTokens, homeDir, {
    parentConversationId,
    subagentCount: subagentChildren.length,
    subagentNewTokens,
    subagentTotalTokens
  });
  const analysis = analyzeConversationSpikes(stats, spikeThresholdTokens);

  return { summary, analysis, subagentChildren };
}
