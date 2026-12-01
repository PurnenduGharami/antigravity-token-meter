import type { CostEstimate, ModelPricingRate, ModelSummary, TokenBucket } from '../scanner/types';

const DEFAULT_MODEL_RATES: Array<[string, ModelPricingRate]> = [
  ['claude-opus', { inputPer1M: 15, cacheReadPer1M: 1.5, outputPer1M: 75 }],
  ['claude-sonnet', { inputPer1M: 3, cacheReadPer1M: 0.3, outputPer1M: 15 }],
  ['claude-haiku', { inputPer1M: 1, cacheReadPer1M: 0.1, outputPer1M: 5 }],
  ['gemini-4-neon', { inputPer1M: 2.5, cacheReadPer1M: 0.625, outputPer1M: 15 }],
  ['gemini-4-hydrogen', { inputPer1M: 2, cacheReadPer1M: 0.5, outputPer1M: 12 }],
  ['gemini-4-argon', { inputPer1M: 2, cacheReadPer1M: 0.5, outputPer1M: 12 }],
  ['gemini-4-carbon', { inputPer1M: 2, cacheReadPer1M: 0.5, outputPer1M: 12 }],
  ['gemini-pro-orchestrator', { inputPer1M: 2, cacheReadPer1M: 0.5, outputPer1M: 12 }],
  ['gemini-3-pro', { inputPer1M: 2, cacheReadPer1M: 0.5, outputPer1M: 12 }],
  ['gemini-2.5-pro', { inputPer1M: 2, cacheReadPer1M: 0.5, outputPer1M: 12 }],
  ['gemini-pro', { inputPer1M: 2, cacheReadPer1M: 0.5, outputPer1M: 12 }],
  ['gemini-3.8-flash', { inputPer1M: 0.5, cacheReadPer1M: 0.125, outputPer1M: 3 }],
  ['gemini-flash', { inputPer1M: 0.5, cacheReadPer1M: 0.125, outputPer1M: 3 }],
  ['gpt-5', { inputPer1M: 2.5, cacheReadPer1M: 0.625, outputPer1M: 10 }],
  ['gpt-4', { inputPer1M: 2.5, cacheReadPer1M: 0.625, outputPer1M: 10 }]
];

const FALLBACK_RATE: ModelPricingRate = {
  inputPer1M: 2,
  cacheReadPer1M: 0.5,
  outputPer1M: 12
};

function sanitizeNonNeg(val: unknown, fallback: number): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function resolveModelRateDetails(
  model: string,
  customPricing: Record<string, Partial<ModelPricingRate>> = {}
): { rate: ModelPricingRate; source: 'custom' | 'preset' | 'fallback' } {
  const lower = (model || '').toLowerCase();

  let bestCustomPrefix = '';
  let bestCustomRate: Partial<ModelPricingRate> | null = null;
  for (const [prefix, rate] of Object.entries(customPricing)) {
    if (!rate || typeof rate !== 'object') continue;
    const pLower = prefix.toLowerCase();
    if (pLower && lower.startsWith(pLower) && pLower.length > bestCustomPrefix.length) {
      bestCustomPrefix = pLower;
      bestCustomRate = rate;
    }
  }

  let baseRate = FALLBACK_RATE;
  let bestDefaultLen = 0;
  for (const [prefix, rate] of DEFAULT_MODEL_RATES) {
    if (lower.startsWith(prefix) && prefix.length > bestDefaultLen) {
      bestDefaultLen = prefix.length;
      baseRate = rate;
    }
  }

  if (!bestCustomRate) {
    return {
      rate: baseRate,
      source: bestDefaultLen > 0 ? 'preset' : 'fallback'
    };
  }

  return {
    rate: {
      inputPer1M: sanitizeNonNeg(bestCustomRate.inputPer1M, baseRate.inputPer1M),
      cacheReadPer1M: sanitizeNonNeg(bestCustomRate.cacheReadPer1M, baseRate.cacheReadPer1M),
      outputPer1M: sanitizeNonNeg(bestCustomRate.outputPer1M, baseRate.outputPer1M)
    },
    source: 'custom'
  };
}

export function resolveModelRate(
  model: string,
  customPricing: Record<string, Partial<ModelPricingRate>> = {}
): ModelPricingRate {
  return resolveModelRateDetails(model, customPricing).rate;
}

export function estimateBucketCost(
  model: string,
  bucket: Pick<TokenBucket, 'inputTokens' | 'cacheReadTokens' | 'outputTokens'>,
  customPricing: Record<string, Partial<ModelPricingRate>> = {}
): CostEstimate {
  const rate = resolveModelRate(model, customPricing);
  const inUsd = (bucket.inputTokens / 1_000_000) * rate.inputPer1M;
  const cacheUsd = (bucket.cacheReadTokens / 1_000_000) * rate.cacheReadPer1M;
  const outUsd = (bucket.outputTokens / 1_000_000) * rate.outputPer1M;
  const cacheAtFullInputUsd = (bucket.cacheReadTokens / 1_000_000) * rate.inputPer1M;

  const estimatedCostUsd = inUsd + cacheUsd + outUsd;
  const withoutCacheCostUsd = inUsd + cacheAtFullInputUsd + outUsd;
  const cacheSavingsUsd = Math.max(0, cacheAtFullInputUsd - cacheUsd);

  return {
    estimatedCostUsd,
    cacheSavingsUsd,
    withoutCacheCostUsd
  };
}

export function attachModelCosts(
  models: ModelSummary[],
  customPricing: Record<string, Partial<ModelPricingRate>> = {}
): ModelSummary[] {
  return models.map((m) => {
    const details = resolveModelRateDetails(m.model, customPricing);
    return {
      ...m,
      cost: estimateBucketCost(m.model, m, customPricing),
      appliedRate: details.rate,
      rateSource: details.source
    };
  });
}

export function estimateModelsCost(
  models: ModelSummary[],
  customPricing: Record<string, Partial<ModelPricingRate>> = {}
): CostEstimate {
  let estimatedCostUsd = 0;
  let cacheSavingsUsd = 0;
  let withoutCacheCostUsd = 0;

  for (const m of models) {
    const c = estimateBucketCost(m.model, m, customPricing);
    estimatedCostUsd += c.estimatedCostUsd;
    cacheSavingsUsd += c.cacheSavingsUsd;
    withoutCacheCostUsd += c.withoutCacheCostUsd;
  }

  return {
    estimatedCostUsd,
    cacheSavingsUsd,
    withoutCacheCostUsd
  };
}

export function formatUsd(amount: number): string {
  const val = Number(amount) || 0;
  if (val <= 0) return '$0.00';
  if (val < 0.01) return '<$0.01';
  if (val < 100) return `$${val.toFixed(2)}`;
  return `$${Math.round(val).toLocaleString()}`;
}
