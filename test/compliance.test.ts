import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getSidebarHtml } from '../src/ui/sidebarView';
import { getDashboardHtml } from '../src/ui/webviewHtml';

function collectTsFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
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

const ZERO_NETWORK_RULES: Array<{ label: string; pattern: RegExp }> = [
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

describe('Compliance & Security Static Audit', () => {
  const repoRoot = path.resolve(__dirname, '..');
  const srcRoot = path.join(repoRoot, 'src');
  const srcFiles = collectTsFiles(srcRoot);

  it('contains zero network APIs, OAuth/RPC access, or unsafe DOM sinks in src/', () => {
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const rule of ZERO_NETWORK_RULES) {
        expect(content, `${path.relative(srcRoot, file)} matched ${rule.label}`).not.toMatch(
          rule.pattern
        );
      }
    }
  });

  it('contains zero network APIs, OAuth/RPC access, or unsafe DOM sinks in surfaces/shared, surfaces/cli, and surfaces/mcp', () => {
    for (const subdir of ['shared', 'cli', 'mcp']) {
      const dir = path.join(repoRoot, 'surfaces', subdir);
      for (const file of collectTsFiles(dir)) {
        const content = fs.readFileSync(file, 'utf8');
        for (const rule of ZERO_NETWORK_RULES) {
          expect(content, `${path.relative(repoRoot, file)} matched ${rule.label}`).not.toMatch(
            rule.pattern
          );
        }
      }
    }
  });

  it('binds surfaces/web strictly to 127.0.0.1 with zero external origins or unsafe DOM sinks', () => {
    const webDir = path.join(repoRoot, 'surfaces', 'web');
    const webServer = fs.readFileSync(path.join(webDir, 'server.ts'), 'utf8');
    expect(webServer).toContain("'127.0.0.1'");
    expect(webServer).not.toContain("'0.0.0.0'");

    const webForbidden: Array<{ label: string; pattern: RegExp }> = [
      { label: 'https:// external URL', pattern: /https:\/\//i },
      { label: 'https module', pattern: /from\s+['"](?:node:)?https['"]/ },
      { label: 'WebSocket', pattern: /\bWebSocket\b/ },
      { label: 'oauth_creds', pattern: /oauth_creds/i },
      { label: 'ConversationService', pattern: /ConversationService/ },
      { label: 'innerHTML', pattern: /\.innerHTML\b/ },
      { label: 'outerHTML', pattern: /\.outerHTML\b/ },
      { label: 'insertAdjacentHTML', pattern: /\.insertAdjacentHTML\b/ },
      { label: 'document.write', pattern: /document\.write\s*\(/ }
    ];

    for (const file of collectTsFiles(webDir)) {
      const content = fs.readFileSync(file, 'utf8');
      for (const rule of webForbidden) {
        expect(content, `${path.relative(repoRoot, file)} matched ${rule.label}`).not.toMatch(
          rule.pattern
        );
      }
    }
  });

  it('opens transcript files strictly read-only in transcriptScanner.ts', () => {
    const scannerCode = fs.readFileSync(
      path.join(srcRoot, 'scanner', 'transcriptScanner.ts'),
      'utf8'
    );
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
