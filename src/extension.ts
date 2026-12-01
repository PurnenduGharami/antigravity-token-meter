import fs from 'node:fs';
import path from 'node:path';
import * as vscode from 'vscode';
import { aggregateSnapshot, buildConversationDetail } from './analytics/aggregator';
import { exportSnapshotAsCsv, exportSnapshotAsJson, type CsvDataset } from './analytics/exporter';
import { buildBrainRoots, TranscriptScanner, type ScanRawResult } from './scanner/transcriptScanner';
import type {
  ConversationDetail,
  ConversationStats,
  ExtensionConfig,
  ModelPricingRate,
  QuotaResetSchedule,
  StatusBarMode,
  UsageSnapshot,
  WorkspaceFolderInfo
} from './scanner/types';
import { DashboardPanelController, type QuotaConfigUpdate } from './ui/dashboardPanel';
import { SidebarViewProvider } from './ui/sidebarView';
import { StatusBarController } from './ui/statusBar';

let pollTimer: NodeJS.Timeout | null = null;
let saveCacheTimer: NodeJS.Timeout | null = null;
let activeScanner: TranscriptScanner | null = null;

function readConfig(): ExtensionConfig {
  const cfg = vscode.workspace.getConfiguration('antigravityTokenMeter');
  const rawMode = cfg.get<string>('statusBarMode', 'active');
  const statusBarMode: StatusBarMode =
    rawMode === 'today' ||
    rawMode === 'sinceReset' ||
    rawMode === 'last7Days' ||
    rawMode === 'both'
      ? rawMode
      : 'active';

  const rawInterval = Number(cfg.get<number>('pollIntervalMs', 3000));
  const pollIntervalMs =
    Number.isFinite(rawInterval) && rawInterval >= 1000 ? rawInterval : 3000;

  const rawBrainPaths = cfg.get<unknown>('brainPaths', []);
  const brainPaths = Array.isArray(rawBrainPaths)
    ? rawBrainPaths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    : [];

  const rawWarn = Number(cfg.get<number>('contextWarningThreshold', 100000));
  const contextWarningThreshold =
    Number.isFinite(rawWarn) && rawWarn >= 1000 ? rawWarn : 100000;

  const rawCrit = Number(cfg.get<number>('contextCriticalThreshold', 200000));
  const contextCriticalThreshold =
    Number.isFinite(rawCrit) && rawCrit >= 1000 ? rawCrit : 200000;

  const enableCompactNudge = Boolean(cfg.get<boolean>('enableCompactNudge', true));
  const prioritizeWorkspaceChat = Boolean(cfg.get<boolean>('prioritizeWorkspaceChat', true));

  const rawSpike = Number(cfg.get<number>('spikeThresholdTokens', 15000));
  const spikeThresholdTokens =
    Number.isFinite(rawSpike) && rawSpike >= 1000 ? rawSpike : 15000;

  const rawSchedule = cfg.get<string>('quotaResetSchedule', 'auto5h');
  const quotaResetSchedule: QuotaResetSchedule =
    rawSchedule === 'auto5h' ||
    rawSchedule === 'customCycle' ||
    rawSchedule === 'daily' ||
    rawSchedule === 'weekly' ||
    rawSchedule === 'manual' ||
    rawSchedule === 'rolling5h'
      ? rawSchedule
      : 'auto5h';

  const rawResetHour = Number(cfg.get<number>('quotaResetHour', 0));
  const quotaResetHour =
    Number.isFinite(rawResetHour) && rawResetHour >= 0 && rawResetHour <= 23
      ? Math.floor(rawResetHour)
      : 0;

  const rawResetMinute = Number(cfg.get<number>('quotaResetMinute', 0));
  const quotaResetMinute =
    Number.isFinite(rawResetMinute) && rawResetMinute >= 0 && rawResetMinute <= 59
      ? Math.floor(rawResetMinute)
      : 0;

  const rawResetWeekday = Number(cfg.get<number>('quotaResetWeekday', 1));
  const quotaResetWeekday =
    Number.isFinite(rawResetWeekday) && rawResetWeekday >= 0 && rawResetWeekday <= 6
      ? Math.floor(rawResetWeekday)
      : 1;

  const rawCycleHours = Number(cfg.get<number>('quotaCycleHours', 5));
  const quotaCycleHours =
    Number.isFinite(rawCycleHours) && rawCycleHours >= 1 && rawCycleHours <= 720
      ? Math.floor(rawCycleHours)
      : 5;

  const rawDailyCap = Number(cfg.get<number>('dailySoftCapTokens', 0));
  const dailySoftCapTokens =
    Number.isFinite(rawDailyCap) && rawDailyCap > 0 ? Math.floor(rawDailyCap) : 0;

  const rawResetCap = Number(cfg.get<number>('resetCycleSoftCapTokens', 0));
  const resetCycleSoftCapTokens =
    Number.isFinite(rawResetCap) && rawResetCap > 0 ? Math.floor(rawResetCap) : 0;

  const showCostEstimates = Boolean(cfg.get<boolean>('showCostEstimates', true));

  const rawPricing = cfg.get<unknown>('modelPricing', {});
  const modelPricing: Record<string, Partial<ModelPricingRate>> =
    rawPricing && typeof rawPricing === 'object' && !Array.isArray(rawPricing)
      ? (rawPricing as Record<string, Partial<ModelPricingRate>>)
      : {};

  return {
    statusBarMode,
    pollIntervalMs,
    brainPaths,
    contextWarningThreshold,
    contextCriticalThreshold,
    enableCompactNudge,
    prioritizeWorkspaceChat,
    spikeThresholdTokens,
    quotaResetSchedule,
    quotaResetHour,
    quotaResetMinute,
    quotaResetWeekday,
    quotaCycleHours,
    dailySoftCapTokens,
    resetCycleSoftCapTokens,
    showCostEstimates,
    modelPricing
  };
}

