import { readJson, requestT, sessionUserId, unauthorized } from "@/lib/session";
import { createToken, listTokens, MAX_TOKENS, revokeToken } from "@/lib/tokens";

// Só com sessão de browser: um token divulgado não pode servir para criar outros.
export async function GET() {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();
  return Response.json({ tokens: await listTokens(userId) });
}

export async function POST(req: Request) {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();
  const { name } = await readJson<{ name: string }>(req);
  const label = typeof name === "string" ? name.trim().slice(0, 60) : "";
  const token = await createToken(userId, label || "Untitled");
  if (!token) {
    const error = requestT(req)(`You can have up to ${MAX_TOKENS} tokens. Revoke one first.`, `Podes ter até ${MAX_TOKENS} tokens. Revoga um primeiro.`);
    return Response.json({ error }, { status: 400 });
  }
  return Response.json({ token }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(req: Request) {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();
  const { id } = await readJson<{ id: string }>(req);
  if (typeof id !== "string") return Response.json({ error: "Missing token id." }, { status: 400 });
  await revokeToken(userId, id);
  return Response.json({ ok: true });
}
