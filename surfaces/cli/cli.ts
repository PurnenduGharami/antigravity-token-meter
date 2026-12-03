import { spawn } from 'node:child_process';
import type { CsvDataset } from '../../src/analytics/exporter';
import type { TimeRangeKey } from '../../src/scanner/types';
import { MeterRuntime, type MeterRuntimeOptions } from '../shared/runtime';
import { startLocalDashboardServer } from '../web/server';
import { formatCliDashboard, formatCliSpikeReport } from './formatter';

const CLI_VERSION = '1.2.0';

const VALID_PERIODS = new Set<TimeRangeKey>([
  'sinceReset',
  'last5h',
  'today',
  'last7d',
  'last30d',
  'allTime'
]);

const VALID_CSV_DATASETS = new Set<CsvDataset>(['conversations', 'daily', 'models']);

export interface ParsedCliArgs {
  help: boolean;
  version: boolean;
  period: TimeRangeKey;
  watchSeconds: number | null;
  inspectTarget: string | null;
  json: boolean;
  csvDataset: CsvDataset | null;
  privacy: boolean;
  resetNow: boolean;
  brainPaths: string[];
  dataDir?: string;
  serve: boolean;
  port: number;
  noOpen: boolean;
  noColor: boolean;
}

export interface CliIo {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  isTty?: boolean;
}

export function parseCliArgs(argv: string[]): ParsedCliArgs {
  const parsed: ParsedCliArgs = {
    help: false,
    version: false,
    period: 'today',
    watchSeconds: null,
    inspectTarget: null,
    json: false,
    csvDataset: null,
    privacy: false,
    resetNow: false,
    brainPaths: [],
    serve: false,
    port: 4317,
    noOpen: false,
    noColor: Boolean(process.env.NO_COLOR)
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '-h' || arg === '--help') {
      parsed.help = true;
    } else if (arg === '-v' || arg === '--version') {
      parsed.version = true;
    } else if (arg === '--json') {
      parsed.json = true;
    } else if (arg === '--privacy') {
      parsed.privacy = true;
    } else if (arg === '--reset-now') {
      parsed.resetNow = true;
    } else if (arg === '--serve') {
      parsed.serve = true;
    } else if (arg === '--no-open') {
      parsed.noOpen = true;
    } else if (arg === '--no-color') {
      parsed.noColor = true;
    } else if (arg === '--period' && argv[i + 1]) {
      const val = argv[++i] as TimeRangeKey;
      if (!VALID_PERIODS.has(val)) {
        throw new Error(`Invalid --period value "${val}". Expected one of: sinceReset, last5h, today, last7d, last30d, allTime.`);
      }
      parsed.period = val;
    } else if (arg.startsWith('--period=')) {
      const val = arg.slice('--period='.length) as TimeRangeKey;
      if (!VALID_PERIODS.has(val)) {
        throw new Error(`Invalid --period value "${val}". Expected one of: sinceReset, last5h, today, last7d, last30d, allTime.`);
      }
      parsed.period = val;
    } else if (arg === '--watch') {
      const next = argv[i + 1];
      if (next && /^\d+(?:\.\d+)?$/.test(next)) {
        parsed.watchSeconds = Math.max(1, Number(argv[++i]));
      } else {
        parsed.watchSeconds = 3;
      }
    } else if (arg.startsWith('--watch=')) {
      const num = Number(arg.slice('--watch='.length));
      if (!Number.isFinite(num) || num <= 0) {
        throw new Error('Invalid --watch interval (expected positive seconds).');
      }
      parsed.watchSeconds = Math.max(1, num);
    } else if (arg === '--inspect' && argv[i + 1]) {
      parsed.inspectTarget = argv[++i];
    } else if (arg.startsWith('--inspect=')) {
      parsed.inspectTarget = arg.slice('--inspect='.length);
    } else if (arg === '--csv') {
      const next = argv[i + 1];
      if (next && !next.startsWith('-')) {
        const ds = argv[++i] as CsvDataset;
        if (!VALID_CSV_DATASETS.has(ds)) {
          throw new Error(`Invalid --csv dataset "${ds}". Expected: conversations, daily, or models.`);
        }
        parsed.csvDataset = ds;
      } else {
        parsed.csvDataset = 'conversations';
      }
    } else if (arg.startsWith('--csv=')) {
      const ds = arg.slice('--csv='.length) as CsvDataset;
      if (!VALID_CSV_DATASETS.has(ds)) {
        throw new Error(`Invalid --csv dataset "${ds}". Expected: conversations, daily, or models.`);
      }
      parsed.csvDataset = ds;
    } else if (arg === '--brain-path' && argv[i + 1]) {
      parsed.brainPaths.push(argv[++i]);
    } else if (arg.startsWith('--brain-path=')) {
      parsed.brainPaths.push(arg.slice('--brain-path='.length));
    } else if (arg === '--data-dir' && argv[i + 1]) {
      parsed.dataDir = argv[++i];
    } else if (arg.startsWith('--data-dir=')) {
      parsed.dataDir = arg.slice('--data-dir='.length);
    } else if (arg === '--port' && argv[i + 1]) {
      const port = Number(argv[++i]);
      if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new Error('Invalid --port value (expected 0..65535).');
      }
      parsed.port = port;
    } else if (arg.startsWith('--port=')) {
      const port = Number(arg.slice('--port='.length));
      if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new Error('Invalid --port value (expected 0..65535).');
      }
      parsed.port = port;
    } else {
      throw new Error(`Unknown argument: ${arg}. Run with --help for usage.`);
    }
  }

  return parsed;
}

