import crypto from 'node:crypto';
import http from 'node:http';
import type { CsvDataset } from '../../src/analytics/exporter';
import type { QuotaResetSchedule } from '../../src/scanner/types';
import { getDashboardHtml } from '../../src/ui/webviewHtml';
import type { QuotaConfigUpdate } from '../shared/bridgeTypes';
import type { MeterRuntime } from '../shared/runtime';

declare const __WEB_BRIDGE_CODE__: string | undefined;

const MAX_BODY_BYTES = 64 * 1024;
const ALLOWED_HOST_RE = /^(?:127\.0\.0\.1|localhost)(?::\d+)?$/i;
const VALID_SCHEDULES = new Set<string>([
  'auto5h',
  'customCycle',
  'daily',
  'weekly',
  'manual',
  'rolling5h'
]);

export interface LocalDashboardServerOptions {
  port?: number;
  bridgeScript?: string;
}

export interface LocalDashboardServerHandle {
  server: http.Server;
  url: string;
  port: number;
  token: string;
  close: () => Promise<void>;
}

function sendText(
  res: http.ServerResponse,
  statusCode: number,
  contentType: string,
  body: string
): void {
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY'
  });
  res.end(body);
}

function sendJson(res: http.ServerResponse, statusCode: number, payload: unknown): void {
  sendText(res, statusCode, 'application/json; charset=utf-8', JSON.stringify(payload));
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isAllowedOrigin(originHeader: string | undefined, boundPort: number): boolean {
  if (!originHeader) return true;
  return (
    originHeader === `http://127.0.0.1:${boundPort}` ||
    originHeader === `http://localhost:${boundPort}`
  );
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        req.destroy();
        reject(new Error('Request body exceeds 64 KB limit.'));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim();
        if (!text) {
          resolve({});
          return;
        }
        const parsed = JSON.parse(text) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new Error('Expected JSON object body.'));
          return;
        }
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });

    req.on('error', (err) => reject(err));
  });
}

export async function startLocalDashboardServer(
  runtime: MeterRuntime,
  options: LocalDashboardServerOptions = {}
): Promise<LocalDashboardServerHandle> {
  await runtime.init();
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const bridgeBody =
    options.bridgeScript ??
    (typeof __WEB_BRIDGE_CODE__ === 'string' ? __WEB_BRIDGE_CODE__ : '');

  let boundPort = options.port ?? 4317;

  const server = http.createServer(async (req, res) => {
    try {
      const hostHeader = req.headers.host;
      if (!hostHeader || !ALLOWED_HOST_RE.test(hostHeader)) {
        sendJson(res, 403, { error: 'Forbidden host header' });
        return;
      }

      const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      if (!isAllowedOrigin(originHeader, boundPort)) {
        sendJson(res, 403, { error: 'Forbidden origin' });
        return;
      }

      const method = (req.method ?? 'GET').toUpperCase();
      const urlPath = (req.url ?? '/').split('?')[0];

      if (method === 'GET' && urlPath === '/') {
        const nonce = crypto.randomBytes(16).toString('hex');
        const injectedBridge = `window.__ATM_CSRF_TOKEN__ = ${JSON.stringify(csrfToken)};\n${bridgeBody}`;
        const html = getDashboardHtml(nonce, {
          hostMode: 'web',
          bridgeScript: injectedBridge
        });
        sendText(res, 200, 'text/html; charset=utf-8', html);
        return;
      }

      if (urlPath.startsWith('/api/')) {
        const providedToken = req.headers['x-atm-token'];
        if (typeof providedToken !== 'string' || !constantTimeEquals(providedToken, csrfToken)) {
          sendJson(res, 403, { error: 'Invalid or missing X-ATM-Token' });
          return;
        }
      }

      if (method === 'GET' && urlPath === '/api/snapshot') {
        const snapshotMsg = await runtime.scan();
        sendJson(res, 200, snapshotMsg);
        return;
      }

      if (method === 'GET' && urlPath.startsWith('/api/conversation/')) {
        const encodedId = urlPath.slice('/api/conversation/'.length);
        let conversationId = '';
        try {
          conversationId = decodeURIComponent(encodedId);
        } catch {
          sendJson(res, 400, { error: 'Invalid conversation ID encoding' });
          return;
        }
        if (!conversationId) {
          sendJson(res, 400, { error: 'Missing conversation ID' });
          return;
        }
        const detail = runtime.inspectConversation(conversationId);
        sendJson(res, 200, { detail });
        return;
      }

      if (method === 'POST' && urlPath === '/api/action') {
        const body = await readJsonBody(req);
        if (body.type === 'setPrivacyMode' && typeof body.enabled === 'boolean') {
          const updated = await runtime.setPrivacyMode(body.enabled);
          sendJson(res, 200, updated);
          return;
        }
        if (body.type === 'markQuotaReset') {
          const updated = await runtime.markQuotaResetNow();
          sendJson(res, 200, updated);
          return;
        }
        if (
          body.type === 'updateQuotaConfig' &&
          typeof body.schedule === 'string' &&
          VALID_SCHEDULES.has(body.schedule)
        ) {
          const update: QuotaConfigUpdate = {
            schedule: body.schedule as QuotaResetSchedule,
            resetHour: typeof body.resetHour === 'number' ? body.resetHour : undefined,
            resetMinute: typeof body.resetMinute === 'number' ? body.resetMinute : undefined,
            resetWeekday: typeof body.resetWeekday === 'number' ? body.resetWeekday : undefined,
            cycleHours: typeof body.cycleHours === 'number' ? body.cycleHours : undefined,
            nextResetInMinutes:
              typeof body.nextResetInMinutes === 'number' ? body.nextResetInMinutes : undefined,
            manualResetAtMs:
              typeof body.manualResetAtMs === 'number' ? body.manualResetAtMs : undefined
          };
          const updated = await runtime.updateQuotaConfig(update);
          sendJson(res, 200, updated);
          return;
        }
        sendJson(res, 400, { error: 'Unsupported action payload' });
        return;
      }

      if (method === 'POST' && urlPath === '/api/export') {
        const body = await readJsonBody(req);
        const format = body.format === 'csv' ? 'csv' : 'json';
        const dataset: CsvDataset =
          body.dataset === 'daily' || body.dataset === 'models' ? body.dataset : 'conversations';
        const anonymize = typeof body.anonymize === 'boolean' ? body.anonymize : undefined;
        const artifact = await runtime.exportData(format, dataset, anonymize);
        sendJson(res, 200, artifact);
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Internal server error';
      sendJson(res, 400, { error: message });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(boundPort, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  if (addr && typeof addr === 'object') {
    boundPort = addr.port;
  }

  return {
    server,
    url: `http://127.0.0.1:${boundPort}`,
    port: boundPort,
    token: csrfToken,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    }
  };
}
