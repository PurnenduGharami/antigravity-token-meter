import os from 'node:os';
import path from 'node:path';
import type { WorkspaceFolderInfo, WorkspaceMatchResult } from './types';

const PATH_ARG_KEYS = new Set([
  'path',
  'absolutepath',
  'targetfile',
  'targetdir',
  'directorypath',
  'searchpath',
  'cwd',
  'file_path',
  'filepath',
  'directory',
  'root',
  'workspace'
]);

const SUBDIR_STOP_NAMES = new Set([
  'src',
  'source',
  'test',
  'tests',
  '__tests__',
  'spec',
  'lib',
  'libs',
  'app',
  'apps',
  'components',
  'component',
  'pages',
  'views',
  'utils',
  'helpers',
  'hooks',
  'services',
  'store',
  'styles',
  'types',
  'models',
  'controllers',
  'routes',
  'middleware',
  'packages',
  'pkg',
  'cmd',
  'internal',
  'docs',
  'doc',
  'scripts',
  'electron',
  'dist',
  'build',
  'out',
  'public',
  'assets',
  'media',
  'resources',
  'fixtures',
  '.github',
  '.agents',
  '.vscode',
  '.vscode-test',
  'node_modules'
]);

/**
 * Antigravity transcripts encode tool_calls[].args string values as JSON-escaped strings
 * (for example "\"k:\\\\project\\\\file.ts\""). Unwrap one layer when quoted, or return plain strings as-is.
 */
export function unwrapToolArg(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (typeof parsed === 'string') {
        return parsed.trim() || null;
      }
    } catch {
      // Fall through to raw value
    }
  }
  return trimmed;
}

/**
 * Normalizes Windows and POSIX filesystem paths into forward-slash form for matching.
 */
export function normalizeFsPath(input: string): string {
  const replaced = input.trim().replace(/\\/g, '/');
  if (!replaced) return '';

  const isUnc = replaced.startsWith('//');
  const collapsed = isUnc
    ? '//' + replaced.slice(2).replace(/\/+/g, '/')
    : replaced.replace(/\/+/g, '/');

  let trimmed = collapsed;
  if (trimmed.length > 1 && !/^[a-zA-Z]:\/$/.test(trimmed)) {
    trimmed = trimmed.replace(/\/+$/, '');
  }

  if (/^[a-zA-Z]:/.test(trimmed)) {
    trimmed = trimmed[0].toLowerCase() + trimmed.slice(1);
  }
  return trimmed;
}

function isAbsolutePathLike(value: string): boolean {
  return /^[a-zA-Z]:[\\/]/.test(value) || value.startsWith('/') || value.startsWith('\\\\');
}

function stripTrailingLanguageTag(raw: string): string {
  return raw.replace(/\s+\([A-Z0-9_]+\)\s*$/, '').trim();
}

export function isIgnoredSystemPath(
  fsPath: string,
  homeDir = os.homedir(),
  tmpDir = os.tmpdir()
): boolean {
  const norm = normalizeFsPath(fsPath);
  if (!norm) return true;
  const lower = norm.toLowerCase();

  const normHome = normalizeFsPath(homeDir).toLowerCase();
  if (normHome) {
    const geminiRoot = `${normHome}/.gemini`;
    if (lower === geminiRoot || lower.startsWith(`${geminiRoot}/`)) {
      return true;
    }
  }

  const normTmp = normalizeFsPath(tmpDir).toLowerCase();
  if (normTmp && (lower === normTmp || lower.startsWith(`${normTmp}/`))) {
    return true;
  }

  if (lower === '/tmp' || lower.startsWith('/tmp/') || lower === '/var/folders' || lower.startsWith('/var/folders/')) {
    return true;
  }

  return false;
}

function appendUniqueHint(target: string[], candidate: string, homeDir: string, limit: number): void {
  if (target.length >= limit) return;
  if (!isAbsolutePathLike(candidate)) return;
  const norm = normalizeFsPath(candidate);
  if (!norm || isIgnoredSystemPath(norm, homeDir)) return;
  if (!target.includes(norm)) {
    target.push(norm);
  }
}

