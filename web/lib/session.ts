import { auth } from "@/auth";
import { sql } from "./db";
import { translator, type Translate } from "./i18n";
import { findTokenOwner } from "./tokens";

/** Utilizador da sessão do browser. */
export async function sessionUserId(): Promise<string | null> {
  const session = await auth();
  const id = (session?.user as { id?: string } | undefined)?.id;
  if (!id) return null;
  // O cookie continua válido noutros browsers depois de a conta ser apagada.
  const rows = await sql()`SELECT 1 FROM users WHERE id = ${id}`;
  return rows.length > 0 ? id : null;
}

/**
 * Utilizador de um pedido à API: token pessoal, no cabeçalho que cada SDK usa
 * (OpenAI: `Authorization: Bearer`, Anthropic: `x-api-key`), ou a sessão do browser.
 */
export async function apiUserId(req: Request): Promise<string | null> {
  const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const token = bearer ?? req.headers.get("x-api-key");
  if (token) return findTokenOwner(token.trim());
  return sessionUserId();
}

export function unauthorized(): Response {
  return Response.json(
    { error: { type: "authentication_error", message: "Not authenticated. Sign in, or send a MegaBrain token (mb_...)." } },
    { status: 401 },
  );
}

/** Idioma das mensagens: o cookie da interface; sem ele (SDKs), inglês. */
export function requestT(req: Request): Translate {
  return translator(/(?:^|;\s*)mb_lang=pt\b/.test(req.headers.get("cookie") ?? "") ? "pt" : "en");
}

/** Lê um corpo JSON sem rebentar com 500 quando vem mal formado. */
export async function readJson<T>(req: Request): Promise<Partial<T>> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}

/** Parâmetro inteiro do URL entre 1 e `max`; em falta ou inválido, usa `fallback`. */
export function intParam(req: Request, name: string, fallback: number, max: number): number {
  const value = Number(new URL(req.url).searchParams.get(name));
  return Number.isInteger(value) && value > 0 ? Math.min(value, max) : fallback;
}
