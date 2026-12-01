import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildBrainRoots,
  extractTitle,
  formatTokens,
  TranscriptScanner
} from '../src/scanner/transcriptScanner';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-meter-test-'));
  tempDirs.push(dir);
  return dir;
}

function writeTranscript(rootDir: string, convId: string, content: string | Buffer): string {
  const logDir = path.join(rootDir, convId, '.system_generated', 'logs');
  fs.mkdirSync(logDir, { recursive: true });
  const filePath = path.join(logDir, 'transcript.jsonl');
  fs.writeFileSync(filePath, content);
  return filePath;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('TranscriptScanner', () => {
  it('formats token counts and extracts USER_REQUEST titles cleanly', () => {
    expect(formatTokens(950)).toBe('950');
    expect(formatTokens(1500)).toBe('1.5k');
    expect(formatTokens(2_000_000)).toBe('2M');
    expect(formatTokens(1_250_000_000)).toBe('1.25B');
    expect(extractTitle('<USER_REQUEST>\n  Fix   bug \n</USER_REQUEST>')).toBe('Fix bug');
  });

  it('expands ~ in custom brainPaths and deduplicates against built-in roots', () => {
    const home = path.join('/tmp', 'fake-home');
    const roots = buildBrainRoots(
      ['~/.gemini/antigravity-ide/brain', '~/custom-brain', '~/custom-brain/'],
      home
    );
    expect(roots.map((r) => r.surface)).toEqual(['app', 'ide', 'cli', 'custom']);
    expect(roots[3].dir).toBe(path.resolve(path.join(home, 'custom-brain')));
  });

  it('handles partial mid-write lines without duplication when flushed later', async () => {
    const tmp = makeTempDir();
    const root = path.join(tmp, 'brain');
    const line1 =
      JSON.stringify({
        step_index: 0,
        type: 'USER_INPUT',
        created_at: '2026-11-30T10:00:00Z',
        content: '<USER_REQUEST>Partial test</USER_REQUEST>'
      }) + '\n';
    const partialLine2 =
      '{"step_index":1,"type":"PLANNER_RESPONSE","model":"gemini-4-neon-xhigh","input_tokens":1200,"cache_read_tokens":300';

    const filePath = writeTranscript(root, 'conv-partial', line1 + partialLine2);
    const scanner = new TranscriptScanner([{ dir: root, source: 'ide', surface: 'ide' }]);

    const first = await scanner.scanRaw();
    expect(first.conversations).toHaveLength(1);
    expect(first.conversations[0].title).toBe('Partial test');
    expect(first.conversations[0].steps).toBe(0);

    // Complete the partial line and ensure mtime/size changes
    const rest = ',"output_tokens":90,"created_at":"2026-11-30T10:00:05Z"}\n';
    fs.appendFileSync(filePath, rest);
    const future = new Date(Date.now() + 2000);
    fs.utimesSync(filePath, future, future);

    const second = await scanner.scanRaw();
    expect(second.conversations[0].steps).toBe(1);
    expect(second.conversations[0].inputTokens).toBe(1200);
    expect(second.conversations[0].cacheReadTokens).toBe(300);
    expect(second.conversations[0].outputTokens).toBe(90);
  });

  it('preserves UTF-8 multibyte characters straddling the 512 KB chunk boundary', async () => {
    const tmp = makeTempDir();
    const root = path.join(tmp, 'brain');
    const chunkBoundary = 512 * 1024;

    // Create a GENERIC line (skipped by fast pre-filter) ending right before 512 KB
    // followed by a USER_INPUT line whose 4-byte emoji sits across the 512 KB mark
    const prefixObj = JSON.stringify({
      type: 'GENERIC',
      content: 'x'.repeat(chunkBoundary - 120)
    });
    const padding = 'y'.repeat(Math.max(0, chunkBoundary - Buffer.byteLength(prefixObj, 'utf8') - 55));
    const userLine = JSON.stringify({
      step_index: 0,
      type: 'USER_INPUT',
      content: `<USER_REQUEST>${padding}🚀 UTF8 boundary ok</USER_REQUEST>`
    });
    const tokenLine = JSON.stringify({
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-xhigh',
      input_tokens: 500,
      cache_read_tokens: 0,
      output_tokens: 50,
      created_at: '2026-11-30T10:00:05Z'
    });

    writeTranscript(root, 'conv-utf8', `${prefixObj}\n${userLine}\n${tokenLine}\n`);
    const scanner = new TranscriptScanner([{ dir: root, source: 'app', surface: 'app' }]);
    const res = await scanner.scanRaw();

    expect(res.conversations).toHaveLength(1);
    expect(res.conversations[0].title).toContain('🚀');
    expect(res.conversations[0].steps).toBe(1);
  });

  it('resets byte offset and stats cleanly when a transcript file is truncated or rotated', async () => {
    const tmp = makeTempDir();
    const root = path.join(tmp, 'brain');
    const lineA =
      JSON.stringify({
        step_index: 1,
        type: 'PLANNER_RESPONSE',
        model: 'gemini-4-neon-xhigh',
        input_tokens: 10000,
        cache_read_tokens: 0,
        output_tokens: 1000,
        created_at: '2026-11-30T10:00:05Z'
      }) + '\n';
    const paddingLine = JSON.stringify({ type: 'GENERIC', content: 'z'.repeat(500) }) + '\n';

    const filePath = writeTranscript(root, 'conv-trunc', lineA + paddingLine);
    const scanner = new TranscriptScanner([{ dir: root, source: 'cli', surface: 'cli' }]);

    const first = await scanner.scanRaw();
    expect(first.conversations[0].inputTokens).toBe(10000);

    // Replace with smaller file
    const lineB =
      JSON.stringify({
        step_index: 1,
        type: 'PLANNER_RESPONSE',
        model: 'gemini-4-neon-xhigh',
        input_tokens: 400,
        cache_read_tokens: 0,
        output_tokens: 40,
        created_at: '2026-11-30T10:05:00Z'
      }) + '\n';
    fs.writeFileSync(filePath, lineB);
    const future = new Date(Date.now() + 2000);
    fs.utimesSync(filePath, future, future);

    const second = await scanner.scanRaw();
    expect(second.conversations[0].steps).toBe(1);
    expect(second.conversations[0].inputTokens).toBe(400);
  });

  it('deduplicates across multiple roots keeping newest mtimeMs and correct surface', async () => {
    const tmp = makeTempDir();
    const appRoot = path.join(tmp, 'app');
    const ideRoot = path.join(tmp, 'ide');
    const cliRoot = path.join(tmp, 'cli');

    const olderPath = writeTranscript(
      appRoot,
      'shared-conv',
      JSON.stringify({
        step_index: 1,
        type: 'PLANNER_RESPONSE',
        model: 'gemini-4-neon-xhigh',
        input_tokens: 100,
        cache_read_tokens: 0,
        output_tokens: 10
      }) + '\n'
    );
    const newerPath = writeTranscript(
      ideRoot,
      'shared-conv',
      JSON.stringify({
        step_index: 1,
        type: 'PLANNER_RESPONSE',
        model: 'gemini-4-neon-xhigh',
        input_tokens: 999,
        cache_read_tokens: 0,
        output_tokens: 50
      }) + '\n'
    );
    writeTranscript(
      cliRoot,
      'cli-only',
      JSON.stringify({
        step_index: 1,
        type: 'PLANNER_RESPONSE',
        model: 'gemini-4-hydrogen-high',
        input_tokens: 250,
        cache_read_tokens: 50,
        output_tokens: 25
      }) + '\n'
    );

    const oldDate = new Date(Date.now() - 10_000);
    const newDate = new Date(Date.now() + 5_000);
    fs.utimesSync(olderPath, oldDate, oldDate);
    fs.utimesSync(newerPath, newDate, newDate);

    const scanner = new TranscriptScanner([
      { dir: appRoot, source: 'antigravity', surface: 'app' },
      { dir: ideRoot, source: 'antigravity-ide', surface: 'ide' },
      { dir: cliRoot, source: 'antigravity-cli', surface: 'cli' }
    ]);

    const res = await scanner.scanRaw();
    expect(res.discoveredFiles).toBe(3);
    expect(res.scannedFiles).toBe(2);
    const shared = res.conversations.find((c) => c.id === 'shared-conv');
    expect(shared?.surface).toBe('ide');
    expect(shared?.inputTokens).toBe(999);
    const cli = res.conversations.find((c) => c.id === 'cli-only');
    expect(cli?.surface).toBe('cli');
  });

  it('persists and reloads disk cache atomically and ignores corrupt cache', async () => {
    const tmp = makeTempDir();
    const root = path.join(tmp, 'brain');
    const cacheFile = path.join(tmp, 'storage', 'cache-v2.json');
    const fixture = fs.readFileSync(
      path.join(__dirname, 'fixtures', 'sample-conversation.jsonl'),
      'utf8'
    );
    writeTranscript(root, 'sample-id', fixture);

    const scanner1 = new TranscriptScanner(
      [{ dir: root, source: 'antigravity-ide', surface: 'ide' }],
      cacheFile
    );
    await scanner1.scanRaw();
    expect(scanner1.isDirty()).toBe(true);
    await scanner1.saveDiskCache();
    expect(scanner1.isDirty()).toBe(false);
    expect(fs.existsSync(cacheFile)).toBe(true);

    const scanner2 = new TranscriptScanner(
      [{ dir: root, source: 'antigravity-ide', surface: 'ide' }],
      cacheFile
    );
    await scanner2.loadDiskCache();
    const cached = scanner2.getConversationById('sample-id');
    expect(cached?.steps).toBe(3);
    expect(cached?.stepRecords).toHaveLength(3);
    expect(cached?.userWorkspaceHints).toContain('k:/repos/acme-app/src/billing.ts');

    // Corrupt cache should not throw
    fs.writeFileSync(cacheFile, '{not valid json');
    const scanner3 = new TranscriptScanner(
      [{ dir: root, source: 'antigravity-ide', surface: 'ide' }],
      cacheFile
    );
    await expect(scanner3.loadDiskCache()).resolves.toBeUndefined();
  });

  it('extracts spawned subagent childConversationIds from GENERIC subagent lines', async () => {
    const tmp = makeTempDir();
    const root = path.join(tmp, 'brain');
    const subagentLine = JSON.stringify({
      step_index: 2,
      type: 'GENERIC',
      content:
        'Created the following subagent:\n{\n  "conversationId":  "child-abc-1234",\n  "logAbsoluteUri": "file:///fake"\n}'
    });
    const tokenLine = JSON.stringify({
      step_index: 3,
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-xhigh',
      input_tokens: 800,
      cache_read_tokens: 200,
      output_tokens: 100
    });

    writeTranscript(root, 'parent-1', `${subagentLine}\n${tokenLine}\n`);
    const scanner = new TranscriptScanner([{ dir: root, source: 'app', surface: 'app' }]);
    const res = await scanner.scanRaw();
    expect(res.conversations).toHaveLength(1);
    expect(res.conversations[0].childConversationIds).toEqual(['child-abc-1234']);
  });
});
