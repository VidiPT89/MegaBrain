import { clearCache } from "@/lib/cache";
import { sql } from "@/lib/db";
import { readJson, sessionUserId, unauthorized } from "@/lib/session";

/** Apaga as respostas em cache, ou a conta inteira (chaves, tokens, cache, histórico e estatísticas vão em cascata). */
export async function DELETE(req: Request) {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();
  const { scope } = await readJson<{ scope: string }>(req);
  if (scope === "cache") await clearCache(userId);
  else if (scope === "account") await sql()`DELETE FROM users WHERE id = ${userId}`;
  else return Response.json({ error: "scope must be 'cache' or 'account'." }, { status: 400 });
  return Response.json({ ok: true });
}
