import { describe, expect, it } from 'vitest';
import {
  attachModelCosts,
  estimateBucketCost,
  estimateModelsCost,
  formatUsd,
  resolveModelRate
} from '../src/analytics/costEstimator';

describe('costEstimator', () => {
  it('matches built-in model families with accurate Pro vs Flash rates and computes cache savings', () => {
    const opusRate = resolveModelRate('claude-opus-5-5-high');
    expect(opusRate.inputPer1M).toBe(15);
    expect(opusRate.cacheReadPer1M).toBe(1.5);
    expect(opusRate.outputPer1M).toBe(75);

    const hydrogenRate = resolveModelRate('gemini-4-hydrogen-high');
    expect(hydrogenRate).toEqual({ inputPer1M: 2, cacheReadPer1M: 0.5, outputPer1M: 12 });

    const neonRate = resolveModelRate('gemini-4-neon-xhigh');
    expect(neonRate).toEqual({ inputPer1M: 2.5, cacheReadPer1M: 0.625, outputPer1M: 15 });

    const flashRate = resolveModelRate('gemini-flash-worker-agy');
    expect(flashRate).toEqual({ inputPer1M: 0.5, cacheReadPer1M: 0.125, outputPer1M: 3 });

    const est = estimateBucketCost('claude-opus-5-5-high', {
      inputTokens: 1_000_000,
      cacheReadTokens: 1_000_000,
      outputTokens: 100_000
    });
    // 15 + 1.5 + 7.5 = 24.0; without cache = 15 + 15 + 7.5 = 37.5; savings = 13.5
    expect(est.estimatedCostUsd).toBeCloseTo(24, 5);
    expect(est.withoutCacheCostUsd).toBeCloseTo(37.5, 5);
    expect(est.cacheSavingsUsd).toBeCloseTo(13.5, 5);
    expect(formatUsd(est.estimatedCostUsd)).toBe('$24.00');
  });

  it('applies user modelPricing overrides cleanly and attaches exact per-model costs', () => {
    const custom = {
      'gemini-4-neon': { inputPer1M: 4.0, cacheReadPer1M: 0.4, outputPer1M: 20.0 }
    };
    const rate = resolveModelRate('gemini-4-neon-xhigh', custom);
    expect(rate).toEqual({ inputPer1M: 4.0, cacheReadPer1M: 0.4, outputPer1M: 20.0 });

    const models = [
      {
        model: 'claude-opus-5-5-high',
        steps: 5,
        inputTokens: 100_000,
        cacheReadTokens: 1_000_000,
        outputTokens: 20_000
      },
      {
        model: 'gemini-flash-worker-agy',
        steps: 20,
        inputTokens: 500_000,
        cacheReadTokens: 2_000_000,
        outputTokens: 100_000
      }
    ];
    const attached = attachModelCosts(models);
    const total = estimateModelsCost(models);
    const sumRowCost = attached.reduce((acc, m) => acc + (m.cost?.estimatedCostUsd ?? 0), 0);
    expect(sumRowCost).toBeCloseTo(total.estimatedCostUsd, 6);
    expect(attached[0].appliedRate?.outputPer1M).toBe(75);
    expect(attached[0].rateSource).toBe('preset');
    expect(attached[1].appliedRate?.outputPer1M).toBe(3);
  });
});