export function getCliHelpText(): string {
  return `Antigravity Token Meter CLI v${CLI_VERSION}
Read-only local LLM token meter, quota reset tracker & spike inspector (0 agent tokens, 0 network).

Usage:
  antigravity-token-meter [options]

Options:
  --period <window>     Summary period: sinceReset | last5h | today | last7d | last30d | allTime (default: today)
  --watch [seconds]     Live auto-refresh terminal view (default: 3s)
  --inspect <target>    Inspect context spikes for "active" or a <conversationId>
  --json                Output machine-readable JSON snapshot
  --csv [dataset]       Output CSV (conversations | daily | models; default: conversations)
  --privacy             Mask conversation titles, workspaces, and tool targets
  --reset-now           Set manual quota reset marker to right now
  --brain-path <dir>    Additional Antigravity brain directory to scan (repeatable)
  --data-dir <dir>      Directory for local cache & state (default: ~/.antigravity-token-meter)
  --serve               Start local loopback web dashboard (127.0.0.1 only)
  --port <number>       Port for --serve (default: 4317, 0 for random)
  --no-open             Do not auto-open browser when using --serve
  --no-color            Disable ANSI colors
  -v, --version         Show version
  -h, --help            Show help
`;
}

function openBrowserUrl(url: string): void {
  try {
    if (process.platform === 'win32') {
      const child = spawn('cmd', ['/c', 'start', '', url], {
        detached: true,
        stdio: 'ignore'
      });
      child.unref();
    } else if (process.platform === 'darwin') {
      const child = spawn('open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    } else {
      const child = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    }
  } catch {
    // Ignore browser launch errors; URL is printed to stdout.
  }
}

export async function runCli(
  argv: string[],
  io: CliIo = {
    stdout: (text) => process.stdout.write(`${text}\n`),
    stderr: (text) => process.stderr.write(`${text}\n`),
    isTty: Boolean(process.stdout.isTTY)
  },
  runtimeOverrides: Partial<MeterRuntimeOptions> = {}
): Promise<number> {
  let opts: ParsedCliArgs;
  try {
    opts = parseCliArgs(argv);
  } catch (err) {
    io.stderr(err instanceof Error ? err.message : String(err));
    return 1;
  }

  if (opts.help) {
    io.stdout(getCliHelpText());
    return 0;
  }

  if (opts.version) {
    io.stdout(CLI_VERSION);
    return 0;
  }

  const runtime = new MeterRuntime({
    dataDir: opts.dataDir,
    extraBrainPaths: opts.brainPaths,
    ...runtimeOverrides
  });
  await runtime.init();

  if (opts.resetNow) {
    await runtime.markQuotaResetNow();
  }

  if (opts.serve) {
    const handle = await startLocalDashboardServer(runtime, { port: opts.port });
    io.stdout(`Antigravity Token Meter Web Dashboard listening on ${handle.url}`);
    io.stdout('Press Ctrl+C to stop.');
    if (!opts.noOpen) {
      openBrowserUrl(handle.url);
    }

    await new Promise<void>((resolve) => {
      const shutdown = async () => {
        process.off('SIGINT', onSigint);
        process.off('SIGTERM', onSigterm);
        await handle.close();
        await runtime.dispose();
        resolve();
      };
      const onSigint = () => void shutdown();
      const onSigterm = () => void shutdown();
      process.on('SIGINT', onSigint);
      process.on('SIGTERM', onSigterm);
    });
    return 0;
  }

  const renderOnce = async (): Promise<number> => {
    const stateMsg = await runtime.scan();
    const usePrivacy = opts.privacy || stateMsg.privacyMode;
    const useColor = !opts.noColor && Boolean(io.isTty);

    if (opts.json) {
      const artifact = await runtime.exportData('json', 'conversations', usePrivacy);
      io.stdout(artifact.content);
      return 0;
    }

    if (opts.csvDataset) {
      const artifact = await runtime.exportData('csv', opts.csvDataset, usePrivacy);
      io.stdout(artifact.content);
      return 0;
    }

    if (opts.inspectTarget) {
      const targetId =
        opts.inspectTarget === 'active'
          ? stateMsg.snapshot.active?.id ?? ''
          : opts.inspectTarget;
      const detail = targetId ? runtime.inspectConversation(targetId) : null;
      if (!detail) {
        io.stderr(
          opts.inspectTarget === 'active'
            ? 'No active conversation found to inspect.'
            : `Conversation not found: ${opts.inspectTarget}`
        );
        return 1;
      }
      io.stdout(
        formatCliSpikeReport(detail, {
          privacyMode: usePrivacy,
          useColor
        })
      );
      return 0;
    }

    io.stdout(
      formatCliDashboard(stateMsg.snapshot, {
        period: opts.period,
        privacyMode: usePrivacy,
        thresholds: stateMsg.thresholds,
        showCostEstimates: stateMsg.showCostEstimates,
        useColor
      })
    );
    return 0;
  };

  if (opts.watchSeconds !== null && !opts.json && !opts.csvDataset) {
    const clearScreen = () => {
      if (io.isTty) {
        process.stdout.write('\x1b[2J\x1b[H');
      }
    };
    clearScreen();
    await renderOnce();

    await new Promise<void>((resolve) => {
      const timer = setInterval(() => {
        clearScreen();
        void renderOnce();
      }, opts.watchSeconds! * 1000);

      const shutdown = async () => {
        clearInterval(timer);
        process.off('SIGINT', onSigint);
        process.off('SIGTERM', onSigterm);
        await runtime.dispose();
        resolve();
      };
      const onSigint = () => void shutdown();
      const onSigterm = () => void shutdown();
      process.on('SIGINT', onSigint);
      process.on('SIGTERM', onSigterm);
    });
    return 0;
  }

  const code = await renderOnce();
  await runtime.dispose();
  return code;
}

if (
  typeof require !== 'undefined' &&
  typeof module !== 'undefined' &&
  require.main === module &&
  !process.env.VITEST
) {
  runCli(process.argv.slice(2))
    .then((code) => {
      process.exit(code);
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
