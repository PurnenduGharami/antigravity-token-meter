# Changelog

All notable changes to **Antigravity Token Meter** are documented in this file.

## [1.2.0] - 2026-12-03

### Added
- **Antigravity App Plugin (MCP App):** Native MCP App (`surfaces/mcp/server.ts`, `surfaces/mcp/appBridge.ts`, `plugin/`) rendering the full 4-tab dashboard inside Antigravity's left sidebar (`Token Meter`), side pane `+` menu (`Token Meter`) with **0 agent tokens**, and via chat (`open_token_meter`), plus `npm run plugin:install` / `plugin:uninstall` scripts.
- **Terminal CLI (`antigravity-token-meter`):** Instant terminal summary (`surfaces/cli/cli.ts`, `surfaces/cli/formatter.ts`) with `--period`, `--watch`, `--inspect <active|id>`, `--json`, `--csv [conversations|daily|models]`, `--privacy`, `--reset-now`, and `--brain-path` (**0 agent tokens, 0 IDE, 0 network**).
- **Standalone Local Web Dashboard (`--serve`):** Full interactive browser dashboard (`surfaces/web/server.ts`, `surfaces/web/webBridge.ts`) bound strictly to `127.0.0.1` with Host/Origin validation and per-session `X-ATM-Token` CSRF protection (**0 agent tokens, 0 IDE**).
- **Shared Multi-Host Dashboard & Runtime:** Updated `src/ui/webviewHtml.ts` to support `vscode`, `mcp-app`, and `web` host modes while preserving strict CSP (`default-src 'none'`) and zero network calls in `src/`. Added `surfaces/shared/runtime.ts` for shared standalone scanning, quota config persistence, and exports.
- **Expanded Tests & Release Artifacts:** Added `test/cli.test.ts`, `test/webServer.test.ts`, `test/mcpServer.test.ts`, extended `test/compliance.test.ts` and `test/webview.test.ts`, and updated `.github/workflows/release.yml` to publish the Antigravity App plugin `.zip` alongside the `.vsix`.

## [1.1.1] - 2026-12-01

### Changed & Fixed
- **Clean 4-Tab Dashboard Architecture:** Reorganized the dashboard into four focused tabs (**Overview**, **Conversations**, **Models & Pricing**, **History**) with an **Options ▾** popover menu in the header, compact Period switcher, and dynamic surface filter.
- **Accurate Per-Model Pricing & Rate Visibility:** Updated built-in Pro vs Flash API-equivalent rate presets (`gemini-4-neon`, `gemini-4-hydrogen`, `gemini-4-argon`, `gemini-4-carbon`, `claude-opus`/`sonnet`/`haiku`, `gemini-flash`) and fixed per-model USD calculation so each model row uses its own exact rates instead of proportional total-token averaging, plus a live Rate column and **Edit Rates** shortcut.
- **Smart Quota Reset Detection & Countdown Sync:** Added `auto5h` session block auto-detection (default), `customCycle` countdown sync (`"Next reset in Xh Ym"` across 5h/24h/7d/custom cycles), minute-precision Daily/Weekly reset times, an inline collapsible **Reset Drawer**, and an interactive QuickPick (`Antigravity Token Meter: Configure Quota Reset Window`).
- **Fixed Spike Inspector Auto-Reopen Bug:** Closing the Spike Inspector now notifies the extension host (`closeInspector`) and ignores background poll updates unless explicitly opened, so a closed inspector never pops back open on the next refresh.

## [1.1.0] - 2026-12-01

### Added
- **Time-Window & Quota Reset Tracking:** Switch across **Since Reset**, **Last 5h**, **Today**, **Last 7d**, **Last 30d**, and **All Time** directly in the Dashboard and Status Bar (`sinceReset`, `last7Days`). Includes 1-click **Mark Reset Now** plus automatic **Manual**, **Rolling 5h**, **Daily**, and **Weekly** reset schedules.
- **Soft Cap Progress Bars:** Optional `dailySoftCapTokens` and `resetCycleSoftCapTokens` settings with visual progress bars and status bar saturation alerts.
- **Live Burn Rate & 24h Hourly Chart:** Real-time 15-minute / 60-minute token burn rate (`tokens/min`, `tokens/hr`) plus a `24h` | `7d` | `14d` | `30d` activity chart switcher.
- **365-Day Activity Heatmap & Streaks:** GitHub-style 365-day contribution heatmap with current streak, longest streak, peak day, and busiest hour analytics.
- **Local API-Equivalent Cost & Prompt Cache Savings:** Offline estimate of API-equivalent cost and dollars saved via prompt caching, customizable via `antigravityTokenMeter.modelPricing` (zero network calls).
- **Subagent Rollup:** Links `invoke_subagent` child transcripts to parent conversations (`+N sub` badges and Spike Inspector breakdown) without double-counting global totals.
- **Dockable Sidebar Mini-Panel (`Live Meter`):** Compact Activity Bar view showing live context health, Since Reset / Last 5h / Today / Last 7d tiles, burn rate, and quick actions.
- **Zero-Config Onboarding & Remote-SSH/WSL Support:** Added `extensionKind: ["ui", "workspace"]` so Remote/WSL windows read local `~/.gemini/` logs automatically, plus an empty-state setup card with 1-click Brain Paths configuration.

## [1.0.0] - 2026-11-30

### Added
- **TypeScript + esbuild Bundle:** Migrated from the v1.0 JavaScript prototype to strict TypeScript (`src/`) bundled via `esbuild` into a single `dist/extension.js` with zero runtime `node_modules`.
- **Conversation Drill-Down & Token Spike Inspector:** Click any conversation (or "Inspect Context Spikes") to view a turn-by-turn context growth chart, step delta table, compaction detection, and proportional blame attribution to preceding `PLANNER_RESPONSE.tool_calls`.
- **Context Saturation Colors & `/compact` Nudge:** Configurable warning (`100k`) and critical (`200k`) context thresholds using VS Code status bar `ThemeColor` backgrounds and optional non-intrusive `/compact` nudge notifications.
- **Multi-Window Workspace Auto-Detection & Filtering:** Matches open document metadata and tool call paths against `vscode.workspace.workspaceFolders` so each IDE window can prioritize its own repository's active chat, plus a workspace breakdown and filter in the dashboard.
- **Multi-Surface Scanning & Custom Paths:** Auto-discovers `~/.gemini/antigravity/brain` (`App`), `~/.gemini/antigravity-ide/brain` (`IDE`), `~/.gemini/antigravity-cli/brain` (`CLI`), and custom `antigravityTokenMeter.brainPaths` entries (with `~` expansion).
- **1-Click Privacy / Screenshot Mode:** Masks conversation titles (`Chat #1`), workspace names (`Workspace A`), and tool call file targets for safe screenshots and screen sharing.
- **Anonymized CSV / JSON Export:** Export usage summaries, daily series, model breakdowns, and conversation stats to JSON or CSV with optional anonymization and zero local paths.
- **Automated Test Suite & CI/CD:** Added `vitest` unit tests, static compliance audit tests, ESLint + TypeScript checks, cross-platform GitHub Actions CI, and tag-triggered VSIX release workflows.
