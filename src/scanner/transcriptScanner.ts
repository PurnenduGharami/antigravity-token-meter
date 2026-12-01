import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  BrainRoot,
  CacheEntry,
  ConversationStats,
  StepRecord,
  SurfaceType,
  TokenBucket,
  ToolCallSummary
} from './types';
import {
  extractPathHintsFromToolCalls,
  extractPathHintsFromUserInput,
  normalizeFsPath,
  unwrapToolArg
} from './workspaceMatcher';

const CHUNK_SIZE = 512 * 1024; // 512 KB
const READ_CONCURRENCY = 12;
const CACHE_VERSION = 3;

export function createEmptyBucket(): TokenBucket {
  return {
    steps: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0
  };
}

export function addToBucket(bucket: TokenBucket, inp: number, cache: number, out: number): void {
  bucket.steps += 1;
  bucket.inputTokens += inp;
  bucket.cacheReadTokens += cache;
  bucket.outputTokens += out;
}

export function toLocalDateKey(dateOrMs: Date | number): string {
  const d = dateOrMs instanceof Date ? dateOrMs : new Date(dateOrMs);
  if (Number.isNaN(d.getTime())) {
    return toLocalDateKey(Date.now());
  }
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function parseDateMs(createdAt: unknown, fallbackMs: number): number {
  if (typeof createdAt === 'string' && createdAt) {
    const parsed = Date.parse(createdAt);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallbackMs;
}

export function extractTitle(content: unknown): string {
  if (typeof content !== 'string') return '';
  const match = content.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i);
  const raw = match ? match[1] : content;
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  return cleaned.length > 72 ? `${cleaned.slice(0, 69)}...` : cleaned;
}

export function formatTokens(n: number): string {
  const num = Number(n) || 0;
  const abs = Math.abs(num);
  if (abs >= 1_000_000_000) {
    return `${(num / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '')}B`;
  }
  if (abs >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
  }
  if (abs >= 1_000) {
    return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(Math.round(num));
}

function expandHomePath(rawPath: string, homeDir: string): string {
  const trimmed = rawPath.trim();
  if (trimmed === '~') return homeDir;
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(homeDir, trimmed.slice(2));
  }
  return trimmed;
}

export function buildBrainRoots(customPaths: string[] = [], homeDir = os.homedir()): BrainRoot[] {
  const defaults: BrainRoot[] = [
    { dir: path.join(homeDir, '.gemini', 'antigravity', 'brain'), source: 'antigravity', surface: 'app' },
    { dir: path.join(homeDir, '.gemini', 'antigravity-ide', 'brain'), source: 'antigravity-ide', surface: 'ide' },
    { dir: path.join(homeDir, '.gemini', 'antigravity-cli', 'brain'), source: 'antigravity-cli', surface: 'cli' }
  ];

  const seen = new Set<string>(defaults.map((r) => normalizeFsPath(path.resolve(r.dir))));
  const result: BrainRoot[] = [...defaults];

  for (const raw of customPaths) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const expanded = path.resolve(expandHomePath(raw, homeDir));
    const norm = normalizeFsPath(expanded);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    result.push({
      dir: expanded,
      source: 'custom',
      surface: 'custom'
    });
  }

  return result;
}

function createEmptyConversationStats(
  id: string,
  source: string,
  surface: SurfaceType,
  filePath: string
): ConversationStats {
  return {
    id,
    source,
    surface,
    filePath,
    title: '',
    parsedFirstUserInput: false,
    steps: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0,
    lastContextTokens: 0,
    lastModel: 'unknown',
    lastStepAtMs: 0,
    lastUpdatedMs: 0,
    byModel: Object.create(null) as Record<string, TokenBucket>,
    byDay: Object.create(null) as Record<string, TokenBucket>,
    byDayModel: Object.create(null) as Record<string, Record<string, TokenBucket>>,
    stepRecords: [],
    userWorkspaceHints: [],
    toolWorkspaceHints: [],
    childConversationIds: []
  };
}

