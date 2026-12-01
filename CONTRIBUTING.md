# Contributing to Antigravity Token Meter

Thank you for helping improve **Antigravity Token Meter**!

## Non-Negotiable Architecture & ToS Rules

Every pull request **must** preserve all 5 compliance invariants:

1. **0 Agent Tokens:** Pure native extension code only. Never inject prompts, skills, MCP tools, or agent turns.
2. **0 Network Requests:** Never call `fetch`, `http`/`https`, `net`, `WebSocket`, telemetry endpoints, or update checks. Keep Webview CSP strict (`default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-...'`).
3. **0 OAuth / Backend / Language Server RPC Access:** Never read credential files or call Antigravity backend/Language Server endpoints.
4. **Strictly Read-Only on Antigravity Logs:** Open `transcript.jsonl` files only with `'r'` (`fs.promises.open(filePath, 'r')`). Never write, edit, or lock files inside `~/.gemini/`. Persistent cache belongs strictly in `context.globalStorageUri`.
5. **No IDE Binary Patching:** Use only documented VS Code extension APIs.

Additionally, keep Webview DOM rendering 100% safe (`document.createElement` + `textContent`; never `innerHTML`).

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
| `npm run lint` | Run ESLint across `src/`, `test/`, and `esbuild.config.mjs` |
| `npm run typecheck` | Run strict TypeScript checking (`tsc --noEmit`) |
| `npm test` | Run all Vitest unit and compliance tests |
| `npm run build` | Bundle `dist/extension.js` in production mode |
| `npm run watch` | Watch and rebuild `dist/extension.js` with sourcemaps |
| `npm run package` | Build and package a `.vsix` via `@vscode/vsce` |

Press `F5` in VS Code / Antigravity IDE (or install your locally built `.vsix`) to test inside the Extension Development Host.

## Writing Tests & Fixtures

- Keep tests deterministic and isolated using temporary directories (`os.tmpdir()`).
- Never commit real personal `transcript.jsonl` files—use synthetic fixtures under `test/fixtures/`.
- Ensure `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` all pass before opening a PR.
