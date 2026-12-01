import { describe, expect, it } from 'vitest';
import { exportSnapshotAsCsv, exportSnapshotAsJson } from '../src/analytics/exporter';
import type { UsageSnapshot } from '../src/scanner/types';

function makeSnapshot(): UsageSnapshot {
  const bucket = { steps: 4, inputTokens: 10000, cacheReadTokens: 20000, outputTokens: 1500 };
  const conv = {
    id: 'secret-uuid-9999',
    source: 'antigravity-ide',
    surface: 'ide' as const,
    title: '=CMD|Secret Project Roadmap',
    steps: 4,
    inputTokens: 10000,
    cacheReadTokens: 20000,
    outputTokens: 1500,
    lastContextTokens: 25000,
    lastModel: 'gemini-4-neon-xhigh',
    lastStepAtMs: 1_796_000_000_000,
    lastUpdatedMs: 1_796_000_000_000,
    workspaceName: 'SecretClientRepo',
    workspacePath: 'k:\\private\\SecretClientRepo',
    matchesCurrentWorkspace: true,
    peakContextTokens: 25000,
    spikeCount: 1,
    largestSpikeDelta: 16000,
    parentConversationId: null,
    subagentCount: 1,
    subagentNewTokens: 1200,
    subagentTotalTokens: 2400
  };

  const emptyPeriod = (key: 'sinceReset' | 'last5h' | 'today' | 'last7d' | 'last30d' | 'allTime', label: string) => ({
    key,
    label,
    bucket,
    conversations: 1,
    byModel: [],
    cost: { estimatedCostUsd: 0.03, cacheSavingsUsd: 0.02, withoutCacheCostUsd: 0.05 }
  });

  return {
    active: conv,
    activeScope: 'workspace',
    currentWorkspaceNames: ['SecretClientRepo'],
    todayKey: '2026-11-30',
    today: bucket,
    last7Days: bucket,
    allTime: bucket,
    quotaWindow: {
      schedule: 'manual',
      windowStartMs: 1_795_990_000_000,
      nextResetAtMs: null,
      label: 'Since manual reset',
      isManual: true
    },
    periods: {
      sinceReset: emptyPeriod('sinceReset', 'Since Reset'),
      last5h: emptyPeriod('last5h', 'Last 5h'),
      today: emptyPeriod('today', 'Today'),
      last7d: emptyPeriod('last7d', 'Last 7d'),
      last30d: emptyPeriod('last30d', 'Last 30d'),
      allTime: emptyPeriod('allTime', 'All Time')
    },
    burnRate: {
      newTokensPerMin15m: 100,
      newTokensPerHour60m: 5000,
      totalTokensPerMin15m: 300,
      stepsLast15m: 2,
      stepsLast60m: 4
    },
    hourly24hSeries: [],
    dailySeries: [{ date: '2026-11-30', ...bucket }],
    daily30dSeries: [{ date: '2026-11-30', ...bucket }],
    heatmap: {
      days: [],
      currentStreakDays: 1,
      longestStreakDays: 1,
      activeDaysCount: 1,
      peakDay: { date: '2026-11-30', newTokens: 11500, steps: 4 },
      busiestHour: { hour: 10, steps: 4 }
    },
    byModelAllTime: [{ model: 'gemini-4-neon-xhigh', ...bucket }],
    byModelToday: [],
    bySurface: [{ surface: 'ide', conversations: 1, ...bucket }],
    byWorkspace: [{ workspaceName: 'SecretClientRepo', matchesCurrentWorkspace: true, conversations: 1, ...bucket }],
    conversations: [conv],
    totalConversations: 1,
    scannedFiles: 1,
    discoveredFiles: 1,
    scanDurationMs: 3,
    updatedAtMs: 1_796_000_000_000,
    searchedRoots: []
  };
}

describe('exporter', () => {
  it('anonymizes titles, IDs, and workspace names while omitting all filesystem paths', () => {
    const rawJson = exportSnapshotAsJson(makeSnapshot(), { anonymize: true });
    expect(rawJson).not.toContain('secret-uuid-9999');
    expect(rawJson).not.toContain('Secret Project Roadmap');
    expect(rawJson).not.toContain('SecretClientRepo');
    expect(rawJson).not.toContain('k:\\\\private');

    const parsed = JSON.parse(rawJson);
    expect(parsed.anonymized).toBe(true);
    expect(parsed.conversations[0].id).toBe('chat-1');
    expect(parsed.conversations[0].title).toBe('Chat #1');
    expect(parsed.conversations[0].workspaceName).toBe('Workspace A');
    expect(parsed.byWorkspace[0].workspaceName).toBe('Workspace A');
    expect(parsed.heatmapSummary.currentStreakDays).toBe(1);
  });

  it('escapes CSV formula prefixes and supports daily/models datasets', () => {
    const snap = makeSnapshot();
    const convCsv = exportSnapshotAsCsv(snap, 'conversations', { anonymize: false });
    expect(convCsv).toContain("'=CMD|Secret Project Roadmap");
    expect(convCsv).toContain('subagent_count');
    expect(convCsv).not.toContain('k:\\private');

    const dailyCsv = exportSnapshotAsCsv(snap, 'daily', { anonymize: true });
    expect(dailyCsv).toContain('date,steps,input_tokens,cache_read_tokens,output_tokens');
    expect(dailyCsv).toContain('2026-11-30,4,10000,20000,1500');

    const modelsCsv = exportSnapshotAsCsv(snap, 'models', { anonymize: true });
    expect(modelsCsv).toContain('all_time,gemini-4-neon-xhigh,4,10000,20000,1500');
  });
});
