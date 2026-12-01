import type {
  AttributionSource,
  ConversationSpikeAnalysis,
  ConversationStats,
  StepSpikeEntry,
  ToolBlameEntry,
  ToolCallSummary
} from '../scanner/types';

function formatToolGroup(calls: ToolCallSummary[], includeTargets: boolean): string {
  if (calls.length === 0) return '';

  const grouped = new Map<string, string[]>();
  const counts = new Map<string, number>();

  for (const c of calls) {
    counts.set(c.name, (counts.get(c.name) ?? 0) + 1);
    if (includeTargets && c.target) {
      const list = grouped.get(c.name) ?? [];
      if (!list.includes(c.target)) {
        list.push(c.target);
      }
      grouped.set(c.name, list);
    }
  }

  const parts: string[] = [];
  for (const [name, count] of counts.entries()) {
    const label = count > 1 ? `${name} ×${count}` : name;
    if (includeTargets) {
      const targets = grouped.get(name);
      if (targets && targets.length > 0) {
        const shown = targets.slice(0, 3).join(', ');
        const extra = targets.length > 3 ? `, +${targets.length - 3}` : '';
        parts.push(`${label} (${shown}${extra})`);
        continue;
      }
    }
    parts.push(label);
  }

  return parts.join(', ');
}

export function analyzeConversationSpikes(
  stats: ConversationStats,
  spikeThresholdTokens = 15000
): ConversationSpikeAnalysis {
  const threshold = Math.max(1000, spikeThresholdTokens);
  const compactionThreshold = -Math.max(5000, Math.floor(threshold * 0.5));
  const records = stats.stepRecords;

  const steps: StepSpikeEntry[] = [];
  let peakContextTokens = 0;
  let spikeCount = 0;
  let compactionCount = 0;
  let largestSpike: StepSpikeEntry | null = null;

  const blameMap = new Map<string, ToolBlameEntry>();

  for (let i = 0; i < records.length; i++) {
    const cur = records[i];
    const prevContextTokens = i === 0 ? 0 : records[i - 1].contextTokens;
    const contextDelta = i === 0 ? cur.contextTokens : cur.contextTokens - prevContextTokens;
    const isSpike = i > 0 && contextDelta >= threshold;
    const isCompaction = i > 0 && contextDelta <= compactionThreshold;
    const attributedToolCalls = i > 0 ? records[i - 1].toolCalls : [];

    let attributionSource: AttributionSource;
    let attributionSummary: string;
    let redactedAttributionSummary: string;

    if (i === 0) {
      attributionSource = 'initial_prompt';
      attributionSummary = 'Initial prompt & system context';
      redactedAttributionSummary = 'Initial prompt & system context';
    } else if (isCompaction) {
      attributionSource = 'compaction_or_reset';
      attributionSummary = 'Context compacted or reset';
      redactedAttributionSummary = 'Context compacted or reset';
    } else if (attributedToolCalls.length > 0) {
      attributionSource = 'tool_calls';
      attributionSummary = formatToolGroup(attributedToolCalls, true);
      redactedAttributionSummary = formatToolGroup(attributedToolCalls, false);
    } else {
      attributionSource = 'user_or_assistant_turn';
      attributionSummary = 'User prompt / assistant turn';
      redactedAttributionSummary = 'User prompt / assistant turn';
    }

    const entry: StepSpikeEntry = {
      stepIndex: cur.stepIndex,
      timestampMs: cur.timestampMs,
      model: cur.model,
      contextTokens: cur.contextTokens,
      prevContextTokens,
      contextDelta,
      inputTokens: cur.inputTokens,
      cacheReadTokens: cur.cacheReadTokens,
      outputTokens: cur.outputTokens,
      isSpike,
      isCompaction,
      attributedToolCalls,
      attributionSource,
      attributionSummary,
      redactedAttributionSummary
    };

    steps.push(entry);

    if (cur.contextTokens > peakContextTokens) {
      peakContextTokens = cur.contextTokens;
    }
    if (isSpike) {
      spikeCount += 1;
      if (!largestSpike || contextDelta > largestSpike.contextDelta) {
        largestSpike = entry;
      }
    }
    if (isCompaction) {
      compactionCount += 1;
    }

    // Proportional blame attribution across preceding step's tool calls (no double counting)
    if (i > 0 && contextDelta > 0 && attributedToolCalls.length > 0) {
      const share = Math.round(contextDelta / attributedToolCalls.length);
      const seenToolsInStep = new Set<string>();
      for (const tc of attributedToolCalls) {
        let blame = blameMap.get(tc.name);
        if (!blame) {
          blame = {
            toolName: tc.name,
            callCount: 0,
            spikeStepCount: 0,
            totalAttributedDelta: 0
          };
          blameMap.set(tc.name, blame);
        }
        blame.callCount += 1;
        blame.totalAttributedDelta += share;
        if (isSpike && !seenToolsInStep.has(tc.name)) {
          blame.spikeStepCount += 1;
          seenToolsInStep.add(tc.name);
        }
      }
    }
  }

  const toolBlameBreakdown = Array.from(blameMap.values()).sort(
    (a, b) => b.totalAttributedDelta - a.totalAttributedDelta
  );

  return {
    steps,
    peakContextTokens,
    spikeCount,
    compactionCount,
    largestSpike,
    toolBlameBreakdown
  };
}

export function summarizeSpikes(
  stats: ConversationStats,
  spikeThresholdTokens = 15000
): { peakContextTokens: number; spikeCount: number; largestSpikeDelta: number } {
  const threshold = Math.max(1000, spikeThresholdTokens);
  const records = stats.stepRecords;
  let peakContextTokens = 0;
  let spikeCount = 0;
  let largestSpikeDelta = 0;

  for (let i = 0; i < records.length; i++) {
    const ctx = records[i].contextTokens;
    if (ctx > peakContextTokens) {
      peakContextTokens = ctx;
    }
    if (i > 0) {
      const delta = ctx - records[i - 1].contextTokens;
      if (delta >= threshold) {
        spikeCount += 1;
        if (delta > largestSpikeDelta) {
          largestSpikeDelta = delta;
        }
      }
    }
  }

  return { peakContextTokens, spikeCount, largestSpikeDelta };
}
