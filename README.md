<div align="center">
  <img src="media/icon.png" alt="Antigravity Token Meter icon" width="96" height="96" />
  <h1>Antigravity Token Meter</h1>
  <p>
    <strong>A fast, 100% read-only, open-source token &amp; quota telemetry extension for Antigravity IDE.</strong><br />
    Live context gauge · Smart quota reset tracking · Turn-by-turn Spike Inspector · 365-day heatmap · Offline API-eq cost estimator
  </p>
  <p>
    <a href="https://open-vsx.org/extension/purnendugharami/antigravity-token-meter"><img src="https://img.shields.io/open-vsx/v/purnendugharami/antigravity-token-meter?label=Open%20VSX&color=2563eb" alt="Open VSX Version" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-22c55e" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Agent%20Tokens-0-22c55e" alt="0 Agent Tokens" />
    <img src="https://img.shields.io/badge/Network%20Requests-0-22c55e" alt="0 Network Requests" />
  </p>
</div>

---

Track how many tokens your AI sessions are burning, when your next quota reset happens, which tool call caused a context window spike, and how much prompt caching is saving you — **directly inside the IDE with zero agent tokens spent and zero network calls.**

## Install in 30 Seconds

1. **Antigravity IDE / Open VSX Marketplace (Recommended)**
   - Open Extensions (`Ctrl+Shift+X` / `Cmd+Shift+X`), search **Antigravity Token Meter**, and click **Install**.
   - Or install directly from the [Open VSX Registry](https://open-vsx.org/extension/purnendugharami/antigravity-token-meter).
2. **From `.vsix` via GUI (Zero Terminal Commands)**
   - Download `antigravity-token-meter-1.1.1.vsix` from [GitHub Releases](https://github.com/PurnenduGharami/antigravity-token-meter/releases/latest).
   - Open Extensions → click the `...` menu (top-right) → **Install from VSIX...** → choose the downloaded file.
3. **From `.vsix` via CLI (Windows / macOS / Linux)**
   ```bash
   antigravity-ide --install-extension antigravity-token-meter-1.1.1.vsix --force
   ```

> **Upgrading from an early prototype (`local.antigravity-token-meter`)?** Uninstall the prototype once so two status bar meters do not run side by side:
> `antigravity-ide --uninstall-extension local.antigravity-token-meter`

---

## 100% ToS-Safe, Zero Agent Tokens & Zero Network

| Guarantee | How It Works |
| --- | --- |
| **0 Agent Tokens** | Pure TypeScript + VS Code extension code. Never injects prompts, skills, MCP tools, or agent turns. |
| **0 Network Requests** | Zero `fetch`, `http`/`https`, `WebSocket`, telemetry, or update checks. Webview CSP is locked to `default-src 'none'`. |
| **0 OAuth / RPC Access** | Never reads credential files or contacts Antigravity backend or Language Server RPC services. |
| **Strictly Read-Only Logs** | Opens local `transcript.jsonl` files only with `'r'` permissions; persistent cache lives solely in VS Code `globalStorageUri`. |
| **Official APIs Only** | Uses only documented VS Code extension APIs (`StatusBarItem`, `WebviewPanel`, `WebviewViewProvider`, `workspace`, `commands`). |

---

## Features

### 4-Tab Dashboard Architecture
- **Overview:** Active Chat Context gauge (`Healthy` / `High` / `Critical`), Period Usage with optional soft-cap progress bar, 15m/60m live Burn Rate & Streak badge, offline API-Eq Estimate (with 1-click `Rates →` jump), and an interactive `24h` / `7d` / `14d` / `30d` stacked chart (toggle Cache Read bars on/off).
- **Conversations & Spike Inspector:** Search across conversations, workspaces, and models; filter by workspace or active surface. Click any conversation (or any spawned subagent chip) to inspect turn-by-turn context growth, step deltas, compaction events, and proportional blame attribution to preceding `PLANNER_RESPONSE.tool_calls`.
- **Models & Pricing:** Period cost summary (**Estimated API-Eq**, **Prompt Cache Saved**, **Without Cache**), exact per-model USD & applied `$/1M` rates (`input / cache / output`), 1-click **Edit Rates** shortcut, plus Workspaces & Surfaces rollups.
- **History:** 365-day GitHub-style contribution heatmap, active days, current/longest streaks, peak usage day, and busiest coding hour.

### Smart Quota Reset Windows
Track your **Since Reset** window across every workflow using the inline **Configure Reset ▾** drawer or Command Palette:
- **Auto 5h Session (Default):** Automatically detects 5-hour session blocks from transcript timestamps and shows remaining block time.
- **Sync Countdown:** Enter `"Next reset in Xh Ym"` to lock onto your Antigravity UI reset countdown across `5h`, `24h`, `7d`, or custom-hour cycles.
- **Daily & Weekly Schedules:** Minute-precision local reset times (`HH:MM`, plus weekday for Weekly).
- **Manual Reset & Rolling 5h:** 1-click **Reset Now** marker (or custom start timestamp) and sliding 5-hour lookback.
- **Soft Cap Bars:** Set `dailySoftCapTokens` or `resetCycleSoftCapTokens` for visual progress bars and status bar saturation alerts.

### Live Status Bar & Dockable Sidebar (`Live Meter`)
- Cycle status bar displays across `active`, `sinceReset`, `today`, `last7Days`, and `both`.
- Automatic `ThemeColor` warning (`100k`) and critical (`200k`) backgrounds, plus an optional non-intrusive `/compact` nudge toast when crossing thresholds.
- Includes a dockable **Live Meter** Activity Bar panel for at-a-glance context health, period tiles (`Since Reset`, `Last 5h`, `Today`, `Last 7d`), burn pace, and quick reset controls.

### Privacy-First & Multi-Surface
- **1-Click Privacy / Screenshot Mode:** Instantly masks conversation titles (`Chat #1`), workspace names (`Workspace A`), and tool call file targets across dashboards, tooltips, and exports.
- **Anonymized JSON / CSV Exports:** Export full summaries or CSV datasets (`conversations`, `daily`, `models`) with formula-injection neutralization and zero filesystem paths.
- **Multi-Surface & Remote-SSH / WSL Ready:** Auto-discovers **Antigravity App** (`~/.gemini/antigravity/brain`), **Antigravity IDE** (`~/.gemini/antigravity-ide/brain`), **Antigravity CLI** (`~/.gemini/antigravity-cli/brain`), and custom `brainPaths` (with `~` expansion), running on the UI host via `extensionKind: ["ui", "workspace"]`.

---

## Performance

Built for huge histories using chunked incremental byte-offset scanning, fast line pre-filtering, and atomic disk caching in VS Code `globalStorageUri`:
- **~429 ms** cold scan across ~300 transcript files (~161 conversations)
- **~7 ms** incremental warm scan on subsequent updates

## Known Limitation

- **Tracks Chat & Agent turns only:** Metrics are parsed strictly from local `transcript.jsonl` logs. Passive **Tab Autocomplete** suggestions are not written to `transcript.jsonl` on disk and are excluded.

---

## Commands

Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run:

- `Antigravity Token Meter: Open Dashboard`
- `Antigravity Token Meter: Refresh Now`
- `Antigravity Token Meter: Cycle Status Bar Mode`
- `Antigravity Token Meter: Configure Quota Reset Window`
- `Antigravity Token Meter: Mark Quota Reset Now`
- `Antigravity Token Meter: Export Usage Data`
- `Antigravity Token Meter: Toggle Privacy / Screenshot Mode`
- `Antigravity Token Meter: Open Extension Settings`

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `antigravityTokenMeter.statusBarMode` | `"active"` | `"active"`, `"today"`, `"sinceReset"`, `"last7Days"`, or `"both"` |
| `antigravityTokenMeter.pollIntervalMs` | `3000` | Focused polling interval in milliseconds (minimum `1000`) |
| `antigravityTokenMeter.brainPaths` | `[]` | Additional Antigravity `brain` directories to scan (supports `~`) |
| `antigravityTokenMeter.contextWarningThreshold` | `100000` | Context token count for warning highlight & optional `/compact` nudge |
| `antigravityTokenMeter.contextCriticalThreshold` | `200000` | Context token count for critical highlight |
| `antigravityTokenMeter.enableCompactNudge` | `true` | Show non-intrusive `/compact` nudge when active context crosses thresholds |
| `antigravityTokenMeter.prioritizeWorkspaceChat` | `true` | Prioritize the most recent chat matching the current IDE workspace |
| `antigravityTokenMeter.spikeThresholdTokens` | `15000` | Single-turn delta above which a step is flagged as a context spike |
| `antigravityTokenMeter.quotaResetSchedule` | `"auto5h"` | `"auto5h"`, `"customCycle"`, `"daily"`, `"weekly"`, `"manual"`, or `"rolling5h"` |
| `antigravityTokenMeter.quotaResetHour` | `0` | Local hour (`0`–`23`) for daily or weekly quota resets |
| `antigravityTokenMeter.quotaResetMinute` | `0` | Local minute (`0`–`59`) for daily or weekly quota resets |
| `antigravityTokenMeter.quotaResetWeekday` | `1` | Day of week (`0` = Sun .. `6` = Sat) for weekly quota resets |
| `antigravityTokenMeter.quotaCycleHours` | `5` | Cycle length in hours (`1`–`720`) used by Sync Countdown mode |
| `antigravityTokenMeter.dailySoftCapTokens` | `0` | Optional daily new-token soft cap (`0` disables bar & warning) |
| `antigravityTokenMeter.resetCycleSoftCapTokens` | `0` | Optional reset-cycle new-token soft cap (`0` disables bar & warning) |
| `antigravityTokenMeter.showCostEstimates` | `true` | Show offline API-equivalent cost & prompt-cache savings estimates |
| `antigravityTokenMeter.modelPricing` | `{}` | Per-model USD/1M overrides (`inputPer1M`, `cacheReadPer1M`, `outputPer1M`) |

---

## Build from Source

Requires **Node.js >= 22** and **npm**.

```bash
git clone https://github.com/PurnenduGharami/antigravity-token-meter.git
cd antigravity-token-meter
npm install
npm run lint
npm run typecheck
npm test
npm run build
npm run package
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for architecture & ToS compliance guidelines, [CHANGELOG.md](CHANGELOG.md) for release notes, and [LICENSE](LICENSE) (MIT).
