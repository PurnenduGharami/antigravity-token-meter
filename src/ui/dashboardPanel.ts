import crypto from 'node:crypto';
import * as vscode from 'vscode';
import type {
  ConversationDetail,
  ExtensionConfig,
  QuotaResetSchedule,
  StatusBarMode,
  UsageSnapshot
} from '../scanner/types';
import { getDashboardHtml } from './webviewHtml';

export interface QuotaConfigUpdate {
  schedule: QuotaResetSchedule;
  resetHour?: number;
  resetMinute?: number;
  resetWeekday?: number;
  cycleHours?: number;
  nextResetInMinutes?: number;
  manualResetAtMs?: number;
}

export interface DashboardCallbacks {
  onReady: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onSetMode: (mode: StatusBarMode) => Promise<void>;
  onSetPrivacyMode: (enabled: boolean) => void;
  onInspectConversation: (conversationId: string) => ConversationDetail | null;
  onExportData: (format: 'json' | 'csv', anonymize: boolean) => Promise<void>;
  onMarkQuotaReset: () => Promise<void>;
  onSetQuotaSchedule: (schedule: QuotaResetSchedule) => Promise<void>;
  onUpdateQuotaConfig: (cfg: QuotaConfigUpdate) => Promise<void>;
  onOpenSettings: () => Promise<void>;
  onOpenPricingSettings: () => Promise<void>;
}

const VALID_SCHEDULES = new Set<string>([
  'auto5h',
  'customCycle',
  'daily',
  'weekly',
  'manual',
  'rolling5h'
]);

function sanitizeIntInRange(val: unknown, min: number, max: number): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  return Math.max(min, Math.min(max, Math.floor(val)));
}

export class DashboardPanelController implements vscode.Disposable {
  private panel: vscode.WebviewPanel | null = null;
  private inspectedConversationId: string | null = null;

  constructor(private readonly callbacks: DashboardCallbacks) {}

  public isOpen(): boolean {
    return this.panel !== null;
  }

