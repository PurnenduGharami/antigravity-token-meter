import type {
  DashboardClientMessage,
  DashboardHostMessage,
  MeterBridge
} from '../shared/bridgeTypes';

declare global {
  interface Window {
    __ATM_BRIDGE__?: MeterBridge;
    __ATM_CSRF_TOKEN__?: string;
  }
}

let messageListener: ((msg: DashboardHostMessage) => void) | null = null;
const pendingMessages: DashboardHostMessage[] = [];
let inspectedId: string | null = null;
let refreshInFlight: Promise<void> | null = null;

function emitToDashboard(msg: DashboardHostMessage): void {
  if (messageListener) {
    messageListener(msg);
  } else {
    pendingMessages.push(msg);
  }
}

function getCsrfToken(): string {
  return typeof window.__ATM_CSRF_TOKEN__ === 'string' ? window.__ATM_CSRF_TOKEN__ : '';
}

async function apiRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-ATM-Token', getCsrfToken());
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const resp = await fetch(url, {
    ...init,
    headers,
    credentials: 'same-origin'
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => resp.statusText);
    throw new Error(errText || `HTTP ${resp.status}`);
  }
  return (await resp.json()) as T;
}

async function fetchSnapshotAndDetail(openInspector = false): Promise<void> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const stateMsg = await apiRequest<DashboardHostMessage>('/api/snapshot');
      emitToDashboard(stateMsg);
      if (inspectedId) {
        const res = await apiRequest<{ detail: unknown }>(
          `/api/conversation/${encodeURIComponent(inspectedId)}`
        );
        emitToDashboard({
          type: 'conversationDetail',
          detail: (res.detail as DashboardHostMessage extends { type: 'conversationDetail'; detail: infer D } ? D : never) ?? null,
          open: openInspector
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      emitToDashboard({ type: 'hostNotice', message: `Refresh failed: ${msg}` });
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

function triggerBrowserDownload(filename: string, mimeType: string, content: string): void {
  const blob = new Blob([content], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

async function handleClientMessage(msg: DashboardClientMessage): Promise<void> {
  try {
    if (msg.type === 'ready' || msg.type === 'refresh') {
      await fetchSnapshotAndDetail(false);
      return;
    }
    if (msg.type === 'inspectConversation') {
      inspectedId = msg.conversationId;
      const res = await apiRequest<{ detail: unknown }>(
        `/api/conversation/${encodeURIComponent(msg.conversationId)}`
      );
      emitToDashboard({
        type: 'conversationDetail',
        detail: (res.detail as DashboardHostMessage extends { type: 'conversationDetail'; detail: infer D } ? D : never) ?? null,
        open: true
      });
      return;
    }
    if (msg.type === 'closeInspector') {
      inspectedId = null;
      return;
    }
    if (
      msg.type === 'setPrivacyMode' ||
      msg.type === 'markQuotaReset' ||
      msg.type === 'updateQuotaConfig'
    ) {
      const updated = await apiRequest<DashboardHostMessage>('/api/action', {
        method: 'POST',
        body: JSON.stringify(msg)
      });
      emitToDashboard(updated);
      if (msg.type === 'markQuotaReset') {
        emitToDashboard({ type: 'hostNotice', message: 'Manual quota reset marker updated.' });
      } else if (msg.type === 'updateQuotaConfig') {
        emitToDashboard({ type: 'hostNotice', message: 'Quota reset schedule updated.' });
      }
      return;
    }
    if (msg.type === 'exportData') {
      const artifact = await apiRequest<{
        filename: string;
        mimeType: string;
        content: string;
      }>('/api/export', {
        method: 'POST',
        body: JSON.stringify({
          format: msg.format,
          dataset: 'conversations',
          anonymize: Boolean(msg.anonymize)
        })
      });
      triggerBrowserDownload(artifact.filename, artifact.mimeType, artifact.content);
      emitToDashboard({
        type: 'hostNotice',
        message: `Downloaded ${artifact.filename}`
      });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitToDashboard({ type: 'hostNotice', message: `Action failed: ${message}` });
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

setInterval(() => {
  if (document.visibilityState === 'visible' && !refreshInFlight) {
    void fetchSnapshotAndDetail(false);
  }
}, 3000);
