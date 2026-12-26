import { encryptSecret } from "@/lib/crypto";
import { sql } from "@/lib/db";
import { isProvider } from "@/lib/models";
import { readJson, requestT, sessionUserId, unauthorized } from "@/lib/session";

export async function GET() {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();
  return Response.json({ keys: await sql()`SELECT provider, updated_at FROM api_keys WHERE user_id = ${userId} ORDER BY provider` });
}

export async function POST(req: Request) {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();

  const { provider, apiKey } = await readJson<{ provider: string; apiKey: string }>(req);
  const key = typeof apiKey === "string" ? apiKey.trim() : "";
  if (!isProvider(provider)) return Response.json({ error: "Unknown provider." }, { status: 400 });
  // Só caracteres válidos num cabeçalho HTTP: uma chave colada com quebras de linha falharia em cada pedido.
  if (!/^[\x21-\x7e]{8,500}$/.test(key)) return Response.json({ error: requestT(req)("That does not look like an API key.", "Isso não parece uma chave de API.") }, { status: 400 });

  const encrypted = encryptSecret(key);
  await sql()`
    INSERT INTO api_keys (user_id, provider, encrypted_key)
    VALUES (${userId}, ${provider}, ${encrypted})
    ON CONFLICT (user_id, provider) DO UPDATE SET encrypted_key = EXCLUDED.encrypted_key, updated_at = now()
  `;
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();
  const { provider } = await readJson<{ provider: string }>(req);
  if (!isProvider(provider)) return Response.json({ error: "Unknown provider." }, { status: 400 });
  await sql()`DELETE FROM api_keys WHERE user_id = ${userId} AND provider = ${provider}`;
  return Response.json({ ok: true });
}
