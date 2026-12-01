import { describe, expect, it } from 'vitest';
import type { UsageSnapshot } from '../src/scanner/types';
import {
  buildStatusBarText,
  buildTooltipMarkdown,
  CompactNudgeTracker,
  evaluateContextHealth,
  evaluateSoftCapHealth
} from '../src/ui/statusBarLogic';

function makeSnapshot(convId: string, contextTokens: number): UsageSnapshot {
  const bucket = { steps: 3, inputTokens: 12000, cacheReadTokens: 88000, outputTokens: 900 };
  const period = (key: 'sinceReset' | 'last5h' | 'today' | 'last7d' | 'last30d' | 'allTime', label: string) => ({
    key,
    label,
    bucket,
    conversations: 1,
    byModel: [],
    cost: { estimatedCostUsd: 0.12, cacheSavingsUsd: 0.08, withoutCacheCostUsd: 0.2 }
  });

  return {
    active: {
      id: convId,
      source: 'antigravity-ide',
      surface: 'ide',
      title: 'Secret Repo Task',
      steps: 3,
      inputTokens: 12000,
      cacheReadTokens: 88000,
      outputTokens: 900,
      lastContextTokens: contextTokens,
      lastModel: 'gemini-4-neon-xhigh',
      lastStepAtMs: 1000,
      lastUpdatedMs: 1000,
      workspaceName: 'SecretRepo',
      workspacePath: null,
      matchesCurrentWorkspace: true,
      peakContextTokens: contextTokens,
      spikeCount: 0,
      largestSpikeDelta: 0,
      parentConversationId: null,
      subagentCount: 1,
      subagentNewTokens: 500,
      subagentTotalTokens: 1000
    },
    activeScope: 'workspace',
    currentWorkspaceNames: ['SecretRepo'],
    todayKey: '2026-11-30',
    today: bucket,
    last7Days: bucket,
    allTime: bucket,
    quotaWindow: {
      schedule: 'manual',
      windowStartMs: 500,
      nextResetAtMs: null,
      label: 'Since manual reset',
      isManual: true
    },
    periods: {
      sinceReset: period('sinceReset', 'Since Reset'),
      last5h: period('last5h', 'Last 5h'),
      today: period('today', 'Today'),
      last7d: period('last7d', 'Last 7d'),
      last30d: period('last30d', 'Last 30d'),
      allTime: period('allTime', 'All Time')
    },
    burnRate: {
      newTokensPerMin15m: 200,
      newTokensPerHour60m: 5000,
      totalTokensPerMin15m: 500,
      stepsLast15m: 2,
      stepsLast60m: 3
    },
    hourly24hSeries: [],
    dailySeries: [],
    daily30dSeries: [],
    heatmap: {
      days: [],
      currentStreakDays: 1,
      longestStreakDays: 1,
      activeDaysCount: 1,
      peakDay: null,
      busiestHour: null
    },
    byModelAllTime: [],
    byModelToday: [],
    bySurface: [],
    byWorkspace: [],
    conversations: [],
    totalConversations: 1,
    scannedFiles: 1,
    discoveredFiles: 1,
    scanDurationMs: 2,
    updatedAtMs: 1000,
    searchedRoots: []
  };
}

describe('statusBarLogic', () => {
  it('evaluates health & soft caps and formats all status bar modes + masked tooltips', () => {
    expect(evaluateContextHealth(50000, 100000, 200000)).toBe('normal');
    expect(evaluateContextHealth(100000, 100000, 200000)).toBe('warning');
    expect(evaluateContextHealth(210000, 100000, 200000)).toBe('critical');

    expect(evaluateSoftCapHealth(80000, 100000)).toBe('warning');
    expect(evaluateSoftCapHealth(96000, 100000)).toBe('critical');
    expect(evaluateSoftCapHealth(96000, 0)).toBe('normal');

    const snap = makeSnapshot('c1', 120000);
    expect(buildStatusBarText(snap, 'active', 'warning')).toContain('$(warning) 120k ctx');
    expect(buildStatusBarText(snap, 'both', 'critical')).toContain('$(flame) Ctx 120k');
    expect(buildStatusBarText(snap, 'today', 'normal')).toContain('$(pulse) Today:');
    expect(buildStatusBarText(snap, 'sinceReset', 'warning')).toContain('$(warning) Reset: 12.9k new');
    expect(buildStatusBarText(snap, 'last7Days', 'normal')).toContain('$(pulse) 7d: 12.9k new');

    const maskedMd = buildTooltipMarkdown(snap, 'sinceReset', {
      warningThreshold: 100000,
      criticalThreshold: 200000,
      privacyMode: true,
      dailySoftCapTokens: 50000,
      showCostEstimates: true
    });
    expect(maskedMd).toContain('Active Chat (Masked)');
    expect(maskedMd).toContain('Since Reset');
    expect(maskedMd).toContain('Last 7 Days');
    expect(maskedMd).toContain('Cache Saved');
    expect(maskedMd).not.toContain('Secret Repo Task');
    expect(maskedMd).not.toContain('SecretRepo');
  });

  it('suppresses initial baseline nudge, fires on threshold crossing, escalates, and resets on compaction', () => {
    const tracker = new CompactNudgeTracker();

    expect(tracker.evaluate(makeSnapshot('c1', 150000), 100000, 200000, true)).toBeNull();
    expect(tracker.evaluate(makeSnapshot('c1', 160000), 100000, 200000, true)).toBeNull();
    const crit = tracker.evaluate(makeSnapshot('c1', 210000), 100000, 200000, true);
    expect(crit?.level).toBe('critical');
    expect(tracker.evaluate(makeSnapshot('c1', 20000), 100000, 200000, true)).toBeNull();
    const warn = tracker.evaluate(makeSnapshot('c1', 105000), 100000, 200000, true);
    expect(warn?.level).toBe('warning');
    expect(tracker.evaluate(makeSnapshot('c2', 250000), 100000, 200000, false)).toBeNull();
  });
});
