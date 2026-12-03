<div align="center">
  <img src="media/icon.png" alt="Antigravity Token Meter icon" width="96" height="96" />
  <h1>Antigravity Token Meter</h1>
  <p>
    <strong>100% local, read-only LLM token &amp; quota telemetry across Antigravity App, Antigravity IDE, your Browser, and your Terminal.</strong><br />
    Live context gauge · Smart quota reset tracking · Turn-by-turn Spike Inspector · 365-day heatmap · Offline API-eq cost estimator
  </p>
  <p>
    <a href="https://open-vsx.org/extension/purnendugharami/antigravity-token-meter"><img src="https://img.shields.io/open-vsx/v/purnendugharami/antigravity-token-meter?label=Open%20VSX&color=2563eb" alt="Open VSX Version" /></a>
    <a href="https://github.com/PurnenduGharami/antigravity-token-meter/releases/latest"><img src="https://img.shields.io/github/v/release/PurnenduGharami/antigravity-token-meter?label=GitHub%20Release&color=818cf8" alt="GitHub Release" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-22c55e" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Agent%20Tokens-0-22c55e" alt="0 Agent Tokens" />
    <img src="https://img.shields.io/badge/Outbound%20Network-0-22c55e" alt="0 Outbound Network" />
  </p>
</div>

---

Track how many tokens your AI sessions are burning, when your next quota reset happens, which tool call caused a context window spike, and how much prompt caching is saving you — **without ever having to open the IDE if you don't want to.**

All four surfaces share the same local incremental log scanner ([`src/scanner/transcriptScanner.ts`](src/scanner/transcriptScanner.ts)), analytics engine ([`src/analytics/`](src/analytics/)), and 4-tab dashboard UI ([`src/ui/webviewHtml.ts`](src/ui/webviewHtml.ts)) reading `~/.gemini/antigravity/brain` (App), `~/.gemini/antigravity-ide/brain` (IDE), `~/.gemini/antigravity-cli/brain` (CLI), and custom `brainPaths`.

---

## Choose Your Surface (Which One Should I Use?)

