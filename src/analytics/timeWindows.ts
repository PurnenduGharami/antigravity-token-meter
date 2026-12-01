import { addToBucket, createEmptyBucket, toLocalDateKey } from '../scanner/transcriptScanner';
import type {
  BurnRateSummary,
  ConversationStats,
  DailyPoint,
  HeatmapDay,
  HeatmapSummary,
  HourlyPoint,
  ModelPricingRate,
  ModelSummary,
  PeriodStats,
  QuotaResetSchedule,
  QuotaWindowInfo,
  TimeRangeKey,
  TokenBucket
} from '../scanner/types';
import { attachModelCosts, estimateModelsCost } from './costEstimator';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface Auto5hSessionResult {
  windowStartMs: number;
  nextResetAtMs: number | null;
  activeBlock: boolean;
}

export interface ResolveQuotaOptions {
  schedule: QuotaResetSchedule;
  resetHour: number;
  resetMinute?: number;
  resetWeekday: number;
  cycleHours?: number;
  manualResetAtMs: number | null;
  quotaAnchorMs?: number | null;
  now?: Date;
  oldestStepIn5hMs?: number | null;
  auto5hSession?: Auto5hSessionResult | null;
}

function clampInt(val: number, min: number, max: number): number {
  const n = Math.floor(Number(val) || 0);
  return Math.max(min, Math.min(max, n));
}

