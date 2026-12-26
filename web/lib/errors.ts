import { sql } from "./db";

/**
 * Regista uma falha nossa para o aviso de erros (`/api/health`). Só a rota e o
 * tipo: a mensagem de um erro pode trazer dados de quem usa a app.
 */
export async function recordError(route: string, err: unknown): Promise<void> {
  console.error(`${route}:`, err);
  const kind = err instanceof Error ? err.name : typeof err;
  try {
    const db = sql();
    await db`INSERT INTO error_log (route, kind) VALUES (${route.slice(0, 200)}, ${kind.slice(0, 100)})`;
    await db`DELETE FROM error_log WHERE created_at < now() - interval '30 days'`;
  } catch {
    // Sem base de dados não há onde registar; o /api/health falha por si.
  }
}

/** Falhas das últimas 2 horas: a verificação é de hora a hora e pode atrasar-se. */
export async function recentErrors(): Promise<number> {
  const rows = await sql()`SELECT count(*)::int AS n FROM error_log WHERE created_at > now() - interval '2 hours'`;
  return rows[0].n as number;
}
