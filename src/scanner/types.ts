export type SurfaceType = 'ide' | 'app' | 'cli' | 'custom';

export type StatusBarMode = 'active' | 'today' | 'sinceReset' | 'last7Days' | 'both';

export type ContextHealthLevel = 'normal' | 'warning' | 'critical';

export type QuotaResetSchedule =
  | 'auto5h'
  | 'customCycle'
  | 'daily'
  | 'weekly'
  | 'manual'
  | 'rolling5h';

export type TimeRangeKey = 'sinceReset' | 'last5h' | 'today' | 'last7d' | 'last30d' | 'allTime';

export interface ModelPricingRate {
  inputPer1M: number;
  cacheReadPer1M: number;
  outputPer1M: number;
}

export interface CostEstimate {
  estimatedCostUsd: number;
  cacheSavingsUsd: number;
  withoutCacheCostUsd: number;
}

export interface QuotaWindowInfo {
  schedule: QuotaResetSchedule;
  windowStartMs: number;
  nextResetAtMs: number | null;
  label: string;
  isManual: boolean;
  cycleHours?: number;
  remainingMs?: number | null;
}

export interface BrainRoot {
  dir: string;
  source: string;
  surface: SurfaceType;
}

export interface TokenBucket {
  steps: number;
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
}

export interface ToolCallSummary {
  name: string;
  target?: string;
}

export interface StepRecord {
  stepIndex: number;
  timestampMs: number;
  model: string;
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  contextTokens: number;
  toolCalls: ToolCallSummary[];
}

export interface ConversationStats {
  id: string;
  source: string;
  surface: SurfaceType;
  filePath: string;
  title: string;
  parsedFirstUserInput: boolean;
  steps: number;
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  lastContextTokens: number;
  lastModel: string;
  lastStepAtMs: number;
  lastUpdatedMs: number;
  byModel: Record<string, TokenBucket>;
  byDay: Record<string, TokenBucket>;
  byDayModel: Record<string, Record<string, TokenBucket>>;
  stepRecords: StepRecord[];
  userWorkspaceHints: string[];
  toolWorkspaceHints: string[];
  childConversationIds: string[];
}

export interface CacheEntry {
  mtimeMs: number;
  size: number;
  byteOffset: number;
  stats: ConversationStats;
}

export interface WorkspaceFolderInfo {
  name: string;
  path: string;
}

export interface WorkspaceMatchResult {
  workspaceName: string | null;
  workspacePath: string | null;
  matchesCurrentWorkspace: boolean;
}

export interface ConversationSummary {
  id: string;
  source: string;
  surface: SurfaceType;
  title: string;
  steps: number;
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  lastContextTokens: number;
  lastModel: string;
  lastStepAtMs: number;
  lastUpdatedMs: number;
  workspaceName: string | null;
  workspacePath: string | null;
  matchesCurrentWorkspace: boolean;
  peakContextTokens: number;
  spikeCount: number;
  largestSpikeDelta: number;
  parentConversationId: string | null;
  subagentCount: number;
  subagentNewTokens: number;
  subagentTotalTokens: number;
}

export interface SubagentChildSummary {
  id: string;
  title: string;
  steps: number;
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  lastModel: string;
}

export interface ModelSummary extends TokenBucket {
  model: string;
  cost?: CostEstimate;
  appliedRate?: ModelPricingRate;
  rateSource?: 'custom' | 'preset' | 'fallback';
}

export interface DailyPoint extends TokenBucket {
  date: string;
}

export interface HourlyPoint extends TokenBucket {
  hourLabel: string;
  hourStartMs: number;
}

export interface HeatmapDay {
  date: string;
  newTokens: number;
  cacheReadTokens: number;
  steps: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface HeatmapSummary {
  days: HeatmapDay[];
  currentStreakDays: number;
  longestStreakDays: number;
  activeDaysCount: number;
  peakDay: { date: string; newTokens: number; steps: number } | null;
  busiestHour: { hour: number; steps: number } | null;
}

export interface BurnRateSummary {
  newTokensPerMin15m: number;
  newTokensPerHour60m: number;
  totalTokensPerMin15m: number;
  stepsLast15m: number;
  stepsLast60m: number;
}

export interface PeriodStats {
  key: TimeRangeKey;
  label: string;
  bucket: TokenBucket;
  conversations: number;
  byModel: ModelSummary[];
  cost: CostEstimate;
}

export interface SurfaceSummary extends TokenBucket {
  surface: SurfaceType;
  conversations: number;
}

export interface WorkspaceSummary extends TokenBucket {
  workspaceName: string;
  matchesCurrentWorkspace: boolean;
  conversations: number;
}

export interface UsageSnapshot {
  active: ConversationSummary | null;
  activeScope: 'workspace' | 'global' | 'none';
  currentWorkspaceNames: string[];
  todayKey: string;
  today: TokenBucket;
  last7Days: TokenBucket;
  allTime: TokenBucket;
  quotaWindow: QuotaWindowInfo;
  periods: Record<TimeRangeKey, PeriodStats>;
  burnRate: BurnRateSummary;
  hourly24hSeries: HourlyPoint[];
  dailySeries: DailyPoint[];
  daily30dSeries: DailyPoint[];
  heatmap: HeatmapSummary;
  byModelAllTime: ModelSummary[];
  byModelToday: ModelSummary[];
  bySurface: SurfaceSummary[];
  byWorkspace: WorkspaceSummary[];
  conversations: ConversationSummary[];
  totalConversations: number;
  scannedFiles: number;
  discoveredFiles: number;
  scanDurationMs: number;
  updatedAtMs: number;
  searchedRoots: string[];
}

export type AttributionSource =
  | 'initial_prompt'
  | 'compaction_or_reset'
  | 'tool_calls'
  | 'user_or_assistant_turn';

export interface StepSpikeEntry {
  stepIndex: number;
  timestampMs: number;
  model: string;
  contextTokens: number;
  prevContextTokens: number;
  contextDelta: number;
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  isSpike: boolean;
  isCompaction: boolean;
  attributedToolCalls: ToolCallSummary[];
  attributionSource: AttributionSource;
  attributionSummary: string;
  redactedAttributionSummary: string;
}

export interface ToolBlameEntry {
  toolName: string;
  callCount: number;
  spikeStepCount: number;
  totalAttributedDelta: number;
}

export interface ConversationSpikeAnalysis {
  steps: StepSpikeEntry[];
  peakContextTokens: number;
  spikeCount: number;
  compactionCount: number;
  largestSpike: StepSpikeEntry | null;
  toolBlameBreakdown: ToolBlameEntry[];
}

export interface ConversationDetail {
  summary: ConversationSummary;
  analysis: ConversationSpikeAnalysis;
  subagentChildren: SubagentChildSummary[];
}

export interface ExtensionConfig {
  statusBarMode: StatusBarMode;
  pollIntervalMs: number;
  brainPaths: string[];
  contextWarningThreshold: number;
  contextCriticalThreshold: number;
  enableCompactNudge: boolean;
  prioritizeWorkspaceChat: boolean;
  spikeThresholdTokens: number;
  quotaResetSchedule: QuotaResetSchedule;
  quotaResetHour: number;
  quotaResetMinute: number;
  quotaResetWeekday: number;
  quotaCycleHours: number;
  dailySoftCapTokens: number;
  resetCycleSoftCapTokens: number;
  showCostEstimates: boolean;
  modelPricing: Record<string, Partial<ModelPricingRate>>;
}