function getOpenWorkspaces(): WorkspaceFolderInfo[] {
  const folders = vscode.workspace.workspaceFolders ?? [];
  return folders.map((f) => ({
    name: f.name,
    path: f.uri.fsPath
  }));
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const cacheFilePath = path.join(context.globalStorageUri.fsPath, 'cache-v3.json');
  let currentConfig = readConfig();
  let privacyMode = context.globalState.get<boolean>('privacyMode', false);
  let manualResetAtMs = context.globalState.get<number | null>('manualResetAtMs', null);
  let quotaAnchorMs = context.globalState.get<number | null>('quotaAnchorMs', null);
  let latestRaw: ScanRawResult | null = null;
  let latestSnapshot: UsageSnapshot | null = null;
  let scanInFlight: Promise<UsageSnapshot> | null = null;

  const scanner = new TranscriptScanner(
    buildBrainRoots(currentConfig.brainPaths),
    cacheFilePath
  );
  activeScanner = scanner;

  const scheduleCacheSave = () => {
    if (!scanner.isDirty() || saveCacheTimer) return;
    saveCacheTimer = setTimeout(() => {
      saveCacheTimer = null;
      void scanner.saveDiskCache();
    }, 5000);
  };

  const inspectConversation = (conversationId: string): ConversationDetail | null => {
    const stats = scanner.getConversationById(conversationId);
    if (!stats) return null;
    const byId = new Map<string, ConversationStats>();
    for (const c of latestRaw?.conversations ?? []) {
      byId.set(c.id, c);
    }
    return buildConversationDetail(
      stats,
      getOpenWorkspaces(),
      currentConfig.spikeThresholdTokens,
      byId
    );
  };

  const statusBar = new StatusBarController((conversationId) => {
    void dashboardController.open(latestSnapshot, currentConfig, privacyMode, conversationId);
  });
  context.subscriptions.push(statusBar);

  const exportUsageData = async (
    preferredFormat?: 'json' | 'csv',
    preferredAnonymize?: boolean
  ): Promise<void> => {
    if (!latestSnapshot) {
      await runScan();
    }
    if (!latestSnapshot) return;

    let format = preferredFormat;
    let dataset: CsvDataset = 'conversations';

    if (!format) {
      const pick = await vscode.window.showQuickPick(
        [
          { label: 'JSON (Full Summary)', format: 'json' as const, dataset: 'conversations' as CsvDataset },
          { label: 'CSV — Conversations', format: 'csv' as const, dataset: 'conversations' as CsvDataset },
          { label: 'CSV — Daily 14-Day Series', format: 'csv' as const, dataset: 'daily' as CsvDataset },
          { label: 'CSV — Usage by Model', format: 'csv' as const, dataset: 'models' as CsvDataset }
        ],
        { placeHolder: 'Select export format' }
      );
      if (!pick) return;
      format = pick.format;
      dataset = pick.dataset;
    }

    let anonymize = preferredAnonymize;
    if (anonymize === undefined) {
      if (privacyMode) {
        anonymize = true;
      } else {
        const privacyPick = await vscode.window.showQuickPick(
          [
            { label: 'Anonymized (Recommended — masks chat titles & workspaces)', value: true },
            { label: 'Include Titles & Workspace Names (paths still omitted)', value: false }
          ],
          { placeHolder: 'Choose export privacy level' }
        );
        if (!privacyPick) return;
        anonymize = privacyPick.value;
      }
    }

    const content =
      format === 'json'
        ? exportSnapshotAsJson(latestSnapshot, { anonymize })
        : exportSnapshotAsCsv(latestSnapshot, dataset, { anonymize });

    const ext = format === 'json' ? 'json' : 'csv';
    const defaultDir =
      vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? context.globalStorageUri.fsPath;
    await fs.promises.mkdir(defaultDir, { recursive: true });
    const defaultUri = vscode.Uri.file(
      path.join(defaultDir, `antigravity-token-usage-${latestSnapshot.todayKey}.${ext}`)
    );

    const targetUri = await vscode.window.showSaveDialog({
      defaultUri,
      filters: format === 'json' ? { JSON: ['json'] } : { CSV: ['csv'] }
    });
    if (!targetUri) return;

    await fs.promises.writeFile(targetUri.fsPath, content, 'utf8');
    void vscode.window.showInformationMessage(
      `Exported ${format.toUpperCase()} (${anonymize ? 'anonymized' : 'full labels'}) to ${path.basename(targetUri.fsPath)}`
    );
  };

  const buildSnapshotFromRaw = (raw: ScanRawResult): UsageSnapshot =>
    aggregateSnapshot(raw.conversations, {
      openWorkspaces: getOpenWorkspaces(),
      prioritizeWorkspaceChat: currentConfig.prioritizeWorkspaceChat,
      spikeThresholdTokens: currentConfig.spikeThresholdTokens,
      scannedFiles: raw.scannedFiles,
      discoveredFiles: raw.discoveredFiles,
      scanDurationMs: raw.scanDurationMs,
      quotaResetSchedule: currentConfig.quotaResetSchedule,
      quotaResetHour: currentConfig.quotaResetHour,
      quotaResetMinute: currentConfig.quotaResetMinute,
      quotaResetWeekday: currentConfig.quotaResetWeekday,
      quotaCycleHours: currentConfig.quotaCycleHours,
      manualResetAtMs,
      quotaAnchorMs,
      modelPricing: currentConfig.modelPricing,
      searchedRoots: scanner.getRoots().map((r) => r.dir)
    });

  const applyUiUpdate = (snapshot: UsageSnapshot) => {
    statusBar.update(snapshot, currentConfig, privacyMode);
    dashboardController.pushUpdate(snapshot, currentConfig, privacyMode);
    sidebarProvider.pushUpdate(snapshot, currentConfig, privacyMode);
  };

  const recomputeFromLatestRaw = () => {
    if (!latestRaw) return;
    latestSnapshot = buildSnapshotFromRaw(latestRaw);
    applyUiUpdate(latestSnapshot);
  };

  const markQuotaResetNow = async () => {
    manualResetAtMs = Date.now();
    await context.globalState.update('manualResetAtMs', manualResetAtMs);
    if (currentConfig.quotaResetSchedule !== 'manual') {
      await vscode.workspace
        .getConfiguration('antigravityTokenMeter')
        .update('quotaResetSchedule', 'manual', vscode.ConfigurationTarget.Global);
      currentConfig = readConfig();
    }
    recomputeFromLatestRaw();
    void vscode.window.showInformationMessage(
      `Quota reset marker set to ${new Date(manualResetAtMs).toLocaleTimeString()}.`
    );
  };

  const applyQuotaConfig = async (payload: QuotaConfigUpdate): Promise<void> => {
    const cfg = vscode.workspace.getConfiguration('antigravityTokenMeter');

    if (typeof payload.nextResetInMinutes === 'number' && payload.nextResetInMinutes > 0) {
      quotaAnchorMs = Date.now() + payload.nextResetInMinutes * 60_000;
      await context.globalState.update('quotaAnchorMs', quotaAnchorMs);
    }

    if (typeof payload.manualResetAtMs === 'number' && Number.isFinite(payload.manualResetAtMs)) {
      manualResetAtMs = payload.manualResetAtMs;
      await context.globalState.update('manualResetAtMs', manualResetAtMs);
    }

    if (typeof payload.resetHour === 'number') {
      await cfg.update('quotaResetHour', payload.resetHour, vscode.ConfigurationTarget.Global);
    }
    if (typeof payload.resetMinute === 'number') {
      await cfg.update('quotaResetMinute', payload.resetMinute, vscode.ConfigurationTarget.Global);
    }
    if (typeof payload.resetWeekday === 'number') {
      await cfg.update('quotaResetWeekday', payload.resetWeekday, vscode.ConfigurationTarget.Global);
    }
    if (typeof payload.cycleHours === 'number') {
      await cfg.update('quotaCycleHours', payload.cycleHours, vscode.ConfigurationTarget.Global);
    }

    await cfg.update('quotaResetSchedule', payload.schedule, vscode.ConfigurationTarget.Global);
    currentConfig = readConfig();
    recomputeFromLatestRaw();
  };

  const parseDurationMinutes = (raw: string): number | null => {
    const text = raw.trim().toLowerCase();
    if (!text) return null;
    if (/^\d+$/.test(text)) {
      const mins = Number(text);
      return mins > 0 ? mins : null;
    }
    let totalMinutes = 0;
    let matched = false;
    const re = /(\d+(?:\.\d+)?)\s*(d|h|m)\b/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      matched = true;
      const val = Number(m[1]);
      if (!Number.isFinite(val) || val < 0) return null;
      if (m[2] === 'd') totalMinutes += val * 1440;
      else if (m[2] === 'h') totalMinutes += val * 60;
      else totalMinutes += val;
    }
    const rounded = Math.round(totalMinutes);
    return matched && rounded > 0 ? rounded : null;
  };

  const configureQuotaResetInteractive = async (): Promise<void> => {
    const choice = await vscode.window.showQuickPick(
      [
        {
          label: 'Auto 5h Session (Recommended)',
          description: 'Detects active 5-hour session blocks from transcript timestamps',
          action: 'auto5h' as const
        },
        {
          label: 'Sync Countdown ("Next reset in Xh Ym")...',
          description: 'Match your Antigravity UI reset countdown across 5h, 24h, or 7d cycles',
          action: 'customCycle' as const
        },
        {
          label: 'Mark Reset Now (Manual)',
          description: 'Starts a fresh manual quota counter right now',
          action: 'manual' as const
        },
        {
          label: 'Daily Reset Time...',
          description: 'Set a fixed daily reset time (HH:MM local)',
          action: 'daily' as const
        },
        {
          label: 'Weekly Reset Day & Time...',
          description: 'Set a weekly reset day and time',
          action: 'weekly' as const
        }
      ],
      { placeHolder: 'Choose how your quota reset window is tracked' }
    );
    if (!choice) return;

    if (choice.action === 'auto5h') {
      await applyQuotaConfig({ schedule: 'auto5h' });
      return;
    }

    if (choice.action === 'manual') {
      await markQuotaResetNow();
      return;
    }

    if (choice.action === 'customCycle') {
      const cyclePick = await vscode.window.showQuickPick(
        [
          { label: '5 hours (Antigravity 5h block)', hours: 5 },
          { label: '24 hours (Daily cycle)', hours: 24 },
          { label: '7 days (168h weekly cycle)', hours: 168 }
        ],
        { placeHolder: 'Select quota cycle length' }
      );
      if (!cyclePick) return;
      const input = await vscode.window.showInputBox({
        prompt: 'Time remaining until next reset (e.g. "2h 30m", "45m", "3d 2h")',
        placeHolder: '2h 30m',
        validateInput: (val) =>
          parseDurationMinutes(val) === null
            ? 'Enter a duration like "2h 30m", "45m", or "3d 2h"'
            : undefined
      });
      if (!input) return;
      const mins = parseDurationMinutes(input);
      if (!mins) return;
      await applyQuotaConfig({
        schedule: 'customCycle',
        cycleHours: cyclePick.hours,
        nextResetInMinutes: mins
      });
      void vscode.window.showInformationMessage(
        `Synced ${cyclePick.hours}h quota cycle (next reset in ${input.trim()}).`
      );
      return;
    }

    if (choice.action === 'daily') {
      const defaultTime = `${String(currentConfig.quotaResetHour).padStart(2, '0')}:${String(currentConfig.quotaResetMinute).padStart(2, '0')}`;
      const timeStr = await vscode.window.showInputBox({
        prompt: 'Enter local daily reset time (24h HH:MM)',
        value: defaultTime,
        validateInput: (v) => (/^\d{1,2}:\d{2}$/.test(v.trim()) ? undefined : 'Use HH:MM (e.g. 05:30)')
      });
      if (!timeStr) return;
      const [hStr, mStr] = timeStr.trim().split(':');
      const h = Math.min(23, Math.max(0, Number(hStr)));
      const m = Math.min(59, Math.max(0, Number(mStr)));
      await applyQuotaConfig({ schedule: 'daily', resetHour: h, resetMinute: m });
      return;
    }

    if (choice.action === 'weekly') {
      const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const dayPick = await vscode.window.showQuickPick(
        days.map((label, idx) => ({ label, idx })),
        { placeHolder: 'Select weekly reset day' }
      );
      if (!dayPick) return;
      const defaultTime = `${String(currentConfig.quotaResetHour).padStart(2, '0')}:${String(currentConfig.quotaResetMinute).padStart(2, '0')}`;
      const timeStr = await vscode.window.showInputBox({
        prompt: `Enter local reset time for ${dayPick.label} (24h HH:MM)`,
        value: defaultTime,
        validateInput: (v) => (/^\d{1,2}:\d{2}$/.test(v.trim()) ? undefined : 'Use HH:MM (e.g. 09:00)')
      });
      if (!timeStr) return;
      const [hStr, mStr] = timeStr.trim().split(':');
      const h = Math.min(23, Math.max(0, Number(hStr)));
      const m = Math.min(59, Math.max(0, Number(mStr)));
      await applyQuotaConfig({
        schedule: 'weekly',
        resetWeekday: dayPick.idx,
        resetHour: h,
        resetMinute: m
      });
    }
  };

  const openExtensionSettings = async () => {
    await vscode.commands.executeCommand(
      'workbench.action.openSettings',
      'antigravityTokenMeter'
    );
  };

  const openPricingSettings = async () => {
    await vscode.commands.executeCommand(
      'workbench.action.openSettings',
      'antigravityTokenMeter.modelPricing'
    );
  };

  const runScan = async (): Promise<UsageSnapshot> => {
    if (scanInFlight) return scanInFlight;
    scanInFlight = (async () => {
      try {
        latestRaw = await scanner.scanRaw();
        latestSnapshot = buildSnapshotFromRaw(latestRaw);
        applyUiUpdate(latestSnapshot);
        scheduleCacheSave();
        return latestSnapshot;
      } finally {
        scanInFlight = null;
      }
    })();
    return scanInFlight;
  };

  const dashboardController = new DashboardPanelController({
    onReady: async () => {
      if (latestSnapshot) {
        applyUiUpdate(latestSnapshot);
      }
      await runScan();
    },
    onRefresh: async () => {
      await runScan();
    },
    onSetMode: async (mode) => {
      await vscode.workspace
        .getConfiguration('antigravityTokenMeter')
        .update('statusBarMode', mode, vscode.ConfigurationTarget.Global);
    },
    onSetPrivacyMode: (enabled) => {
      privacyMode = enabled;
      void context.globalState.update('privacyMode', enabled);
      if (latestSnapshot) {
        applyUiUpdate(latestSnapshot);
      }
    },
    onInspectConversation: inspectConversation,
    onExportData: async (format, anonymize) => {
      await exportUsageData(format, anonymize);
    },
    onMarkQuotaReset: markQuotaResetNow,
    onSetQuotaSchedule: async (schedule) => {
      await vscode.workspace
        .getConfiguration('antigravityTokenMeter')
        .update('quotaResetSchedule', schedule, vscode.ConfigurationTarget.Global);
    },
    onUpdateQuotaConfig: applyQuotaConfig,
    onOpenSettings: openExtensionSettings,
    onOpenPricingSettings: openPricingSettings
  });
  context.subscriptions.push(dashboardController);

  const sidebarProvider = new SidebarViewProvider({
    onReady: async () => {
      if (latestSnapshot) {
        sidebarProvider.pushUpdate(latestSnapshot, currentConfig, privacyMode);
      } else {
        await runScan();
      }
    },
    onRefresh: async () => {
      await runScan();
    },
    onOpenDashboard: async () => {
      await dashboardController.open(latestSnapshot, currentConfig, privacyMode);
    },
    onMarkQuotaReset: configureQuotaResetInteractive,
    onOpenSettings: openExtensionSettings
  });
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(SidebarViewProvider.viewType, sidebarProvider)
  );

  const resetPollTimer = () => {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    pollTimer = setInterval(() => {
      if (
        vscode.window.state.focused ||
        dashboardController.isOpen() ||
        sidebarProvider.isVisible()
      ) {
        void runScan();
      }
    }, currentConfig.pollIntervalMs);
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('antigravityTokenMeter.openDashboard', async () => {
      await dashboardController.open(latestSnapshot, currentConfig, privacyMode);
    }),
    vscode.commands.registerCommand('antigravityTokenMeter.refresh', async () => {
      await runScan();
    }),
    vscode.commands.registerCommand('antigravityTokenMeter.cycleStatusBarMode', async () => {
      const order: StatusBarMode[] = ['active', 'today', 'sinceReset', 'last7Days', 'both'];
      const next = order[(order.indexOf(currentConfig.statusBarMode) + 1) % order.length];
      await vscode.workspace
        .getConfiguration('antigravityTokenMeter')
        .update('statusBarMode', next, vscode.ConfigurationTarget.Global);
    }),
    vscode.commands.registerCommand('antigravityTokenMeter.exportData', async () => {
      await exportUsageData();
    }),
    vscode.commands.registerCommand('antigravityTokenMeter.togglePrivacyMode', () => {
      privacyMode = !privacyMode;
      void context.globalState.update('privacyMode', privacyMode);
      dashboardController.pushPrivacyState(privacyMode);
      if (latestSnapshot) {
        applyUiUpdate(latestSnapshot);
      }
      void vscode.window.showInformationMessage(
        `Antigravity Token Meter Privacy Mode: ${privacyMode ? 'ON' : 'OFF'}`
      );
    }),
    vscode.commands.registerCommand('antigravityTokenMeter.markQuotaReset', markQuotaResetNow),
    vscode.commands.registerCommand(
      'antigravityTokenMeter.configureQuotaReset',
      configureQuotaResetInteractive
    ),
    vscode.commands.registerCommand('antigravityTokenMeter.openSettings', openExtensionSettings),
    vscode.window.onDidChangeWindowState((state) => {
      if (state.focused) {
        void runScan();
      }
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      recomputeFromLatestRaw();
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration('antigravityTokenMeter')) return;
      currentConfig = readConfig();
      if (e.affectsConfiguration('antigravityTokenMeter.brainPaths')) {
        scanner.setRoots(buildBrainRoots(currentConfig.brainPaths));
        void runScan();
      } else {
        recomputeFromLatestRaw();
      }
      resetPollTimer();
    }),
    {
      dispose: () => {
        if (pollTimer) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
        if (saveCacheTimer) {
          clearTimeout(saveCacheTimer);
          saveCacheTimer = null;
        }
        if (scanner.isDirty()) {
          void scanner.saveDiskCache();
        }
      }
    }
  );

  await scanner.loadDiskCache();
  resetPollTimer();
  void runScan();
}

export function deactivate(): void {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (saveCacheTimer) {
    clearTimeout(saveCacheTimer);
    saveCacheTimer = null;
  }
  if (activeScanner?.isDirty()) {
    void activeScanner.saveDiskCache();
  }
}