function formatHm(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function detectAuto5hSessionWindow(
  conversations: ConversationStats[],
  nowMs: number
): Auto5hSessionResult {
  const fiveHoursMs = 5 * HOUR_MS;
  const lookbackCutoffMs = nowMs - 48 * HOUR_MS;
  const timestamps: number[] = [];

  for (const conv of conversations) {
    if (conv.lastStepAtMs > 0 && conv.lastStepAtMs < lookbackCutoffMs) continue;
    for (const step of conv.stepRecords) {
      if (
        step.timestampMs >= lookbackCutoffMs &&
        step.timestampMs <= nowMs + 60_000
      ) {
        timestamps.push(step.timestampMs);
      }
    }
  }

  if (timestamps.length === 0) {
    return { windowStartMs: nowMs, nextResetAtMs: null, activeBlock: false };
  }

  timestamps.sort((a, b) => a - b);

  let blockStart = timestamps[0];
  for (let i = 1; i < timestamps.length; i++) {
    const ts = timestamps[i];
    if (ts >= blockStart + fiveHoursMs) {
      blockStart = ts;
    }
  }

  const blockEnd = blockStart + fiveHoursMs;
  if (nowMs < blockEnd) {
    return {
      windowStartMs: blockStart,
      nextResetAtMs: blockEnd,
      activeBlock: true
    };
  }

  return {
    windowStartMs: nowMs,
    nextResetAtMs: null,
    activeBlock: false
  };
}

export function resolveQuotaWindow(options: ResolveQuotaOptions): QuotaWindowInfo {
  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  const resetHour = clampInt(options.resetHour, 0, 23);
  const resetMinute = clampInt(options.resetMinute ?? 0, 0, 59);
  const resetWeekday = clampInt(options.resetWeekday, 0, 6);
  const cycleHours = clampInt(options.cycleHours ?? 5, 1, 720);

  if (options.schedule === 'auto5h') {
    const session = options.auto5hSession ?? {
      windowStartMs: nowMs - 5 * HOUR_MS,
      nextResetAtMs: null,
      activeBlock: false
    };
    return {
      schedule: 'auto5h',
      windowStartMs: session.windowStartMs,
      nextResetAtMs: session.nextResetAtMs,
      label: session.activeBlock ? 'Auto 5h session' : 'Auto 5h session (idle)',
      isManual: false,
      cycleHours: 5,
      remainingMs:
        session.nextResetAtMs !== null ? Math.max(0, session.nextResetAtMs - nowMs) : null
    };
  }

  if (options.schedule === 'customCycle') {
    const cycleMs = cycleHours * HOUR_MS;
    const cycleName =
      cycleHours === 168 ? '7d cycle' : cycleHours === 24 ? '24h cycle' : `${cycleHours}h cycle`;
    if (
      typeof options.quotaAnchorMs === 'number' &&
      Number.isFinite(options.quotaAnchorMs)
    ) {
      const k = Math.floor((nowMs - options.quotaAnchorMs) / cycleMs);
      const windowStartMs = options.quotaAnchorMs + k * cycleMs;
      const nextResetAtMs = windowStartMs + cycleMs;
      return {
        schedule: 'customCycle',
        windowStartMs,
        nextResetAtMs,
        label: `Synced ${cycleName}`,
        isManual: false,
        cycleHours,
        remainingMs: Math.max(0, nextResetAtMs - nowMs)
      };
    }

    return {
      schedule: 'customCycle',
      windowStartMs: nowMs - cycleMs,
      nextResetAtMs: null,
      label: `Custom ${cycleName} (sync countdown)`,
      isManual: false,
      cycleHours,
      remainingMs: null
    };
  }

  if (options.schedule === 'rolling5h') {
    const windowStartMs = nowMs - 5 * HOUR_MS;
    const nextResetAtMs =
      options.oldestStepIn5hMs && options.oldestStepIn5hMs >= windowStartMs
        ? options.oldestStepIn5hMs + 5 * HOUR_MS
        : null;
    return {
      schedule: 'rolling5h',
      windowStartMs,
      nextResetAtMs,
      label: 'Rolling 5h window',
      isManual: false,
      cycleHours: 5,
      remainingMs: nextResetAtMs !== null ? Math.max(0, nextResetAtMs - nowMs) : null
    };
  }

  if (options.schedule === 'daily') {
    const candidate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      resetHour,
      resetMinute,
      0,
      0
    );
    if (candidate.getTime() > nowMs) {
      candidate.setDate(candidate.getDate() - 1);
    }
    const windowStartMs = candidate.getTime();
    const nextResetAtMs = windowStartMs + DAY_MS;
    return {
      schedule: 'daily',
      windowStartMs,
      nextResetAtMs,
      label: `Daily (${formatHm(resetHour, resetMinute)})`,
      isManual: false,
      cycleHours: 24,
      remainingMs: Math.max(0, nextResetAtMs - nowMs)
    };
  }

  if (options.schedule === 'weekly') {
    const candidate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      resetHour,
      resetMinute,
      0,
      0
    );
    const dayDiff = (now.getDay() - resetWeekday + 7) % 7;
    candidate.setDate(candidate.getDate() - dayDiff);
    if (candidate.getTime() > nowMs) {
      candidate.setDate(candidate.getDate() - 7);
    }
    const windowStartMs = candidate.getTime();
    const nextResetAtMs = windowStartMs + 7 * DAY_MS;
    return {
      schedule: 'weekly',
      windowStartMs,
      nextResetAtMs,
      label: `Weekly (${DAY_NAMES[resetWeekday]} ${formatHm(resetHour, resetMinute)})`,
      isManual: false,
      cycleHours: 168,
      remainingMs: Math.max(0, nextResetAtMs - nowMs)
    };
  }

  const startOfTodayMs = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0
  ).getTime();
  const hasManual =
    typeof options.manualResetAtMs === 'number' &&
    Number.isFinite(options.manualResetAtMs) &&
    options.manualResetAtMs <= nowMs;

  return {
    schedule: 'manual',
    windowStartMs: hasManual ? (options.manualResetAtMs as number) : startOfTodayMs,
    nextResetAtMs: null,
    label: hasManual ? 'Since manual reset' : 'Since midnight (click Reset to mark)',
    isManual: hasManual,
    remainingMs: null
  };
}

export function findOldestStepInWindow(
  conversations: ConversationStats[],
  startMs: number,
  endMs: number
): number | null {
  let oldest: number | null = null;
  for (const conv of conversations) {
    if (conv.lastUpdatedMs < startMs && conv.lastStepAtMs < startMs) continue;
    for (const step of conv.stepRecords) {
      if (step.timestampMs >= startMs && step.timestampMs <= endMs) {
        if (oldest === null || step.timestampMs < oldest) {
          oldest = step.timestampMs;
        }
      }
    }
  }
  return oldest;
}

