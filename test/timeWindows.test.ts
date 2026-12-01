import { describe, expect, it } from 'vitest';
import {
  computeBurnRate,
  computeHeatmapAndStreaks,
  computeHourly24hSeries,
  computePeriodStats,
  detectAuto5hSessionWindow,
  resolveQuotaWindow
} from '../src/analytics/timeWindows';
import { toLocalDateKey } from '../src/scanner/transcriptScanner';
import type { ConversationStats } from '../src/scanner/types';

function makeConv(steps: Array<{ tsMs: number; inp: number; cache: number; out: number }>): ConversationStats {
  const byDay: ConversationStats['byDay'] = {};
  const stepRecords = steps.map((s, i) => {
    const dk = toLocalDateKey(s.tsMs);
    if (!byDay[dk]) {
      byDay[dk] = { steps: 0, inputTokens: 0, cacheReadTokens: 0, outputTokens: 0 };
    }
    byDay[dk].steps += 1;
    byDay[dk].inputTokens += s.inp;
    byDay[dk].cacheReadTokens += s.cache;
    byDay[dk].outputTokens += s.out;
    return {
      stepIndex: i + 1,
      timestampMs: s.tsMs,
      model: 'gemini-4-neon-xhigh',
      inputTokens: s.inp,
      cacheReadTokens: s.cache,
      outputTokens: s.out,
      contextTokens: s.inp + s.cache,
      toolCalls: []
    };
  });

  const last = stepRecords[stepRecords.length - 1];
  return {
    id: 'conv-tw',
    source: 'antigravity-ide',
    surface: 'ide',
    filePath: '/fake',
    title: 'TW Test',
    parsedFirstUserInput: true,
    steps: stepRecords.length,
    inputTokens: stepRecords.reduce((a, b) => a + b.inputTokens, 0),
    cacheReadTokens: stepRecords.reduce((a, b) => a + b.cacheReadTokens, 0),
    outputTokens: stepRecords.reduce((a, b) => a + b.outputTokens, 0),
    lastContextTokens: last ? last.contextTokens : 0,
    lastModel: 'gemini-4-neon-xhigh',
    lastStepAtMs: last ? last.timestampMs : 0,
    lastUpdatedMs: last ? last.timestampMs : 0,
    byModel: {},
    byDay,
    byDayModel: {},
    stepRecords,
    userWorkspaceHints: [],
    toolWorkspaceHints: [],
    childConversationIds: []
  };
}

