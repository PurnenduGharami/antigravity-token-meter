import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseCliArgs, runCli } from '../surfaces/cli/cli';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-meter-cli-test-'));
  tempDirs.push(dir);
  return dir;
}

function setupFixtureWorkspace(): { brainDir: string; dataDir: string } {
  const tmp = makeTempDir();
  const brainDir = path.join(tmp, 'brain');
  const dataDir = path.join(tmp, 'data');
  const logDir = path.join(brainDir, 'conv-cli-1', '.system_generated', 'logs');
  fs.mkdirSync(logDir, { recursive: true });
  const fixturePath = path.join(__dirname, 'fixtures', 'sample-conversation.jsonl');
  fs.copyFileSync(fixturePath, path.join(logDir, 'transcript.jsonl'));
  return { brainDir, dataDir };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Terminal CLI', () => {
  it('parses CLI flags cleanly', () => {
    const opts = parseCliArgs([
      '--period',
      'sinceReset',
      '--watch',
      '5',
      '--privacy',
      '--csv',
      'models',
      '--brain-path',
      '/tmp/b1',
      '--port',
      '4500',
      '--no-open'
    ]);
    expect(opts.period).toBe('sinceReset');
    expect(opts.watchSeconds).toBe(5);
    expect(opts.privacy).toBe(true);
    expect(opts.csvDataset).toBe('models');
    expect(opts.brainPaths).toEqual(['/tmp/b1']);
    expect(opts.port).toBe(4500);
    expect(opts.noOpen).toBe(true);
  });

  it('prints dashboard summary, --json, --csv, --inspect active, and --reset-now', async () => {
    const { brainDir, dataDir } = setupFixtureWorkspace();
    const out: string[] = [];
    const err: string[] = [];
    const io = {
      stdout: (s: string) => out.push(s),
      stderr: (s: string) => err.push(s),
      isTty: false
    };
    const isolatedRoots = {
      brainRoots: [{ dir: brainDir, source: 'test', surface: 'app' as const }]
    };

    // Dashboard text view
    let code = await runCli(
      ['--data-dir', dataDir, '--period', 'allTime', '--no-color'],
      io,
      isolatedRoots
    );
    expect(code).toBe(0);
    expect(err).toHaveLength(0);
    const dashboardText = out.join('\n');
    expect(dashboardText).toContain('ANTIGRAVITY TOKEN METER');
    expect(dashboardText).toContain('Refactor the billing service');

    // Privacy JSON output
    out.length = 0;
    code = await runCli(
      ['--data-dir', dataDir, '--json', '--privacy'],
      io,
      isolatedRoots
    );
    expect(code).toBe(0);
    const parsedJson = JSON.parse(out.join('\n')) as {
      anonymized: boolean;
      conversations: Array<{ title: string }>;
    };
    expect(parsedJson.anonymized).toBe(true);
    expect(parsedJson.conversations.some((c) => c.title.startsWith('Chat #'))).toBe(true);

    // CSV models output
    out.length = 0;
    code = await runCli(
      ['--data-dir', dataDir, '--csv', 'models'],
      io,
      isolatedRoots
    );
    expect(code).toBe(0);
    expect(out.join('\n')).toContain('period,model,steps,input_tokens,cache_read_tokens,output_tokens');

    // Inspect active conversation
    out.length = 0;
    code = await runCli(
      ['--data-dir', dataDir, '--inspect', 'active', '--no-color'],
      io,
      isolatedRoots
    );
    expect(code).toBe(0);
    expect(out.join('\n')).toContain('SPIKE INSPECTOR:');
    expect(out.join('\n')).toContain('Turn-by-Turn Context Steps');

    // Manual reset marker persistence
    out.length = 0;
    code = await runCli(
      ['--data-dir', dataDir, '--reset-now', '--no-color'],
      io,
      isolatedRoots
    );
    expect(code).toBe(0);
    const stateRaw = JSON.parse(
      fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8')
    ) as { quotaResetSchedule: string; manualResetAtMs: number | null };
    expect(stateRaw.quotaResetSchedule).toBe('manual');
    expect(typeof stateRaw.manualResetAtMs).toBe('number');
  });
});
