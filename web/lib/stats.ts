import type { Tier } from "./core";
import { sql } from "./db";

export interface Stats {
  totalRequests: number;
  cacheHits: number;
  tierCounts: Record<Tier, number>;
  tokensSavedEstimate: number;
  costSavedUsd: number;
  providerCacheReadTokens: number;
}

export interface StatsDelta {
  tier?: Tier;
  cacheHit?: boolean;
  tokensSaved?: number;
  costSaved?: number;
  providerCacheRead?: number;
}

/** Soma um pedido aos totais do utilizador. */
export async function recordStats(userId: string, delta: StatsDelta): Promise<void> {
  const hit = delta.cacheHit ? 1 : 0;
  const local = delta.tier === "local" ? 1 : 0;
  const mid = delta.tier === "mid" ? 1 : 0;
  const premium = delta.tier === "premium" ? 1 : 0;
  await sql()`
    INSERT INTO usage_stats AS s (
      user_id, total_requests, cache_hits, tier_local, tier_mid, tier_premium,
      tokens_saved_estimate, cost_saved_usd, provider_cache_read_tokens
    )
    VALUES (
      ${userId}, 1, ${hit}, ${local}, ${mid}, ${premium},
      ${delta.tokensSaved ?? 0}, ${delta.costSaved ?? 0}, ${delta.providerCacheRead ?? 0}
    )
    ON CONFLICT (user_id) DO UPDATE SET
      total_requests = s.total_requests + 1,
      cache_hits = s.cache_hits + EXCLUDED.cache_hits,
      tier_local = s.tier_local + EXCLUDED.tier_local,
      tier_mid = s.tier_mid + EXCLUDED.tier_mid,
      tier_premium = s.tier_premium + EXCLUDED.tier_premium,
      tokens_saved_estimate = s.tokens_saved_estimate + EXCLUDED.tokens_saved_estimate,
      cost_saved_usd = s.cost_saved_usd + EXCLUDED.cost_saved_usd,
      provider_cache_read_tokens = s.provider_cache_read_tokens + EXCLUDED.provider_cache_read_tokens
  `;
}

export async function getStats(userId: string): Promise<Stats> {
  const [row] = (await sql()`SELECT * FROM usage_stats WHERE user_id = ${userId}`) as Record<string, number>[];
  return {
    totalRequests: row?.total_requests ?? 0,
    cacheHits: row?.cache_hits ?? 0,
    tierCounts: { local: row?.tier_local ?? 0, mid: row?.tier_mid ?? 0, premium: row?.tier_premium ?? 0 },
    tokensSavedEstimate: Number(row?.tokens_saved_estimate ?? 0),
    costSavedUsd: row?.cost_saved_usd ?? 0,
    providerCacheReadTokens: Number(row?.provider_cache_read_tokens ?? 0),
  };
}
