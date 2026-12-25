import { decryptSecret } from "./crypto";
import { sql } from "./db";
import type { Provider } from "./models";

/** Chaves guardadas do utilizador, já decifradas. As que não se conseguem ler são ignoradas. */
export async function getUserApiKeys(userId: string): Promise<Partial<Record<Provider, string>>> {
  const rows = (await sql()`SELECT provider, encrypted_key FROM api_keys WHERE user_id = ${userId}`) as {
    provider: Provider;
    encrypted_key: string;
  }[];
  const keys: Partial<Record<Provider, string>> = {};
  for (const row of rows) {
    const key = decryptSecret(row.encrypted_key);
    if (key) keys[row.provider] = key;
  }
  return keys;
}
