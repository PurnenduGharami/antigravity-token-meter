import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getSidebarHtml } from '../src/ui/sidebarView';
import { getDashboardHtml } from '../src/ui/webviewHtml';

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      results.push(full);
    }
  }
  return results;
}

describe('Compliance & Security Static Audit', () => {
  const srcRoot = path.resolve(__dirname, '..', 'src');
  const srcFiles = collectTsFiles(srcRoot);

  it('contains zero network APIs, OAuth/RPC access, or unsafe DOM sinks in src/', () => {
    const forbiddenPatterns: Array<{ label: string; pattern: RegExp }> = [
      { label: 'fetch(', pattern: /\bfetch\s*\(/ },
      { label: 'http/https module', pattern: /from\s+['"](?:node:)?https?['"]/ },
      { label: 'net/tls module', pattern: /from\s+['"](?:node:)?(?:net|tls|dgram)['"]/ },
      { label: 'WebSocket', pattern: /\bWebSocket\b/ },
      { label: 'XMLHttpRequest', pattern: /\bXMLHttpRequest\b/ },
      { label: 'oauth_creds', pattern: /oauth_creds/i },
      { label: 'ConversationService', pattern: /ConversationService/ },
      { label: 'innerHTML', pattern: /\.innerHTML\b/ },
      { label: 'outerHTML', pattern: /\.outerHTML\b/ },
      { label: 'insertAdjacentHTML', pattern: /\.insertAdjacentHTML\b/ },
      { label: 'document.write', pattern: /document\.write\s*\(/ }
    ];

    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const rule of forbiddenPatterns) {
        expect(content, `${path.relative(srcRoot, file)} matched ${rule.label}`).not.toMatch(
          rule.pattern
        );
      }
    }
  });

  it('opens transcript files strictly read-only in transcriptScanner.ts', () => {
    const scannerCode = fs.readFileSync(path.join(srcRoot, 'scanner', 'transcriptScanner.ts'), 'utf8');
    expect(scannerCode).toContain("fs.promises.open(entry.stats.filePath, 'r')");
    expect(scannerCode).not.toMatch(/fs\.promises\.open\([^)]+,\s*['"][wa]/);
  });

  it('enforces strict CSP in both webviewHtml.ts and sidebarView.ts', () => {
    const expected =
      "content=\"default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-test-nonce-123';\"";
    expect(getDashboardHtml('test-nonce-123')).toContain(expected);
    expect(getSidebarHtml('test-nonce-123')).toContain(expected);
  });
});
