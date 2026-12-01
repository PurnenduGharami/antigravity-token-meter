import { describe, expect, it } from 'vitest';
import { aggregateSnapshot, buildConversationDetail } from '../src/analytics/aggregator';
import { toLocalDateKey } from '../src/scanner/transcriptScanner';
import type { ConversationStats } from '../src/scanner/types';

function makeConv(
  id: string,
  opts: {
    surface: 'ide' | 'app' | 'cli';
    lastUpdatedMs: number;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    lastContextTokens: number;
    model: string;
    dayKey: string;
    userHints?: string[];
    childConversationIds?: string[];
  }
): ConversationStats {
  const bucket = {
    steps: 2,
    inputTokens: opts.inputTokens,
    cacheReadTokens: opts.cacheReadTokens,
    outputTokens: opts.outputTokens
  };
  return {
    id,
    source: opts.surface,
    surface: opts.surface,
    filePath: `/logs/${id}`,
    title: `Chat ${id}`,
    parsedFirstUserInput: true,
    steps: 2,
    inputTokens: opts.inputTokens,
    cacheReadTokens: opts.cacheReadTokens,
    outputTokens: opts.outputTokens,
    lastContextTokens: opts.lastContextTokens,
    lastModel: opts.model,
    lastStepAtMs: opts.lastUpdatedMs,
    lastUpdatedMs: opts.lastUpdatedMs,
    byModel: { [opts.model]: { ...bucket } },
    byDay: { [opts.dayKey]: { ...bucket } },
    byDayModel: { [opts.dayKey]: { [opts.model]: { ...bucket } } },
    stepRecords: [
      {
        stepIndex: 1,
        timestampMs: opts.lastUpdatedMs - 1000,
        model: opts.model,
        inputTokens: Math.floor(opts.inputTokens / 2),
        cacheReadTokens: 0,
        outputTokens: Math.floor(opts.outputTokens / 2),
        contextTokens: Math.floor(opts.inputTokens / 2),
        toolCalls: []
      },
      {
        stepIndex: 2,
        timestampMs: opts.lastUpdatedMs,
        model: opts.model,
        inputTokens: Math.ceil(opts.inputTokens / 2),
        cacheReadTokens: opts.cacheReadTokens,
        outputTokens: Math.ceil(opts.outputTokens / 2),
        contextTokens: opts.lastContextTokens,
        toolCalls: []
      }
    ],
    userWorkspaceHints: opts.userHints ?? [],
    toolWorkspaceHints: [],
    childConversationIds: opts.childConversationIds ?? []
  };
}

describe('aggregator', () => {
  it('prioritizes current workspace chat when enabled and rolls up surfaces, workspaces, and periods', () => {
    const now = new Date('2026-11-30T15:00:00Z');
    const todayKey = toLocalDateKey(now);
    const yesterdayKey = toLocalDateKey(new Date(now.getTime() - 24 * 3600 * 1000));

    const convOther = makeConv('other-newest', {
      surface: 'app',
      lastUpdatedMs: now.getTime(),
      inputTokens: 4000,
      outputTokens: 500,
      cacheReadTokens: 1000,
      lastContextTokens: 5000,
      model: 'gemini-4-neon-xhigh',
      dayKey: todayKey,
      userHints: ['k:/repos/other-repo/src/a.ts']
    });

    const convCurrent = makeConv('current-ws', {
      surface: 'ide',
      lastUpdatedMs: now.getTime() - 60_000,
      inputTokens: 10000,
      outputTokens: 1000,
      cacheReadTokens: 30000,
      lastContextTokens: 40000,
      model: 'claude-opus-5-5-high',
      dayKey: yesterdayKey,
      userHints: ['k:/repos/this-repo/src/index.ts']
    });

    const snap = aggregateSnapshot([convOther, convCurrent], {
      openWorkspaces: [{ name: 'this-repo', path: 'k:\\repos\\this-repo' }],
      prioritizeWorkspaceChat: true,
      spikeThresholdTokens: 15000,
      scannedFiles: 2,
      discoveredFiles: 2,
      scanDurationMs: 12,
      now
    });

    expect(snap.activeScope).toBe('workspace');
    expect(snap.active?.id).toBe('current-ws');
    expect(snap.today.inputTokens).toBe(4000);
    expect(snap.last7Days.inputTokens).toBe(14000);
    expect(snap.periods.last7d.bucket.inputTokens).toBe(14000);
    expect(snap.periods.last30d.bucket.inputTokens).toBe(14000);
    expect(snap.allTime.outputTokens).toBe(1500);
    expect(snap.dailySeries).toHaveLength(14);
    expect(snap.daily30dSeries).toHaveLength(30);
    expect(snap.bySurface).toHaveLength(2);
    expect(snap.byWorkspace[0].workspaceName).toBe('this-repo');
    expect(snap.byWorkspace[0].matchesCurrentWorkspace).toBe(true);

    const globalSnap = aggregateSnapshot([convOther, convCurrent], {
      openWorkspaces: [{ name: 'this-repo', path: 'k:\\repos\\this-repo' }],
      prioritizeWorkspaceChat: false,
      spikeThresholdTokens: 15000,
      scannedFiles: 2,
      discoveredFiles: 2,
      scanDurationMs: 12,
      now
    });
    expect(globalSnap.activeScope).toBe('global');
    expect(globalSnap.active?.id).toBe('other-newest');
  });

  it('links parent and subagent chats for rollup metadata without double-counting global totals', () => {
    const now = new Date('2026-11-30T15:00:00Z');
    const todayKey = toLocalDateKey(now);

    const child = makeConv('child-1', {
      surface: 'app',
      lastUpdatedMs: now.getTime() - 10_000,
      inputTokens: 2000,
      outputTokens: 300,
      cacheReadTokens: 1000,
      lastContextTokens: 3000,
      model: 'gemini-4-hydrogen-high',
      dayKey: todayKey
    });

    const parent = makeConv('parent-1', {
      surface: 'app',
      lastUpdatedMs: now.getTime(),
      inputTokens: 5000,
      outputTokens: 500,
      cacheReadTokens: 4000,
      lastContextTokens: 9000,
      model: 'gemini-4-neon-xhigh',
      dayKey: todayKey,
      childConversationIds: ['child-1']
    });

    const snap = aggregateSnapshot([parent, child], {
      openWorkspaces: [],
      prioritizeWorkspaceChat: true,
      spikeThresholdTokens: 15000,
      scannedFiles: 2,
      discoveredFiles: 2,
      scanDurationMs: 5,
      now
    });

    // Global totals = 5000 + 2000 = 7000 (not double counted)
    expect(snap.allTime.inputTokens).toBe(7000);
    expect(snap.active?.id).toBe('parent-1');
    expect(snap.active?.subagentCount).toBe(1);
    expect(snap.active?.subagentNewTokens).toBe(2300);

    const childSummary = snap.conversations.find((c) => c.id === 'child-1');
    expect(childSummary?.parentConversationId).toBe('parent-1');

    const map = new Map([
      ['parent-1', parent],
      ['child-1', child]
    ]);
    const detail = buildConversationDetail(parent, [], 15000, map);
    expect(detail.subagentChildren).toHaveLength(1);
    expect(detail.subagentChildren[0].id).toBe('child-1');
  });
});