function truncateTarget(value: string, maxLen = 60): string {
  const cleaned = value.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 3)}...`;
}

function summarizeToolCalls(rawToolCalls: unknown): ToolCallSummary[] {
  if (!Array.isArray(rawToolCalls) || rawToolCalls.length === 0) return [];
  const out: ToolCallSummary[] = [];

  for (const item of rawToolCalls) {
    if (out.length >= 20) break;
    if (!item || typeof item !== 'object') continue;
    const rec = item as { name?: unknown; args?: unknown };
    if (typeof rec.name !== 'string' || !rec.name) continue;

    let target: string | undefined;
    if (rec.args && typeof rec.args === 'object') {
      const args = rec.args as Record<string, unknown>;
      const pathCandidate =
        unwrapToolArg(args.Path) ??
        unwrapToolArg(args.AbsolutePath) ??
        unwrapToolArg(args.TargetFile) ??
        unwrapToolArg(args.TargetDir) ??
        unwrapToolArg(args.DirectoryPath) ??
        unwrapToolArg(args.Cwd) ??
        unwrapToolArg(args.path) ??
        unwrapToolArg(args.file_path);

      if (pathCandidate) {
        const normalized = pathCandidate.replace(/\\/g, '/');
        const base = path.posix.basename(normalized);
        target = truncateTarget(base || normalized);
      } else {
        const textCandidate =
          unwrapToolArg(args.toolSummary) ??
          unwrapToolArg(args.CommandLine) ??
          unwrapToolArg(args.query) ??
          unwrapToolArg(args.Query) ??
          unwrapToolArg(args.focus) ??
          unwrapToolArg(args.Url) ??
          unwrapToolArg(args.url);
        if (textCandidate) {
          target = truncateTarget(textCandidate);
        }
      }
    }

    out.push(target ? { name: rec.name, target } : { name: rec.name });
  }

  return out;
}

function mergeHints(existing: string[], incoming: string[], limit: number): void {
  for (const h of incoming) {
    if (existing.length >= limit) break;
    if (!existing.includes(h)) {
      existing.push(h);
    }
  }
}

interface DiscoveredFile {
  id: string;
  source: string;
  surface: SurfaceType;
  filePath: string;
  stat: fs.Stats;
}

export interface ScanRawResult {
  conversations: ConversationStats[];
  scannedFiles: number;
  discoveredFiles: number;
  scanDurationMs: number;
}

export class TranscriptScanner {
  private roots: BrainRoot[];
  private readonly cacheFilePath: string | null;
  private readonly homeDir: string;
  private cache = new Map<string, CacheEntry>();
  private dirty = false;

  constructor(roots?: BrainRoot[], cacheFilePath?: string | null, homeDir = os.homedir()) {
    this.homeDir = homeDir;
    this.roots = roots ?? buildBrainRoots([], homeDir);
    this.cacheFilePath = cacheFilePath ?? null;
  }

  public setRoots(roots: BrainRoot[]): void {
    this.roots = roots;
  }

  public getRoots(): BrainRoot[] {
    return [...this.roots];
  }

  public isDirty(): boolean {
    return this.dirty;
  }

  public getConversationById(id: string): ConversationStats | null {
    for (const entry of this.cache.values()) {
      if (entry.stats.id === id) {
        return entry.stats;
      }
    }
    return null;
  }

  public async loadDiskCache(): Promise<void> {
    if (!this.cacheFilePath) return;
    try {
      const raw = await fs.promises.readFile(this.cacheFilePath, 'utf8');
      const parsed = JSON.parse(raw) as { version?: unknown; entries?: unknown };
      if (!parsed || parsed.version !== CACHE_VERSION || !Array.isArray(parsed.entries)) {
        return;
      }
      const next = new Map<string, CacheEntry>();
      for (const pair of parsed.entries) {
        if (!Array.isArray(pair) || pair.length !== 2) continue;
        const [filePath, entry] = pair as [unknown, CacheEntry | undefined];
        if (
          typeof filePath !== 'string' ||
          !entry ||
          !entry.stats ||
          typeof entry.stats.id !== 'string' ||
          !Array.isArray(entry.stats.stepRecords)
        ) {
          continue;
        }
        entry.stats.userWorkspaceHints ??= [];
        entry.stats.toolWorkspaceHints ??= [];
        entry.stats.childConversationIds ??= [];
        entry.stats.parsedFirstUserInput ??= Boolean(entry.stats.title);
        entry.stats.surface ??= 'app';
        next.set(filePath, entry);
      }
      this.cache = next;
      this.dirty = false;
    } catch {
      // Ignore missing or corrupt cache file
    }
  }

  public async saveDiskCache(): Promise<void> {
    if (!this.cacheFilePath || !this.dirty) return;
    try {
      const dir = path.dirname(this.cacheFilePath);
      await fs.promises.mkdir(dir, { recursive: true });
      const tmpPath = `${this.cacheFilePath}.tmp`;
      const payload = JSON.stringify({
        version: CACHE_VERSION,
        entries: Array.from(this.cache.entries())
      });
      await fs.promises.writeFile(tmpPath, payload, 'utf8');
      await fs.promises.rename(tmpPath, this.cacheFilePath);
      this.dirty = false;
    } catch {
      // Best-effort persistence
    }
  }

  private processLine(line: string, stats: ConversationStats, fallbackMs: number): void {
    const trimmed = line.trim();
    if (!trimmed) return;

    // Fast substring pre-filter to skip JSON.parse on large non-token lines
    const needsFirstUserInput = !stats.parsedFirstUserInput;
    const hasSubagentLink = trimmed.includes('Created the following subagent:');
    if (
      !trimmed.includes('_tokens') &&
      !hasSubagentLink &&
      (!needsFirstUserInput || !trimmed.includes('USER_INPUT'))
    ) {
      return;
    }

    let obj: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (!parsed || typeof parsed !== 'object') return;
      obj = parsed as Record<string, unknown>;
    } catch {
      return;
    }

    if (hasSubagentLink && typeof obj.content === 'string') {
      const childMatch = obj.content.match(/"conversationId"\s*:\s*"([^"]+)"/);
      if (childMatch && childMatch[1] && childMatch[1] !== stats.id) {
        if (!stats.childConversationIds.includes(childMatch[1])) {
          stats.childConversationIds.push(childMatch[1]);
        }
      }
    }

    if (obj.type === 'USER_INPUT' && typeof obj.content === 'string') {
      if (!stats.title) {
        const title = extractTitle(obj.content);
        if (title) {
          stats.title = title;
        }
      }
      const userHints = extractPathHintsFromUserInput(obj.content, this.homeDir);
      if (userHints.length > 0) {
        mergeHints(stats.userWorkspaceHints, userHints, 20);
      }
      stats.parsedFirstUserInput = true;
    }

    const inpNum = Number(obj.input_tokens);
    const cacheNum = Number(obj.cache_read_tokens);
    const outNum = Number(obj.output_tokens);
    const hasTokenField =
      Number.isFinite(inpNum) || Number.isFinite(outNum) || Number.isFinite(cacheNum);

    if (!hasTokenField) return;

    const inp = Number.isFinite(inpNum) ? inpNum : 0;
    const cache = Number.isFinite(cacheNum) ? cacheNum : 0;
    const out = Number.isFinite(outNum) ? outNum : 0;
    const model = typeof obj.model === 'string' && obj.model ? obj.model : 'unknown';

    const stepMs = parseDateMs(obj.created_at, fallbackMs);
    const dayKey = toLocalDateKey(stepMs);
    const contextTokens = inp + cache;
    const stepIndex = Number.isFinite(Number(obj.step_index))
      ? Number(obj.step_index)
      : stats.steps + 1;

    stats.steps += 1;
    stats.inputTokens += inp;
    stats.cacheReadTokens += cache;
    stats.outputTokens += out;
    stats.lastContextTokens = contextTokens;
    stats.lastModel = model;
    if (stepMs > stats.lastStepAtMs) {
      stats.lastStepAtMs = stepMs;
    }

    const toolCalls = summarizeToolCalls(obj.tool_calls);
    const stepRecord: StepRecord = {
      stepIndex,
      timestampMs: stepMs,
      model,
      inputTokens: inp,
      cacheReadTokens: cache,
      outputTokens: out,
      contextTokens,
      toolCalls
    };
    stats.stepRecords.push(stepRecord);

    if (Array.isArray(obj.tool_calls) && stats.toolWorkspaceHints.length < 30) {
      const toolHints = extractPathHintsFromToolCalls(obj.tool_calls, this.homeDir);
      if (toolHints.length > 0) {
        mergeHints(stats.toolWorkspaceHints, toolHints, 30);
      }
    }

    if (!stats.byModel[model]) {
      stats.byModel[model] = createEmptyBucket();
    }
    addToBucket(stats.byModel[model], inp, cache, out);

    if (!stats.byDay[dayKey]) {
      stats.byDay[dayKey] = createEmptyBucket();
    }
    addToBucket(stats.byDay[dayKey], inp, cache, out);

    if (!stats.byDayModel[dayKey]) {
      stats.byDayModel[dayKey] = Object.create(null) as Record<string, TokenBucket>;
    }
    if (!stats.byDayModel[dayKey][model]) {
      stats.byDayModel[dayKey][model] = createEmptyBucket();
    }
    addToBucket(stats.byDayModel[dayKey][model], inp, cache, out);
  }

  private async readIncremental(entry: CacheEntry, fileSize: number, mtimeMs: number): Promise<void> {
    if (fileSize < entry.byteOffset) {
      entry.byteOffset = 0;
      entry.stats = createEmptyConversationStats(
        entry.stats.id,
        entry.stats.source,
        entry.stats.surface,
        entry.stats.filePath
      );
    }

    if (fileSize <= entry.byteOffset) {
      entry.size = fileSize;
      entry.mtimeMs = mtimeMs;
      entry.stats.lastUpdatedMs = Math.max(entry.stats.lastStepAtMs, mtimeMs);
      this.dirty = true;
      return;
    }

    // Strictly read-only file open
    const fh = await fs.promises.open(entry.stats.filePath, 'r');
    try {
      let offset = entry.byteOffset;
      let leftover: Buffer = Buffer.alloc(0);

      while (offset < fileSize) {
        const toRead = Math.min(CHUNK_SIZE, fileSize - offset);
        const buf = Buffer.allocUnsafe(toRead);
        const { bytesRead } = await fh.read(buf, 0, toRead, offset);
        if (bytesRead <= 0) break;

        offset += bytesRead;
        const slice = bytesRead === toRead ? buf : buf.subarray(0, bytesRead);
        const combined = leftover.length > 0 ? Buffer.concat([leftover, slice]) : slice;

        const lastNewlineIdx = combined.lastIndexOf(0x0a);
        if (lastNewlineIdx === -1) {
          leftover = combined;
          continue;
        }

        const completeBlock = combined.subarray(0, lastNewlineIdx + 1).toString('utf8');
        leftover = combined.subarray(lastNewlineIdx + 1);

        const lines = completeBlock.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          if (lines[i]) {
            this.processLine(lines[i], entry.stats, mtimeMs);
          }
        }
      }

      entry.byteOffset = fileSize - leftover.length;
      entry.size = fileSize;
      entry.mtimeMs = mtimeMs;
      entry.stats.lastUpdatedMs = Math.max(entry.stats.lastStepAtMs, mtimeMs);
      this.dirty = true;
    } finally {
      await fh.close();
    }
  }

  private async discoverTranscripts(): Promise<DiscoveredFile[]> {
    const found: DiscoveredFile[] = [];
    for (const root of this.roots) {
      let dirEntries: fs.Dirent[];
      try {
        dirEntries = await fs.promises.readdir(root.dir, { withFileTypes: true });
      } catch {
        continue;
      }

      const checks = dirEntries.map(async (dirent): Promise<DiscoveredFile | null> => {
        if (!dirent.isDirectory()) return null;
        const id = dirent.name;
        const filePath = path.join(root.dir, id, '.system_generated', 'logs', 'transcript.jsonl');
        try {
          const st = await fs.promises.stat(filePath);
          if (!st.isFile()) return null;
          return { id, source: root.source, surface: root.surface, filePath, stat: st };
        } catch {
          return null;
        }
      });

      const resolved = await Promise.all(checks);
      for (const item of resolved) {
        if (item) found.push(item);
      }
    }
    return found;
  }

  public async scanRaw(): Promise<ScanRawResult> {
    const t0 = Date.now();
    const discovered = await this.discoverTranscripts();

    // Pre-deduplicate by conversation ID before reading files (keep newest mtimeMs, tie-break larger size)
    const dedupById = new Map<string, DiscoveredFile>();
    for (const item of discovered) {
      const prev = dedupById.get(item.id);
      if (
        !prev ||
        item.stat.mtimeMs > prev.stat.mtimeMs ||
        (item.stat.mtimeMs === prev.stat.mtimeMs && item.stat.size > prev.stat.size)
      ) {
        dedupById.set(item.id, item);
      }
    }

    const activeItems = Array.from(dedupById.values());
    const activePaths = new Set<string>();
    const toRead: Array<{ entry: CacheEntry; size: number; mtimeMs: number }> = [];

    for (const item of activeItems) {
      activePaths.add(item.filePath);
      let entry = this.cache.get(item.filePath);
      if (!entry) {
        entry = {
          mtimeMs: 0,
          size: 0,
          byteOffset: 0,
          stats: createEmptyConversationStats(item.id, item.source, item.surface, item.filePath)
        };
        this.cache.set(item.filePath, entry);
      } else {
        entry.stats.source = item.source;
        entry.stats.surface = item.surface;
      }

      if (item.stat.size !== entry.size || item.stat.mtimeMs !== entry.mtimeMs) {
        toRead.push({ entry, size: item.stat.size, mtimeMs: item.stat.mtimeMs });
      }
    }

    // Bounded concurrency async pool for changed files
    if (toRead.length > 0) {
      let cursor = 0;
      const workerCount = Math.min(READ_CONCURRENCY, toRead.length);
      const workers: Array<Promise<void>> = [];
      for (let w = 0; w < workerCount; w++) {
        workers.push(
          (async () => {
            while (cursor < toRead.length) {
              const idx = cursor++;
              const task = toRead[idx];
              try {
                await this.readIncremental(task.entry, task.size, task.mtimeMs);
              } catch {
                // Ignore transient read errors on actively rotating logs
              }
            }
          })()
        );
      }
      await Promise.all(workers);
    }

    // Prune deleted or superseded duplicate files from cache
    for (const cachedPath of this.cache.keys()) {
      if (!activePaths.has(cachedPath)) {
        this.cache.delete(cachedPath);
        this.dirty = true;
      }
    }

    const conversations = Array.from(this.cache.values(), (e) => e.stats).sort(
      (a, b) => b.lastUpdatedMs - a.lastUpdatedMs
    );

    return {
      conversations,
      scannedFiles: activeItems.length,
      discoveredFiles: discovered.length,
      scanDurationMs: Date.now() - t0
    };
  }
}
