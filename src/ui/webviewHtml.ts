export type DashboardHostMode = 'vscode' | 'mcp-app' | 'web';

export interface DashboardHtmlOptions {
  hostMode?: DashboardHostMode;
  bridgeScript?: string;
}

export function getDashboardHtml(nonce: string, options: DashboardHtmlOptions = {}): string {
  const hostMode: DashboardHostMode = options.hostMode ?? 'vscode';
  const csp =
    hostMode === 'web'
      ? `default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';`
      : `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';`;
  const safeBridgeScript = options.bridgeScript
    ? options.bridgeScript.replace(/<\/script/gi, '<\\/script')
    : '';
  const bridgeScriptTag = safeBridgeScript
    ? `<script nonce="${nonce}">\n${safeBridgeScript}\n</script>\n`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="${csp}" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Antigravity Token Meter</title>
<style>
  :root {
    --bg: var(--vscode-editor-background, var(--color-background-primary, #111215));
    --surface: var(--vscode-sideBar-background, var(--color-background-secondary, #18191e));
    --surface-elevated: var(--vscode-editorWidget-background, var(--color-background-tertiary, #1f2128));
    --surface-hover: var(--vscode-list-hoverBackground, var(--color-background-tertiary, #23252d));
    --border: var(--vscode-panel-border, var(--color-border-primary, rgba(128, 128, 128, 0.25)));
    --contrast-border: var(--vscode-contrastBorder, transparent);
    --fg: var(--vscode-foreground, var(--color-text-primary, #e5e7eb));
    --muted: var(--vscode-descriptionForeground, var(--color-text-secondary, #9ca3af));
    --btn-bg: var(--vscode-button-background, #2563eb);
    --btn-fg: var(--vscode-button-foreground, #ffffff);
    --btn-sec-bg: var(--vscode-button-secondaryBackground, var(--color-background-tertiary, #2a2d37));
    --btn-sec-fg: var(--vscode-button-secondaryForeground, var(--color-text-primary, #e5e7eb));
    --input-bg: var(--vscode-input-background, var(--color-background-primary, #1e2028));
    --input-fg: var(--vscode-input-foreground, var(--color-text-primary, #e5e7eb));
    --input-border: var(--vscode-input-border, var(--color-border-primary, rgba(128, 128, 128, 0.35)));
    --accent-in: var(--vscode-charts-blue, var(--color-text-info, #38bdf8));
    --accent-out: var(--vscode-charts-purple, #a855f7);
    --accent-cache: var(--vscode-charts-green, var(--color-text-success, #22c55e));
    --accent-warn: var(--vscode-charts-orange, var(--vscode-editorWarning-foreground, var(--color-text-warning, #f59e0b)));
    --accent-crit: var(--vscode-charts-red, var(--vscode-editorError-foreground, var(--color-text-danger, #ef4444)));
    --badge-bg: var(--vscode-badge-background, rgba(56, 189, 248, 0.14));
    --badge-fg: var(--vscode-badge-foreground, var(--color-text-info, #38bdf8));
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 16px 22px 36px;
    background: var(--bg);
    color: var(--fg);
    font-family: var(--vscode-font-family, var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif));
    font-size: 13px;
    line-height: 1.45;
  }
  body[data-host="mcp-app"] .vscode-only,
  body[data-host="web"] .vscode-only {
    display: none !important;
  }
  .header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--border);
    margin-bottom: 12px;
  }
  .title-wrap {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .title-wrap h1 {
    margin: 0;
    font-size: 17px;
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .subtitle {
    color: var(--muted);
    font-size: 12px;
  }
  .badge {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
    border: 1px solid var(--border);
    background: var(--badge-bg);
    color: var(--badge-fg);
  }
  .badge-safe {
    background: rgba(34, 197, 94, 0.14);
    color: var(--accent-cache);
    border-color: rgba(34, 197, 94, 0.35);
  }
  .badge-warn {
    background: rgba(245, 158, 11, 0.15);
    color: var(--accent-warn);
    border-color: rgba(245, 158, 11, 0.4);
  }
  .badge-crit {
    background: rgba(239, 68, 68, 0.15);
    color: var(--accent-crit);
    border-color: rgba(239, 68, 68, 0.45);
  }
  .badge-surface {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 1px 6px;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .header-actions {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  button, select, input {
    font-family: inherit;
    font-size: 12px;
  }
  button {
    border: 1px solid var(--border);
    background: var(--btn-sec-bg);
    color: var(--btn-sec-fg);
    padding: 5px 10px;
    border-radius: 6px;
    cursor: pointer;
    font-weight: 500;
  }
  button.primary, button.active-tab {
    background: var(--btn-bg);
    color: var(--btn-fg);
    border-color: var(--contrast-border);
  }
  button.ghost {
    background: transparent;
    border-color: var(--border);
    color: var(--fg);
  }
  button.privacy-on {
    background: rgba(168, 85, 247, 0.22);
    color: var(--fg);
    border-color: var(--accent-out);
  }
  button:hover { opacity: 0.9; }
  button:focus-visible, select:focus-visible, input:focus-visible {
    outline: 1px solid var(--vscode-focusBorder, #38bdf8);
    outline-offset: 1px;
  }
  select, input[type="text"], input[type="number"], input[type="time"], input[type="datetime-local"] {
    background: var(--input-bg);
    color: var(--input-fg);
    border: 1px solid var(--input-border);
    border-radius: 6px;
    padding: 5px 8px;
  }
  .options-menu {
    display: none;
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 40;
    width: 290px;
    background: var(--surface-elevated);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 12px;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.38);
  }
  .options-menu.open { display: block; }
  .menu-section {
    padding-bottom: 10px;
    margin-bottom: 10px;
    border-bottom: 1px solid var(--border);
  }
  .menu-section:last-child {
    padding-bottom: 0;
    margin-bottom: 0;
    border-bottom: none;
  }
  .menu-label {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
    margin-bottom: 6px;
  }
  .segmented {
    display: inline-flex;
    flex-wrap: wrap;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 7px;
    padding: 2px;
    gap: 2px;
  }
  .segmented button {
    border: none;
    background: transparent;
    color: var(--muted);
    padding: 4px 9px;
    border-radius: 5px;
    font-size: 12px;
  }
  .segmented button.active-tab {
    background: var(--btn-bg);
    color: var(--btn-fg);
  }
  .nav-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 10px;
  }
  .nav-tabs {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 3px;
  }
  .nav-tab {
    border: none;
    background: transparent;
    color: var(--muted);
    padding: 6px 12px;
    border-radius: 6px;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .nav-tab.active-tab {
    background: var(--btn-bg);
    color: var(--btn-fg);
  }
  .tab-pill {
    font-size: 10px;
    padding: 1px 6px;
    border-radius: 999px;
    background: rgba(128, 128, 128, 0.22);
    color: inherit;
  }
  .quota-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 8px 12px;
    margin-bottom: 12px;
  }
  .quota-drawer {
    display: none;
    background: var(--surface-elevated);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 12px 14px;
    margin-bottom: 14px;
  }
  .quota-drawer.open { display: block; }
  .quota-fields {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--border);
  }
  .quota-field-group {
    display: none;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .quota-field-group.visible { display: flex; }
  .privacy-banner {
    display: none;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
    border-radius: 6px;
    border: 1px solid var(--accent-out);
    background: rgba(168, 85, 247, 0.12);
    margin-bottom: 12px;
    font-size: 12px;
  }
  .privacy-banner.visible { display: flex; }
  .host-toast {
    display: none;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
    border-radius: 6px;
    border: 1px solid var(--accent-in);
    background: var(--surface-elevated);
    color: var(--fg);
    margin-bottom: 12px;
    font-size: 12px;
  }
  .host-toast.visible { display: flex; }
  .onboarding-card {
    display: none;
    background: var(--surface);
    border: 1px solid var(--accent-in);
    border-radius: 8px;
    padding: 16px;
    margin-bottom: 14px;
  }
  .onboarding-card.visible { display: block; }
  .tab-view { display: none; }
  .tab-view.active { display: block; }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 12px;
    margin-bottom: 14px;
  }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .card-label {
    color: var(--muted);
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    margin-bottom: 6px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .card-value {
    font-size: 22px;
    font-weight: 700;
    margin-bottom: 6px;
    font-variant-numeric: tabular-nums;
  }
  .card-sub {
    font-size: 12px;
    color: var(--muted);
    word-break: break-word;
  }
  .progress-track {
    height: 6px;
    border-radius: 999px;
    background: rgba(128, 128, 128, 0.2);
    overflow: hidden;
    margin: 6px 0 8px;
  }
  .progress-fill {
    height: 100%;
    border-radius: 999px;
    background: var(--accent-in);
    transition: width 0.2s ease;
  }
  .progress-fill.warn { background: var(--accent-warn); }
  .progress-fill.crit { background: var(--accent-crit); }
  .panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 14px 16px;
    margin-bottom: 14px;
  }
  .panel-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 12px;
  }
  .panel-title {
    font-size: 14px;
    font-weight: 600;
    margin: 0;
  }
  .filter-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
  }
  .filter-bar input[type="text"] {
    flex: 1 1 200px;
    min-width: 170px;
  }
  .legend {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 12px;
    color: var(--muted);
  }
  .dot {
    display: inline-block;
    width: 9px;
    height: 9px;
    border-radius: 2px;
    margin-right: 5px;
  }
  .chart {
    display: grid;
    gap: 6px;
    align-items: end;
    height: 165px;
    padding-top: 10px;
    border-bottom: 1px solid var(--border);
  }
  .bar-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    height: 100%;
    justify-content: flex-end;
    gap: 4px;
    min-width: 0;
  }
  .bar-stack {
    width: 100%;
    max-width: 28px;
    display: flex;
    flex-direction: column-reverse;
    justify-content: flex-start;
    height: 132px;
    background: rgba(128, 128, 128, 0.08);
    border-radius: 4px 4px 0 0;
    overflow: hidden;
  }
  .seg-in { background: var(--accent-in); }
  .seg-out { background: var(--accent-out); }
  .seg-cache { background: var(--accent-cache); opacity: 0.78; }
  .bar-label {
    font-size: 10px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .heatmap-wrap {
    overflow-x: auto;
    padding-bottom: 4px;
  }
  .heatmap-grid {
    display: grid;
    grid-auto-flow: column;
    grid-template-rows: repeat(7, 12px);
    grid-auto-columns: 12px;
    gap: 3px;
    width: max-content;
  }
  .hm-cell {
    width: 12px;
    height: 12px;
    border-radius: 2px;
    background: rgba(128, 128, 128, 0.16);
  }
  .hm-l1 { background: rgba(34, 197, 94, 0.30); }
  .hm-l2 { background: rgba(34, 197, 94, 0.52); }
  .hm-l3 { background: rgba(34, 197, 94, 0.76); }
  .hm-l4 { background: rgba(34, 197, 94, 0.98); }
  .stat-strip {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
    gap: 10px;
    margin-bottom: 14px;
  }
  .stat-box {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 10px 12px;
  }
  .stat-box-label {
    font-size: 11px;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.03em;
    margin-bottom: 4px;
  }
  .stat-box-val {
    font-size: 16px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .spike-panel {
    display: none;
    border-color: var(--accent-in);
  }
  .spike-panel.visible { display: block; }
  .spike-chart {
    display: flex;
    align-items: flex-end;
    gap: 4px;
    height: 120px;
    padding: 10px 6px 4px;
    border-bottom: 1px solid var(--border);
    overflow-x: auto;
    margin-bottom: 12px;
  }
  .spike-bar-wrap {
    flex: 1 0 14px;
    max-width: 28px;
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    align-items: center;
    cursor: pointer;
    gap: 3px;
  }
  .spike-bar {
    width: 100%;
    border-radius: 3px 3px 0 0;
    background: var(--accent-in);
    min-height: 3px;
  }
  .spike-bar.is-spike { background: var(--accent-warn); }
  .spike-bar.is-crit { background: var(--accent-crit); }
  .spike-bar.is-compact { background: var(--accent-cache); }
  .spike-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 10px;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 9px;
    border-radius: 6px;
    background: var(--surface-elevated);
    border: 1px solid var(--border);
    font-size: 11.5px;
  }
  .chip-clickable {
    cursor: pointer;
  }
  .chip-clickable:hover {
    border-color: var(--accent-in);
  }
  .table-wrap {
    overflow-x: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
  }
  th, td {
    text-align: left;
    padding: 7px 10px;
    border-bottom: 1px solid var(--border);
    vertical-align: middle;
  }
  th {
    color: var(--muted);
    font-weight: 600;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }
  td.num, th.num {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  tbody tr.clickable { cursor: pointer; }
  tbody tr:hover { background: var(--surface-hover); }
  tbody tr.selected-row { background: rgba(56, 189, 248, 0.12); }
  .mono {
    font-family: var(--vscode-editor-font-family, monospace);
    font-size: 11.5px;
  }
  .delta-pos { color: var(--accent-warn); font-weight: 600; }
  .delta-neg { color: var(--accent-cache); font-weight: 600; }
  .empty {
    color: var(--muted);
    padding: 12px 0;
  }
</style>
</head>
<body data-host="${hostMode}">
  <div class="header">
    <div class="title-wrap">
      <h1>Antigravity Token Meter</h1>
      <div class="subtitle" id="scan-meta" title="0 Agent Tokens · 0 Network · Read-only local transcripts (Tab Autocomplete is not logged to disk and is excluded)">
        Local transcript logs · Waiting for first scan...
      </div>
    </div>
    <div class="header-actions">
      <button id="btn-privacy" title="Mask conversation titles, workspace names, and tool file paths for screenshots">Privacy</button>
      <button id="btn-options" aria-expanded="false" aria-controls="options-menu">Options ▾</button>
      <button class="primary" id="btn-refresh">Refresh</button>

      <div class="options-menu" id="options-menu" role="menu">
        <div class="menu-section vscode-only">
          <div class="menu-label">Status Bar Display</div>
          <div class="controls" style="gap: 4px;">
            <button data-mode="active" id="mode-active">Active</button>
            <button data-mode="sinceReset" id="mode-sinceReset">Reset</button>
            <button data-mode="today" id="mode-today">Today</button>
            <button data-mode="last7Days" id="mode-last7Days">7d</button>
            <button data-mode="both" id="mode-both">Both</button>
          </div>
        </div>
        <div class="menu-section">
          <div class="menu-label">Export Report</div>
          <div class="controls">
            <button id="btn-export-json">Export JSON</button>
            <button id="btn-export-csv">Export CSV</button>
          </div>
        </div>
        <div class="menu-section vscode-only">
          <div class="menu-label">Preferences</div>
          <div class="controls">
            <button id="btn-menu-pricing">Edit Model Pricing...</button>
            <button id="btn-menu-settings">Extension Settings...</button>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div class="nav-bar">
    <div class="nav-tabs" role="tablist">
      <button class="nav-tab active-tab" data-tab="overview" role="tab">Overview</button>
      <button class="nav-tab" data-tab="conversations" role="tab">
        <span>Conversations</span>
        <span class="tab-pill" id="tab-conv-count">0</span>
      </button>
      <button class="nav-tab" data-tab="models" role="tab">Models &amp; Pricing</button>
      <button class="nav-tab" data-tab="history" role="tab">History</button>
    </div>

    <div class="segmented" aria-label="Time Period">
      <button class="period-btn" data-period="sinceReset">Reset</button>
      <button class="period-btn" data-period="last5h">5h</button>
      <button class="period-btn active-tab" data-period="today">Today</button>
      <button class="period-btn" data-period="last7d">7d</button>
      <button class="period-btn" data-period="last30d">30d</button>
      <button class="period-btn" data-period="allTime">All</button>
    </div>
  </div>

  <div class="quota-strip">
    <span class="subtitle" id="quota-meta">Quota Window: —</span>
    <div class="controls">
      <button id="btn-toggle-reset-drawer">Configure Reset ▾</button>
      <button class="ghost" id="btn-mark-reset-quick" title="Start a fresh manual quota marker right now">Reset Now</button>
    </div>
  </div>

  <div class="quota-drawer" id="reset-drawer">
    <div class="panel-header" style="margin-bottom: 8px;">
      <span class="panel-title">Quota Reset Window</span>
      <span class="subtitle">Matches your Antigravity session or quota reset countdown</span>
    </div>
    <div class="segmented" id="reset-mode-tabs">
      <button class="reset-mode-btn" data-schedule="auto5h">Auto 5h</button>
      <button class="reset-mode-btn" data-schedule="customCycle">Sync Countdown</button>
      <button class="reset-mode-btn" data-schedule="daily">Daily</button>
      <button class="reset-mode-btn" data-schedule="weekly">Weekly</button>
      <button class="reset-mode-btn" data-schedule="manual">Manual</button>
    </div>
    <div class="quota-fields">
      <div class="quota-field-group" id="qfields-auto5h">
        <span class="subtitle">Automatically detects 5-hour session blocks from transcript timestamps.</span>
        <button class="primary" id="btn-apply-auto5h">Use Auto 5h</button>
      </div>
      <div class="quota-field-group" id="qfields-customCycle">
        <label class="subtitle" for="q-cycle-preset">Cycle:</label>
        <select id="q-cycle-preset">
          <option value="5">5h block</option>
          <option value="24">24h cycle</option>
          <option value="168">7d cycle</option>
          <option value="custom">Custom hrs</option>
        </select>
        <input type="number" id="q-cycle-hours" min="1" max="720" value="5" style="width: 72px; display: none;" aria-label="Custom cycle hours" />
        <span class="subtitle">Next reset in:</span>
        <input type="number" id="q-next-h" min="0" max="720" value="4" style="width: 64px;" aria-label="Hours until next reset" />
        <span class="subtitle">h</span>
        <input type="number" id="q-next-m" min="0" max="59" value="30" style="width: 64px;" aria-label="Minutes until next reset" />
        <span class="subtitle">m</span>
        <button class="primary" id="btn-apply-sync">Apply Sync</button>
      </div>
      <div class="quota-field-group" id="qfields-daily">
        <label class="subtitle" for="q-daily-time">Daily reset (local):</label>
        <input type="time" id="q-daily-time" value="00:00" />
        <button class="primary" id="btn-apply-daily">Save Daily</button>
      </div>
      <div class="quota-field-group" id="qfields-weekly">
        <label class="subtitle" for="q-weekly-day">Weekly reset:</label>
        <select id="q-weekly-day">
          <option value="0">Sunday</option>
          <option value="1">Monday</option>
          <option value="2">Tuesday</option>
          <option value="3">Wednesday</option>
          <option value="4">Thursday</option>
          <option value="5">Friday</option>
          <option value="6">Saturday</option>
        </select>
        <input type="time" id="q-weekly-time" value="09:00" aria-label="Weekly reset time" />
        <button class="primary" id="btn-apply-weekly">Save Weekly</button>
      </div>
      <div class="quota-field-group" id="qfields-manual">
        <button class="primary" id="btn-apply-manual-now">Mark Reset Now</button>
        <span class="subtitle">or custom start:</span>
        <input type="datetime-local" id="q-manual-dt" aria-label="Custom manual reset timestamp" />
        <button id="btn-apply-manual-custom">Set Start</button>
      </div>
    </div>
  </div>

  <div class="privacy-banner" id="privacy-banner">
    <span><strong>Privacy / Screenshot Mode Active:</strong> Conversation titles, workspace names, and tool targets are masked.</span>
    <button id="btn-privacy-off">Disable</button>
  </div>

  <div class="host-toast" id="host-toast" role="status" aria-live="polite"></div>

  <div class="onboarding-card" id="onboarding-card">
    <h2 class="panel-title" style="margin-bottom: 6px;">No Local Transcript Logs Found Yet</h2>
    <div class="subtitle" id="onboarding-paths" style="margin-bottom: 10px;"></div>
    <div class="controls">
      <button class="primary vscode-only" id="btn-open-settings">Configure Brain Paths</button>
      <button id="btn-rescan-empty">Scan Again</button>
    </div>
  </div>

  <!-- TAB 1: OVERVIEW -->
  <section class="tab-view active" id="tab-overview">
    <div class="cards">
      <div class="card">
        <div>
          <div class="card-label">
            <span>Active Chat Context</span>
            <span class="badge" id="card-ctx-health">Healthy</span>
          </div>
          <div class="card-value" id="card-ctx">—</div>
          <div class="progress-track"><div class="progress-fill" id="card-ctx-bar" style="width: 0%"></div></div>
          <div class="card-sub" id="card-ctx-sub">No active conversation</div>
        </div>
        <div style="margin-top: 10px;">
          <button id="btn-inspect-active" style="display: none;">Inspect Context Spikes</button>
        </div>
      </div>

      <div class="card">
        <div>
          <div class="card-label">
            <span id="card-period-label">Today Usage</span>
            <span class="badge" id="card-period-convs">0 chats</span>
          </div>
          <div class="card-value" id="card-period-val">—</div>
          <div class="progress-track" id="card-cap-track" style="display: none;"><div class="progress-fill" id="card-cap-bar" style="width: 0%"></div></div>
          <div class="card-sub" id="card-period-sub">—</div>
        </div>
      </div>

      <div class="card">
        <div>
          <div class="card-label">
            <span>Burn Rate &amp; Pace</span>
            <span class="badge badge-safe" id="card-streak-badge">0d streak</span>
          </div>
          <div class="card-value" id="card-burn">—</div>
          <div class="card-sub" id="card-burn-sub">—</div>
        </div>
      </div>

      <div class="card" id="card-cost-wrap">
        <div>
          <div class="card-label">
            <span>API-Eq Estimate</span>
            <button class="ghost" id="btn-card-rates" style="padding: 1px 7px; font-size: 11px;">Rates →</button>
          </div>
          <div class="card-value" id="card-cost">—</div>
          <div class="card-sub" id="card-cost-sub">—</div>
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <h2 class="panel-title" id="chart-title">Last 14 Days</h2>
        <div class="controls">
          <div class="segmented">
            <button class="chart-range-btn" data-range="24h">24h</button>
            <button class="chart-range-btn" data-range="7d">7d</button>
            <button class="chart-range-btn active-tab" data-range="14d">14d</button>
            <button class="chart-range-btn" data-range="30d">30d</button>
          </div>
          <div class="legend" style="margin-left: 4px;">
            <span><span class="dot" style="background: var(--accent-in)"></span>In</span>
            <span><span class="dot" style="background: var(--accent-out)"></span>Out</span>
            <span id="legend-cache"><span class="dot" style="background: var(--accent-cache)"></span>Cache</span>
          </div>
          <button id="toggle-cache">Cache: OFF</button>
        </div>
      </div>
      <div class="chart" id="daily-chart"></div>
    </div>
  </section>

  <!-- TAB 2: CONVERSATIONS -->
  <section class="tab-view" id="tab-conversations">
    <div class="filter-bar">
      <input type="text" id="search-input" placeholder="Search conversations, workspaces, or models..." aria-label="Filter conversations or models" />
      <select id="workspace-filter" aria-label="Workspace filter">
        <option value="ALL">All Workspaces</option>
      </select>
      <select id="surface-filter" aria-label="Surface filter">
        <option value="ALL">All Surfaces</option>
      </select>
    </div>

    <div class="panel spike-panel" id="spike-panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title" id="spike-title">Spike Inspector</h2>
          <div class="subtitle" id="spike-subtitle">Select a conversation below to inspect step-by-step context growth.</div>
        </div>
        <div class="controls">
          <button id="btn-close-inspector">Close</button>
        </div>
      </div>
      <div class="spike-chips" id="spike-tool-chips"></div>
      <div class="spike-chips" id="spike-subagent-chips" style="display: none;"></div>
      <div class="spike-chart" id="spike-chart"></div>
      <div class="table-wrap" style="max-height: 320px; overflow-y: auto;">
        <table>
          <thead>
            <tr>
              <th class="num">Step</th>
              <th>Model</th>
              <th class="num">Context</th>
              <th class="num">Delta</th>
              <th class="num">New In</th>
              <th class="num">Cache</th>
              <th class="num">Output</th>
              <th>Attributed Preceding Activity</th>
            </tr>
          </thead>
          <tbody id="spike-tbody"></tbody>
        </table>
      </div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <h2 class="panel-title">Conversations</h2>
        <span class="subtitle" id="conv-count">Click a row to inspect context spikes</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Conversation</th>
              <th>Surface</th>
              <th>Workspace</th>
              <th>Model</th>
              <th class="num">Steps</th>
              <th class="num">Live Ctx</th>
              <th class="num">Spikes</th>
              <th class="num">Uncached In</th>
              <th class="num">Cache Read</th>
              <th class="num">Output</th>
              <th class="num">Updated</th>
            </tr>
          </thead>
          <tbody id="conv-tbody"></tbody>
        </table>
      </div>
    </div>
  </section>

  <!-- TAB 3: MODELS & PRICING -->
  <section class="tab-view" id="tab-models">
    <div class="stat-strip" id="models-cost-banner">
      <div class="stat-box">
        <div class="stat-box-label" id="cost-banner-period">Today Estimated API-Eq</div>
        <div class="stat-box-val" id="cost-banner-est">$0.00</div>
      </div>
      <div class="stat-box">
        <div class="stat-box-label">Prompt Cache Saved</div>
        <div class="stat-box-val" id="cost-banner-saved" style="color: var(--accent-cache);">$0.00</div>
      </div>
      <div class="stat-box">
        <div class="stat-box-label">Without Cache</div>
        <div class="stat-box-val" id="cost-banner-nocache">$0.00</div>
      </div>
      <div class="stat-box" style="display: flex; flex-direction: column; justify-content: space-between;">
        <div class="subtitle">Offline API-equivalent rates ($/1M tok). Customize overrides in settings.</div>
        <div style="margin-top: 6px;">
          <button class="vscode-only" id="btn-edit-rates">Edit Rates</button>
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <h2 class="panel-title" id="model-panel-title">Usage &amp; Rates by Model (Today)</h2>
        <span class="subtitle">Synced with selected Period</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Model</th>
              <th class="num">Steps</th>
              <th class="num">Uncached In</th>
              <th class="num">Cache Read</th>
              <th class="num">Output</th>
              <th class="num">Cache Hit</th>
              <th class="num" id="model-rate-col">Rate ($/1M in · cache · out)</th>
              <th class="num" id="model-cost-col">Est. USD</th>
            </tr>
          </thead>
          <tbody id="model-tbody"></tbody>
        </table>
      </div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <h2 class="panel-title">Workspaces &amp; Surfaces</h2>
        <span class="subtitle">Click a workspace to filter Conversations</span>
      </div>
      <div class="spike-chips" id="surface-chips"></div>
      <div class="table-wrap" style="max-height: 280px; overflow-y: auto;">
        <table>
          <thead>
            <tr>
              <th>Workspace</th>
              <th class="num">Chats</th>
              <th class="num">Uncached In</th>
              <th class="num">Output</th>
            </tr>
          </thead>
          <tbody id="workspace-tbody"></tbody>
        </table>
      </div>
    </div>
  </section>

  <!-- TAB 4: HISTORY -->
  <section class="tab-view" id="tab-history">
    <div class="stat-strip">
      <div class="stat-box">
        <div class="stat-box-label">Active Days (365d)</div>
        <div class="stat-box-val" id="hist-active-days">0</div>
      </div>
      <div class="stat-box">
        <div class="stat-box-label">Current Streak</div>
        <div class="stat-box-val" id="hist-cur-streak">0d</div>
      </div>
      <div class="stat-box">
        <div class="stat-box-label">Longest Streak</div>
        <div class="stat-box-val" id="hist-long-streak">0d</div>
      </div>
      <div class="stat-box">
        <div class="stat-box-label">Peak Day</div>
        <div class="stat-box-val" id="hist-peak-day">—</div>
      </div>
      <div class="stat-box">
        <div class="stat-box-label">Busiest Hour</div>
        <div class="stat-box-val" id="hist-busiest-hour">—</div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <h2 class="panel-title">365-Day Activity Heatmap</h2>
        <span class="subtitle" id="heatmap-meta">Hover a square for exact daily tokens</span>
      </div>
      <div class="heatmap-wrap">
        <div class="heatmap-grid" id="heatmap-grid"></div>
      </div>
    </div>
  </section>

${bridgeScriptTag}<script nonce="${nonce}">
(function () {
  const hostBridge =
    typeof window.__ATM_BRIDGE__ === 'object' && window.__ATM_BRIDGE__
      ? window.__ATM_BRIDGE__
      : acquireVsCodeApi();
  const vscode = hostBridge;
  let hostToastTimer = null;

  function showHostNotice(text) {
    const el = document.getElementById('host-toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('visible');
    if (hostToastTimer) clearTimeout(hostToastTimer);
    hostToastTimer = setTimeout(() => {
      el.classList.remove('visible');
    }, 5000);
  }
  let currentSnapshot = null;
  let currentDetail = null;
  let activeTab = 'overview';
  let currentMode = 'active';
  let selectedPeriod = 'today';
  let chartRange = '14d';
  let privacyMode = false;
  let showCostEstimates = true;
  let includeCacheInChart = false;
  let workspaceFilter = 'ALL';
  let surfaceFilter = 'ALL';
  let searchQuery = '';
  let inspectedConversationId = null;
  let thresholds = { warning: 100000, critical: 200000, spike: 15000 };
  let caps = { daily: 0, reset: 0 };
  let quotaConfig = { schedule: 'auto5h', resetHour: 0, resetMinute: 0, resetWeekday: 1, cycleHours: 5 };
  let resetDrawerOpen = false;
  let selectedResetMode = 'auto5h';
  let optionsMenuOpen = false;

  const chatAliasMap = new Map();
  const wsAliasMap = new Map();

  function alphaCode(index) {
    let n = index;
    let out = '';
    do {
      out = String.fromCharCode(65 + (n % 26)) + out;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return out;
  }

  function displayChatTitle(conv) {
    if (!conv) return '';
    if (!privacyMode) return conv.title;
    if (!chatAliasMap.has(conv.id)) {
      chatAliasMap.set(conv.id, 'Chat #' + (chatAliasMap.size + 1));
    }
    return chatAliasMap.get(conv.id);
  }

  function displayWorkspaceName(name) {
    if (!name || name === 'Unassigned') return name || 'Unassigned';
    if (!privacyMode) return name;
    if (!wsAliasMap.has(name)) {
      wsAliasMap.set(name, 'Workspace ' + alphaCode(wsAliasMap.size));
    }
    return wsAliasMap.get(name);
  }

  function fmt(n) {
    const num = Number(n) || 0;
    const abs = Math.abs(num);
    if (abs >= 1e9) return (num / 1e9).toFixed(2).replace(/\\.?0+$/, '') + 'B';
    if (abs >= 1e6) return (num / 1e6).toFixed(2).replace(/\\.?0+$/, '') + 'M';
    if (abs >= 1e3) return (num / 1e3).toFixed(1).replace(/\\.0$/, '') + 'k';
    return String(Math.round(num));
  }

  function fmtExact(n) {
    return (Number(n) || 0).toLocaleString();
  }

  function fmtUsd(v) {
    const val = Number(v) || 0;
    if (val <= 0) return '$0.00';
    if (val < 0.01) return '<$0.01';
    if (val < 100) return '$' + val.toFixed(2);
    return '$' + Math.round(val).toLocaleString();
  }

  function fmtRateNum(v) {
    const n = Number(v) || 0;
    return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(3)));
  }

  function fmtCountdown(ms) {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '';
    const totalMin = Math.max(1, Math.round(ms / 60000));
    const d = Math.floor(totalMin / 1440);
    const h = Math.floor((totalMin % 1440) / 60);
    const m = totalMin % 60;
    if (d > 0) return d + 'd ' + h + 'h';
    if (h > 0) return h + 'h ' + m + 'm';
    return m + 'm';
  }

  function cachePct(inp, cache) {
    const total = (Number(inp) || 0) + (Number(cache) || 0);
    if (total <= 0) return '0%';
    return Math.round(((Number(cache) || 0) / total) * 100) + '%';
  }

  function fmtTimeAgo(ms) {
    if (!ms) return '—';
    const diff = Math.max(0, Date.now() - ms);
    const sec = Math.floor(diff / 1000);
    if (sec < 60) return sec + 's ago';
    const min = Math.floor(sec / 60);
    if (min < 60) return min + 'm ago';
    const hr = Math.floor(min / 60);
    if (hr < 24) return hr + 'h ago';
    const d = Math.floor(hr / 24);
    return d + 'd ago';
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function getHealth(ctx) {
    if (ctx >= thresholds.critical) return 'critical';
    if (ctx >= thresholds.warning) return 'warning';
    return 'normal';
  }

  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('active-tab', btn.getAttribute('data-tab') === activeTab);
    });
    document.querySelectorAll('.tab-view').forEach((view) => {
      view.classList.toggle('active', view.id === 'tab-' + activeTab);
    });
  }

  function syncResetDrawerFields() {
    document.querySelectorAll('.reset-mode-btn').forEach((btn) => {
      btn.classList.toggle('active-tab', btn.getAttribute('data-schedule') === selectedResetMode);
    });
    ['auto5h', 'customCycle', 'daily', 'weekly', 'manual'].forEach((m) => {
      const box = document.getElementById('qfields-' + m);
      if (box) box.classList.toggle('visible', m === selectedResetMode);
    });
  }

  function populateResetDrawerFromConfig() {
    const sched = quotaConfig.schedule === 'rolling5h' ? 'auto5h' : (quotaConfig.schedule || 'auto5h');
    selectedResetMode = sched;
    const cyc = Number(quotaConfig.cycleHours) || 5;
    const presetSel = document.getElementById('q-cycle-preset');
    const customHrsInput = document.getElementById('q-cycle-hours');
    if (cyc === 5 || cyc === 24 || cyc === 168) {
      presetSel.value = String(cyc);
      customHrsInput.style.display = 'none';
    } else {
      presetSel.value = 'custom';
      customHrsInput.style.display = 'inline-block';
    }
    customHrsInput.value = String(cyc);

    const hm =
      String(Number(quotaConfig.resetHour) || 0).padStart(2, '0') +
      ':' +
      String(Number(quotaConfig.resetMinute) || 0).padStart(2, '0');
    document.getElementById('q-daily-time').value = hm;
    document.getElementById('q-weekly-time').value = hm;
    document.getElementById('q-weekly-day').value = String(Number(quotaConfig.resetWeekday) || 0);

    const nowLocal = new Date();
    nowLocal.setMinutes(nowLocal.getMinutes() - nowLocal.getTimezoneOffset());
    document.getElementById('q-manual-dt').value = nowLocal.toISOString().slice(0, 16);
    syncResetDrawerFields();
  }

  function renderControlsState() {
    switchTab(activeTab);

    ['active', 'sinceReset', 'today', 'last7Days', 'both'].forEach((m) => {
      const btn = document.getElementById('mode-' + m);
      if (btn) btn.classList.toggle('active-tab', m === currentMode);
    });

    const privBtn = document.getElementById('btn-privacy');
    privBtn.textContent = privacyMode ? 'Privacy: ON' : 'Privacy';
    privBtn.classList.toggle('privacy-on', privacyMode);
    document.getElementById('privacy-banner').classList.toggle('visible', privacyMode);

    document.querySelectorAll('.period-btn').forEach((btn) => {
      btn.classList.toggle('active-tab', btn.getAttribute('data-period') === selectedPeriod);
    });
    document.querySelectorAll('.chart-range-btn').forEach((btn) => {
      btn.classList.toggle('active-tab', btn.getAttribute('data-range') === chartRange);
    });
  }

  function renderFilterOptions(snap) {
    const wsSelect = document.getElementById('workspace-filter');
    const prevWs = workspaceFilter;
    wsSelect.replaceChildren();

    const allWsOpt = el('option', '', 'All Workspaces (' + snap.totalConversations + ')');
    allWsOpt.value = 'ALL';
    wsSelect.appendChild(allWsOpt);

    const hasCurrent = snap.conversations.some((c) => c.matchesCurrentWorkspace);
    if (hasCurrent) {
      const curOpt = el('option', '', 'Current IDE Workspace Only');
      curOpt.value = '__CURRENT__';
      wsSelect.appendChild(curOpt);
    }

    for (const ws of snap.byWorkspace || []) {
      const label =
        displayWorkspaceName(ws.workspaceName) +
        (ws.matchesCurrentWorkspace ? ' [Current]' : '') +
        ' (' + ws.conversations + ')';
      const opt = el('option', '', label);
      opt.value = ws.workspaceName;
      wsSelect.appendChild(opt);
    }
    workspaceFilter = Array.from(wsSelect.options).some((o) => o.value === prevWs) ? prevWs : 'ALL';
    wsSelect.value = workspaceFilter;

    const surfSelect = document.getElementById('surface-filter');
    const prevSurf = surfaceFilter;
    surfSelect.replaceChildren();
    const allSurf = el('option', '', 'All Surfaces');
    allSurf.value = 'ALL';
    surfSelect.appendChild(allSurf);
    for (const s of snap.bySurface || []) {
      const opt = el('option', '', s.surface.toUpperCase() + ' (' + s.conversations + ')');
      opt.value = s.surface;
      surfSelect.appendChild(opt);
    }
    surfaceFilter = Array.from(surfSelect.options).some((o) => o.value === prevSurf) ? prevSurf : 'ALL';
    surfSelect.value = surfaceFilter;
  }

  function renderActivityChart(snap) {
    const container = document.getElementById('daily-chart');
    container.replaceChildren();

    const legendCache = document.getElementById('legend-cache');
    legendCache.style.opacity = includeCacheInChart ? '1' : '0.4';

    let points = [];
    let title = 'Last 14 Days';
    if (chartRange === '24h') {
      title = 'Last 24 Hours (Hourly)';
      points = (snap.hourly24hSeries || []).map((h) => ({
        key: h.hourLabel,
        label: h.hourLabel.slice(0, 2),
        steps: h.steps,
        inputTokens: h.inputTokens,
        outputTokens: h.outputTokens,
        cacheReadTokens: h.cacheReadTokens
      }));
    } else if (chartRange === '7d') {
      title = 'Last 7 Days';
      points = (snap.dailySeries || []).slice(-7).map((d) => ({
        key: d.date,
        label: d.date.slice(5),
        steps: d.steps,
        inputTokens: d.inputTokens,
        outputTokens: d.outputTokens,
        cacheReadTokens: d.cacheReadTokens
      }));
    } else if (chartRange === '30d') {
      title = 'Last 30 Days';
      points = (snap.daily30dSeries || snap.dailySeries || []).map((d) => ({
        key: d.date,
        label: d.date.slice(8),
        steps: d.steps,
        inputTokens: d.inputTokens,
        outputTokens: d.outputTokens,
        cacheReadTokens: d.cacheReadTokens
      }));
    } else {
      title = 'Last 14 Days';
      points = (snap.dailySeries || []).map((d) => ({
        key: d.date,
        label: d.date.slice(5),
        steps: d.steps,
        inputTokens: d.inputTokens,
        outputTokens: d.outputTokens,
        cacheReadTokens: d.cacheReadTokens
      }));
    }

    document.getElementById('chart-title').textContent = title;
    container.style.gridTemplateColumns =
      'repeat(' + Math.max(1, points.length) + ', minmax(10px, 1fr))';

    let maxVal = 0;
    for (const d of points) {
      const total = d.inputTokens + d.outputTokens + (includeCacheInChart ? d.cacheReadTokens : 0);
      if (total > maxVal) maxVal = total;
    }

    for (const d of points) {
      const col = el('div', 'bar-col');
      const stack = el('div', 'bar-stack');
      const total = d.inputTokens + d.outputTokens + (includeCacheInChart ? d.cacheReadTokens : 0);
      stack.title =
        d.key + '\\n' +
        'Uncached In: ' + fmtExact(d.inputTokens) + '\\n' +
        'Output: ' + fmtExact(d.outputTokens) + '\\n' +
        'Cache Read: ' + fmtExact(d.cacheReadTokens) + '\\n' +
        'Steps: ' + d.steps;

      if (maxVal > 0 && total > 0) {
        const segIn = el('div', 'seg-in');
        segIn.style.height = ((d.inputTokens / maxVal) * 100).toFixed(2) + '%';
        stack.appendChild(segIn);

        const segOut = el('div', 'seg-out');
        segOut.style.height = ((d.outputTokens / maxVal) * 100).toFixed(2) + '%';
        stack.appendChild(segOut);

        if (includeCacheInChart) {
          const segCache = el('div', 'seg-cache');
          segCache.style.height = ((d.cacheReadTokens / maxVal) * 100).toFixed(2) + '%';
          stack.appendChild(segCache);
        }
      }

      col.appendChild(stack);
      col.appendChild(el('div', 'bar-label', d.label));
      container.appendChild(col);
    }
  }

  function renderHeatmap(snap) {
    const hm = snap.heatmap;
    const grid = document.getElementById('heatmap-grid');
    grid.replaceChildren();
    if (!hm || !Array.isArray(hm.days)) return;

    document.getElementById('hist-active-days').textContent = fmtExact(hm.activeDaysCount);
    document.getElementById('hist-cur-streak').textContent = hm.currentStreakDays + 'd';
    document.getElementById('hist-long-streak').textContent = hm.longestStreakDays + 'd';
    document.getElementById('hist-peak-day').textContent = hm.peakDay
      ? hm.peakDay.date.slice(5) + ' (' + fmt(hm.peakDay.newTokens) + ')'
      : '—';
    document.getElementById('hist-busiest-hour').textContent = hm.busiestHour
      ? String(hm.busiestHour.hour).padStart(2, '0') + ':00'
      : '—';

    for (const d of hm.days) {
      const cell = el('div', 'hm-cell' + (d.level > 0 ? ' hm-l' + d.level : ''));
      cell.title =
        d.date + '\\nNew tokens: ' + fmtExact(d.newTokens) +
        '\\nCache read: ' + fmtExact(d.cacheReadTokens) +
        '\\nSteps: ' + d.steps;
      grid.appendChild(cell);
    }
  }

  function renderModels(snap) {
    const periodObj = (snap.periods && snap.periods[selectedPeriod]) || null;
    const rows = periodObj
      ? periodObj.byModel
      : selectedPeriod === 'today'
        ? snap.byModelToday
        : snap.byModelAllTime;
    const label = periodObj ? periodObj.label : selectedPeriod;
    document.getElementById('model-panel-title').textContent =
      'Usage & Rates by Model (' + label + ')';

    const banner = document.getElementById('models-cost-banner');
    banner.style.display = showCostEstimates ? 'grid' : 'none';
    if (showCostEstimates && periodObj && periodObj.cost) {
      document.getElementById('cost-banner-period').textContent = label + ' Estimated API-Eq';
      document.getElementById('cost-banner-est').textContent = fmtUsd(periodObj.cost.estimatedCostUsd);
      document.getElementById('cost-banner-saved').textContent = fmtUsd(periodObj.cost.cacheSavingsUsd);
      document.getElementById('cost-banner-nocache').textContent = fmtUsd(periodObj.cost.withoutCacheCostUsd);
    }

    document.getElementById('model-rate-col').style.display = showCostEstimates ? '' : 'none';
    document.getElementById('model-cost-col').style.display = showCostEstimates ? '' : 'none';

    const tbody = document.getElementById('model-tbody');
    tbody.replaceChildren();
    if (!rows || rows.length === 0) {
      const tr = el('tr');
      const td = el('td', 'empty', 'No model usage recorded for this period.');
      td.colSpan = showCostEstimates ? 8 : 6;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const r of rows) {
      const tr = el('tr');
      tr.appendChild(el('td', 'mono', r.model));
      tr.appendChild(el('td', 'num', fmtExact(r.steps)));
      tr.appendChild(el('td', 'num', fmt(r.inputTokens)));
      tr.appendChild(el('td', 'num', fmt(r.cacheReadTokens)));
      tr.appendChild(el('td', 'num', fmt(r.outputTokens)));
      tr.appendChild(el('td', 'num', cachePct(r.inputTokens, r.cacheReadTokens)));
      if (showCostEstimates) {
        const rateText = r.appliedRate
          ? '$' +
            fmtRateNum(r.appliedRate.inputPer1M) +
            ' / $' +
            fmtRateNum(r.appliedRate.cacheReadPer1M) +
            ' / $' +
            fmtRateNum(r.appliedRate.outputPer1M)
          : '—';
        const rateTd = el('td', 'num mono', rateText);
        if (r.rateSource) {
          rateTd.title = 'Source: ' + r.rateSource + ' pricing ($ per 1M input / cache / output)';
        }
        tr.appendChild(rateTd);
        const exactUsd = r.cost ? r.cost.estimatedCostUsd : 0;
        tr.appendChild(el('td', 'num', fmtUsd(exactUsd)));
      }
      tbody.appendChild(tr);
    }
  }

  function renderSurfacesAndWorkspaces(snap) {
    const chips = document.getElementById('surface-chips');
    chips.replaceChildren();
    for (const s of snap.bySurface || []) {
      const chip = el('div', 'chip');
      chip.appendChild(el('span', 'badge badge-surface', s.surface.toUpperCase()));
      chip.appendChild(
        el('span', '', s.conversations + ' chats · ' + fmt(s.inputTokens + s.outputTokens) + ' new')
      );
      chips.appendChild(chip);
    }

    const tbody = document.getElementById('workspace-tbody');
    tbody.replaceChildren();
    const list = snap.byWorkspace || [];
    if (list.length === 0) {
      const tr = el('tr');
      const td = el('td', 'empty', 'No workspaces detected yet.');
      td.colSpan = 4;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const ws of list) {
      const tr = el('tr', 'clickable');
      if (workspaceFilter === ws.workspaceName) {
        tr.classList.add('selected-row');
      }
      const nameTd = el('td', '', displayWorkspaceName(ws.workspaceName) + ' ');
      if (ws.matchesCurrentWorkspace) {
        nameTd.appendChild(el('span', 'badge badge-safe', 'Current'));
      }
      tr.appendChild(nameTd);
      tr.appendChild(el('td', 'num', fmtExact(ws.conversations)));
      tr.appendChild(el('td', 'num', fmt(ws.inputTokens)));
      tr.appendChild(el('td', 'num', fmt(ws.outputTokens)));
      tr.addEventListener('click', () => {
        workspaceFilter = ws.workspaceName;
        activeTab = 'conversations';
        render();
      });
      tbody.appendChild(tr);
    }
  }

  function getFilteredConversations(snap) {
    const q = searchQuery.trim().toLowerCase();
    return (snap.conversations || []).filter((c) => {
      if (surfaceFilter !== 'ALL' && c.surface !== surfaceFilter) return false;
      if (workspaceFilter === '__CURRENT__' && !c.matchesCurrentWorkspace) return false;
      if (
        workspaceFilter !== 'ALL' &&
        workspaceFilter !== '__CURRENT__' &&
        (c.workspaceName || 'Unassigned') !== workspaceFilter
      ) {
        return false;
      }
      if (q) {
        const title = displayChatTitle(c).toLowerCase();
        const ws = displayWorkspaceName(c.workspaceName || 'Unassigned').toLowerCase();
        const model = (c.lastModel || '').toLowerCase();
        if (!title.includes(q) && !ws.includes(q) && !model.includes(q)) return false;
      }
      return true;
    });
  }

  function renderConversations(snap) {
    document.getElementById('tab-conv-count').textContent = String(snap.totalConversations || 0);
    const tbody = document.getElementById('conv-tbody');
    tbody.replaceChildren();
    const list = getFilteredConversations(snap);
    document.getElementById('conv-count').textContent =
      'Showing ' + list.length + ' of ' + snap.totalConversations + ' · Click a row to inspect spikes';

    if (list.length === 0) {
      const tr = el('tr');
      const td = el('td', 'empty', 'No conversations match the current filter.');
      td.colSpan = 11;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const c of list) {
      const tr = el('tr', 'clickable');
      if (inspectedConversationId === c.id) {
        tr.classList.add('selected-row');
      }

      const titleTd = el('td', '', displayChatTitle(c));
      titleTd.title = privacyMode ? 'Masked in Privacy Mode' : c.id + ' (' + c.source + ')';
      if (c.subagentCount > 0) {
        const subBadge = el('span', 'badge', '+' + c.subagentCount + ' sub');
        subBadge.style.marginLeft = '6px';
        subBadge.title = 'Spawned ' + c.subagentCount + ' subagents (' + fmt(c.subagentNewTokens) + ' new tokens)';
        titleTd.appendChild(subBadge);
      }
      tr.appendChild(titleTd);

      const surfTd = el('td');
      surfTd.appendChild(el('span', 'badge badge-surface', c.surface.toUpperCase()));
      tr.appendChild(surfTd);

      const wsTd = el('td', '', displayWorkspaceName(c.workspaceName || 'Unassigned'));
      if (c.matchesCurrentWorkspace) {
        wsTd.appendChild(el('span', 'badge badge-safe', 'Current'));
      }
      tr.appendChild(wsTd);

      tr.appendChild(el('td', 'mono', c.lastModel));
      tr.appendChild(el('td', 'num', fmtExact(c.steps)));

      const health = getHealth(c.lastContextTokens);
      const ctxTd = el('td', 'num');
      const ctxSpan = el('span', '', fmt(c.lastContextTokens));
      if (health === 'critical') ctxSpan.style.color = 'var(--accent-crit)';
      else if (health === 'warning') ctxSpan.style.color = 'var(--accent-warn)';
      ctxTd.appendChild(ctxSpan);
      tr.appendChild(ctxTd);

      const spikeTd = el('td', 'num');
      if (c.spikeCount > 0) {
        spikeTd.appendChild(
          el('span', 'badge badge-warn', c.spikeCount + ' (+' + fmt(c.largestSpikeDelta) + ')')
        );
      } else {
        spikeTd.textContent = '0';
      }
      tr.appendChild(spikeTd);

      tr.appendChild(el('td', 'num', fmt(c.inputTokens)));
      tr.appendChild(el('td', 'num', fmt(c.cacheReadTokens)));
      tr.appendChild(el('td', 'num', fmt(c.outputTokens)));
      tr.appendChild(el('td', 'num', fmtTimeAgo(c.lastUpdatedMs)));

      tr.addEventListener('click', () => {
        inspectedConversationId = c.id;
        vscode.postMessage({ type: 'inspectConversation', conversationId: c.id });
        renderConversations(snap);
      });
      tbody.appendChild(tr);
    }
  }

  function renderSpikeInspector() {
    const panel = document.getElementById('spike-panel');
    if (!currentDetail || !inspectedConversationId) {
      panel.classList.remove('visible');
      return;
    }

    panel.classList.add('visible');
    const summary = currentDetail.summary;
    const analysis = currentDetail.analysis;
    const subagents = currentDetail.subagentChildren || [];

    document.getElementById('spike-title').textContent =
      'Spike Inspector — ' + displayChatTitle(summary);
    document.getElementById('spike-subtitle').textContent =
      summary.surface.toUpperCase() +
      ' · ' +
      displayWorkspaceName(summary.workspaceName || 'Unassigned') +
      ' · Peak context: ' +
      fmtExact(analysis.peakContextTokens) +
      ' · Spikes (>= +' +
      fmt(thresholds.spike) +
      '): ' +
      analysis.spikeCount +
      ' · Compactions: ' +
      analysis.compactionCount;

    const chips = document.getElementById('spike-tool-chips');
    chips.replaceChildren();
    if (analysis.toolBlameBreakdown.length === 0) {
      chips.appendChild(el('span', 'subtitle', 'No tool-attributed positive context growth recorded.'));
    } else {
      for (const tool of analysis.toolBlameBreakdown.slice(0, 8)) {
        const chip = el('div', 'chip');
        chip.appendChild(el('span', 'mono', tool.toolName));
        chip.appendChild(
          el(
            'span',
            'subtitle',
            '+' + fmt(tool.totalAttributedDelta) + ' (' + tool.callCount + ' calls' +
            (tool.spikeStepCount > 0 ? ', ' + tool.spikeStepCount + ' spike turns' : '') +
            ')'
          )
        );
        chips.appendChild(chip);
      }
    }

    const subChips = document.getElementById('spike-subagent-chips');
    subChips.replaceChildren();
    if (subagents.length > 0) {
      subChips.style.display = 'flex';
      subChips.appendChild(el('span', 'subtitle', 'Spawned Subagents (' + subagents.length + '):'));
      subagents.forEach((child, idx) => {
        const chip = el('button', 'chip chip-clickable');
        chip.type = 'button';
        const name = privacyMode ? 'Subagent #' + (idx + 1) : child.title;
        chip.appendChild(el('span', '', name));
        chip.appendChild(
          el(
            'span',
            'subtitle',
            fmt(child.inputTokens + child.outputTokens) + ' new · ' + child.steps + ' steps'
          )
        );
        chip.title = 'Click to inspect this subagent turn-by-turn';
        chip.addEventListener('click', () => {
          inspectedConversationId = child.id;
          vscode.postMessage({ type: 'inspectConversation', conversationId: child.id });
        });
        subChips.appendChild(chip);
      });
    } else {
      subChips.style.display = 'none';
    }

    const chart = document.getElementById('spike-chart');
    chart.replaceChildren();
    const maxCtx = Math.max(1, analysis.peakContextTokens);
    const stepRowIds = new Map();

    const tbody = document.getElementById('spike-tbody');
    tbody.replaceChildren();

    for (let i = 0; i < analysis.steps.length; i++) {
      const s = analysis.steps[i];
      const tr = el('tr');
      tr.id = 'spike-step-row-' + i;
      stepRowIds.set(i, tr);

      tr.appendChild(el('td', 'num mono', '#' + s.stepIndex));
      tr.appendChild(el('td', 'mono', s.model));
      tr.appendChild(el('td', 'num', fmtExact(s.contextTokens)));

      const deltaPrefix = s.contextDelta > 0 ? '+' : '';
      const deltaClass = s.isSpike
        ? 'num delta-pos'
        : s.isCompaction
          ? 'num delta-neg'
          : 'num';
      tr.appendChild(el('td', deltaClass, deltaPrefix + fmtExact(s.contextDelta)));

      tr.appendChild(el('td', 'num', fmt(s.inputTokens)));
      tr.appendChild(el('td', 'num', fmt(s.cacheReadTokens)));
      tr.appendChild(el('td', 'num', fmt(s.outputTokens)));

      const attrText = privacyMode ? s.redactedAttributionSummary : s.attributionSummary;
      const attrTd = el('td', 'mono', attrText);
      if (s.isSpike) {
        const tag = el('span', 'badge badge-warn', 'SPIKE');
        tag.style.marginRight = '6px';
        attrTd.prepend(tag);
      } else if (s.isCompaction) {
        const tag = el('span', 'badge badge-safe', 'COMPACT');
        tag.style.marginRight = '6px';
        attrTd.prepend(tag);
      }
      tr.appendChild(attrTd);
      tbody.appendChild(tr);

      const barWrap = el('div', 'spike-bar-wrap');
      const bar = el('div', 'spike-bar');
      const pct = Math.max(3, Math.round((s.contextTokens / maxCtx) * 100));
      bar.style.height = pct + '%';
      if (s.isCompaction) {
        bar.classList.add('is-compact');
      } else if (s.contextTokens >= thresholds.critical) {
        bar.classList.add('is-crit');
      } else if (s.isSpike || s.contextTokens >= thresholds.warning) {
        bar.classList.add('is-spike');
      }
      barWrap.title =
        'Step #' + s.stepIndex +
        '\\nContext: ' + fmtExact(s.contextTokens) +
        '\\nDelta: ' + deltaPrefix + fmtExact(s.contextDelta) +
        '\\n' + attrText;
      barWrap.addEventListener('click', () => {
        for (const r of stepRowIds.values()) r.classList.remove('selected-row');
        tr.classList.add('selected-row');
        tr.scrollIntoView({ block: 'nearest' });
      });
      barWrap.appendChild(bar);
      chart.appendChild(barWrap);
    }
  }

  function render() {
    renderControlsState();
    if (!currentSnapshot) return;
    const s = currentSnapshot;

    renderFilterOptions(s);

    const onboarding = document.getElementById('onboarding-card');
    if (s.totalConversations === 0) {
      onboarding.classList.add('visible');
      document.getElementById('onboarding-paths').textContent =
        'No transcript.jsonl files found yet in: ' + (s.searchedRoots || []).join(' · ') +
        '. If you use WSL, Remote-SSH, or a custom home directory, add your path via Brain Paths settings.';
    } else {
      onboarding.classList.remove('visible');
    }

    if (s.quotaWindow) {
      const startStr = new Date(s.quotaWindow.windowStartMs).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit'
      });
      const countdown =
        s.quotaWindow.nextResetAtMs && s.quotaWindow.nextResetAtMs > Date.now()
          ? ' · Resets in ' + fmtCountdown(s.quotaWindow.nextResetAtMs - Date.now())
          : '';
      document.getElementById('quota-meta').textContent =
        'Quota: ' + s.quotaWindow.label + ' (since ' + startStr + ')' + countdown;
    }

    document.getElementById('scan-meta').textContent =
      s.scannedFiles + ' logs · ' + s.scanDurationMs + ' ms · Updated ' +
      new Date(s.updatedAtMs).toLocaleTimeString();

    const inspectActiveBtn = document.getElementById('btn-inspect-active');
    const healthBadge = document.getElementById('card-ctx-health');
    const ctxBar = document.getElementById('card-ctx-bar');

    if (s.active) {
      const a = s.active;
      const health = getHealth(a.lastContextTokens);
      const pct = Math.min(100, Math.round((a.lastContextTokens / Math.max(1, thresholds.critical)) * 100));

      document.getElementById('card-ctx').textContent = fmt(a.lastContextTokens);
      document.getElementById('card-ctx-sub').textContent =
        displayChatTitle(a) +
        ' · ' + a.lastModel +
        (a.workspaceName ? ' · ' + displayWorkspaceName(a.workspaceName) : '') +
        (s.activeScope === 'workspace' ? ' [Workspace]' : '') +
        (a.subagentCount > 0 ? ' · +' + a.subagentCount + ' sub' : '');

      healthBadge.className =
        health === 'critical'
          ? 'badge badge-crit'
          : health === 'warning'
            ? 'badge badge-warn'
            : 'badge badge-safe';
      healthBadge.textContent =
        health === 'critical' ? 'Critical' : health === 'warning' ? 'High' : 'Healthy';

      ctxBar.style.width = pct + '%';
      ctxBar.className =
        'progress-fill' + (health === 'critical' ? ' crit' : health === 'warning' ? ' warn' : '');

      inspectActiveBtn.style.display = 'inline-block';
    } else {
      document.getElementById('card-ctx').textContent = '0';
      document.getElementById('card-ctx-sub').textContent = 'No active conversation';
      healthBadge.className = 'badge badge-safe';
      healthBadge.textContent = 'Healthy';
      ctxBar.style.width = '0%';
      ctxBar.className = 'progress-fill';
      inspectActiveBtn.style.display = 'none';
    }

    const periodObj = (s.periods && s.periods[selectedPeriod]) || {
      label: 'Today',
      bucket: s.today,
      conversations: s.totalConversations,
      cost: { estimatedCostUsd: 0, cacheSavingsUsd: 0, withoutCacheCostUsd: 0 }
    };
    const pb = periodObj.bucket;
    const pNew = pb.inputTokens + pb.outputTokens;
    document.getElementById('card-period-label').textContent = periodObj.label + ' Usage';
    document.getElementById('card-period-convs').textContent = periodObj.conversations + ' chats';
    document.getElementById('card-period-val').textContent = fmt(pNew) + ' new';

    const capForPeriod =
      selectedPeriod === 'sinceReset'
        ? caps.reset
        : selectedPeriod === 'today'
          ? caps.daily
          : 0;
    const capTrack = document.getElementById('card-cap-track');
    const capBar = document.getElementById('card-cap-bar');
    let capText = '';
    if (capForPeriod > 0) {
      capTrack.style.display = 'block';
      const capPct = Math.min(100, Math.round((pNew / capForPeriod) * 100));
      capBar.style.width = capPct + '%';
      capBar.className = 'progress-fill' + (capPct >= 95 ? ' crit' : capPct >= 75 ? ' warn' : '');
      capText = ' · ' + capPct + '% of ' + fmt(capForPeriod) + ' cap';
    } else {
      capTrack.style.display = 'none';
    }

    document.getElementById('card-period-sub').textContent =
      fmt(pb.inputTokens) + ' in · ' + fmt(pb.outputTokens) + ' out · ' +
      fmt(pb.cacheReadTokens) + ' cache (' + cachePct(pb.inputTokens, pb.cacheReadTokens) + ' hit, ' +
      pb.steps + ' steps)' + capText;

    const br = s.burnRate || { newTokensPerMin15m: 0, newTokensPerHour60m: 0, stepsLast15m: 0 };
    const streakDays = s.heatmap ? s.heatmap.currentStreakDays : 0;
    document.getElementById('card-streak-badge').textContent = streakDays + 'd streak';
    document.getElementById('card-burn').textContent = fmt(br.newTokensPerMin15m) + ' /min';
    document.getElementById('card-burn-sub').textContent =
      '60m: ' + fmt(br.newTokensPerHour60m) + ' new · All-time: ' +
      fmt(s.allTime.inputTokens + s.allTime.outputTokens) + ' new (' + s.totalConversations + ' chats)';

    const costCard = document.getElementById('card-cost-wrap');
    if (showCostEstimates && periodObj.cost) {
      costCard.style.display = 'flex';
      document.getElementById('card-cost').textContent = fmtUsd(periodObj.cost.estimatedCostUsd);
      document.getElementById('card-cost-sub').textContent =
        'Cache saved ' + fmtUsd(periodObj.cost.cacheSavingsUsd) +
        ' (without cache: ' + fmtUsd(periodObj.cost.withoutCacheCostUsd) + ')';
    } else {
      costCard.style.display = 'none';
    }

    renderActivityChart(s);
    renderHeatmap(s);
    renderModels(s);
    renderSurfacesAndWorkspaces(s);
    renderConversations(s);
    renderSpikeInspector();
  }

  function closeOptionsMenu() {
    optionsMenuOpen = false;
    document.getElementById('options-menu').classList.remove('open');
    document.getElementById('btn-options').setAttribute('aria-expanded', 'false');
  }

  document.getElementById('btn-options').addEventListener('click', (e) => {
    e.stopPropagation();
    optionsMenuOpen = !optionsMenuOpen;
    document.getElementById('options-menu').classList.toggle('open', optionsMenuOpen);
    document.getElementById('btn-options').setAttribute('aria-expanded', optionsMenuOpen ? 'true' : 'false');
  });

  document.addEventListener('click', (e) => {
    if (!optionsMenuOpen) return;
    const menu = document.getElementById('options-menu');
    const btn = document.getElementById('btn-options');
    if (!menu.contains(e.target) && e.target !== btn) {
      closeOptionsMenu();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && optionsMenuOpen) {
      closeOptionsMenu();
    }
  });

  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.getAttribute('data-tab') || 'overview');
    });
  });

  document.getElementById('btn-refresh').addEventListener('click', () => {
    vscode.postMessage({ type: 'refresh' });
  });
  document.getElementById('btn-rescan-empty').addEventListener('click', () => {
    vscode.postMessage({ type: 'refresh' });
  });
  document.getElementById('btn-open-settings').addEventListener('click', () => {
    vscode.postMessage({ type: 'openSettings' });
  });
  document.getElementById('btn-menu-settings').addEventListener('click', () => {
    closeOptionsMenu();
    vscode.postMessage({ type: 'openSettings' });
  });
  document.getElementById('btn-menu-pricing').addEventListener('click', () => {
    closeOptionsMenu();
    vscode.postMessage({ type: 'openPricingSettings' });
  });
  document.getElementById('btn-edit-rates').addEventListener('click', () => {
    vscode.postMessage({ type: 'openPricingSettings' });
  });
  document.getElementById('btn-card-rates').addEventListener('click', () => {
    switchTab('models');
  });

  ['active', 'sinceReset', 'today', 'last7Days', 'both'].forEach((m) => {
    document.getElementById('mode-' + m).addEventListener('click', () => {
      currentMode = m;
      renderControlsState();
      vscode.postMessage({ type: 'setMode', mode: m });
    });
  });

  document.querySelectorAll('.period-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedPeriod = btn.getAttribute('data-period') || 'today';
      render();
    });
  });

  document.querySelectorAll('.chart-range-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      chartRange = btn.getAttribute('data-range') || '14d';
      renderControlsState();
      if (currentSnapshot) renderActivityChart(currentSnapshot);
    });
  });

  document.getElementById('btn-toggle-reset-drawer').addEventListener('click', () => {
    resetDrawerOpen = !resetDrawerOpen;
    const drawer = document.getElementById('reset-drawer');
    if (resetDrawerOpen) {
      populateResetDrawerFromConfig();
      drawer.classList.add('open');
    } else {
      drawer.classList.remove('open');
    }
  });

  document.getElementById('btn-mark-reset-quick').addEventListener('click', () => {
    vscode.postMessage({ type: 'markQuotaReset' });
  });

  document.querySelectorAll('.reset-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedResetMode = btn.getAttribute('data-schedule') || 'auto5h';
      syncResetDrawerFields();
    });
  });

  document.getElementById('q-cycle-preset').addEventListener('change', (e) => {
    const val = e.target.value;
    const customInput = document.getElementById('q-cycle-hours');
    if (val === 'custom') {
      customInput.style.display = 'inline-block';
    } else {
      customInput.style.display = 'none';
      customInput.value = val;
    }
  });

  document.getElementById('btn-apply-auto5h').addEventListener('click', () => {
    vscode.postMessage({ type: 'updateQuotaConfig', schedule: 'auto5h' });
    resetDrawerOpen = false;
    document.getElementById('reset-drawer').classList.remove('open');
  });

  document.getElementById('btn-apply-sync').addEventListener('click', () => {
    const presetVal = document.getElementById('q-cycle-preset').value;
    const cycleHours =
      presetVal === 'custom'
        ? Math.max(1, Math.min(720, Number(document.getElementById('q-cycle-hours').value) || 5))
        : Number(presetVal) || 5;
    const h = Math.max(0, Number(document.getElementById('q-next-h').value) || 0);
    const m = Math.max(0, Number(document.getElementById('q-next-m').value) || 0);
    const totalMins = Math.max(1, Math.round(h * 60 + m));
    vscode.postMessage({
      type: 'updateQuotaConfig',
      schedule: 'customCycle',
      cycleHours: cycleHours,
      nextResetInMinutes: totalMins
    });
    resetDrawerOpen = false;
    document.getElementById('reset-drawer').classList.remove('open');
  });

  document.getElementById('btn-apply-daily').addEventListener('click', () => {
    const parts = (document.getElementById('q-daily-time').value || '00:00').split(':');
    const resetHour = Math.max(0, Math.min(23, Number(parts[0]) || 0));
    const resetMinute = Math.max(0, Math.min(59, Number(parts[1]) || 0));
    vscode.postMessage({
      type: 'updateQuotaConfig',
      schedule: 'daily',
      resetHour: resetHour,
      resetMinute: resetMinute
    });
    resetDrawerOpen = false;
    document.getElementById('reset-drawer').classList.remove('open');
  });

  document.getElementById('btn-apply-weekly').addEventListener('click', () => {
    const resetWeekday = Math.max(0, Math.min(6, Number(document.getElementById('q-weekly-day').value) || 0));
    const parts = (document.getElementById('q-weekly-time').value || '09:00').split(':');
    const resetHour = Math.max(0, Math.min(23, Number(parts[0]) || 0));
    const resetMinute = Math.max(0, Math.min(59, Number(parts[1]) || 0));
    vscode.postMessage({
      type: 'updateQuotaConfig',
      schedule: 'weekly',
      resetWeekday: resetWeekday,
      resetHour: resetHour,
      resetMinute: resetMinute
    });
    resetDrawerOpen = false;
    document.getElementById('reset-drawer').classList.remove('open');
  });

  document.getElementById('btn-apply-manual-now').addEventListener('click', () => {
    vscode.postMessage({ type: 'markQuotaReset' });
    resetDrawerOpen = false;
    document.getElementById('reset-drawer').classList.remove('open');
  });

  document.getElementById('btn-apply-manual-custom').addEventListener('click', () => {
    const rawDt = document.getElementById('q-manual-dt').value;
    const parsedMs = rawDt ? Date.parse(rawDt) : NaN;
    if (Number.isFinite(parsedMs)) {
      vscode.postMessage({
        type: 'updateQuotaConfig',
        schedule: 'manual',
        manualResetAtMs: parsedMs
      });
      resetDrawerOpen = false;
      document.getElementById('reset-drawer').classList.remove('open');
    }
  });

  function togglePrivacy() {
    privacyMode = !privacyMode;
    vscode.postMessage({ type: 'setPrivacyMode', enabled: privacyMode });
    render();
  }

  document.getElementById('btn-privacy').addEventListener('click', togglePrivacy);
  document.getElementById('btn-privacy-off').addEventListener('click', () => {
    privacyMode = false;
    vscode.postMessage({ type: 'setPrivacyMode', enabled: false });
    render();
  });

  document.getElementById('btn-export-json').addEventListener('click', () => {
    closeOptionsMenu();
    vscode.postMessage({ type: 'exportData', format: 'json', anonymize: privacyMode });
  });

  document.getElementById('btn-export-csv').addEventListener('click', () => {
    closeOptionsMenu();
    vscode.postMessage({ type: 'exportData', format: 'csv', anonymize: privacyMode });
  });

  document.getElementById('btn-inspect-active').addEventListener('click', () => {
    if (currentSnapshot && currentSnapshot.active) {
      inspectedConversationId = currentSnapshot.active.id;
      switchTab('conversations');
      vscode.postMessage({
        type: 'inspectConversation',
        conversationId: currentSnapshot.active.id
      });
      renderConversations(currentSnapshot);
    }
  });

  document.getElementById('btn-close-inspector').addEventListener('click', () => {
    inspectedConversationId = null;
    currentDetail = null;
    renderSpikeInspector();
    if (currentSnapshot) renderConversations(currentSnapshot);
    vscode.postMessage({ type: 'closeInspector' });
  });

  document.getElementById('workspace-filter').addEventListener('change', (e) => {
    workspaceFilter = e.target.value;
    if (currentSnapshot) {
      renderConversations(currentSnapshot);
      renderSurfacesAndWorkspaces(currentSnapshot);
    }
  });

  document.getElementById('surface-filter').addEventListener('change', (e) => {
    surfaceFilter = e.target.value || 'ALL';
    if (currentSnapshot) renderConversations(currentSnapshot);
  });

  document.getElementById('search-input').addEventListener('input', (e) => {
    searchQuery = e.target.value || '';
    if (currentSnapshot) renderConversations(currentSnapshot);
  });

  document.getElementById('toggle-cache').addEventListener('click', (e) => {
    includeCacheInChart = !includeCacheInChart;
    e.currentTarget.textContent = 'Cache: ' + (includeCacheInChart ? 'ON' : 'OFF');
    if (currentSnapshot) renderActivityChart(currentSnapshot);
  });

  function handleHostMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'snapshot') {
      currentSnapshot = msg.snapshot;
      if (msg.mode) currentMode = msg.mode;
      if (typeof msg.privacyMode === 'boolean') privacyMode = msg.privacyMode;
      if (typeof msg.showCostEstimates === 'boolean') showCostEstimates = msg.showCostEstimates;
      if (msg.thresholds) thresholds = msg.thresholds;
      if (msg.caps) caps = msg.caps;
      if (msg.quotaConfig) quotaConfig = msg.quotaConfig;
      render();
    } else if (msg.type === 'conversationDetail') {
      const incoming = msg.detail || null;
      const shouldOpen = Boolean(msg.open);
      if (!shouldOpen && (!inspectedConversationId || !incoming || incoming.summary.id !== inspectedConversationId)) {
        return;
      }
      currentDetail = incoming;
      if (currentDetail) {
        inspectedConversationId = currentDetail.summary.id;
        if (shouldOpen) {
          switchTab('conversations');
        }
      }
      renderSpikeInspector();
      if (currentSnapshot) renderConversations(currentSnapshot);
      if (shouldOpen && currentDetail) {
        const sp = document.getElementById('spike-panel');
        if (sp) sp.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    } else if (msg.type === 'privacyState') {
      privacyMode = Boolean(msg.enabled);
      render();
    } else if (msg.type === 'hostNotice' && typeof msg.message === 'string') {
      showHostNotice(msg.message);
    }
  }

  window.addEventListener('message', (event) => {
    handleHostMessage(event.data);
  });

  if (typeof hostBridge.onMessage === 'function') {
    hostBridge.onMessage(handleHostMessage);
  }

  vscode.postMessage({ type: 'ready' });
})();
</script>
</body>
</html>`;
}
