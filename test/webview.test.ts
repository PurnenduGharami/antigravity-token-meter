import { describe, expect, it } from 'vitest';
import { getDashboardHtml } from '../src/ui/webviewHtml';

describe('Dashboard webview markup & logic guards', () => {
  const html = getDashboardHtml('nonce-abc');

  it('includes grouped navigation tabs, Reset Drawer controls, and exact per-model pricing table', () => {
    expect(html).toContain('data-tab="overview"');
    expect(html).toContain('data-tab="conversations"');
    expect(html).toContain('data-tab="models"');
    expect(html).toContain('data-tab="history"');
    expect(html).toContain('id="reset-drawer"');
    expect(html).toContain('data-schedule="auto5h"');
    expect(html).toContain('data-schedule="customCycle"');
    expect(html).not.toContain('estimateRowUsd');
  });

  it('prevents closed Spike Inspector from auto-reopening on background updates', () => {
    expect(html).toContain("type: 'closeInspector'");
    expect(html).toContain(
      'if (!shouldOpen && (!inspectedConversationId || !incoming || incoming.summary.id !== inspectedConversationId))'
    );
  });

  it('supports mcp-app and web host modes with safe bridge injection', () => {
    const mcpHtml = getDashboardHtml('nonce-mcp', {
      hostMode: 'mcp-app',
      bridgeScript: 'window.__ATM_BRIDGE__ = { postMessage: function () {} };</script><bad>'
    });
    expect(mcpHtml).toContain('<body data-host="mcp-app">');
    expect(mcpHtml).toContain(
      "content=\"default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-nonce-mcp';\""
    );
    expect(mcpHtml).toContain('<\\/script><bad>');

    const webHtml = getDashboardHtml('nonce-web', {
      hostMode: 'web',
      bridgeScript: 'window.__ATM_BRIDGE__ = { postMessage: function () {} };'
    });
    expect(webHtml).toContain('<body data-host="web">');
    expect(webHtml).toContain(
      "content=\"default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-nonce-web';\""
    );
  });
});
