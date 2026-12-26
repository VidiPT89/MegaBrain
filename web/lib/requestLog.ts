import { sql } from "./db";

export const MAX_REQUESTS_PER_MINUTE = 30;
const RETENTION_DAYS = 90;

/**
 * Regista o pedido se o utilizador ainda estiver dentro do limite por minuto.
 * Devolve o id do registo, ou null se o limite foi atingido.
 */
export async function startRequest(userId: string, endpoint: string, model: string): Promise<string | null> {
  const rows = await sql()`
    INSERT INTO request_log (user_id, endpoint, provider, model, cache_hit)
    SELECT ${userId}, ${endpoint}, '', ${model}, false
    WHERE (
      SELECT count(*) FROM request_log WHERE user_id = ${userId} AND created_at >= now() - interval '1 minute'
    ) < ${MAX_REQUESTS_PER_MINUTE}
    RETURNING id::text
  `;
  return (rows[0]?.id as string | undefined) ?? null;
}

export interface RequestOutcome {
  provider: string;
  model: string;
  tier: string | null;
  cacheHit: boolean;
  tokens: number;
}

export async function finishRequest(id: string, outcome: RequestOutcome): Promise<void> {
  const db = sql();
  await db`
    UPDATE request_log
    SET provider = ${outcome.provider}, model = ${outcome.model}, tier = ${outcome.tier},
        cache_hit = ${outcome.cacheHit}, tokens_estimate = ${outcome.tokens}
    WHERE id = ${id}::bigint
  `;
  await db`
    DELETE FROM request_log
    WHERE user_id = (SELECT user_id FROM request_log WHERE id = ${id}::bigint)
      AND created_at < now() - make_interval(days => ${RETENTION_DAYS})
  `;
}

export interface RequestRow {
  id: string;
  endpoint: string;
  provider: string;
  model: string | null;
  tier: string | null;
  cache_hit: boolean;
  tokens_estimate: number;
  created_at: string;
}

export async function listRecentRequests(userId: string, limit: number): Promise<RequestRow[]> {
  return (await sql()`
    SELECT id::text, endpoint, provider, model, tier, cache_hit, tokens_estimate, created_at
    FROM request_log
    WHERE user_id = ${userId}
    ORDER BY created_at DESC
    LIMIT ${limit}
  `) as RequestRow[];
}

export interface DailyPoint {
  day: string;
  requests: number;
  cacheHits: number;
  tokensSaved: number;
}

/** Agrega os pedidos dos últimos N dias (UTC), um ponto por dia, para o gráfico do dashboard. */
export async function getDailyStats(userId: string, days: number): Promise<DailyPoint[]> {
  const rows = (await sql()`
    SELECT
      to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
      count(*)::int AS requests,
      count(*) FILTER (WHERE cache_hit)::int AS cache_hits,
      coalesce(sum(tokens_estimate) FILTER (WHERE cache_hit), 0)::int AS tokens_saved
    FROM request_log
    WHERE user_id = ${userId} AND created_at >= now() - make_interval(days => ${days})
    GROUP BY 1
  `) as { day: string; requests: number; cache_hits: number; tokens_saved: number }[];

  const byDay = new Map(rows.map((r) => [r.day, r]));
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(Date.now() - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10);
    const row = byDay.get(day);
    return { day, requests: row?.requests ?? 0, cacheHits: row?.cache_hits ?? 0, tokensSaved: row?.tokens_saved ?? 0 };
  });
}
