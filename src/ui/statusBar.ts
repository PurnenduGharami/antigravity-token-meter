import * as vscode from 'vscode';
import { formatTokens } from '../scanner/transcriptScanner';
import type { ContextHealthLevel, ExtensionConfig, UsageSnapshot } from '../scanner/types';
import {
  buildStatusBarText,
  buildTooltipMarkdown,
  CompactNudgeTracker,
  evaluateContextHealth,
  evaluateSoftCapHealth
} from './statusBarLogic';

export class StatusBarController implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;
  private readonly nudgeTracker = new CompactNudgeTracker();

  constructor(private readonly onInspectConversation: (conversationId: string) => void) {
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.item.command = 'antigravityTokenMeter.openDashboard';
    this.item.text = '$(pulse) Tokens: ...';
    this.item.tooltip = 'Antigravity Token Meter (scanning local logs...)';
    this.item.show();
  }

  public update(snapshot: UsageSnapshot | null, config: ExtensionConfig, privacyMode: boolean): void {
    const activeCtx = snapshot?.active?.lastContextTokens ?? 0;
    const ctxHealth = snapshot?.active
      ? evaluateContextHealth(
          activeCtx,
          config.contextWarningThreshold,
          config.contextCriticalThreshold
        )
      : 'normal';

    let displayHealth: ContextHealthLevel = ctxHealth;
    if (config.statusBarMode === 'today') {
      const todayNew = (snapshot?.today.inputTokens ?? 0) + (snapshot?.today.outputTokens ?? 0);
      displayHealth = evaluateSoftCapHealth(todayNew, config.dailySoftCapTokens);
    } else if (config.statusBarMode === 'sinceReset') {
      const resetBucket = snapshot?.periods?.sinceReset?.bucket;
      const resetNew = (resetBucket?.inputTokens ?? 0) + (resetBucket?.outputTokens ?? 0);
      displayHealth = evaluateSoftCapHealth(resetNew, config.resetCycleSoftCapTokens);
    } else if (config.statusBarMode === 'last7Days') {
      displayHealth = 'normal';
    }

    this.item.text = buildStatusBarText(snapshot, config.statusBarMode, displayHealth);

    if (displayHealth === 'critical') {
      this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
    } else if (displayHealth === 'warning') {
      this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
    } else {
      this.item.backgroundColor = undefined;
    }

    const md = new vscode.MarkdownString(undefined, true);
    md.isTrusted = false;
    md.appendMarkdown(
      buildTooltipMarkdown(snapshot, config.statusBarMode, {
        warningThreshold: config.contextWarningThreshold,
        criticalThreshold: config.contextCriticalThreshold,
        privacyMode,
        dailySoftCapTokens: config.dailySoftCapTokens,
        resetCycleSoftCapTokens: config.resetCycleSoftCapTokens,
        showCostEstimates: config.showCostEstimates
      })
    );
    this.item.tooltip = md;

    const nudge = this.nudgeTracker.evaluate(
      snapshot,
      config.contextWarningThreshold,
      config.contextCriticalThreshold,
      config.enableCompactNudge
    );

    if (nudge) {
      const label = privacyMode ? 'Active chat' : `"${nudge.title}"`;
      const severityText =
        nudge.level === 'critical' ? 'critical context size' : 'high context size';
      const msg = `${label} reached ${formatTokens(nudge.contextTokens)} tokens (${severityText}). Consider running /compact or starting a fresh chat.`;

      void vscode.window
        .showWarningMessage(msg, 'Inspect Spikes', 'Dismiss', 'Disable Nudges')
        .then(async (choice) => {
          if (choice === 'Inspect Spikes') {
            this.onInspectConversation(nudge.conversationId);
          } else if (choice === 'Disable Nudges') {
            await vscode.workspace
              .getConfiguration('antigravityTokenMeter')
              .update('enableCompactNudge', false, vscode.ConfigurationTarget.Global);
          }
        });
    }
  }

  public dispose(): void {
    this.item.dispose();
  }
}
