import { formatUsd } from '../analytics/costEstimator';
import { formatTokens } from '../scanner/transcriptScanner';
import type { ContextHealthLevel, StatusBarMode, UsageSnapshot } from '../scanner/types';

export interface TooltipOptions {
  warningThreshold: number;
  criticalThreshold: number;
  privacyMode: boolean;
  dailySoftCapTokens?: number;
  resetCycleSoftCapTokens?: number;
  showCostEstimates?: boolean;
}

export interface NudgeEvent {
  conversationId: string;
  title: string;
  contextTokens: number;
  level: 'warning' | 'critical';
}

export function evaluateContextHealth(
  contextTokens: number,
  warningThreshold: number,
  criticalThreshold: number
): ContextHealthLevel {
  const warn = Math.max(1000, warningThreshold);
  const crit = Math.max(warn + 1000, criticalThreshold);
  if (contextTokens >= crit) return 'critical';
  if (contextTokens >= warn) return 'warning';
  return 'normal';
}

export function evaluateSoftCapHealth(
  usedTokens: number,
  softCapTokens: number
): ContextHealthLevel {
  if (!Number.isFinite(softCapTokens) || softCapTokens <= 0) return 'normal';
  const ratio = usedTokens / softCapTokens;
  if (ratio >= 0.95) return 'critical';
  if (ratio >= 0.75) return 'warning';
  return 'normal';
}

function getHealthIcon(health: ContextHealthLevel): string {
  if (health === 'critical') return '$(flame)';
  if (health === 'warning') return '$(warning)';
  return '$(pulse)';
}

export function buildStatusBarText(
  snapshot: UsageSnapshot | null,
  mode: StatusBarMode,
  health: ContextHealthLevel
): string {
  if (!snapshot) {
    return '$(pulse) Tokens: ...';
  }

  const today = snapshot.today;
  const resetBucket = snapshot.periods?.sinceReset?.bucket ?? today;
  const last7Bucket = snapshot.periods?.last7d?.bucket ?? snapshot.last7Days;

  if (mode === 'today') {
    const icon = getHealthIcon(health);
    return `${icon} Today: ${formatTokens(today.inputTokens)} in · ${formatTokens(today.outputTokens)} out (${formatTokens(today.cacheReadTokens)} cache)`;
  }

  if (mode === 'sinceReset') {
    const icon = getHealthIcon(health);
    return `${icon} Reset: ${formatTokens(resetBucket.inputTokens + resetBucket.outputTokens)} new · ${formatTokens(resetBucket.cacheReadTokens)} cache`;
  }

  if (mode === 'last7Days') {
    return `$(pulse) 7d: ${formatTokens(last7Bucket.inputTokens + last7Bucket.outputTokens)} new (${formatTokens(last7Bucket.cacheReadTokens)} cache)`;
  }

  if (!snapshot.active) {
    return '$(pulse) Tokens: 0';
  }

  const active = snapshot.active;
  const icon = getHealthIcon(health);

  if (mode === 'both') {
    return `${icon} Ctx ${formatTokens(active.lastContextTokens)} | Today ${formatTokens(today.inputTokens + today.outputTokens)}`;
  }
  return `${icon} ${formatTokens(active.lastContextTokens)} ctx | ${formatTokens(active.inputTokens)} in · ${formatTokens(active.outputTokens)} out`;
}

function calcCacheHitPct(inp: number, cache: number): number {
  const total = inp + cache;
  if (total <= 0) return 0;
  return Math.round((cache / total) * 100);
}

