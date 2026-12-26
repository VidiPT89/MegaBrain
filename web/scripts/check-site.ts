/**
 * Verifica o site publicado. Corre no GitHub Actions; uma falha gera um email.
 * SITE_URL: o endereço. EXPECTED_COMMIT: depois de um push, espera por essa versão.
 */
const site = (process.env.SITE_URL || "https://megabrain.ividi.dev").replace(/\/+$/, "");
const expected = process.env.EXPECTED_COMMIT;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const get = (path: string, init?: RequestInit) => fetch(site + path, { redirect: "manual", signal: AbortSignal.timeout(20_000), ...init });

async function status(path: string, wanted: number, init?: RequestInit): Promise<void> {
  const res = await get(path, init);
  if (res.status !== wanted) throw new Error(`${path} answered ${res.status}, expected ${wanted}`);
}

const checks: Record<string, () => Promise<void>> = {
  "home page": async () => {
    const html = await (await get("/")).text();
    if (!html.includes("MegaBrain")) throw new Error("/ does not show the app");
  },
  "private pages need a session": () => status("/dashboard", 307),
  "stats need a session": () => status("/api/stats", 401),
  "sign-in is configured": async () => {
    const providers = (await (await get("/api/auth/providers")).json()) as Record<string, unknown>;
    if (!providers.github) throw new Error("GitHub sign-in is missing");
  },
  "the API rejects a bad token": () =>
    status("/api/v1/chat/completions", 401, {
      method: "POST",
      headers: { Authorization: "Bearer mb_invalid", "Content-Type": "application/json" },
      body: JSON.stringify({ model: "auto", messages: [{ role: "user", content: "x" }] }),
    }),
  "database and recent errors": async () => {
    const health = (await (await get("/api/health")).json()) as { ok: boolean; database: boolean; errors?: number };
    if (!health.database) throw new Error("the database does not answer");
    if (!health.ok) throw new Error(`${health.errors} server error(s) in the last 2 hours. See the Vercel logs.`);
  },
};

async function waitForCommit(commit: string): Promise<void> {
  for (let i = 0; i < 40; i++) {
    const live = await get("/api/health").then((r) => r.json()).catch(() => null);
    if (live?.commit === commit) return;
    await pause(10_000);
  }
  throw new Error(`${commit.slice(0, 7)} is not live. The deploy may have failed.`);
}

/** Uma falha de rede passageira não merece um email: três tentativas. */
async function attempt(name: string, check: () => Promise<void>): Promise<boolean> {
  for (let i = 1; ; i++) {
    try {
      await check();
      console.log(`ok    ${name}`);
      return true;
    } catch (err) {
      if (i < 3) {
        await pause(5_000);
        continue;
      }
      console.log(`::error title=${name}::${(err as Error).message}`);
      return false;
    }
  }
}

if (expected) {
  try {
    await waitForCommit(expected);
  } catch (err) {
    console.log(`::error title=deploy::${(err as Error).message}`);
    process.exit(1);
  }
}
const results = await Promise.all(Object.entries(checks).map(([name, check]) => attempt(name, check)));
if (results.includes(false)) process.exitCode = 1;

export {};
