import { describe, expect, it } from 'vitest';
import { analyzeConversationSpikes, summarizeSpikes } from '../src/analytics/spikeDetector';
import type { ConversationStats } from '../src/scanner/types';

function makeStats(): ConversationStats {
  return {
    id: 'conv-1',
    source: 'antigravity-ide',
    surface: 'ide',
    filePath: '/fake/path',
    title: 'Spike test',
    parsedFirstUserInput: true,
    steps: 4,
    inputTokens: 32500,
    cacheReadTokens: 16500,
    outputTokens: 1200,
    lastContextTokens: 8000,
    lastModel: 'gemini-4-neon-xhigh',
    lastStepAtMs: 4000,
    lastUpdatedMs: 4000,
    byModel: {},
    byDay: {},
    byDayModel: {},
    userWorkspaceHints: [],
    toolWorkspaceHints: [],
    childConversationIds: [],
    stepRecords: [
      {
        stepIndex: 1,
        timestampMs: 1000,
        model: 'gemini-4-neon-xhigh',
        inputTokens: 5000,
        cacheReadTokens: 0,
        outputTokens: 200,
        contextTokens: 5000,
        toolCalls: [
          { name: 'read_file', target: 'big-file.ts' },
          { name: 'run_command', target: 'npm test' }
        ]
      },
      {
        stepIndex: 2,
        timestampMs: 2000,
        model: 'gemini-4-neon-xhigh',
        inputTokens: 21000,
        cacheReadTokens: 4000,
        outputTokens: 300,
        contextTokens: 25000,
        toolCalls: [{ name: 'edit_file', target: 'index.ts' }]
      },
      {
        stepIndex: 3,
        timestampMs: 3000,
        model: 'gemini-4-neon-xhigh',
        inputTokens: 4500,
        cacheReadTokens: 22500,
        outputTokens: 400,
        contextTokens: 27000,
        toolCalls: []
      },
      {
        stepIndex: 4,
        timestampMs: 4000,
        model: 'gemini-4-neon-xhigh',
        inputTokens: 2000,
        cacheReadTokens: 6000,
        outputTokens: 300,
        contextTokens: 8000,
        toolCalls: []
      }
    ]
  };
}

describe('spikeDetector', () => {
  it('computes turn-by-turn context deltas, flags spikes & compactions, and attributes tool calls', () => {
    const analysis = analyzeConversationSpikes(makeStats(), 15000);

    expect(analysis.peakContextTokens).toBe(27000);
    expect(analysis.spikeCount).toBe(1);
    expect(analysis.compactionCount).toBe(1);
    expect(analysis.largestSpike?.stepIndex).toBe(2);
    expect(analysis.largestSpike?.contextDelta).toBe(20000);

    // Step 2 inherits tool calls from Step 1
    expect(analysis.steps[1].isSpike).toBe(true);
    expect(analysis.steps[1].attributionSummary).toBe(
      'read_file (big-file.ts), run_command (npm test)'
    );
    expect(analysis.steps[1].redactedAttributionSummary).toBe('read_file, run_command');

    // Step 4 drops by 19k -> compaction
    expect(analysis.steps[3].isCompaction).toBe(true);
    expect(analysis.steps[3].attributionSource).toBe('compaction_or_reset');

    // Proportional blame attribution (20k split across 2 tools = 10k each, plus 2k on edit_file)
    const readBlame = analysis.toolBlameBreakdown.find((b) => b.toolName === 'read_file');
    const cmdBlame = analysis.toolBlameBreakdown.find((b) => b.toolName === 'run_command');
    const editBlame = analysis.toolBlameBreakdown.find((b) => b.toolName === 'edit_file');
    expect(readBlame?.totalAttributedDelta).toBe(10000);
    expect(cmdBlame?.totalAttributedDelta).toBe(10000);
    expect(editBlame?.totalAttributedDelta).toBe(2000);
    expect(readBlame?.spikeStepCount).toBe(1);
  });

  it('produces matching lightweight summary stats', () => {
    const summary = summarizeSpikes(makeStats(), 15000);
    expect(summary).toEqual({
      peakContextTokens: 27000,
      spikeCount: 1,
      largestSpikeDelta: 20000
    });
  });
});
