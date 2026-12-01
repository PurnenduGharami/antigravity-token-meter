import { describe, expect, it } from 'vitest';
import {
  extractPathHintsFromToolCalls,
  extractPathHintsFromUserInput,
  isIgnoredSystemPath,
  matchConversationWorkspace,
  normalizeFsPath,
  unwrapToolArg
} from '../src/scanner/workspaceMatcher';

describe('workspaceMatcher', () => {
  const fakeHome = 'C:\\Users\\Alice';

  it('unwraps JSON-escaped tool call arg strings and plain strings', () => {
    expect(unwrapToolArg('"k:\\\\repos\\\\my-app\\\\src\\\\index.ts"')).toBe(
      'k:\\repos\\my-app\\src\\index.ts'
    );
    expect(unwrapToolArg('k:\\repos\\plain\\file.ts')).toBe('k:\\repos\\plain\\file.ts');
    expect(unwrapToolArg(123)).toBeNull();
  });

  it('normalizes Windows and POSIX paths consistently', () => {
    expect(normalizeFsPath('K:\\Repo\\Sub\\')).toBe('k:/Repo/Sub');
    expect(normalizeFsPath('/Users/alice/dev//app/')).toBe('/Users/alice/dev/app');
  });

  it('extracts open document paths with spaces and backticks from USER_INPUT', () => {
    const content = [
      '<USER_REQUEST>Check this</USER_REQUEST>',
      '<ADDITIONAL_METADATA>',
      'Active Document: k:\\`Master Identity`\\X manager\\oxManager\\src\\components\\MarkdownEditor.tsx (LANGUAGE_TYPESCRIPT)',
      'Other open documents:',
      '- k:\\`Master Identity`\\X manager\\oxManager\\package.json (LANGUAGE_JSON)',
      '- C:\\Users\\Alice\\.gemini\\antigravity\\brain\\123\\plan.md (LANGUAGE_MARKDOWN)',
      '</ADDITIONAL_METADATA>'
    ].join('\n');

    const hints = extractPathHintsFromUserInput(content, fakeHome);
    expect(hints).toEqual([
      'k:/`Master Identity`/X manager/oxManager/src/components/MarkdownEditor.tsx',
      'k:/`Master Identity`/X manager/oxManager/package.json'
    ]);
  });

  it('extracts unwrapped path hints from PLANNER_RESPONSE tool_calls and ignores ~/.gemini', () => {
    const hints = extractPathHintsFromToolCalls(
      [
        {
          name: 'read_file',
          args: { Path: '"C:\\\\Users\\\\Alice\\\\.gemini\\\\antigravity\\\\brain\\\\a\\\\plan.md"' }
        },
        {
          name: 'edit_file',
          args: { Path: '"k:\\\\antigravity-token-meter\\\\src\\\\extension.ts"' }
        }
      ],
      fakeHome
    );

    expect(hints).toEqual(['k:/antigravity-token-meter/src/extension.ts']);
    expect(isIgnoredSystemPath('C:/Users/Alice/.gemini/antigravity/brain/x', fakeHome)).toBe(true);
  });

  it('matches longest open workspace root case-insensitively and infers non-open workspace names', () => {
    const openWorkspaces = [
      { name: 'monorepo', path: 'K:\\Repos\\Monorepo' },
      { name: 'web-app', path: 'K:\\Repos\\Monorepo\\packages\\web-app' }
    ];

    const matched = matchConversationWorkspace(
      ['k:/repos/monorepo/packages/web-app/src/App.tsx'],
      [],
      openWorkspaces,
      fakeHome
    );
    expect(matched).toEqual({
      workspaceName: 'web-app',
      workspacePath: 'K:\\Repos\\Monorepo\\packages\\web-app',
      matchesCurrentWorkspace: true
    });

    const inferred = matchConversationWorkspace(
      [],
      ['k:/projects/cool-tool/src/utils/helper.ts', 'k:/projects/cool-tool/test/helper.test.ts'],
      openWorkspaces,
      fakeHome
    );
    expect(inferred).toEqual({
      workspaceName: 'cool-tool',
      workspacePath: null,
      matchesCurrentWorkspace: false
    });
  });

  it('never collapses inferred workspace name to a drive root or home directory', () => {
    const result = matchConversationWorkspace(['C:/Users/Alice/notes.txt'], [], [], fakeHome);
    expect(result.workspaceName).toBeNull();
  });
});
