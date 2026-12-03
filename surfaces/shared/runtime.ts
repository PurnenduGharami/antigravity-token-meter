import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { aggregateSnapshot, buildConversationDetail } from '../../src/analytics/aggregator';
import { exportSnapshotAsCsv, exportSnapshotAsJson, type CsvDataset } from '../../src/analytics/exporter';
import { buildBrainRoots, formatTokens, TranscriptScanner, type ScanRawResult } from '../../src/scanner/transcriptScanner';
import type {
  BrainRoot,
  ConversationDetail,
  ConversationStats,
  ModelPricingRate,
  QuotaResetSchedule,
  TimeRangeKey,
  UsageSnapshot,
  WorkspaceFolderInfo
} from '../../src/scanner/types';
import type { DashboardStateMessage, QuotaConfigUpdate } from './bridgeTypes';

export interface PersistedMeterState {
  privacyMode: boolean;
  quotaResetSchedule: QuotaResetSchedule;
  quotaResetHour: number;
  quotaResetMinute: number;
  quotaResetWeekday: number;
  quotaCycleHours: number;
  manualResetAtMs: number | null;
  quotaAnchorMs: number | null;
  dailySoftCapTokens: number;
  resetCycleSoftCapTokens: number;
  contextWarningThreshold: number;
  contextCriticalThreshold: number;
  spikeThresholdTokens: number;
  showCostEstimates: boolean;
  modelPricing: Record<string, Partial<ModelPricingRate>>;
  brainPaths: string[];
}

export interface MeterRuntimeOptions {
  dataDir?: string;
  extraBrainPaths?: string[];
  brainRoots?: BrainRoot[];
  openWorkspaces?: WorkspaceFolderInfo[];
}

export interface ExportArtifact {
  filename: string;
  mimeType: string;
  content: string;
}

export interface SavedExportArtifact extends ExportArtifact {
  filePath: string;
}

const VALID_SCHEDULES = new Set<string>([
  'auto5h',
  'customCycle',
  'daily',
  'weekly',
  'manual',
  'rolling5h'
]);

function defaultState(): PersistedMeterState {
  return {
    privacyMode: false,
    quotaResetSchedule: 'auto5h',
    quotaResetHour: 0,
    quotaResetMinute: 0,
    quotaResetWeekday: 1,
    quotaCycleHours: 5,
    manualResetAtMs: null,
    quotaAnchorMs: null,
    dailySoftCapTokens: 0,
    resetCycleSoftCapTokens: 0,
    contextWarningThreshold: 100_000,
    contextCriticalThreshold: 200_000,
    spikeThresholdTokens: 15_000,
    showCostEstimates: true,
    modelPricing: {},
    brainPaths: []
  };
}

function resolveSafeDataDir(raw?: string): string {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed === '${PLUGIN_DATA}' || trimmed.includes('${PLUGIN_DATA}')) {
    return path.join(os.homedir(), '.antigravity-token-meter');
  }
  if (trimmed === '~') return os.homedir();
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(val)));
}

function sanitizeOptionalInt(val: unknown, min: number, max: number): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  return Math.max(min, Math.min(max, Math.floor(val)));
}

async function writeFileAtomic(filePath: string, content: string): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.promises.mkdir(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.promises.writeFile(tmpPath, content, 'utf8');
  await fs.promises.rename(tmpPath, filePath);
}

function sanitizeFilenameSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._-]/g, '-');
}

