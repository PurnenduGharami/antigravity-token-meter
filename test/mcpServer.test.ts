import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { createMcpServer } from '../surfaces/mcp/server';
import { MeterRuntime } from '../surfaces/shared/runtime';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-meter-mcp-test-'));
  tempDirs.push(dir);
  return dir;
}

function setupRuntime(): { runtime: MeterRuntime; dataDir: string } {
  const tmp = makeTempDir();
  const brainDir = path.join(tmp, 'brain');
  const dataDir = path.join(tmp, 'data');
  const logDir = path.join(brainDir, 'conv-mcp-1', '.system_generated', 'logs');
  fs.mkdirSync(logDir, { recursive: true });
  fs.copyFileSync(
    path.join(__dirname, 'fixtures', 'sample-conversation.jsonl'),
    path.join(logDir, 'transcript.jsonl')
  );
  return {
    runtime: new MeterRuntime({
      dataDir,
      brainRoots: [{ dir: brainDir, source: 'test', surface: 'app' }]
    }),
    dataDir
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Antigravity MCP App Server', () => {
  it('registers UI resource, entrypoints, app-only tools, and persists state cleanly', async () => {
    const { runtime, dataDir } = setupRuntime();
    await runtime.init();

    const server = createMcpServer(runtime, {
      bridgeScript: 'window.__ATM_BRIDGE__ = { postMessage: function () {} };'
    });
    const client = new Client({ name: 'test-client', version: '1.0.0' }, {});
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    try {
      const toolsList = await client.listTools();
      const openTool = toolsList.tools.find((t) => t.name === 'open_token_meter');
      expect(openTool).toBeDefined();

      const openMeta = openTool?._meta as Record<string, unknown> | undefined;
      expect((openMeta?.ui as { resourceUri?: string } | undefined)?.resourceUri).toBe(
        'ui://token-meter/dashboard.html'
      );
      const agUi = openMeta?.['com.google.antigravity/ui'] as
        | { entrypoints?: Array<{ type: string; title: string }> }
        | undefined;
      expect(agUi?.entrypoints).toEqual([
        { type: 'aux_pane', title: 'Token Meter' },
        { type: 'global', title: 'Token Meter' }
      ]);

      const appOnlyNames = [
        'atm_get_snapshot',
        'atm_inspect_conversation',
        'atm_set_privacy_mode',
        'atm_mark_quota_reset',
        'atm_update_quota_config',
        'atm_export_data'
      ];
      for (const name of appOnlyNames) {
        const tool = toolsList.tools.find((t) => t.name === name);
        expect(tool, `Expected tool ${name}`).toBeDefined();
        const meta = tool?._meta as { ui?: { visibility?: string[] } } | undefined;
        expect(meta?.ui?.visibility).toEqual(['app']);
      }

      // Resources list & read
      const resList = await client.listResources();
      expect(resList.resources.some((r) => r.uri === 'ui://token-meter/dashboard.html')).toBe(true);

      const resRead = await client.readResource({ uri: 'ui://token-meter/dashboard.html' });
      const content = resRead.contents[0] as { mimeType?: string; text?: string };
      expect(content.mimeType).toBe('text/html;profile=mcp-app');
      expect(content.text).toContain('<body data-host="mcp-app">');

      // Entrypoint call with empty args {}
      const openResult = await client.callTool({ name: 'open_token_meter', arguments: {} });
      expect(openResult.isError).toBeFalsy();
      const sc = openResult.structuredContent as {
        type: string;
        snapshot: { conversations: Array<{ id: string }> };
      };
      expect(sc.type).toBe('snapshot');
      const convId = sc.snapshot.conversations[0]?.id;
      expect(convId).toBeTruthy();

      // App-only inspect
      const inspectRes = await client.callTool({
        name: 'atm_inspect_conversation',
        arguments: { conversationId: convId }
      });
      const inspectSc = inspectRes.structuredContent as {
        detail: { analysis: { steps: unknown[] } };
      };
      expect(inspectSc.detail.analysis.steps.length).toBeGreaterThan(0);

      // App-only privacy mode & quota config
      const privRes = await client.callTool({
        name: 'atm_set_privacy_mode',
        arguments: { enabled: true }
      });
      expect((privRes.structuredContent as { privacyMode: boolean }).privacyMode).toBe(true);

      const quotaRes = await client.callTool({
        name: 'atm_update_quota_config',
        arguments: { schedule: 'daily', resetHour: 5, resetMinute: 30 }
      });
      const quotaSc = quotaRes.structuredContent as {
        quotaConfig: { schedule: string; resetHour: number; resetMinute: number };
      };
      expect(quotaSc.quotaConfig.schedule).toBe('daily');
      expect(quotaSc.quotaConfig.resetHour).toBe(5);
      expect(quotaSc.quotaConfig.resetMinute).toBe(30);

      // App-only export writes into dataDir/exports
      const exportRes = await client.callTool({
        name: 'atm_export_data',
        arguments: { format: 'json', anonymize: true }
      });
      const exportSc = exportRes.structuredContent as { filePath: string };
      expect(exportSc.filePath.startsWith(path.join(dataDir, 'exports'))).toBe(true);
      expect(fs.existsSync(exportSc.filePath)).toBe(true);
    } finally {
      await client.close();
      await server.close();
      await runtime.dispose();
    }
  });
});