export function extractPathHintsFromUserInput(content: string, homeDir = os.homedir()): string[] {
  if (typeof content !== 'string' || !content) return [];
  const hints: string[] = [];
  const lines = content.split(/\r?\n/);
  let inOtherDocs = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^Active Document:/i.test(line)) {
      const candidate = stripTrailingLanguageTag(line.replace(/^Active Document:/i, '').trim());
      appendUniqueHint(hints, candidate, homeDir, 20);
      inOtherDocs = false;
      continue;
    }

    if (/^Other open documents:/i.test(line)) {
      inOtherDocs = true;
      continue;
    }

    if (inOtherDocs) {
      if (line.startsWith('- ')) {
        const candidate = stripTrailingLanguageTag(line.slice(2).trim());
        appendUniqueHint(hints, candidate, homeDir, 20);
      } else if (line.startsWith('</')) {
        inOtherDocs = false;
      }
    }
  }

  return hints;
}

export function extractPathHintsFromToolCalls(toolCalls: unknown[], homeDir = os.homedir()): string[] {
  if (!Array.isArray(toolCalls) || toolCalls.length === 0) return [];
  const hints: string[] = [];

  for (const call of toolCalls) {
    if (!call || typeof call !== 'object') continue;
    const args = (call as { args?: unknown }).args;
    if (!args || typeof args !== 'object') continue;

    for (const [key, rawVal] of Object.entries(args as Record<string, unknown>)) {
      if (!PATH_ARG_KEYS.has(key.toLowerCase())) continue;
      const unwrapped = unwrapToolArg(rawVal);
      if (!unwrapped) continue;
      appendUniqueHint(hints, unwrapped, homeDir, 30);
    }
  }

  return hints;
}

function isPathWithinRoot(candidatePath: string, rootPath: string): boolean {
  const isWin = /^[a-z]:\//i.test(candidatePath) || /^[a-z]:\//i.test(rootPath);
  const cand = isWin ? candidatePath.toLowerCase() : candidatePath;
  const root = isWin ? rootPath.toLowerCase() : rootPath;
  if (cand === root) return true;
  if (root.endsWith('/')) {
    return cand.startsWith(root);
  }
  return cand.startsWith(`${root}/`);
}

function isDriveOrSystemRoot(normPath: string, normHome: string): boolean {
  const lower = normPath.toLowerCase();
  const lowerHome = normHome.toLowerCase();
  if (!lower || lower === '/') return true;
  if (/^[a-z]:\/?$/.test(lower)) return true;
  if (lowerHome && lower === lowerHome) return true;

  const segments = lower.split('/').filter(Boolean);
  if (segments.length <= 1) return true;

  // e.g. c:/users or /users or /home or c:/users/<name>
  if ((segments[0] === 'users' || segments[0] === 'home') && segments.length <= 2) {
    return true;
  }
  if (/^[a-z]:$/.test(segments[0]) && segments[1] === 'users' && segments.length <= 3) {
    return true;
  }
  return false;
}

function getParentDir(normPath: string): string {
  const idx = normPath.lastIndexOf('/');
  if (idx <= 0) return '/';
  const parent = normPath.slice(0, idx);
  if (/^[a-z]:$/.test(parent)) return `${parent}/`;
  return parent;
}

function getDirHintForPath(normPath: string): string {
  const base = path.posix.basename(normPath);
  // Treat paths with a file extension or dotfile basename as files and step up to parent directory
  const looksLikeFile = /\.[a-z0-9]{1,10}$/i.test(base) || (base.startsWith('.') && base.length > 1);
  return looksLikeFile ? getParentDir(normPath) : normPath;
}

