import { createHash, randomBytes } from "node:crypto";
import { sql } from "./db";

const PREFIX = "mb_";
export const MAX_TOKENS = 10;

// O token tem 256 bits aleatórios, por isso um SHA-256 simples chega (não é uma palavra-passe adivinhável).
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export interface ApiToken {
  id: string;
  name: string;
  hint: string;
  created_at: string;
  last_used_at: string | null;
}

/** Cria um token. O valor completo só existe nesta resposta; na base de dados fica apenas o hash. */
export async function createToken(userId: string, name: string): Promise<string | null> {
  const token = PREFIX + randomBytes(32).toString("base64url");
  const rows = await sql()`
    INSERT INTO api_tokens (user_id, name, token_hash, hint)
    SELECT ${userId}, ${name}, ${hash(token)}, ${token.slice(0, 7)}
    WHERE (SELECT count(*) FROM api_tokens WHERE user_id = ${userId}) < ${MAX_TOKENS}
    RETURNING id
  `;
  return rows.length > 0 ? token : null;
}

export async function listTokens(userId: string): Promise<ApiToken[]> {
  return (await sql()`
    SELECT id::text, name, hint, created_at, last_used_at FROM api_tokens WHERE user_id = ${userId} ORDER BY id
  `) as ApiToken[];
}

export async function revokeToken(userId: string, id: string): Promise<void> {
  await sql()`DELETE FROM api_tokens WHERE user_id = ${userId} AND id::text = ${id}`;
}

export async function findTokenOwner(token: string): Promise<string | null> {
  if (!token.startsWith(PREFIX)) return null;
  const rows = await sql()`
    UPDATE api_tokens SET last_used_at = now() WHERE token_hash = ${hash(token)} RETURNING user_id
  `;
  return (rows[0]?.user_id as string | undefined) ?? null;
}