function formatDurationShort(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  const clamped = Math.max(0, ms);
  const totalMins = Math.round(clamped / 60_000);
  const d = Math.floor(totalMins / 1440);
  const h = Math.floor((totalMins % 1440) / 60);
  const m = totalMins % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function formatCompactTextSummary(
  snapshot: UsageSnapshot,
  period: TimeRangeKey = 'today',
  privacyMode = false
): string {
  const active = snapshot.active;
  const periodStats = snapshot.periods[period] ?? snapshot.periods.today;
  const activeNew = active ? active.inputTokens + active.outputTokens : 0;
  const activeCtx = active ? active.lastContextTokens : 0;
  const activeTitle = active
    ? privacyMode
      ? 'Chat #1'
      : active.title
    : 'No active conversation';
  const activeHealth =
    activeCtx >= 200_000 ? 'CRITICAL' : activeCtx >= 100_000 ? 'HIGH' : 'HEALTHY';

  const periodTotal = periodStats.bucket.inputTokens + periodStats.bucket.outputTokens;
  const resetRem =
    snapshot.quotaWindow.remainingMs !== null && snapshot.quotaWindow.remainingMs !== undefined
      ? ` (resets in ${formatDurationShort(snapshot.quotaWindow.remainingMs)})`
      : '';

  const lines = [
    `Antigravity Token Meter — ${periodStats.label} Summary`,
    `Active Chat: ${activeTitle} | Context: ${formatTokens(activeCtx)} [${activeHealth}] | New: ${formatTokens(activeNew)}`,
    `${periodStats.label}: ${formatTokens(periodTotal)} new (${formatTokens(periodStats.bucket.inputTokens)} in + ${formatTokens(periodStats.bucket.outputTokens)} out), ${formatTokens(periodStats.bucket.cacheReadTokens)} cache read across ${periodStats.conversations} chat(s)`,
    `Quota Window: ${snapshot.quotaWindow.label}${resetRem} | Since Reset: ${formatTokens(snapshot.periods.sinceReset.bucket.inputTokens + snapshot.periods.sinceReset.bucket.outputTokens)}`,
    `Burn Rate: ${formatTokens(snapshot.burnRate.newTokensPerMin15m)}/min (15m) | ${formatTokens(snapshot.burnRate.newTokensPerHour60m)}/hr (60m) | Streak: ${snapshot.heatmap.currentStreakDays}d`,
    `API-Eq (${periodStats.label}): $${periodStats.cost.estimatedCostUsd.toFixed(2)} (Cache saved $${periodStats.cost.cacheSavingsUsd.toFixed(2)})`
  ];

  return lines.join('\n');
}

export class MeterRuntime {
  public readonly dataDir: string;
  private readonly cacheFilePath: string;
  private readonly stateFilePath: string;
  private readonly openWorkspaces: WorkspaceFolderInfo[];
  private readonly extraBrainPaths: string[];
  private readonly explicitBrainRoots?: BrainRoot[];
  private readonly scanner: TranscriptScanner;
  private state: PersistedMeterState = defaultState();
  private latestRaw: ScanRawResult | null = null;
  private latestSnapshot: UsageSnapshot | null = null;
  private scanInFlight: Promise<DashboardStateMessage> | null = null;
  private initialized = false;

  constructor(options: MeterRuntimeOptions = {}) {
    this.dataDir = resolveSafeDataDir(options.dataDir);
    this.cacheFilePath = path.join(this.dataDir, 'cache-v3.json');
    this.stateFilePath = path.join(this.dataDir, 'state.json');
    this.openWorkspaces = options.openWorkspaces ?? [];
    this.extraBrainPaths = (options.extraBrainPaths ?? []).filter((p) => p.trim().length > 0);
    this.explicitBrainRoots = options.brainRoots;
    this.scanner = new TranscriptScanner(
      this.explicitBrainRoots ?? buildBrainRoots(this.extraBrainPaths),
      this.cacheFilePath
    );
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    await this.loadState();
    if (!this.explicitBrainRoots) {
      this.scanner.setRoots(buildBrainRoots([...this.state.brainPaths, ...this.extraBrainPaths]));
    }
    await this.scanner.loadDiskCache();
    this.initialized = true;
  }

  public getState(): PersistedMeterState {
    return { ...this.state, brainPaths: [...this.state.brainPaths] };
  }

  public getLatestSnapshot(): UsageSnapshot | null {
    return this.latestSnapshot;
  }

  public async scan(): Promise<DashboardStateMessage> {
    await this.init();
    if (this.scanInFlight) return this.scanInFlight;
    this.scanInFlight = (async () => {
      try {
        this.latestRaw = await this.scanner.scanRaw();
        this.latestSnapshot = this.buildSnapshot(this.latestRaw);
        if (this.scanner.isDirty()) {
          await this.scanner.saveDiskCache();
        }
        return this.buildStateMessage(this.latestSnapshot);
      } finally {
        this.scanInFlight = null;
      }
    })();
    return this.scanInFlight;
  }

  public getStateMessage(): DashboardStateMessage | null {
    if (!this.latestRaw) return null;
    this.latestSnapshot = this.buildSnapshot(this.latestRaw);
    return this.buildStateMessage(this.latestSnapshot);
  }

  public inspectConversation(conversationId: string): ConversationDetail | null {
    const stats = this.scanner.getConversationById(conversationId);
    if (!stats) return null;
    const byId = new Map<string, ConversationStats>();
    for (const c of this.latestRaw?.conversations ?? []) {
      byId.set(c.id, c);
    }
    return buildConversationDetail(
      stats,
      this.openWorkspaces,
      this.state.spikeThresholdTokens,
      byId
    );
  }

  public async setPrivacyMode(enabled: boolean): Promise<DashboardStateMessage> {
    await this.init();
    this.state.privacyMode = Boolean(enabled);
    await this.saveState();
    if (!this.latestRaw) {
      return this.scan();
    }
    this.latestSnapshot = this.buildSnapshot(this.latestRaw);
    return this.buildStateMessage(this.latestSnapshot);
  }

  public async markQuotaResetNow(): Promise<DashboardStateMessage> {
    await this.init();
    this.state.manualResetAtMs = Date.now();
    this.state.quotaResetSchedule = 'manual';
    await this.saveState();
    if (!this.latestRaw) {
      return this.scan();
    }
    this.latestSnapshot = this.buildSnapshot(this.latestRaw);
    return this.buildStateMessage(this.latestSnapshot);
  }

  public async updateQuotaConfig(payload: QuotaConfigUpdate): Promise<DashboardStateMessage> {
    await this.init();
    if (VALID_SCHEDULES.has(payload.schedule)) {
      this.state.quotaResetSchedule = payload.schedule;
    }

    const nextMins = sanitizeOptionalInt(payload.nextResetInMinutes, 1, 720 * 60);
    if (nextMins !== undefined) {
      this.state.quotaAnchorMs = Date.now() + nextMins * 60_000;
    }

    if (typeof payload.manualResetAtMs === 'number' && Number.isFinite(payload.manualResetAtMs)) {
      this.state.manualResetAtMs = payload.manualResetAtMs;
    }

    const resetHour = sanitizeOptionalInt(payload.resetHour, 0, 23);
    if (resetHour !== undefined) this.state.quotaResetHour = resetHour;

    const resetMinute = sanitizeOptionalInt(payload.resetMinute, 0, 59);
    if (resetMinute !== undefined) this.state.quotaResetMinute = resetMinute;

    const resetWeekday = sanitizeOptionalInt(payload.resetWeekday, 0, 6);
    if (resetWeekday !== undefined) this.state.quotaResetWeekday = resetWeekday;

    const cycleHours = sanitizeOptionalInt(payload.cycleHours, 1, 720);
    if (cycleHours !== undefined) this.state.quotaCycleHours = cycleHours;

    await this.saveState();
    if (!this.latestRaw) {
      return this.scan();
    }
    this.latestSnapshot = this.buildSnapshot(this.latestRaw);
    return this.buildStateMessage(this.latestSnapshot);
  }

  public async exportData(
    format: 'json' | 'csv',
    dataset: CsvDataset = 'conversations',
    anonymize?: boolean
  ): Promise<ExportArtifact> {
    if (!this.latestSnapshot) {
      await this.scan();
    }
    const snapshot = this.latestSnapshot;
    if (!snapshot) {
      throw new Error('No usage snapshot available for export.');
    }
    const useAnonymize = anonymize ?? this.state.privacyMode;
    const content =
      format === 'json'
        ? exportSnapshotAsJson(snapshot, { anonymize: useAnonymize })
        : exportSnapshotAsCsv(snapshot, dataset, { anonymize: useAnonymize });

    const safeDate = sanitizeFilenameSegment(snapshot.todayKey);
    const filename =
      format === 'json'
        ? `antigravity-token-usage-${safeDate}.json`
        : `antigravity-token-usage-${safeDate}-${dataset}.csv`;
    const mimeType = format === 'json' ? 'application/json' : 'text/csv;charset=utf-8';
    return { filename, mimeType, content };
  }

  public async exportDataToDisk(
    format: 'json' | 'csv',
    dataset: CsvDataset = 'conversations',
    anonymize?: boolean
  ): Promise<SavedExportArtifact> {
    const artifact = await this.exportData(format, dataset, anonymize);
    const exportsDir = path.join(this.dataDir, 'exports');
    await fs.promises.mkdir(exportsDir, { recursive: true });
    const filePath = path.join(exportsDir, artifact.filename);
    await writeFileAtomic(filePath, artifact.content);
    return { ...artifact, filePath };
  }

  public async dispose(): Promise<void> {
    if (this.scanner.isDirty()) {
      await this.scanner.saveDiskCache();
    }
  }

  private buildSnapshot(raw: ScanRawResult): UsageSnapshot {
    return aggregateSnapshot(raw.conversations, {
      openWorkspaces: this.openWorkspaces,
      prioritizeWorkspaceChat: this.openWorkspaces.length > 0,
      spikeThresholdTokens: this.state.spikeThresholdTokens,
      scannedFiles: raw.scannedFiles,
      discoveredFiles: raw.discoveredFiles,
      scanDurationMs: raw.scanDurationMs,
      quotaResetSchedule: this.state.quotaResetSchedule,
      quotaResetHour: this.state.quotaResetHour,
      quotaResetMinute: this.state.quotaResetMinute,
      quotaResetWeekday: this.state.quotaResetWeekday,
      quotaCycleHours: this.state.quotaCycleHours,
      manualResetAtMs: this.state.manualResetAtMs,
      quotaAnchorMs: this.state.quotaAnchorMs,
      modelPricing: this.state.modelPricing,
      searchedRoots: this.scanner.getRoots().map((r) => r.dir)
    });
  }

  private buildStateMessage(snapshot: UsageSnapshot): DashboardStateMessage {
    return {
      type: 'snapshot',
      snapshot,
      mode: 'active',
      privacyMode: this.state.privacyMode,
      showCostEstimates: this.state.showCostEstimates,
      thresholds: {
        warning: this.state.contextWarningThreshold,
        critical: this.state.contextCriticalThreshold,
        spike: this.state.spikeThresholdTokens
      },
      caps: {
        daily: this.state.dailySoftCapTokens,
        reset: this.state.resetCycleSoftCapTokens
      },
      quotaConfig: {
        schedule: this.state.quotaResetSchedule,
        resetHour: this.state.quotaResetHour,
        resetMinute: this.state.quotaResetMinute,
        resetWeekday: this.state.quotaResetWeekday,
        cycleHours: this.state.quotaCycleHours
      }
    };
  }

  private async loadState(): Promise<void> {
    const defaults = defaultState();
    try {
      const rawText = await fs.promises.readFile(this.stateFilePath, 'utf8');
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') {
        this.state = defaults;
        return;
      }
      const schedule =
        typeof parsed.quotaResetSchedule === 'string' && VALID_SCHEDULES.has(parsed.quotaResetSchedule)
          ? (parsed.quotaResetSchedule as QuotaResetSchedule)
          : defaults.quotaResetSchedule;

      this.state = {
        privacyMode: Boolean(parsed.privacyMode ?? defaults.privacyMode),
        quotaResetSchedule: schedule,
        quotaResetHour: clampInt(parsed.quotaResetHour, 0, 23, defaults.quotaResetHour),
        quotaResetMinute: clampInt(parsed.quotaResetMinute, 0, 59, defaults.quotaResetMinute),
        quotaResetWeekday: clampInt(parsed.quotaResetWeekday, 0, 6, defaults.quotaResetWeekday),
        quotaCycleHours: clampInt(parsed.quotaCycleHours, 1, 720, defaults.quotaCycleHours),
        manualResetAtMs:
          typeof parsed.manualResetAtMs === 'number' && Number.isFinite(parsed.manualResetAtMs)
            ? parsed.manualResetAtMs
            : null,
        quotaAnchorMs:
          typeof parsed.quotaAnchorMs === 'number' && Number.isFinite(parsed.quotaAnchorMs)
            ? parsed.quotaAnchorMs
            : null,
        dailySoftCapTokens: clampInt(parsed.dailySoftCapTokens, 0, 1_000_000_000, 0),
        resetCycleSoftCapTokens: clampInt(parsed.resetCycleSoftCapTokens, 0, 1_000_000_000, 0),
        contextWarningThreshold: clampInt(
          parsed.contextWarningThreshold,
          1000,
          10_000_000,
          defaults.contextWarningThreshold
        ),
        contextCriticalThreshold: clampInt(
          parsed.contextCriticalThreshold,
          1000,
          10_000_000,
          defaults.contextCriticalThreshold
        ),
        spikeThresholdTokens: clampInt(
          parsed.spikeThresholdTokens,
          1000,
          10_000_000,
          defaults.spikeThresholdTokens
        ),
        showCostEstimates:
          typeof parsed.showCostEstimates === 'boolean'
            ? parsed.showCostEstimates
            : defaults.showCostEstimates,
        modelPricing:
          parsed.modelPricing &&
          typeof parsed.modelPricing === 'object' &&
          !Array.isArray(parsed.modelPricing)
            ? (parsed.modelPricing as Record<string, Partial<ModelPricingRate>>)
            : {},
        brainPaths: Array.isArray(parsed.brainPaths)
          ? parsed.brainPaths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          : []
      };
    } catch {
      this.state = defaults;
    }
  }

  private async saveState(): Promise<void> {
    await writeFileAtomic(this.stateFilePath, JSON.stringify(this.state, null, 2));
  }
}
