# Antigravity Token Meter (Antigravity Plugin)

Native MCP App plugin for **Antigravity App** that renders the full 4-tab Token Meter dashboard directly in:

- **Left Sidebar (`Token Meter`)** — Full-page interactive dashboard (**0 agent tokens**).
- **Side Pane `+` Menu (`Token Meter`)** — Docked beside your conversation (**0 agent tokens**).
- **Chat (`open_token_meter`)** — Ask the agent to open the meter or summarize your quota window.

## Guarantees

- **0 Network Requests:** Pure local stdio MCP server (`bin/mcp-server.cjs`) + `postMessage` MCP App UI.
- **Strictly Read-Only Logs:** Opens `~/.gemini/**/brain/**/transcript.jsonl` with `'r'` permissions only.
- **Isolated Data & Cache:** Stores disk cache, quota reset settings, and exports in `${PLUGIN_DATA}` (never inside `~/.gemini/`).

## Install from Source

```bash
npm install
npm run build
npm run plugin:install
```

To uninstall:

```bash
npm run plugin:uninstall
```
