import { recentErrors } from "@/lib/errors";

export const dynamic = "force-dynamic";

/** Lido pelo GitHub Actions (`scripts/check-site.ts`). Público, por isso só diz se está bem e qual a versão. */
export async function GET() {
  const commit = process.env.VERCEL_GIT_COMMIT_SHA ?? null;
  const headers = { "Cache-Control": "no-store" };
  try {
    const errors = await recentErrors();
    return Response.json({ ok: errors === 0, database: true, errors, commit }, { status: errors ? 503 : 200, headers });
  } catch (err) {
    console.error("health:", err);
    return Response.json({ ok: false, database: false, commit }, { status: 503, headers });
  }
}
