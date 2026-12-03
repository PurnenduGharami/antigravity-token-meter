import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
  type McpUiHostContext
} from '@modelcontextprotocol/ext-apps';
import type {
  DashboardClientMessage,
  DashboardHostMessage,
  MeterBridge
} from '../shared/bridgeTypes';

declare global {
  interface Window {
    __ATM_BRIDGE__?: MeterBridge;
  }
}

let messageListener: ((msg: DashboardHostMessage) => void) | null = null;
const pendingMessages: DashboardHostMessage[] = [];
let inspectedId: string | null = null;
let refreshInFlight: Promise<void> | null = null;
let connected = false;

function emitToDashboard(msg: DashboardHostMessage): void {
  if (messageListener) {
    messageListener(msg);
  } else {
    pendingMessages.push(msg);
  }
}

function applyHostContext(ctx: McpUiHostContext | undefined): void {
  if (!ctx) return;
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme);
  }
  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
}

const app = new App(
  { name: 'antigravity-token-meter', version: '1.2.0' },
  {}
);

function isSnapshotMessage(val: unknown): val is DashboardHostMessage {
  return Boolean(
    val &&
      typeof val === 'object' &&
      (val as { type?: unknown }).type === 'snapshot'
  );
}

app.ontoolresult = (result) => {
  if (isSnapshotMessage(result.structuredContent)) {
    emitToDashboard(result.structuredContent);
  }
};

app.onhostcontextchanged = (ctx) => {
  applyHostContext(ctx);
};

async function callServer(
  name: string,
  args: Record<string, unknown> = {}
): Promise<Record<string, unknown> | null> {
  if (!connected) return null;
  try {
    const res = await app.callServerTool({ name, arguments: args });
    if (res.isError) {
      const errText = res.content
        ?.map((item) => (item.type === 'text' ? item.text : ''))
        .filter(Boolean)
        .join(' ');
      if (errText) {
        emitToDashboard({ type: 'hostNotice', message: errText });
      }
      return null;
    }
    return (res.structuredContent as Record<string, unknown> | undefined) ?? null;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitToDashboard({ type: 'hostNotice', message: `Action failed: ${message}` });
    return null;
  }
}

async function fetchSnapshotAndDetail(openInspector = false): Promise<void> {
  if (!connected) return;
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const sc = await callServer('atm_get_snapshot', {});
      if (isSnapshotMessage(sc)) {
        emitToDashboard(sc);
      }
      if (inspectedId) {
        const detailPayload = await callServer('atm_inspect_conversation', {
          conversationId: inspectedId
        });
        if (detailPayload && 'detail' in detailPayload) {
          emitToDashboard({
            type: 'conversationDetail',
            detail: (detailPayload.detail as DashboardHostMessage extends { type: 'conversationDetail'; detail: infer D } ? D : never) ?? null,
            open: openInspector
          });
        }
      }
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

async function handleClientMessage(msg: DashboardClientMessage): Promise<void> {
  if (msg.type === 'ready' || msg.type === 'refresh') {
    await fetchSnapshotAndDetail(false);
    return;
  }
  if (msg.type === 'inspectConversation') {
    inspectedId = msg.conversationId;
    const detailPayload = await callServer('atm_inspect_conversation', {
      conversationId: msg.conversationId
    });
    if (detailPayload && 'detail' in detailPayload) {
      emitToDashboard({
        type: 'conversationDetail',
        detail: (detailPayload.detail as DashboardHostMessage extends { type: 'conversationDetail'; detail: infer D } ? D : never) ?? null,
        open: true
      });
    }
    return;
  }
  if (msg.type === 'closeInspector') {
    inspectedId = null;
    return;
  }
  if (msg.type === 'setPrivacyMode') {
    const sc = await callServer('atm_set_privacy_mode', { enabled: msg.enabled });
    if (isSnapshotMessage(sc)) {
      emitToDashboard(sc);
    }
    return;
  }
  if (msg.type === 'markQuotaReset') {
    const sc = await callServer('atm_mark_quota_reset', {});
    if (isSnapshotMessage(sc)) {
      emitToDashboard(sc);
      emitToDashboard({ type: 'hostNotice', message: 'Manual quota reset marker updated.' });
    }
    return;
  }
  if (msg.type === 'updateQuotaConfig') {
    const { type: _ignored, ...rest } = msg;
    const sc = await callServer('atm_update_quota_config', rest);
    if (isSnapshotMessage(sc)) {
      emitToDashboard(sc);
      emitToDashboard({ type: 'hostNotice', message: 'Quota reset schedule updated.' });
    }
    return;
  }
  if (msg.type === 'exportData') {
    const res = await callServer('atm_export_data', {
      format: msg.format,
      dataset: 'conversations',
      anonymize: Boolean(msg.anonymize)
    });
    if (res && typeof res.filePath === 'string') {
      emitToDashboard({
        type: 'hostNotice',
        message: `Exported ${msg.format.toUpperCase()} to ${res.filePath}`
      });
    }
  }
}

window.__ATM_BRIDGE__ = {
  postMessage(msg: DashboardClientMessage) {
    void handleClientMessage(msg);
  },
  onMessage(cb: (msg: DashboardHostMessage) => void) {
    messageListener = cb;
    while (pendingMessages.length > 0) {
      const next = pendingMessages.shift();
      if (next) cb(next);
    }
  }
};

void (async () => {
  try {
    await app.connect();
    connected = true;
    applyHostContext(app.getHostContext());
    await fetchSnapshotAndDetail(false);
    setInterval(() => {
      if (document.visibilityState === 'visible' && !refreshInFlight) {
        void fetchSnapshotAndDetail(false);
      }
    }, 5000);
  } catch (err) {
    console.error('[antigravity-token-meter] MCP App connect failed:', err);
  }
})();