function findCommonDirectory(dirs: string[]): string | null {
  if (dirs.length === 0) return null;
  const split = dirs.map((d) => d.split('/').filter(Boolean));
  const first = split[0];
  let commonLen = first.length;

  for (let i = 1; i < split.length; i++) {
    const cur = split[i];
    const limit = Math.min(commonLen, cur.length);
    let matched = 0;
    while (matched < limit && cur[matched] === first[matched]) {
      matched += 1;
    }
    commonLen = matched;
    if (commonLen === 0) break;
  }

  if (commonLen === 0) return null;
  const isPosix = dirs[0].startsWith('/') && !dirs[0].startsWith('//');
  const joined = (isPosix ? '/' : '') + first.slice(0, commonLen).join('/');
  return /^[a-z]:$/.test(joined) ? `${joined}/` : joined;
}

function inferWorkspaceFromHints(hints: string[], homeDir: string): string | null {
  if (hints.length === 0) return null;
  const normHome = normalizeFsPath(homeDir);
  const dirs = hints
    .map((h) => getDirHintForPath(normalizeFsPath(h)))
    .filter((d) => !isDriveOrSystemRoot(d, normHome));
  if (dirs.length === 0) return null;

  let candidate = findCommonDirectory(dirs);
  if (!candidate || isDriveOrSystemRoot(candidate, normHome)) {
    // Fallback to the first hint's directory if multiple unrelated repos appear in one chat
    candidate = dirs[0];
  }

  while (candidate && !isDriveOrSystemRoot(candidate, normHome)) {
    const base = path.posix.basename(candidate).toLowerCase();
    if (!SUBDIR_STOP_NAMES.has(base)) {
      break;
    }
    const parent = getParentDir(candidate);
    if (!parent || parent === candidate || isDriveOrSystemRoot(parent, normHome)) {
      break;
    }
    candidate = parent;
  }

  if (!candidate || isDriveOrSystemRoot(candidate, normHome)) {
    return null;
  }
  const name = path.posix.basename(candidate);
  return name || null;
}

export function matchConversationWorkspace(
  userHints: string[],
  toolHints: string[],
  openWorkspaces: WorkspaceFolderInfo[],
  homeDir = os.homedir()
): WorkspaceMatchResult {
  const normalizedOpen = openWorkspaces
    .map((ws) => ({
      name: ws.name,
      rawPath: ws.path,
      normPath: normalizeFsPath(ws.path)
    }))
    .filter((ws) => ws.normPath.length > 0)
    .sort((a, b) => b.normPath.length - a.normPath.length);

  if (normalizedOpen.length > 0 && (userHints.length > 0 || toolHints.length > 0)) {
    const scores = new Map<string, { ws: (typeof normalizedOpen)[number]; score: number }>();

    const scoreHints = (hints: string[], weight: number) => {
      for (const hint of hints) {
        const normHint = normalizeFsPath(hint);
        for (const ws of normalizedOpen) {
          if (isPathWithinRoot(normHint, ws.normPath)) {
            const existing = scores.get(ws.normPath);
            if (existing) {
              existing.score += weight;
            } else {
              scores.set(ws.normPath, { ws, score: weight });
            }
            break; // Longest-prefix match only
          }
        }
      }
    };

    scoreHints(userHints, 2);
    scoreHints(toolHints, 1);

    if (scores.size > 0) {
      let best: { ws: (typeof normalizedOpen)[number]; score: number } | null = null;
      for (const entry of scores.values()) {
        if (!best || entry.score > best.score) {
          best = entry;
        }
      }
      if (best) {
        return {
          workspaceName: best.ws.name,
          workspacePath: best.ws.rawPath,
          matchesCurrentWorkspace: true
        };
      }
    }
  }

  const inferredName =
    inferWorkspaceFromHints(userHints, homeDir) ?? inferWorkspaceFromHints(toolHints, homeDir);

  if (inferredName) {
    return {
      workspaceName: inferredName,
      workspacePath: null,
      matchesCurrentWorkspace: false
    };
  }

  return {
    workspaceName: null,
    workspacePath: null,
    matchesCurrentWorkspace: false
  };
}