function sanitizeMdText(text: string): string {
  return text.replace(/[*_`[\]()<>]/g, '');
}

function formatCapSuffix(newTokens: number, cap: number | undefined): string {
  if (!cap || cap <= 0) return '';
  const pct = Math.round((newTokens / cap) * 100);
  return ` · **${pct}%** of ${formatTokens(cap)} cap`;
}

export function buildTooltipMarkdown(
  snapshot: UsageSnapshot | null,
  mode: StatusBarMode,
  options: TooltipOptions
): string {
  if (!snapshot) {
    return '**Antigravity Token Meter**\n\nScanning local transcripts...';
  }

  const lines: string[] = [];
  lines.push('**Antigravity Token Meter** *(0 agent tokens · 0 network · read-only)*\n');

  if (snapshot.active) {
    const a = snapshot.active;
    const health = evaluateContextHealth(
      a.lastContextTokens,
      options.warningThreshold,
      options.criticalThreshold
    );
    const hitPct = calcCacheHitPct(a.inputTokens, a.cacheReadTokens);
    const displayTitle = options.privacyMode ? 'Active Chat (Masked)' : sanitizeMdText(a.title);
    const wsBadge = a.workspaceName
      ? options.privacyMode
        ? ' · Workspace (Masked)'
        : ` · ${sanitizeMdText(a.workspaceName)}`
      : '';
    const scopeText =
      snapshot.activeScope === 'workspace' ? 'Current Workspace' : 'Most Recent Global';
    const healthLabel =
      health === 'critical'
        ? `CRITICAL (>= ${formatTokens(options.criticalThreshold)}) — consider /compact`
        : health === 'warning'
          ? `HIGH (>= ${formatTokens(options.warningThreshold)}) — consider /compact`
          : 'Healthy';

    lines.push(`**Active Chat (${scopeText}):** ${displayTitle}\n`);
    lines.push(`- Surface: \`${a.surface.toUpperCase()}\`${wsBadge}`);
    lines.push(`- Model: \`${a.lastModel}\``);
    lines.push(
      `- Latest Context: **${a.lastContextTokens.toLocaleString()}** (${formatTokens(a.lastContextTokens)}) — *${healthLabel}*`
    );
    lines.push(
      `- Uncached Input: **${a.inputTokens.toLocaleString()}** (${formatTokens(a.inputTokens)})`
    );
    lines.push(
      `- Cache Read: **${a.cacheReadTokens.toLocaleString()}** (${hitPct}% cache hit)`
    );
    lines.push(`- Output: **${a.outputTokens.toLocaleString()}** (${formatTokens(a.outputTokens)})`);
    if (a.spikeCount > 0) {
      lines.push(
        `- Context Spikes: **${a.spikeCount}** (largest +${formatTokens(a.largestSpikeDelta)})`
      );
    }
    if (a.subagentCount > 0) {
      lines.push(
        `- Spawned Subagents: **${a.subagentCount}** (+${formatTokens(a.subagentNewTokens)} new tokens)`
      );
    }
    lines.push('');
  } else {
    lines.push('*No active conversation transcripts found yet.*\n');
  }

  const resetPeriod = snapshot.periods?.sinceReset;
  if (resetPeriod) {
    const rb = resetPeriod.bucket;
    const rNew = rb.inputTokens + rb.outputTokens;
    lines.push(
      `**Since Reset** *(${snapshot.quotaWindow.label})*: **${formatTokens(rNew)}** new · ${formatTokens(rb.cacheReadTokens)} cache (${rb.steps} steps)${formatCapSuffix(rNew, options.resetCycleSoftCapTokens)}`
    );
  }

  const last5h = snapshot.periods?.last5h?.bucket;
  if (last5h) {
    lines.push(
      `**Last 5h:** **${formatTokens(last5h.inputTokens + last5h.outputTokens)}** new · ${formatTokens(last5h.cacheReadTokens)} cache (${last5h.steps} steps)`
    );
  }

  const t = snapshot.today;
  const tNew = t.inputTokens + t.outputTokens;
  lines.push(
    `**Today (${snapshot.todayKey}):** **${formatTokens(tNew)}** new (${formatTokens(t.inputTokens)} in · ${formatTokens(t.outputTokens)} out · ${formatTokens(t.cacheReadTokens)} cache)${formatCapSuffix(tNew, options.dailySoftCapTokens)}`
  );

  const l7 = snapshot.last7Days;
  lines.push(
    `**Last 7 Days:** **${formatTokens(l7.inputTokens + l7.outputTokens)}** new · ${formatTokens(l7.cacheReadTokens)} cache (${l7.steps} steps)`
  );

  const all = snapshot.allTime;
  lines.push(
    `**All Time (${snapshot.totalConversations} chats):** ${formatTokens(all.inputTokens)} in · ${formatTokens(all.cacheReadTokens)} cache · ${formatTokens(all.outputTokens)} out`
  );

  if (snapshot.burnRate && snapshot.burnRate.stepsLast15m > 0) {
    lines.push(
      `**Burn Rate (15m):** ${formatTokens(snapshot.burnRate.newTokensPerMin15m)} new tok/min (${snapshot.burnRate.stepsLast15m} steps)`
    );
  }

  if (options.showCostEstimates !== false && snapshot.periods?.allTime?.cost) {
    const c = snapshot.periods.allTime.cost;
    lines.push(
      `**Est. API-Eq (All Time):** ${formatUsd(c.estimatedCostUsd)} · *Cache Saved ${formatUsd(c.cacheSavingsUsd)}*`
    );
  }

  lines.push('');
  lines.push(`*Mode: \`${mode}\` · Click to open dashboard*`);

  return lines.join('\n');
}

export class CompactNudgeTracker {
  private baselineSeeded = false;
  private readonly notifiedLevelByConv = new Map<string, 'warning' | 'critical'>();

  public evaluate(
    snapshot: UsageSnapshot | null,
    warningThreshold: number,
    criticalThreshold: number,
    enabled: boolean
  ): NudgeEvent | null {
    if (!snapshot || !snapshot.active) return null;

    const active = snapshot.active;
    const health = evaluateContextHealth(
      active.lastContextTokens,
      warningThreshold,
      criticalThreshold
    );

    if (!this.baselineSeeded) {
      this.baselineSeeded = true;
      if (health !== 'normal') {
        this.notifiedLevelByConv.set(active.id, health);
      }
      return null;
    }

    if (health === 'normal') {
      this.notifiedLevelByConv.delete(active.id);
      return null;
    }

    if (!enabled) {
      return null;
    }

    const prev = this.notifiedLevelByConv.get(active.id);
    if (prev === health || (prev === 'critical' && health === 'warning')) {
      return null;
    }

    this.notifiedLevelByConv.set(active.id, health);
    return {
      conversationId: active.id,
      title: active.title,
      contextTokens: active.lastContextTokens,
      level: health
    };
  }
}
