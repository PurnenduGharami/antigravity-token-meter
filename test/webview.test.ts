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
});
