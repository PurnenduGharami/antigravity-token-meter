# Contributing to Antigravity Token Meter

Thank you for helping improve **Antigravity Token Meter**!

## Non-Negotiable Architecture & ToS Rules

Every pull request **must** preserve all compliance invariants (enforced by [`test/compliance.test.ts`](test/compliance.test.ts)):

1. **0 Agent Tokens (IDE, CLI, Local Web, & Sidebar/Pane Plugin UIs):** Never inject prompts, skills, or agent turns from background polling or UI views.
2. **0 Outbound Network Requests:**
   - `src/` and `surfaces/{shared,cli,mcp}/` must contain **zero** network imports or APIs (`fetch`, `http`/`https`, `net`, `WebSocket`, `XMLHttpRequest`).
   - `surfaces/web/` must bind strictly to `'127.0.0.1'` (never `'0.0.0.0'`), serve only same-origin `/api/*` endpoints protected by `Host`/`Origin` validation + `X-ATM-Token` CSRF tokens, and make zero external requests.
   - Keep Webview & MCP App CSP locked (`default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-...'`).
3. **0 OAuth / Backend / Language Server RPC Access:** Never read credential files or call Antigravity backend/Language Server endpoints.
4. **Strictly Read-Only on Antigravity Logs:** Open `transcript.jsonl` files only with `'r'` (`fs.promises.open(filePath, 'r')`). Never write, edit, or lock files inside `~/.gemini/**/brain/`. Persistent cache/state belongs in `context.globalStorageUri` (IDE), `${PLUGIN_DATA}` (MCP plugin), or `~/.antigravity-token-meter/` (CLI/Web).
5. **No IDE Binary Patching:** Use only documented VS Code extension APIs and standard Antigravity plugin/MCP App APIs.
6. **Safe DOM Rendering:** Keep all UI rendering 100% free of unsafe HTML sinks (`document.createElement` + `textContent`; never `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write`).
7. **MCP Stdio Hygiene:** Never write to `stdout` (`console.log`) in `surfaces/mcp/server.ts`; use `console.error` for diagnostics.

## Repository Layout

- `src/` — VS Code / Antigravity IDE extension + shared core (`scanner/`, `analytics/`, `ui/`).
- `surfaces/shared/` — Standalone `MeterRuntime` and bridge message types.
- `surfaces/mcp/` — Antigravity App MCP server (`server.ts`) and MCP App iframe bridge (`appBridge.ts`).
- `surfaces/web/` — Localhost `127.0.0.1` web server (`server.ts`) and browser bridge (`webBridge.ts`).
- `surfaces/cli/` — Terminal CLI (`cli.ts`) and ANSI formatter (`formatter.ts`).
- `plugin/` — Antigravity App plugin manifest, `mcp_config.json`, logo, and README.
- `scripts/` — Helper scripts (`install-plugin.mjs`).

## Local Development Setup

Requirements: **Node.js >= 22** and **npm**.

```bash
git clone https://github.com/PurnenduGharami/antigravity-token-meter.git
cd antigravity-token-meter
npm install
```

### Common Scripts

| Command | Description |
| --- | --- |
| `npm run lint` | Run ESLint across `src/`, `surfaces/`, `test/`, `scripts/`, and `esbuild.config.mjs` |
| `npm run typecheck` | Run strict TypeScript checking (`tsconfig.json` + `tsconfig.browser.json`) |
| `npm test` | Run all Vitest unit, integration, and compliance tests |
| `npm run build` | Bundle `dist/extension.js`, `dist/cli.cjs`, `dist/mcp-server.cjs`, and `plugin/bin/mcp-server.cjs` |
| `npm run watch` | Watch and rebuild `dist/extension.js` with sourcemaps |
| `npm run cli` | Run the bundled terminal CLI (`node dist/cli.cjs`) |
| `npm run web` | Start the local loopback web dashboard (`node dist/cli.cjs --serve`) |
| `npm run plugin:install` | Install the Antigravity App plugin into `~/.gemini/config/plugins/antigravity-token-meter/` |
| `npm run package` | Build and package a `.vsix` via `@vscode/vsce` |

Press `F5` in VS Code / Antigravity IDE (or install your locally built `.vsix`) to test inside the Extension Development Host.

## Writing Tests & Fixtures

- Keep tests deterministic and isolated using temporary directories (`os.tmpdir()`).
- Never commit real personal `transcript.jsonl` files—use synthetic fixtures under `test/fixtures/`.
- Ensure `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` all pass before opening a PR.