describe('timeWindows', () => {
  it('resolves manual, rolling5h, daily, and weekly quota windows accurately', () => {
    const now = new Date(2026, 10, 30, 14, 30, 0, 0); // Nov 30, 2026 14:30 local
    const nowMs = now.getTime();

    const manual = resolveQuotaWindow({
      schedule: 'manual',
      resetHour: 0,
      resetWeekday: 1,
      manualResetAtMs: nowMs - 3600_000,
      now
    });
    expect(manual.isManual).toBe(true);
    expect(manual.windowStartMs).toBe(nowMs - 3600_000);

    const rolling = resolveQuotaWindow({
      schedule: 'rolling5h',
      resetHour: 0,
      resetWeekday: 1,
      manualResetAtMs: null,
      now,
      oldestStepIn5hMs: nowMs - 2 * 3600_000
    });
    expect(rolling.windowStartMs).toBe(nowMs - 5 * 3600_000);
    expect(rolling.nextResetAtMs).toBe(nowMs + 3 * 3600_000);

    const daily = resolveQuotaWindow({
      schedule: 'daily',
      resetHour: 18,
      resetMinute: 30,
      resetWeekday: 1,
      manualResetAtMs: null,
      now
    });
    // 14:30 < 18:30, so reset window started yesterday at 18:30
    const expectedDailyStart = new Date(2026, 10, 29, 18, 30, 0, 0).getTime();
    expect(daily.windowStartMs).toBe(expectedDailyStart);
    expect(daily.nextResetAtMs).toBe(expectedDailyStart + 86_400_000);

    const weekly = resolveQuotaWindow({
      schedule: 'weekly',
      resetHour: 9,
      resetMinute: 15,
      resetWeekday: 1, // Monday (Nov 30, 2026 is Monday!)
      manualResetAtMs: null,
      now
    });
    expect(weekly.windowStartMs).toBe(new Date(2026, 10, 30, 9, 15, 0, 0).getTime());

    // customCycle synced countdown rolling cleanly across cycles
    const anchorMs = nowMs + 90 * 60_000; // resets in 1.5h on a 5h cycle -> started 3.5h ago
    const synced = resolveQuotaWindow({
      schedule: 'customCycle',
      resetHour: 0,
      resetWeekday: 1,
      cycleHours: 5,
      manualResetAtMs: null,
      quotaAnchorMs: anchorMs,
      now
    });
    expect(synced.windowStartMs).toBe(anchorMs - 5 * 3600_000);
    expect(synced.nextResetAtMs).toBe(anchorMs);
    expect(synced.remainingMs).toBe(90 * 60_000);
  });

  it('detectAuto5hSessionWindow separates 5h blocks and detects idle state', () => {
    const now = new Date(2026, 10, 30, 14, 0, 0, 0);
    const nowMs = now.getTime();
    const conv = makeConv([
      { tsMs: nowMs - 10 * 3600_000, inp: 500, cache: 0, out: 50 }, // old session block
      { tsMs: nowMs - 8 * 3600_000, inp: 500, cache: 0, out: 50 }, // same old block (within 5h)
      { tsMs: nowMs - 2 * 3600_000, inp: 1200, cache: 0, out: 100 }, // new block started 2h ago
      { tsMs: nowMs - 30 * 60_000, inp: 800, cache: 0, out: 100 } // still in current block
    ]);

    const activeSession = detectAuto5hSessionWindow([conv], nowMs);
    expect(activeSession.activeBlock).toBe(true);
    expect(activeSession.windowStartMs).toBe(nowMs - 2 * 3600_000);
    expect(activeSession.nextResetAtMs).toBe(nowMs + 3 * 3600_000);

    const resolved = resolveQuotaWindow({
      schedule: 'auto5h',
      resetHour: 0,
      resetWeekday: 1,
      manualResetAtMs: null,
      auto5hSession: activeSession,
      now
    });
    expect(resolved.windowStartMs).toBe(nowMs - 2 * 3600_000);
    expect(resolved.nextResetAtMs).toBe(nowMs + 3 * 3600_000);

    const idleSession = detectAuto5hSessionWindow([conv], nowMs + 6 * 3600_000);
    expect(idleSession.activeBlock).toBe(false);
    expect(idleSession.nextResetAtMs).toBeNull();
  });

  it('computes period stats, 15m/60m burn rate, 24h series, and 365-day heatmap streaks', () => {
    const now = new Date(2026, 10, 30, 14, 40, 0, 0);
    const nowMs = now.getTime();
    const conv = makeConv([
      { tsMs: nowMs - 2 * 86_400_000, inp: 1000, cache: 500, out: 100 }, // 2 days ago
      { tsMs: nowMs - 86_400_000, inp: 2000, cache: 500, out: 200 }, // yesterday
      { tsMs: nowMs - 30 * 60_000, inp: 3000, cache: 1000, out: 300 }, // 30m ago
      { tsMs: nowMs - 5 * 60_000, inp: 1500, cache: 2000, out: 150 } // 5m ago
    ]);

    const last5h = computePeriodStats([conv], 'last5h', 'Last 5h', nowMs - 5 * 3600_000);
    expect(last5h.bucket.steps).toBe(2);
    expect(last5h.bucket.inputTokens).toBe(4500);
    expect(last5h.byModel[0].cost?.estimatedCostUsd).toBeGreaterThan(0);
    expect(last5h.byModel[0].appliedRate?.inputPer1M).toBe(2.5);

    const burn = computeBurnRate([conv], nowMs);
    expect(burn.stepsLast15m).toBe(1);
    expect(burn.newTokensPerMin15m).toBe(Math.round(1650 / 15));
    expect(burn.stepsLast60m).toBe(2);
    expect(burn.newTokensPerHour60m).toBe(4950);

    const hourly = computeHourly24hSeries([conv], now);
    expect(hourly).toHaveLength(24);
    expect(hourly[23].steps).toBe(2);

    const heatmap = computeHeatmapAndStreaks([conv], now);
    expect(heatmap.days).toHaveLength(365);
    expect(heatmap.currentStreakDays).toBe(3);
    expect(heatmap.longestStreakDays).toBe(3);
    expect(heatmap.activeDaysCount).toBe(3);
    expect(heatmap.peakDay?.newTokens).toBe(4950);
    expect(heatmap.busiestHour?.hour).toBe(14);
  });
});
