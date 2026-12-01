import type { ConversationSummary, UsageSnapshot, WorkspaceSummary } from '../scanner/types';

export type CsvDataset = 'conversations' | 'daily' | 'models';

export interface ExportOptions {
  anonymize: boolean;
}

class PrivacyAliasMapper {
  private readonly chatIds = new Map<string, string>();
  private readonly chatTitles = new Map<string, string>();
  private readonly workspaceNames = new Map<string, string>();
  private chatCounter = 0;
  private workspaceCounter = 0;

  private nextAlphaCode(index: number): string {
    let n = index;
    let out = '';
    do {
      out = String.fromCharCode(65 + (n % 26)) + out;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return out;
  }

  public getChatAlias(id: string): { id: string; title: string } {
    const existingId = this.chatIds.get(id);
    const existingTitle = this.chatTitles.get(id);
    if (existingId && existingTitle) {
      return { id: existingId, title: existingTitle };
    }
    this.chatCounter += 1;
    const aliasId = `chat-${this.chatCounter}`;
    const aliasTitle = `Chat #${this.chatCounter}`;
    this.chatIds.set(id, aliasId);
    this.chatTitles.set(id, aliasTitle);
    return { id: aliasId, title: aliasTitle };
  }

  public getWorkspaceAlias(name: string | null): string | null {
    if (!name || name === 'Unassigned') return name;
    const existing = this.workspaceNames.get(name);
    if (existing) return existing;
    const code = this.nextAlphaCode(this.workspaceCounter);
    this.workspaceCounter += 1;
    const alias = `Workspace ${code}`;
    this.workspaceNames.set(name, alias);
    return alias;
  }
}

function escapeCsvCell(raw: string | number | boolean | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number' || typeof raw === 'boolean') {
    return String(raw);
  }
  let text = String(raw);
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function toCsvRow(cells: Array<string | number | boolean | null | undefined>): string {
  return cells.map(escapeCsvCell).join(',');
}

function sanitizeConversationForExport(
  conv: ConversationSummary,
  anonymize: boolean,
  mapper: PrivacyAliasMapper
) {
  const alias = anonymize ? mapper.getChatAlias(conv.id) : null;
  const wsName = anonymize
    ? mapper.getWorkspaceAlias(conv.workspaceName)
    : conv.workspaceName;

  return {
    id: alias ? alias.id : conv.id,
    title: alias ? alias.title : conv.title,
    surface: conv.surface,
    source: conv.source,
    workspaceName: wsName,
    matchesCurrentWorkspace: conv.matchesCurrentWorkspace,
    lastModel: conv.lastModel,
    steps: conv.steps,
    lastContextTokens: conv.lastContextTokens,
    peakContextTokens: conv.peakContextTokens,
    spikeCount: conv.spikeCount,
    largestSpikeDelta: conv.largestSpikeDelta,
    subagentCount: conv.subagentCount ?? 0,
    subagentNewTokens: conv.subagentNewTokens ?? 0,
    inputTokens: conv.inputTokens,
    cacheReadTokens: conv.cacheReadTokens,
    outputTokens: conv.outputTokens,
    lastStepAtIso: conv.lastStepAtMs ? new Date(conv.lastStepAtMs).toISOString() : null,
    lastUpdatedIso: conv.lastUpdatedMs ? new Date(conv.lastUpdatedMs).toISOString() : null
  };
}

function sanitizeWorkspaceForExport(
  ws: WorkspaceSummary,
  anonymize: boolean,
  mapper: PrivacyAliasMapper
) {
  return {
    workspaceName: anonymize ? mapper.getWorkspaceAlias(ws.workspaceName) : ws.workspaceName,
    matchesCurrentWorkspace: ws.matchesCurrentWorkspace,
    conversations: ws.conversations,
    steps: ws.steps,
    inputTokens: ws.inputTokens,
    cacheReadTokens: ws.cacheReadTokens,
    outputTokens: ws.outputTokens
  };
}

export function exportSnapshotAsJson(snapshot: UsageSnapshot, options: ExportOptions): string {
  const mapper = new PrivacyAliasMapper();
  const conversations = snapshot.conversations.map((c) =>
    sanitizeConversationForExport(c, options.anonymize, mapper)
  );
  const byWorkspace = snapshot.byWorkspace.map((w) =>
    sanitizeWorkspaceForExport(w, options.anonymize, mapper)
  );
  const active = snapshot.active
    ? sanitizeConversationForExport(snapshot.active, options.anonymize, mapper)
    : null;

  const payload = {
    exportedAtIso: new Date().toISOString(),
    anonymized: options.anonymize,
    todayKey: snapshot.todayKey,
    totalConversations: snapshot.totalConversations,
    active,
    quotaWindow: snapshot.quotaWindow,
    periods: snapshot.periods,
    burnRate: snapshot.burnRate,
    heatmapSummary: {
      currentStreakDays: snapshot.heatmap.currentStreakDays,
      longestStreakDays: snapshot.heatmap.longestStreakDays,
      activeDaysCount: snapshot.heatmap.activeDaysCount,
      peakDay: snapshot.heatmap.peakDay,
      busiestHour: snapshot.heatmap.busiestHour
    },
    today: snapshot.today,
    last7Days: snapshot.last7Days,
    allTime: snapshot.allTime,
    bySurface: snapshot.bySurface,
    byWorkspace,
    byModelAllTime: snapshot.byModelAllTime,
    byModelToday: snapshot.byModelToday,
    dailySeries: snapshot.dailySeries,
    conversations
  };

  return JSON.stringify(payload, null, 2);
}

export function exportSnapshotAsCsv(
  snapshot: UsageSnapshot,
  dataset: CsvDataset,
  options: ExportOptions
): string {
  const mapper = new PrivacyAliasMapper();
  const lines: string[] = [];

  if (dataset === 'daily') {
    lines.push(toCsvRow(['date', 'steps', 'input_tokens', 'cache_read_tokens', 'output_tokens']));
    for (const d of snapshot.dailySeries) {
      lines.push(toCsvRow([d.date, d.steps, d.inputTokens, d.cacheReadTokens, d.outputTokens]));
    }
    return lines.join('\n');
  }

  if (dataset === 'models') {
    lines.push(
      toCsvRow(['period', 'model', 'steps', 'input_tokens', 'cache_read_tokens', 'output_tokens'])
    );
    for (const m of snapshot.byModelAllTime) {
      lines.push(
        toCsvRow(['all_time', m.model, m.steps, m.inputTokens, m.cacheReadTokens, m.outputTokens])
      );
    }
    for (const m of snapshot.byModelToday) {
      lines.push(
        toCsvRow(['today', m.model, m.steps, m.inputTokens, m.cacheReadTokens, m.outputTokens])
      );
    }
    return lines.join('\n');
  }

  lines.push(
    toCsvRow([
      'id',
      'title',
      'surface',
      'workspace',
      'model',
      'steps',
      'live_context_tokens',
      'peak_context_tokens',
      'spike_count',
      'largest_spike_delta',
      'subagent_count',
      'input_tokens',
      'cache_read_tokens',
      'output_tokens',
      'last_updated_iso'
    ])
  );

  for (const conv of snapshot.conversations) {
    const clean = sanitizeConversationForExport(conv, options.anonymize, mapper);
    lines.push(
      toCsvRow([
        clean.id,
        clean.title,
        clean.surface,
        clean.workspaceName ?? 'Unassigned',
        clean.lastModel,
        clean.steps,
        clean.lastContextTokens,
        clean.peakContextTokens,
        clean.spikeCount,
        clean.largestSpikeDelta,
        clean.subagentCount,
        clean.inputTokens,
        clean.cacheReadTokens,
        clean.outputTokens,
        clean.lastUpdatedIso ?? ''
      ])
    );
  }

  return lines.join('\n');
}