function sortModelBucketMap(mapObj: Record<string, TokenBucket>): ModelSummary[] {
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

export function computePeriodStats(
  conversations: ConversationStats[],
  key: TimeRangeKey,
  label: string,
  startMs: number,
  customPricing: Record<string, Partial<ModelPricingRate>> = {}
): PeriodStats {
  const bucket = createEmptyBucket();
  const modelMap: Record<string, TokenBucket> = Object.create(null);
  let activeConvs = 0;

  for (const conv of conversations) {
    if (conv.steps === 0) continue;
    if (startMs > 0 && conv.lastStepAtMs > 0 && conv.lastStepAtMs < startMs) {
      continue;
    }

    let convMatched = false;
    for (const step of conv.stepRecords) {
      if (step.timestampMs < startMs) continue;
      convMatched = true;
      addToBucket(bucket, step.inputTokens, step.cacheReadTokens, step.outputTokens);
      if (!modelMap[step.model]) {
        modelMap[step.model] = createEmptyBucket();
      }
      addToBucket(modelMap[step.model], step.inputTokens, step.cacheReadTokens, step.outputTokens);
    }

    if (convMatched) {
      activeConvs += 1;
    }
  }

  const byModel = attachModelCosts(sortModelBucketMap(modelMap), customPricing);
  const cost = estimateModelsCost(byModel, customPricing);

  return {
    key,
    label,
    bucket,
    conversations: activeConvs,
    byModel,
    cost
  };
}

export function computeBurnRate(
  conversations: ConversationStats[],
  nowMs = Date.now()
): BurnRateSummary {
  const cut15 = nowMs - 15 * 60_000;
  const cut60 = nowMs - 60 * 60_000;

  let new15 = 0;
  let total15 = 0;
  let steps15 = 0;
  let new60 = 0;
  let steps60 = 0;

  for (const conv of conversations) {
    if (conv.lastStepAtMs > 0 && conv.lastStepAtMs < cut60) continue;
    for (const step of conv.stepRecords) {
      if (step.timestampMs < cut60 || step.timestampMs > nowMs + 60_000) continue;
      const newTok = step.inputTokens + step.outputTokens;
      new60 += newTok;
      steps60 += 1;
      if (step.timestampMs >= cut15) {
        new15 += newTok;
        total15 += newTok + step.cacheReadTokens;
        steps15 += 1;
      }
    }
  }

  return {
    newTokensPerMin15m: Math.round(new15 / 15),
    newTokensPerHour60m: new60,
    totalTokensPerMin15m: Math.round(total15 / 15),
    stepsLast15m: steps15,
    stepsLast60m: steps60
  };
}

export function computeHourly24hSeries(
  conversations: ConversationStats[],
  now = new Date()
): HourlyPoint[] {
  const currentHourStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    now.getHours(),
    0,
    0,
    0
  ).getTime();
  const firstHourStart = currentHourStart - 23 * HOUR_MS;

  const buckets: HourlyPoint[] = [];
  for (let i = 0; i < 24; i++) {
    const startMs = firstHourStart + i * HOUR_MS;
    const d = new Date(startMs);
    buckets.push({
      hourLabel: `${String(d.getHours()).padStart(2, '0')}:00`,
      hourStartMs: startMs,
      ...createEmptyBucket()
    });
  }

  const endMs = currentHourStart + HOUR_MS;
  for (const conv of conversations) {
    if (conv.lastStepAtMs > 0 && conv.lastStepAtMs < firstHourStart) continue;
    for (const step of conv.stepRecords) {
      if (step.timestampMs < firstHourStart || step.timestampMs >= endMs) continue;
      const idx = Math.floor((step.timestampMs - firstHourStart) / HOUR_MS);
      if (idx >= 0 && idx < 24) {
        addToBucket(buckets[idx], step.inputTokens, step.cacheReadTokens, step.outputTokens);
      }
    }
  }

  return buckets;
}