  public async open(
    snapshot: UsageSnapshot | null,
    config: ExtensionConfig,
    privacyMode: boolean,
    inspectId?: string
  ): Promise<void> {
    const hasExplicitInspect = typeof inspectId === 'string' && inspectId.length > 0;
    if (hasExplicitInspect) {
      this.inspectedConversationId = inspectId;
    }

    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.One);
      if (snapshot) {
        this.pushUpdate(snapshot, config, privacyMode);
      } else {
        await this.callbacks.onRefresh();
      }
      if (hasExplicitInspect && this.inspectedConversationId) {
        const detail = this.callbacks.onInspectConversation(this.inspectedConversationId);
        if (detail) {
          void this.panel.webview.postMessage({
            type: 'conversationDetail',
            detail,
            open: true
          });
        }
      }
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      'antigravityTokenMeterDashboard',
      'Antigravity Token Meter',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true
      }
    );

    this.panel = panel;
    const nonce = crypto.randomBytes(16).toString('hex');
    panel.webview.html = getDashboardHtml(nonce);

    panel.webview.onDidReceiveMessage(async (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const msg = raw as Record<string, unknown>;
      if (msg.type === 'ready') {
        await this.callbacks.onReady();
        if (this.inspectedConversationId) {
          const detail = this.callbacks.onInspectConversation(this.inspectedConversationId);
          if (detail && this.panel) {
            void this.panel.webview.postMessage({
              type: 'conversationDetail',
              detail,
              open: true
            });
          }
        }
      } else if (msg.type === 'refresh') {
        await this.callbacks.onRefresh();
      } else if (
        msg.type === 'setMode' &&
        (msg.mode === 'active' ||
          msg.mode === 'today' ||
          msg.mode === 'sinceReset' ||
          msg.mode === 'last7Days' ||
          msg.mode === 'both')
      ) {
        await this.callbacks.onSetMode(msg.mode);
      } else if (msg.type === 'setPrivacyMode' && typeof msg.enabled === 'boolean') {
        this.callbacks.onSetPrivacyMode(msg.enabled);
      } else if (
        msg.type === 'inspectConversation' &&
        typeof msg.conversationId === 'string'
      ) {
        this.inspectedConversationId = msg.conversationId;
        const detail = this.callbacks.onInspectConversation(msg.conversationId);
        if (this.panel) {
          void this.panel.webview.postMessage({
            type: 'conversationDetail',
            detail,
            open: true
          });
        }
      } else if (msg.type === 'closeInspector') {
        this.inspectedConversationId = null;
      } else if (
        msg.type === 'exportData' &&
        (msg.format === 'json' || msg.format === 'csv')
      ) {
        const anonymize = typeof msg.anonymize === 'boolean' ? msg.anonymize : false;
        await this.callbacks.onExportData(msg.format, anonymize);
      } else if (msg.type === 'markQuotaReset') {
        await this.callbacks.onMarkQuotaReset();
      } else if (
        msg.type === 'setQuotaSchedule' &&
        typeof msg.schedule === 'string' &&
        VALID_SCHEDULES.has(msg.schedule)
      ) {
        await this.callbacks.onSetQuotaSchedule(msg.schedule as QuotaResetSchedule);
      } else if (
        msg.type === 'updateQuotaConfig' &&
        typeof msg.schedule === 'string' &&
        VALID_SCHEDULES.has(msg.schedule)
      ) {
        const update: QuotaConfigUpdate = {
          schedule: msg.schedule as QuotaResetSchedule,
          resetHour: sanitizeIntInRange(msg.resetHour, 0, 23),
          resetMinute: sanitizeIntInRange(msg.resetMinute, 0, 59),
          resetWeekday: sanitizeIntInRange(msg.resetWeekday, 0, 6),
          cycleHours: sanitizeIntInRange(msg.cycleHours, 1, 720),
          nextResetInMinutes: sanitizeIntInRange(msg.nextResetInMinutes, 1, 720 * 60),
          manualResetAtMs:
            typeof msg.manualResetAtMs === 'number' && Number.isFinite(msg.manualResetAtMs)
              ? msg.manualResetAtMs
              : undefined
        };
        await this.callbacks.onUpdateQuotaConfig(update);
      } else if (msg.type === 'openSettings') {
        await this.callbacks.onOpenSettings();
      } else if (msg.type === 'openPricingSettings') {
        await this.callbacks.onOpenPricingSettings();
      }
    });

    panel.onDidDispose(() => {
      if (this.panel === panel) {
        this.panel = null;
        this.inspectedConversationId = null;
      }
    });
  }

  public pushUpdate(
    snapshot: UsageSnapshot,
    config: ExtensionConfig,
    privacyMode: boolean
  ): void {
    if (!this.panel) return;
    void this.panel.webview.postMessage({
      type: 'snapshot',
      snapshot,
      mode: config.statusBarMode,
      privacyMode,
      showCostEstimates: config.showCostEstimates,
      thresholds: {
        warning: config.contextWarningThreshold,
        critical: config.contextCriticalThreshold,
        spike: config.spikeThresholdTokens
      },
      caps: {
        daily: config.dailySoftCapTokens,
        reset: config.resetCycleSoftCapTokens
      },
      quotaConfig: {
        schedule: config.quotaResetSchedule,
        resetHour: config.quotaResetHour,
        resetMinute: config.quotaResetMinute,
        resetWeekday: config.quotaResetWeekday,
        cycleHours: config.quotaCycleHours
      }
    });

    if (this.inspectedConversationId) {
      const detail = this.callbacks.onInspectConversation(this.inspectedConversationId);
      if (detail) {
        void this.panel.webview.postMessage({
          type: 'conversationDetail',
          detail,
          open: false
        });
      }
    }
  }

  public pushPrivacyState(enabled: boolean): void {
    if (!this.panel) return;
    void this.panel.webview.postMessage({ type: 'privacyState', enabled });
  }

  public dispose(): void {
    if (this.panel) {
      this.panel.dispose();
      this.panel = null;
    }
  }
}
