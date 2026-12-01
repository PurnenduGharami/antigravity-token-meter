import crypto from 'node:crypto';
import type * as vscode from 'vscode';
import type { ExtensionConfig, UsageSnapshot } from '../scanner/types';

export interface SidebarCallbacks {
  onReady: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onOpenDashboard: () => Promise<void>;
  onMarkQuotaReset: () => Promise<void>;
  onOpenSettings: () => Promise<void>;
}

export function getSidebarHtml(nonce: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Live Meter</title>
<style>
  :root {
    --fg: var(--vscode-foreground, #e5e7eb);
    --muted: var(--vscode-descriptionForeground, #9ca3af);
    --surface: var(--vscode-editorWidget-background, rgba(128,128,128,0.08));
    --border: var(--vscode-panel-border, rgba(128,128,128,0.25));
    --btn-bg: var(--vscode-button-background, #2563eb);
    --btn-fg: var(--vscode-button-foreground, #ffffff);
    --btn-sec-bg: var(--vscode-button-secondaryBackground, #2a2d37);
    --btn-sec-fg: var(--vscode-button-secondaryForeground, #e5e7eb);
    --accent-in: var(--vscode-charts-blue, #38bdf8);
    --accent-cache: var(--vscode-charts-green, #22c55e);
    --accent-warn: var(--vscode-charts-orange, #f59e0b);
    --accent-crit: var(--vscode-charts-red, #ef4444);
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 10px 12px 18px;
    color: var(--fg);
    font-family: var(--vscode-font-family, sans-serif);
    font-size: 12px;
    line-height: 1.4;
  }
  .section {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 10px;
    margin-bottom: 10px;
  }
  .label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-size: 10.5px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
    margin-bottom: 4px;
  }
  .big-val {
    font-size: 20px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .sub {
    color: var(--muted);
    font-size: 11px;
    word-break: break-word;
  }
  .bar-track {
    height: 5px;
    border-radius: 999px;
    background: rgba(128, 128, 128, 0.22);
    overflow: hidden;
    margin: 6px 0;
  }
  .bar-fill {
    height: 100%;
    border-radius: 999px;
    background: var(--accent-in);
  }
  .bar-fill.warn { background: var(--accent-warn); }
  .bar-fill.crit { background: var(--accent-crit); }
  .grid-2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin-bottom: 10px;
  }
  .tile {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 8px;
  }
  .tile-val {
    font-size: 15px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .badge {
    padding: 1px 6px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 600;
    border: 1px solid var(--border);
  }
  .badge-ok { color: var(--accent-cache); border-color: rgba(34,197,94,0.4); }
  .badge-warn { color: var(--accent-warn); border-color: rgba(245,158,11,0.45); }
  .badge-crit { color: var(--accent-crit); border-color: rgba(239,68,68,0.45); }
  .actions {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .row-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  button {
    border: 1px solid var(--border);
    background: var(--btn-sec-bg);
    color: var(--btn-sec-fg);
    padding: 6px 8px;
    border-radius: 5px;
    cursor: pointer;
    font-family: inherit;
    font-size: 11.5px;
    font-weight: 500;
  }
  button.primary {
    background: var(--btn-bg);
    color: var(--btn-fg);
    border-color: transparent;
  }
  button:hover { opacity: 0.9; }
  .empty-card { display: none; }
  .empty-card.visible { display: block; }
</style>
</head>
<body>
  <div class="section empty-card" id="empty-card">
    <div class="label-row"><span>No Local Transcripts Found</span></div>
    <div class="sub" id="empty-paths">Waiting for scan...</div>
    <div style="margin-top: 8px;" class="actions">
      <button class="primary" id="btn-open-settings">Configure Brain Paths</button>
    </div>
  </div>

  <div class="section">
    <div class="label-row">
      <span>Active Context</span>
      <span class="badge badge-ok" id="sb-health">Healthy</span>
    </div>
    <div class="big-val" id="sb-ctx">—</div>
    <div class="bar-track"><div class="bar-fill" id="sb-ctx-bar" style="width: 0%"></div></div>
    <div class="sub" id="sb-ctx-sub">Scanning local transcripts...</div>
  </div>

  <div class="grid-2">
    <div class="tile">
      <div class="label-row"><span>Since Reset</span></div>
      <div class="tile-val" id="sb-reset">—</div>
      <div class="bar-track" id="sb-reset-track" style="display:none;"><div class="bar-fill" id="sb-reset-bar" style="width:0%"></div></div>
      <div class="sub" id="sb-reset-sub">—</div>
    </div>
    <div class="tile">
      <div class="label-row"><span>Last 5h</span></div>
      <div class="tile-val" id="sb-5h">—</div>
      <div class="sub" id="sb-5h-sub">—</div>
    </div>
    <div class="tile">
      <div class="label-row"><span>Today</span></div>
      <div class="tile-val" id="sb-today">—</div>
      <div class="bar-track" id="sb-today-track" style="display:none;"><div class="bar-fill" id="sb-today-bar" style="width:0%"></div></div>
      <div class="sub" id="sb-today-sub">—</div>
    </div>
    <div class="tile">
      <div class="label-row"><span>Last 7 Days</span></div>
      <div class="tile-val" id="sb-7d">—</div>
      <div class="sub" id="sb-7d-sub">—</div>
    </div>
  </div>

  <div class="section">
    <div class="label-row">
      <span>Pace &amp; Efficiency</span>
      <span class="sub" id="sb-streak">0d streak</span>
    </div>
    <div class="sub" id="sb-burn">Burn rate: 0 tok/min</div>
    <div class="sub" id="sb-cost">Est. Cache Saved: $0.00</div>
  </div>

  <div class="actions">
    <button class="primary" id="btn-open-dashboard">Open Full Dashboard</button>
    <div class="row-actions">
      <button id="btn-mark-reset">Reset Window...</button>
      <button id="btn-refresh">Refresh</button>
    </div>
  </div>

<script nonce="${nonce}">
(function () {
  const vscode = acquireVsCodeApi();

  function fmt(n) {
    const num = Number(n) || 0;
    const abs = Math.abs(num);
    if (abs >= 1e9) return (num / 1e9).toFixed(2).replace(/\\.?0+$/, '') + 'B';
    if (abs >= 1e6) return (num / 1e6).toFixed(2).replace(/\\.?0+$/, '') + 'M';
    if (abs >= 1e3) return (num / 1e3).toFixed(1).replace(/\\.0$/, '') + 'k';
    return String(Math.round(num));
  }

  function fmtCountdown(ms) {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '';
    const totalMin = Math.max(1, Math.round(ms / 60000));
    const d = Math.floor(totalMin / 1440);
    const h = Math.floor((totalMin % 1440) / 60);
    const m = totalMin % 60;
    if (d > 0) return 'in ' + d + 'd ' + h + 'h';
    if (h > 0) return 'in ' + h + 'h ' + m + 'm';
    return 'in ' + m + 'm';
  }

  function fmtUsd(v) {
    const val = Number(v) || 0;
    if (val <= 0) return '$0.00';
    if (val < 0.01) return '<$0.01';
    if (val < 100) return '$' + val.toFixed(2);
    return '$' + Math.round(val).toLocaleString();
  }

  function applyCapBar(trackId, fillId, used, cap) {
    const track = document.getElementById(trackId);
    const fill = document.getElementById(fillId);
    if (!cap || cap <= 0) {
      track.style.display = 'none';
      return '';
    }
    track.style.display = 'block';
    const pct = Math.min(100, Math.round((used / cap) * 100));
    fill.style.width = pct + '%';
    fill.className = 'bar-fill' + (pct >= 95 ? ' crit' : pct >= 75 ? ' warn' : '');
    return ' · ' + pct + '% of ' + fmt(cap);
  }

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || msg.type !== 'snapshot' || !msg.snapshot) return;
    const s = msg.snapshot;
    const t = msg.thresholds || { warning: 100000, critical: 200000 };
    const caps = msg.caps || { daily: 0, reset: 0 };
    const privacy = Boolean(msg.privacyMode);

    const emptyCard = document.getElementById('empty-card');
    if (s.totalConversations === 0) {
      emptyCard.classList.add('visible');
      document.getElementById('empty-paths').textContent =
        'Checked: ' + (s.searchedRoots || []).join(' ; ');
    } else {
      emptyCard.classList.remove('visible');
    }

    const healthEl = document.getElementById('sb-health');
    const barEl = document.getElementById('sb-ctx-bar');
    if (s.active) {
      const ctx = s.active.lastContextTokens;
      const pct = Math.min(100, Math.round((ctx / Math.max(1, t.critical)) * 100));
      document.getElementById('sb-ctx').textContent = fmt(ctx);
      barEl.style.width = pct + '%';
      if (ctx >= t.critical) {
        healthEl.className = 'badge badge-crit';
        healthEl.textContent = 'Critical';
        barEl.className = 'bar-fill crit';
      } else if (ctx >= t.warning) {
        healthEl.className = 'badge badge-warn';
        healthEl.textContent = 'High';
        barEl.className = 'bar-fill warn';
      } else {
        healthEl.className = 'badge badge-ok';
        healthEl.textContent = 'Healthy';
        barEl.className = 'bar-fill';
      }
      const title = privacy ? 'Active Chat (Masked)' : s.active.title;
      document.getElementById('sb-ctx-sub').textContent =
        title + ' · ' + s.active.lastModel;
    } else {
      document.getElementById('sb-ctx').textContent = '0';
      document.getElementById('sb-ctx-sub').textContent = 'No active conversation';
      healthEl.className = 'badge badge-ok';
      healthEl.textContent = 'Healthy';
      barEl.style.width = '0%';
      barEl.className = 'bar-fill';
    }

    const p = s.periods || {};
    const resetB = p.sinceReset ? p.sinceReset.bucket : s.today;
    const resetNew = resetB.inputTokens + resetB.outputTokens;
    const resetCapText = applyCapBar('sb-reset-track', 'sb-reset-bar', resetNew, caps.reset);
    const countdown =
      s.quotaWindow && s.quotaWindow.nextResetAtMs
        ? fmtCountdown(s.quotaWindow.nextResetAtMs - Date.now())
        : '';
    document.getElementById('sb-reset').textContent = fmt(resetNew) + ' new';
    document.getElementById('sb-reset-sub').textContent =
      resetB.steps + ' steps' + (countdown ? ' · ' + countdown : '') + resetCapText;

    const b5 = p.last5h ? p.last5h.bucket : { inputTokens: 0, outputTokens: 0, steps: 0 };
    document.getElementById('sb-5h').textContent = fmt(b5.inputTokens + b5.outputTokens) + ' new';
    document.getElementById('sb-5h-sub').textContent = b5.steps + ' steps';

    const todayNew = s.today.inputTokens + s.today.outputTokens;
    const todayCapText = applyCapBar('sb-today-track', 'sb-today-bar', todayNew, caps.daily);
    document.getElementById('sb-today').textContent = fmt(todayNew) + ' new';
    document.getElementById('sb-today-sub').textContent =
      s.today.steps + ' steps' + todayCapText;

    const b7 = p.last7d ? p.last7d.bucket : s.last7Days;
    document.getElementById('sb-7d').textContent = fmt(b7.inputTokens + b7.outputTokens) + ' new';
    document.getElementById('sb-7d-sub').textContent = b7.steps + ' steps';

    const br = s.burnRate || { newTokensPerMin15m: 0, stepsLast15m: 0 };
    document.getElementById('sb-burn').textContent =
      '15m pace: ' + fmt(br.newTokensPerMin15m) + ' new tok/min (' + br.stepsLast15m + ' steps)';
    document.getElementById('sb-streak').textContent =
      (s.heatmap ? s.heatmap.currentStreakDays : 0) + 'd streak';

    const costEl = document.getElementById('sb-cost');
    if (msg.showCostEstimates && p.allTime && p.allTime.cost) {
      costEl.style.display = 'block';
      costEl.textContent =
        'All-time est: ' + fmtUsd(p.allTime.cost.estimatedCostUsd) +
        ' · Saved ' + fmtUsd(p.allTime.cost.cacheSavingsUsd);
    } else {
      costEl.style.display = 'none';
    }
  });

  document.getElementById('btn-open-dashboard').addEventListener('click', () => {
    vscode.postMessage({ type: 'openDashboard' });
  });
  document.getElementById('btn-mark-reset').addEventListener('click', () => {
    vscode.postMessage({ type: 'markQuotaReset' });
  });
  document.getElementById('btn-refresh').addEventListener('click', () => {
    vscode.postMessage({ type: 'refresh' });
  });
  document.getElementById('btn-open-settings').addEventListener('click', () => {
    vscode.postMessage({ type: 'openSettings' });
  });

  vscode.postMessage({ type: 'ready' });
})();
</script>
</body>
</html>`;
}

export class SidebarViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'antigravityTokenMeter.sidebarView';
  private view: vscode.WebviewView | null = null;
  private latestPayload: {
    snapshot: UsageSnapshot;
    config: ExtensionConfig;
    privacyMode: boolean;
  } | null = null;

  constructor(private readonly callbacks: SidebarCallbacks) {}

  public isVisible(): boolean {
    return Boolean(this.view && this.view.visible);
  }

  public resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = { enableScripts: true };
    const nonce = crypto.randomBytes(16).toString('hex');
    webviewView.webview.html = getSidebarHtml(nonce);

    webviewView.webview.onDidReceiveMessage(async (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const msg = raw as Record<string, unknown>;
      if (msg.type === 'ready') {
        await this.callbacks.onReady();
      } else if (msg.type === 'refresh') {
        await this.callbacks.onRefresh();
      } else if (msg.type === 'openDashboard') {
        await this.callbacks.onOpenDashboard();
      } else if (msg.type === 'markQuotaReset') {
        await this.callbacks.onMarkQuotaReset();
      } else if (msg.type === 'openSettings') {
        await this.callbacks.onOpenSettings();
      }
    });

    webviewView.onDidDispose(() => {
      if (this.view === webviewView) {
        this.view = null;
      }
    });

    if (this.latestPayload) {
      this.pushUpdate(
        this.latestPayload.snapshot,
        this.latestPayload.config,
        this.latestPayload.privacyMode
      );
    }
  }

  public pushUpdate(
    snapshot: UsageSnapshot,
    config: ExtensionConfig,
    privacyMode: boolean
  ): void {
    this.latestPayload = { snapshot, config, privacyMode };
    if (!this.view) return;
    void this.view.webview.postMessage({
      type: 'snapshot',
      snapshot,
      privacyMode,
      showCostEstimates: config.showCostEstimates,
      thresholds: {
        warning: config.contextWarningThreshold,
        critical: config.contextCriticalThreshold
      },
      caps: {
        daily: config.dailySoftCapTokens,
        reset: config.resetCycleSoftCapTokens
      }
    });
  }
}
