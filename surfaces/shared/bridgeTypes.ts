import type {
  ConversationDetail,
  QuotaResetSchedule,
  StatusBarMode,
  UsageSnapshot
} from '../../src/scanner/types';

export interface QuotaConfigUpdate {
  schedule: QuotaResetSchedule;
  resetHour?: number;
  resetMinute?: number;
  resetWeekday?: number;
  cycleHours?: number;
  nextResetInMinutes?: number;
  manualResetAtMs?: number;
}

export interface DashboardStateMessage {
  type: 'snapshot';
  snapshot: UsageSnapshot;
  mode: StatusBarMode;
  privacyMode: boolean;
  showCostEstimates: boolean;
  thresholds: {
    warning: number;
    critical: number;
    spike: number;
  };
  caps: {
    daily: number;
    reset: number;
  };
  quotaConfig: {
    schedule: QuotaResetSchedule;
    resetHour: number;
    resetMinute: number;
    resetWeekday: number;
    cycleHours: number;
  };
}

export type DashboardHostMessage =
  | DashboardStateMessage
  | { type: 'conversationDetail'; detail: ConversationDetail | null; open: boolean }
  | { type: 'privacyState'; enabled: boolean }
  | { type: 'hostNotice'; message: string };

export type DashboardClientMessage =
  | { type: 'ready' }
  | { type: 'refresh' }
  | { type: 'setMode'; mode: StatusBarMode }
  | { type: 'setPrivacyMode'; enabled: boolean }
  | { type: 'inspectConversation'; conversationId: string }
  | { type: 'closeInspector' }
  | { type: 'exportData'; format: 'json' | 'csv'; anonymize?: boolean }
  | { type: 'markQuotaReset' }
  | { type: 'setQuotaSchedule'; schedule: QuotaResetSchedule }
  | ({ type: 'updateQuotaConfig' } & QuotaConfigUpdate)
  | { type: 'openSettings' }
  | { type: 'openPricingSettings' };

export interface MeterBridge {
  postMessage: (msg: DashboardClientMessage) => void;
  onMessage?: (cb: (msg: DashboardHostMessage) => void) => void;
}
