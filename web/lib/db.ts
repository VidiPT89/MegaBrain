import { neon } from "@neondatabase/serverless";

export function sql() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL não está definido");
  return neon(process.env.DATABASE_URL);
}

/** Cria ou atualiza as tabelas. Idempotente: corre em cada deploy (`scripts/migrate.ts`). */
export async function ensureSchema(): Promise<void> {
  const db = sql();
  await db`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      github_login TEXT NOT NULL,
      name TEXT,
      email TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await db`
    CREATE TABLE IF NOT EXISTS api_keys (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      encrypted_key TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, provider)
    )
  `;
  await db`
    CREATE TABLE IF NOT EXISTS cache_entries (
      id BIGSERIAL PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      prompt TEXT NOT NULL,
      vector JSONB NOT NULL,
      response TEXT NOT NULL,
      hits INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await db`CREATE INDEX IF NOT EXISTS cache_entries_user_id_idx ON cache_entries(user_id)`;
  await db`
    CREATE TABLE IF NOT EXISTS usage_stats (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      total_requests INTEGER NOT NULL DEFAULT 0,
      cache_hits INTEGER NOT NULL DEFAULT 0,
      tier_local INTEGER NOT NULL DEFAULT 0,
      tier_mid INTEGER NOT NULL DEFAULT 0,
      tier_premium INTEGER NOT NULL DEFAULT 0,
      tokens_saved_estimate INTEGER NOT NULL DEFAULT 0,
      provider_cache_read_tokens INTEGER NOT NULL DEFAULT 0
    )
  `;
  // CREATE TABLE IF NOT EXISTS não acrescenta colunas a tabelas já existentes, daí os ALTER.
  await db`ALTER TABLE usage_stats ADD COLUMN IF NOT EXISTS provider_cache_read_tokens INTEGER NOT NULL DEFAULT 0`;
  await db`ALTER TABLE usage_stats ADD COLUMN IF NOT EXISTS cost_saved_usd DOUBLE PRECISION NOT NULL DEFAULT 0`;
  await db`ALTER TABLE cache_entries ADD COLUMN IF NOT EXISTS cache_key TEXT`;
  await db`ALTER TABLE cache_entries ADD COLUMN IF NOT EXISTS input_tokens INTEGER NOT NULL DEFAULT 0`;
  await db`ALTER TABLE cache_entries ADD COLUMN IF NOT EXISTS output_tokens INTEGER NOT NULL DEFAULT 0`;
  await db`ALTER TABLE cache_entries ADD COLUMN IF NOT EXISTS cache_read_tokens INTEGER NOT NULL DEFAULT 0`;
  await db`CREATE UNIQUE INDEX IF NOT EXISTS cache_entries_user_key_idx ON cache_entries(user_id, cache_key)`;
  // Entradas da cache antiga: comparavam por semelhança e guardavam o prompt em claro. Já não são usadas.
  await db`DELETE FROM cache_entries WHERE cache_key IS NULL`;
  await db`
    CREATE TABLE IF NOT EXISTS api_tokens (
      id BIGSERIAL PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      hint TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_used_at TIMESTAMPTZ
    )
  `;
  await db`
    CREATE TABLE IF NOT EXISTS request_log (
      id BIGSERIAL PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL,
      provider TEXT NOT NULL,
      model TEXT,
      tier TEXT,
      cache_hit BOOLEAN NOT NULL,
      tokens_estimate INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await db`
    CREATE TABLE IF NOT EXISTS error_log (
      id BIGSERIAL PRIMARY KEY,
      route TEXT NOT NULL,
      kind TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await db`CREATE INDEX IF NOT EXISTS request_log_user_id_created_at_idx ON request_log(user_id, created_at DESC)`;
}
