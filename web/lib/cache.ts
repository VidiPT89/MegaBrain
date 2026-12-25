import type { Usage } from "./core";
import { decryptSecret, encryptSecret } from "./crypto";
import { sql } from "./db";

const TTL_DAYS = 7;

export interface CachedResponse {
  response: string;
  usage: Usage;
}

/**
 * Cache exata por utilizador. O pedido nunca é guardado, só o hash dele, e a
 * resposta fica encriptada.
 */
export async function findCached(userId: string, key: string): Promise<CachedResponse | null> {
  const rows = await sql()`
    UPDATE cache_entries SET hits = hits + 1
    WHERE user_id = ${userId} AND cache_key = ${key} AND created_at >= now() - make_interval(days => ${TTL_DAYS})
    RETURNING response, input_tokens, output_tokens, cache_read_tokens
  `;
  const response = rows[0] && decryptSecret(rows[0].response as string);
  if (!response) return null;
  return { response, usage: { input: rows[0].input_tokens, output: rows[0].output_tokens, cacheRead: rows[0].cache_read_tokens } };
}

export async function storeCache(userId: string, key: string, response: string, usage: Usage): Promise<void> {
  const db = sql();
  const encrypted = encryptSecret(response);
  await db`
    INSERT INTO cache_entries (user_id, cache_key, prompt, vector, response, input_tokens, output_tokens, cache_read_tokens)
    VALUES (${userId}, ${key}, '', '{}', ${encrypted}, ${usage.input}, ${usage.output}, ${usage.cacheRead})
    ON CONFLICT (user_id, cache_key) DO UPDATE
    SET response = EXCLUDED.response, input_tokens = EXCLUDED.input_tokens,
        output_tokens = EXCLUDED.output_tokens,
        cache_read_tokens = EXCLUDED.cache_read_tokens, created_at = now()
  `;
  await db`DELETE FROM cache_entries WHERE user_id = ${userId} AND created_at < now() - make_interval(days => ${TTL_DAYS})`;
}

export async function clearCache(userId: string): Promise<void> {
  await sql()`DELETE FROM cache_entries WHERE user_id = ${userId}`;
}
