import { formatTokens } from '../../src/scanner/transcriptScanner';
import type {
  ConversationDetail,
  ConversationSummary,
  TimeRangeKey,
  UsageSnapshot
} from '../../src/scanner/types';

export interface CliDashboardFormatOptions {
  period: TimeRangeKey;
  privacyMode: boolean;
  thresholds: {
    warning: number;
    critical: number;
  };
  showCostEstimates: boolean;
  useColor: boolean;
}

export interface CliSpikeFormatOptions {
  privacyMode: boolean;
  useColor: boolean;
}

interface Painter {
  bold: (s: string) => string;
  dim: (s: string) => string;
  cyan: (s: string) => string;
  green: (s: string) => string;
  yellow: (s: string) => string;
  red: (s: string) => string;
  magenta: (s: string) => string;
}

function makePainter(useColor: boolean): Painter {
  const wrap = (code: string) => (text: string) =>
    useColor ? `\x1b[${code}m${text}\x1b[0m` : text;
  return {
    bold: wrap('1'),
    dim: wrap('2'),
    cyan: wrap('36'),
    green: wrap('32'),
    yellow: wrap('33'),
    red: wrap('31'),
    magenta: wrap('35')
  };
}

function padRight(text: string, width: number): string {
  if (text.length >= width) return text.slice(0, width - 1) + '…';
  return text + ' '.repeat(width - text.length);
}

function padLeft(text: string, width: number): string {
  if (text.length >= width) return text;
  return ' '.repeat(width - text.length) + text;
}