export function computeDailySeries(
  conversations: ConversationStats[],
  daysCount: number,
  now = new Date()
): DailyPoint[] {
  const keys: string[] = [];
  const map: Record<string, TokenBucket> = Object.create(null);

  for (let i = daysCount - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = toLocalDateKey(d);
    keys.push(key);
    map[key] = createEmptyBucket();
  }

  for (const conv of conversations) {
    if (conv.steps === 0) continue;
    for (const [dayKey, b] of Object.entries(conv.byDay)) {
      if (map[dayKey]) {
        map[dayKey].steps += b.steps;
        map[dayKey].inputTokens += b.inputTokens;
        map[dayKey].cacheReadTokens += b.cacheReadTokens;
        map[dayKey].outputTokens += b.outputTokens;
      }
    }
  }

  return keys.map((date) => ({
    date,
    steps: map[date].steps,
    inputTokens: map[date].inputTokens,
    cacheReadTokens: map[date].cacheReadTokens,
    outputTokens: map[date].outputTokens
  }));
}

export function computeHeatmapAndStreaks(
  conversations: ConversationStats[],
  now = new Date()
): HeatmapSummary {
  const daily365 = computeDailySeries(conversations, 365, now);
  const nonZeroValues = daily365
    .map((d) => d.inputTokens + d.outputTokens)
    .filter((v) => v > 0)
    .sort((a, b) => a - b);

  const q = (pct: number): number => {
    if (nonZeroValues.length === 0) return 0;
    const idx = Math.min(nonZeroValues.length - 1, Math.floor(pct * (nonZeroValues.length - 1)));
    return nonZeroValues[idx];
  };
  const t1 = q(0.25);
  const t2 = q(0.5);
  const t3 = q(0.75);

  let activeDaysCount = 0;
  let peakDay: { date: string; newTokens: number; steps: number } | null = null;

  const days: HeatmapDay[] = daily365.map((d) => {
    const newTokens = d.inputTokens + d.outputTokens;
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (d.steps > 0 || newTokens > 0) {
      activeDaysCount += 1;
      if (newTokens <= t1) level = 1;
      else if (newTokens <= t2) level = 2;
      else if (newTokens <= t3) level = 3;
      else level = 4;

      if (!peakDay || newTokens > peakDay.newTokens) {
        peakDay = { date: d.date, newTokens, steps: d.steps };
      }
    }
    return {
      date: d.date,
      newTokens,
      cacheReadTokens: d.cacheReadTokens,
      steps: d.steps,
      level
    };
  });

  // Compute longest streak and current streak
  let longestStreakDays = 0;
  let run = 0;
  for (const d of days) {
    if (d.steps > 0 || d.newTokens > 0) {
      run += 1;
      if (run > longestStreakDays) longestStreakDays = run;
    } else {
      run = 0;
    }
  }

  let currentStreakDays = 0;
  const lastIdx = days.length - 1;
  if (lastIdx >= 0) {
    let idx = lastIdx;
    // Allow today to have 0 steps yet without breaking yesterday's active streak
    if (days[idx].steps === 0 && days[idx].newTokens === 0 && idx > 0) {
      idx -= 1;
    }
    while (idx >= 0 && (days[idx].steps > 0 || days[idx].newTokens > 0)) {
      currentStreakDays += 1;
      idx -= 1;
    }
  }

  // Busiest hour of day across step records
  const hourCounts = new Array<number>(24).fill(0);
  for (const conv of conversations) {
    for (const step of conv.stepRecords) {
      if (step.timestampMs > 0) {
        const h = new Date(step.timestampMs).getHours();
        hourCounts[h] += 1;
      }
    }
  }
  let busiestHour: { hour: number; steps: number } | null = null;
  for (let h = 0; h < 24; h++) {
    if (hourCounts[h] > 0 && (!busiestHour || hourCounts[h] > busiestHour.steps)) {
      busiestHour = { hour: h, steps: hourCounts[h] };
    }
  }

  return {
    days,
    currentStreakDays,
    longestStreakDays,
    activeDaysCount,
    peakDay,
    busiestHour
  };
}
