import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MeterRuntime } from '../surfaces/shared/runtime';
import { startLocalDashboardServer } from '../surfaces/web/server';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-meter-web-test-'));
  tempDirs.push(dir);
  return dir;
}

function setupRuntime(): MeterRuntime {
  const tmp = makeTempDir();
  const brainDir = path.join(tmp, 'brain');
  const dataDir = path.join(tmp, 'data');
  const logDir = path.join(brainDir, 'conv-web-1', '.system_generated', 'logs');
  fs.mkdirSync(logDir, { recursive: true });
  fs.copyFileSync(
    path.join(__dirname, 'fixtures', 'sample-conversation.jsonl'),
    path.join(logDir, 'transcript.jsonl')
  );
  return new MeterRuntime({
    dataDir,
    brainRoots: [{ dir: brainDir, source: 'test', surface: 'app' }]
  });
}

function httpRequest(
  port: number,
  reqPath: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  } = {}
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: reqPath,
        method: options.method ?? 'GET',
        headers: options.headers
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8')
          });
        });
      }
    );
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Localhost Web Dashboard Server', () => {
  it('serves dashboard HTML, enforces host & CSRF security, and handles snapshot/actions/export', async () => {
    const runtime = setupRuntime();
    const handle = await startLocalDashboardServer(runtime, {
      port: 0,
      bridgeScript: 'window.__ATM_BRIDGE__ = { postMessage: function () {} };'
    });

    try {
      expect(handle.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);

      // Serves HTML with web host mode and CSRF token
      const indexRes = await httpRequest(handle.port, '/');
      expect(indexRes.status).toBe(200);
      expect(indexRes.body).toContain('<body data-host="web">');
      expect(indexRes.body).toContain(handle.token);

      // Rejects missing or wrong CSRF token
      const unauthRes = await httpRequest(handle.port, '/api/snapshot');
      expect(unauthRes.status).toBe(403);

      const wrongTokenRes = await httpRequest(handle.port, '/api/snapshot', {
        headers: { 'X-ATM-Token': 'wrong-token' }
      });
      expect(wrongTokenRes.status).toBe(403);

      // Rejects non-localhost Host header (DNS rebinding guard)
      const evilHostRes = await httpRequest(handle.port, '/api/snapshot', {
        headers: {
          Host: 'evil.example.com',
          'X-ATM-Token': handle.token
        }
      });
      expect(evilHostRes.status).toBe(403);

      // Returns valid snapshot with valid token
      const snapRes = await httpRequest(handle.port, '/api/snapshot', {
        headers: { 'X-ATM-Token': handle.token }
      });
      expect(snapRes.status).toBe(200);
      const snapJson = JSON.parse(snapRes.body) as {
        type: string;
        snapshot: { conversations: Array<{ id: string }> };
      };
      expect(snapJson.type).toBe('snapshot');
      const convId = snapJson.snapshot.conversations[0]?.id;
      expect(convId).toBeTruthy();

      // Conversation detail inspection
      const detailRes = await httpRequest(
        handle.port,
        `/api/conversation/${encodeURIComponent(convId)}`,
        { headers: { 'X-ATM-Token': handle.token } }
      );
      expect(detailRes.status).toBe(200);
      const detailJson = JSON.parse(detailRes.body) as {
        detail: { analysis: { steps: unknown[] } };
      };
      expect(detailJson.detail.analysis.steps.length).toBeGreaterThan(0);

      // Action: setPrivacyMode & markQuotaReset
      const actionRes = await httpRequest(handle.port, '/api/action', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-ATM-Token': handle.token
        },
        body: JSON.stringify({ type: 'setPrivacyMode', enabled: true })
      });
      expect(actionRes.status).toBe(200);
      expect((JSON.parse(actionRes.body) as { privacyMode: boolean }).privacyMode).toBe(true);

      // Export CSV
      const exportRes = await httpRequest(handle.port, '/api/export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-ATM-Token': handle.token
        },
        body: JSON.stringify({ format: 'csv', dataset: 'conversations', anonymize: true })
      });
      expect(exportRes.status).toBe(200);
      const exportJson = JSON.parse(exportRes.body) as { filename: string; content: string };
      expect(exportJson.filename).toContain('.csv');
      expect(exportJson.content).toContain('Chat #1');
    } finally {
      await handle.close();
      await runtime.dispose();
    }
  });
});