| Surface | Where It Runs | Agent Tokens | Network Profile | Best For |
| --- | --- | --- | --- | --- |
| **[1. Antigravity App Plugin (MCP App)](#1-antigravity-app-plugin-mcp-app)** | Inside **Antigravity App** (Left Sidebar, Side Pane `+` menu, or Chat) | **0** via Sidebar / `+` menu *(small turn only if called from chat)* | **0 network** (stdio MCP + `postMessage` iframe) | Checking live usage **right inside Antigravity App** without switching windows |
| **[2. Antigravity IDE / VS Code Extension](#2-antigravity-ide--vs-code-extension)** | Inside **Antigravity IDE** / **VS Code** (Status Bar, Sidebar, Editor Tab) | **0** | **0 network** (pure VS Code webview) | Always-on status bar meter, `/compact` nudge toasts, and IDE workspace focus |
| **[3. Standalone Local Web Dashboard](#3-standalone-local-web-dashboard-localhost)** | Your **web browser** via local server (`127.0.0.1`) | **0** | **Localhost `127.0.0.1` only** (CSRF-protected, 0 external calls) | Full 4-tab interactive dashboard & Spike Inspector **with 0 IDE and 0 agent overhead** |
| **[4. Terminal CLI](#4-terminal-cli)** | Any **terminal / shell** | **0** | **0 network** | Instant terminal checks (`--watch`), inspecting spikes (`--inspect active`), or piping `--json` / `--csv` |

---

## Quick Links

- **Source Repository:** [github.com/PurnenduGharami/antigravity-token-meter](https://github.com/PurnenduGharami/antigravity-token-meter)
- **Open VSX Marketplace (IDE Extension):** [open-vsx.org/extension/purnendugharami/antigravity-token-meter](https://open-vsx.org/extension/purnendugharami/antigravity-token-meter)
- **Latest Releases (`.vsix` & Plugin `.zip`):** [github.com/PurnenduGharami/antigravity-token-meter/releases/latest](https://github.com/PurnenduGharami/antigravity-token-meter/releases/latest)
- **Plugin Bundle Directory:** [`plugin/`](plugin/)
- **Release Notes:** [CHANGELOG.md](CHANGELOG.md)
- **Architecture & ToS Guidelines:** [CONTRIBUTING.md](CONTRIBUTING.md)
- **Bug Reports & Feature Requests:** [GitHub Issues](https://github.com/PurnenduGharami/antigravity-token-meter/issues)

---

## Where Is What (Repository Map)

| Path | What It Contains |
| --- | --- |
| [`src/extension.ts`](src/extension.ts) | VS Code / Antigravity IDE extension entrypoint (status bar, sidebar, commands, settings) |
| [`src/scanner/`](src/scanner/) | Incremental byte-offset `transcript.jsonl` scanner ([`transcriptScanner.ts`](src/scanner/transcriptScanner.ts)), types ([`types.ts`](src/scanner/types.ts)), workspace matcher ([`workspaceMatcher.ts`](src/scanner/workspaceMatcher.ts)) |
| [`src/analytics/`](src/analytics/) | Aggregator ([`aggregator.ts`](src/analytics/aggregator.ts)), spike detector ([`spikeDetector.ts`](src/analytics/spikeDetector.ts)), time windows ([`timeWindows.ts`](src/analytics/timeWindows.ts)), cost estimator ([`costEstimator.ts`](src/analytics/costEstimator.ts)), CSV/JSON exporter ([`exporter.ts`](src/analytics/exporter.ts)) |
| [`src/ui/`](src/ui/) | Shared 4-tab dashboard HTML ([`webviewHtml.ts`](src/ui/webviewHtml.ts)), IDE webview panel ([`dashboardPanel.ts`](src/ui/dashboardPanel.ts)), IDE sidebar ([`sidebarView.ts`](src/ui/sidebarView.ts)), status bar ([`statusBar.ts`](src/ui/statusBar.ts)) |
| [`surfaces/shared/`](surfaces/shared/) | Shared standalone runtime ([`runtime.ts`](surfaces/shared/runtime.ts)) & bridge message types ([`bridgeTypes.ts`](surfaces/shared/bridgeTypes.ts)) used by MCP App, CLI, and Local Web UI |
| [`surfaces/mcp/`](surfaces/mcp/) | Antigravity MCP App stdio server ([`server.ts`](surfaces/mcp/server.ts)) and `@modelcontextprotocol/ext-apps` iframe bridge ([`appBridge.ts`](surfaces/mcp/appBridge.ts)) |
| [`surfaces/web/`](surfaces/web/) | Hardened `127.0.0.1` loopback HTTP server ([`server.ts`](surfaces/web/server.ts)) and browser bridge ([`webBridge.ts`](surfaces/web/webBridge.ts)) |
| [`surfaces/cli/`](surfaces/cli/) | Terminal CLI entrypoint ([`cli.ts`](surfaces/cli/cli.ts)) and ANSI table/gauge formatter ([`formatter.ts`](surfaces/cli/formatter.ts)) |
| [`plugin/`](plugin/) | Antigravity App plugin manifest ([`plugin.json`](plugin/plugin.json)), MCP server config ([`mcp_config.json`](plugin/mcp_config.json)), logo ([`assets/logo.svg`](plugin/assets/logo.svg)), and [plugin README](plugin/README.md) |
| [`scripts/install-plugin.mjs`](scripts/install-plugin.mjs) | Cross-platform installer/uninstaller for `~/.gemini/config/plugins/antigravity-token-meter/` |
| [`test/`](test/) | Vitest unit, integration, and static compliance tests ([`compliance.test.ts`](test/compliance.test.ts), [`mcpServer.test.ts`](test/mcpServer.test.ts), [`webServer.test.ts`](test/webServer.test.ts), [`cli.test.ts`](test/cli.test.ts)) |
| [`.github/workflows/`](.github/workflows/) | Cross-platform CI ([`ci.yml`](.github/workflows/ci.yml)) and tag-triggered VSIX + Plugin release ([`release.yml`](.github/workflows/release.yml)) |

---

## How to Use Each Surface

### 1. Antigravity App Plugin (MCP App)

Use the full 4-tab Token Meter dashboard **directly inside Antigravity App** — no IDE window required.

#### Install
Requires **Node.js >= 22**:

**Option A — From Source (Recommended):**
```bash
git clone https://github.com/PurnenduGharami/antigravity-token-meter.git
cd antigravity-token-meter
npm install
npm run build
npm run plugin:install
```
This installs the bundled plugin into `~/.gemini/config/plugins/antigravity-token-meter/` (and registers the local stdio MCP server `token-meter`).

**Option B — From GitHub Releases Archive:**
1. Download `antigravity-token-meter-plugin-v*.zip` from [GitHub Releases](https://github.com/PurnenduGharami/antigravity-token-meter/releases/latest).
2. Extract it into `~/.gemini/config/plugins/antigravity-token-meter/`.

#### How to Open (0 Agent Tokens)
- **Full-Page Sidebar:** Click **Token Meter** in Antigravity's left sidebar.
- **Side Pane (`+` Menu):** Open the side pane **`+`** menu and select **Token Meter** to keep the live meter docked beside your active chat (auto-refreshes every 5 seconds while visible, spending **0 agent tokens**).
- **Via Chat (Optional):** Ask *"Open Token Meter and summarize my token usage since reset"* — calls `open_token_meter` and renders the interactive view inline/side-pane plus a text summary.

To remove the plugin later:
```bash
npm run plugin:uninstall
```

---

### 2. Antigravity IDE / VS Code Extension

Best when you want an **always-on Status Bar gauge**, automatic `/compact` nudge toasts, and IDE workspace chat prioritization.

1. **Antigravity IDE / Open VSX Marketplace (Recommended):**
   - Open Extensions (`Ctrl+Shift+X` / `Cmd+Shift+X`), search **Antigravity Token Meter**, and click **Install**.
   - Or install from the [Open VSX Registry](https://open-vsx.org/extension/purnendugharami/antigravity-token-meter).
2. **From `.vsix` via GUI (Zero Terminal Commands):**
   - Download `antigravity-token-meter-*.vsix` from [GitHub Releases](https://github.com/PurnenduGharami/antigravity-token-meter/releases/latest).
   - Open Extensions → click the `...` menu (top-right) → **Install from VSIX...** → choose the downloaded file.
3. **From `.vsix` via CLI (Windows / macOS / Linux):**
   ```bash
   antigravity-ide --install-extension antigravity-token-meter-1.2.0.vsix --force
   ```

> **Upgrading from an early prototype (`local.antigravity-token-meter`)?** Uninstall the prototype once so two status bar meters do not run side by side:
> `antigravity-ide --uninstall-extension local.antigravity-token-meter`

---

### 3. Standalone Local Web Dashboard (`localhost`)

Best when you want the **full 4-tab interactive browser UI** (charts, 365-day heatmap, Spike Inspector, CSV/JSON download, Quota Reset drawer) completely outside Antigravity IDE with **0 agent tokens**.

```bash
# From the cloned repo (after npm install && npm run build):
npm run web

# Or if linked globally (`npm link`) / via binary:
antigravity-token-meter --serve
```

Useful options:
- `antigravity-token-meter --serve --port 4500` — choose a custom loopback port (default `4317`, `0` for random free port).
- `antigravity-token-meter --serve --no-open` — print the `http://127.0.0.1:<port>` URL without auto-opening a browser tab.
- **Security:** Binds strictly to `127.0.0.1` (never `0.0.0.0`), rejects non-localhost `Host` / `Origin` headers (DNS-rebinding protection), and requires a per-session `X-ATM-Token` CSRF header on all `/api/*` requests.

---

### 4. Terminal CLI

Best for **instant checks** from any terminal, automated scripts, or live watching in a split pane (**0 agent tokens, 0 IDE, 0 network**).

```bash
# Run from the repo (after npm install && npm run build):
npm run cli

# Or link globally once so `antigravity-token-meter` works anywhere:
npm link
antigravity-token-meter
```

Common commands:
```bash
antigravity-token-meter                          # Compact dashboard summary (Today)
antigravity-token-meter --period sinceReset      # Focus on current quota reset window
antigravity-token-meter --watch                  # Live auto-refresh every 3s (or --watch 5)
antigravity-token-meter --inspect active         # Turn-by-turn Spike Inspector for active chat
antigravity-token-meter --privacy                # Mask chat titles, workspaces, and file paths
antigravity-token-meter --json                   # Export full JSON snapshot to stdout
antigravity-token-meter --csv models             # Export CSV (conversations | daily | models)
antigravity-token-meter --reset-now              # Mark manual quota reset timestamp right now
antigravity-token-meter --brain-path ~/alt-brain # Scan an additional brain directory
antigravity-token-meter --help                   # Show all CLI flags
```

> **Shared Standalone State:** The Antigravity App Plugin (`~/.gemini/config/plugins/...` or `${PLUGIN_DATA}`), Local Web Dashboard, and CLI persist their cache/quota state outside `~/.gemini/` (default `~/.antigravity-token-meter/`, or `${PLUGIN_DATA}` for the plugin).

---

## Privacy, Security & ToS Guarantees

| Guarantee | How It Works |
| --- | --- |
| **0 Agent Tokens** | IDE extension, CLI, Local Web Dashboard, and Antigravity sidebar/`+` panel views never invoke agent turns or inject prompts. |
| **0 Outbound Network** | Zero external `fetch`, `http`/`https`, `WebSocket`, telemetry, or update checks. IDE & MCP App CSPs are locked to `default-src 'none'`; Local Web Dashboard binds only to `127.0.0.1` with `connect-src 'self'`. |
| **0 OAuth / RPC Access** | Never reads credential files or contacts Antigravity backend or Language Server RPC services. |
| **Strictly Read-Only Logs** | Opens local `transcript.jsonl` files only with `'r'` permissions; never writes inside `~/.gemini/` brain folders. |
| **Automated Static Audit** | [`test/compliance.test.ts`](test/compliance.test.ts) verifies zero network imports/calls in `src/` and `surfaces/{shared,cli,mcp}`, strict `127.0.0.1` binding in `surfaces/web`, and zero unsafe DOM sinks (`innerHTML`, `document.write`) everywhere. |

---

## Features

### 4-Tab Dashboard Architecture
- **Overview:** Active Chat Context gauge (`Healthy` / `High` / `Critical`), Period Usage with optional soft-cap progress bar, 15m/60m live Burn Rate & Streak badge, offline API-Eq Estimate (with 1-click `Rates →` jump), and an interactive `24h` / `7d` / `14d` / `30d` stacked chart (toggle Cache Read bars on/off).
- **Conversations & Spike Inspector:** Search across conversations, workspaces, and models; filter by workspace or active surface. Click any conversation (or any spawned subagent chip) to inspect turn-by-turn context growth, step deltas, compaction events, and proportional blame attribution to preceding `PLANNER_RESPONSE.tool_calls`.
- **Models & Pricing:** Period cost summary (**Estimated API-Eq**, **Prompt Cache Saved**, **Without Cache**), exact per-model USD & applied `$/1M` rates (`input / cache / output`), plus Workspaces & Surfaces rollups.
- **History:** 365-day GitHub-style contribution heatmap, active days, current/longest streaks, peak usage day, and busiest coding hour.

### Smart Quota Reset Windows
Track your **Since Reset** window across every surface using the inline **Configure Reset ▾** drawer (or IDE Command Palette / CLI `--reset-now`):
- **Auto 5h Session (Default):** Automatically detects 5-hour session blocks from transcript timestamps and shows remaining block time.
- **Sync Countdown:** Enter `"Next reset in Xh Ym"` to lock onto your Antigravity UI reset countdown across `5h`, `24h`, `7d`, or custom-hour cycles.
- **Daily & Weekly Schedules:** Minute-precision local reset times (`HH:MM`, plus weekday for Weekly).
- **Manual Reset & Rolling 5h:** 1-click **Reset Now** marker (or custom start timestamp) and sliding 5-hour lookback.
- **Soft Cap Bars:** Set `dailySoftCapTokens` or `resetCycleSoftCapTokens` (in IDE settings) for visual progress bars and status bar saturation alerts.

### Live Status Bar & Dockable Sidebar (IDE Extension)
- Cycle status bar displays across `active`, `sinceReset`, `today`, `last7Days`, and `both`.
- Automatic `ThemeColor` warning (`100k`) and critical (`200k`) backgrounds, plus an optional non-intrusive `/compact` nudge toast when crossing thresholds.
- Includes a dockable **Live Meter** Activity Bar panel for at-a-glance context health, period tiles (`Since Reset`, `Last 5h`, `Today`, `Last 7d`), burn pace, and quick reset controls.

### Privacy-First & Multi-Surface
- **1-Click Privacy / Screenshot Mode:** Instantly masks conversation titles (`Chat #1`), workspace names (`Workspace A`), and tool call file targets across dashboards, tooltips, CLI output, and exports.
- **Anonymized JSON / CSV Exports:** Export full summaries or CSV datasets (`conversations`, `daily`, `models`) with formula-injection neutralization and zero filesystem paths.
- **Multi-Surface & Remote-SSH / WSL Ready:** Auto-discovers **Antigravity App** (`~/.gemini/antigravity/brain`), **Antigravity IDE** (`~/.gemini/antigravity-ide/brain`), **Antigravity CLI** (`~/.gemini/antigravity-cli/brain`), and custom `brainPaths` (with `~` expansion), running on the UI host via `extensionKind: ["ui", "workspace"]`.

---

## Performance

Built for huge histories using chunked incremental byte-offset scanning, fast line pre-filtering, and atomic disk caching:
- **~429 ms** cold scan across ~300 transcript files (~161 conversations)
- **~7 ms** incremental warm scan on subsequent updates

## Known Limitation

- **Tracks Chat & Agent turns only:** Metrics are parsed strictly from local `transcript.jsonl` logs. Passive **Tab Autocomplete** suggestions are not written to `transcript.jsonl` on disk and are excluded.

---

## IDE Commands & Settings

Open the IDE Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run:

- `Antigravity Token Meter: Open Dashboard`
- `Antigravity Token Meter: Refresh Now`
- `Antigravity Token Meter: Cycle Status Bar Mode`
- `Antigravity Token Meter: Configure Quota Reset Window`
- `Antigravity Token Meter: Mark Quota Reset Now`
- `Antigravity Token Meter: Export Usage Data`
- `Antigravity Token Meter: Toggle Privacy / Screenshot Mode`
- `Antigravity Token Meter: Open Extension Settings`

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
npm run package          # Build .vsix for Antigravity IDE / VS Code
npm run plugin:install   # Install Antigravity App MCP plugin locally
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for architecture & ToS compliance guidelines, [CHANGELOG.md](CHANGELOG.md) for release notes, and [LICENSE](LICENSE) (MIT).