function formatDurationShort(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  const clamped = Math.max(0, ms);
  const totalMins = Math.round(clamped / 60_000);
  const d = Math.floor(totalMins / 1440);
  const h = Math.floor((totalMins % 1440) / 60);
  const m = totalMins % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function formatUsd(val: number): string {
  if (val <= 0) return '$0.00';
  if (val < 0.01) return '<$0.01';
  if (val < 100) return `$${val.toFixed(2)}`;
  return `$${Math.round(val).toLocaleString()}`;
}

function renderGauge(value: number, max: number, width = 22): string {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const filled = Math.round(ratio * width);
  return `[${'#'.repeat(filled)}${'-'.repeat(width - filled)}]`;
}

function aliasForConv(
  conv: ConversationSummary,
  index: number,
  privacyMode: boolean
): string {
  return privacyMode ? `Chat #${index + 1}` : conv.title;
}

function aliasForWorkspace(
  name: string | null,
  wsIndexMap: Map<string, string>,
  privacyMode: boolean
): string {
  if (!name || name === 'Unassigned') return 'Unassigned';
  if (!privacyMode) return name;
  let alias = wsIndexMap.get(name);
  if (!alias) {
    const idx = wsIndexMap.size;
    alias = `Workspace ${String.fromCharCode(65 + (idx % 26))}`;
    wsIndexMap.set(name, alias);
  }
  return alias;
}

export function formatCliDashboard(
  snapshot: UsageSnapshot,
  options: CliDashboardFormatOptions
): string {
  const c = makePainter(options.useColor);
  const lines: string[] = [];
  const wsMap = new Map<string, string>();

  const headerLine = `${c.bold(c.cyan('ANTIGRAVITY TOKEN METER'))} ${c.dim(
    `(${snapshot.totalConversations} chats · ${snapshot.scannedFiles} files · ${snapshot.scanDurationMs} ms)`
  )}`;
  lines.push(headerLine);
  lines.push(
    c.dim(
      `0 Agent Tokens · 0 Network · Read-only logs · Updated ${new Date(
        snapshot.updatedAtMs
      ).toLocaleTimeString()}${options.privacyMode ? ' · PRIVACY ON' : ''}`
    )
  );
  lines.push('');

  // Active chat
  const active = snapshot.active;
  if (active) {
    const ctx = active.lastContextTokens;
    const isCrit = ctx >= options.thresholds.critical;
    const isWarn = !isCrit && ctx >= options.thresholds.warning;
    const healthLabel = isCrit
      ? c.red('[CRITICAL]')
      : isWarn
        ? c.yellow('[HIGH]')
        : c.green('[HEALTHY]');
    const title = options.privacyMode ? 'Chat #1' : active.title;
    const gauge = renderGauge(ctx, options.thresholds.critical);
    lines.push(
      `${c.bold('Active Chat:')} ${title} ${c.dim(`[${active.surface}]`)}`
    );
    lines.push(
      `  Context: ${c.bold(formatTokens(ctx))} ${healthLabel} ${gauge} ${c.dim(
        `Model: ${active.lastModel || 'unknown'} · Steps: ${active.steps} · Spikes: ${active.spikeCount}`
      )}`
    );
  } else {
    lines.push(`${c.bold('Active Chat:')} ${c.dim('No conversations found yet')}`);
  }

  // Quota & Burn rate
  const resetRem =
    snapshot.quotaWindow.remainingMs !== null && snapshot.quotaWindow.remainingMs !== undefined
      ? ` (resets in ${formatDurationShort(snapshot.quotaWindow.remainingMs)})`
      : '';
  lines.push(
    `${c.bold('Quota Window:')} ${snapshot.quotaWindow.label}${resetRem}`
  );
  lines.push(
    `${c.bold('Burn & Streak:')} ${formatTokens(snapshot.burnRate.newTokensPerMin15m)}/min (15m) · ${formatTokens(snapshot.burnRate.newTokensPerHour60m)}/hr (60m) · ${c.green(`${snapshot.heatmap.currentStreakDays}d streak`)}`
  );
  lines.push('');

  // Period table
  lines.push(c.bold('Usage Windows'));
  const periodOrder: TimeRangeKey[] = [
    'sinceReset',
    'last5h',
    'today',
    'last7d',
    'last30d',
    'allTime'
  ];
  lines.push(
    c.dim(
      `  ${padRight('Window', 14)} ${padLeft('New Tok', 10)} ${padLeft('Input', 10)} ${padLeft('Output', 10)} ${padLeft('Cache Rd', 10)} ${padLeft('Chats', 7)}${options.showCostEstimates ? ` ${padLeft('API-Eq', 9)}` : ''}`
    )
  );
  for (const key of periodOrder) {
    const p = snapshot.periods[key];
    const newTok = p.bucket.inputTokens + p.bucket.outputTokens;
    const marker = key === options.period ? c.cyan('>') : ' ';
    const costCol = options.showCostEstimates
      ? ` ${padLeft(formatUsd(p.cost.estimatedCostUsd), 9)}`
      : '';
    const row = `${marker} ${padRight(p.label, 14)} ${padLeft(formatTokens(newTok), 10)} ${padLeft(formatTokens(p.bucket.inputTokens), 10)} ${padLeft(formatTokens(p.bucket.outputTokens), 10)} ${padLeft(formatTokens(p.bucket.cacheReadTokens), 10)} ${padLeft(String(p.conversations), 7)}${costCol}`;
    lines.push(key === options.period ? c.bold(row) : row);
  }
  lines.push('');

  // Models for selected period
  const selectedPeriod = snapshot.periods[options.period] ?? snapshot.periods.today;
  if (selectedPeriod.byModel.length > 0) {
    lines.push(
      c.bold(
        `Models (${selectedPeriod.label})${
          options.showCostEstimates
            ? ` — Est. ${formatUsd(selectedPeriod.cost.estimatedCostUsd)} (Cache saved ${formatUsd(selectedPeriod.cost.cacheSavingsUsd)})`
            : ''
        }`
      )
    );
    for (const m of selectedPeriod.byModel.slice(0, 8)) {
      const mNew = m.inputTokens + m.outputTokens;
      const costStr =
        options.showCostEstimates && m.cost
          ? ` · ${formatUsd(m.cost.estimatedCostUsd)}`
          : '';
      lines.push(
        `  ${padRight(m.model || 'unknown', 28)} ${padLeft(formatTokens(mNew), 9)} new  ${padLeft(formatTokens(m.cacheReadTokens), 9)} cache  ${padLeft(`${m.steps} steps`, 10)}${costStr}`
      );
    }
    lines.push('');
  }

  // Recent conversations
  if (snapshot.conversations.length > 0) {
    lines.push(c.bold('Recent Conversations'));
    lines.push(
      c.dim(
        `  ${padRight('Title', 32)} ${padRight('Surf', 5)} ${padRight('Workspace', 16)} ${padLeft('Ctx', 8)} ${padLeft('New', 8)} ${padLeft('Spk', 4)}`
      )
    );
    for (let i = 0; i < Math.min(8, snapshot.conversations.length); i += 1) {
      const conv = snapshot.conversations[i];
      const title = aliasForConv(conv, i, options.privacyMode);
      const ws = aliasForWorkspace(conv.workspaceName, wsMap, options.privacyMode);
      const newTok = conv.inputTokens + conv.outputTokens;
      lines.push(
        `  ${padRight(title, 32)} ${padRight(conv.surface, 5)} ${padRight(ws, 16)} ${padLeft(formatTokens(conv.lastContextTokens), 8)} ${padLeft(formatTokens(newTok), 8)} ${padLeft(String(conv.spikeCount), 4)}`
      );
    }
  } else {
    lines.push(
      c.yellow(
        'No transcript logs discovered. Pass --brain-path <dir> if your Antigravity brain directory is elsewhere.'
      )
    );
  }

  return lines.join('\n');
}

export function formatCliSpikeReport(
  detail: ConversationDetail,
  options: CliSpikeFormatOptions
): string {
  const c = makePainter(options.useColor);
  const lines: string[] = [];
  const title = options.privacyMode ? 'Chat #1' : detail.summary.title;
  const ws = options.privacyMode
    ? detail.summary.workspaceName
      ? 'Workspace A'
      : 'Unassigned'
    : detail.summary.workspaceName ?? 'Unassigned';

  lines.push(c.bold(c.cyan(`SPIKE INSPECTOR: ${title}`)));
  lines.push(
    c.dim(
      `ID: ${options.privacyMode ? 'chat-1' : detail.summary.id} · Surface: ${detail.summary.surface} · Workspace: ${ws}`
    )
  );
  lines.push(
    `Peak Context: ${c.bold(formatTokens(detail.analysis.peakContextTokens))} · Spikes: ${detail.analysis.spikeCount} · Compactions: ${detail.analysis.compactionCount}`
  );
  lines.push('');

  if (detail.analysis.toolBlameBreakdown.length > 0) {
    lines.push(c.bold('Top Attributed Tools'));
    for (const tool of detail.analysis.toolBlameBreakdown.slice(0, 8)) {
      lines.push(
        `  ${padRight(tool.toolName, 26)} +${padLeft(formatTokens(tool.totalAttributedDelta), 8)} across ${tool.spikeStepCount} spike(s) (${tool.callCount} calls)`
      );
    }
    lines.push('');
  }

  lines.push(c.bold('Turn-by-Turn Context Steps'));
  lines.push(
    c.dim(
      `  ${padLeft('#', 4)} ${padRight('Model', 22)} ${padLeft('Context', 9)} ${padLeft('Delta', 9)} ${padLeft('New In', 8)} ${padLeft('Out', 8)}  Activity`
    )
  );
  for (const step of detail.analysis.steps) {
    const deltaStr =
      step.contextDelta >= 0
        ? `+${formatTokens(step.contextDelta)}`
        : formatTokens(step.contextDelta);
    const coloredDelta = step.isSpike
      ? c.yellow(padLeft(deltaStr, 9))
      : step.isCompaction
        ? c.green(padLeft(deltaStr, 9))
        : padLeft(deltaStr, 9);
    const attr = options.privacyMode
      ? step.redactedAttributionSummary
      : step.attributionSummary;
    lines.push(
      `  ${padLeft(String(step.stepIndex + 1), 4)} ${padRight(step.model || 'unknown', 22)} ${padLeft(formatTokens(step.contextTokens), 9)} ${coloredDelta} ${padLeft(formatTokens(step.inputTokens), 8)} ${padLeft(formatTokens(step.outputTokens), 8)}  ${attr}`
    );
  }

  return lines.join('\n');
}
