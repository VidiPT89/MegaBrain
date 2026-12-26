import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { ApiToken } from "@/lib/tokens";

// Postgres real em memória: valida também o SQL e as migrações, não só o TypeScript.
const pg = new PGlite();
let session: string | null = "u1";
let pending: Promise<unknown>[] = [];

vi.mock("@neondatabase/serverless", () => ({
  neon: () => async (strings: TemplateStringsArray, ...values: unknown[]) =>
    (await pg.query(strings.reduce((q, s, i) => `${q}$${i}${s}`), values)).rows,
}));
vi.mock("@/auth", () => ({ auth: async () => (session ? { user: { id: session } } : null) }));
vi.mock("next/server", () => ({ after: (task: () => Promise<unknown>) => void pending.push(task()) }));

const { ensureSchema } = await import("@/lib/db");
const chatRoute = await import("@/app/api/v1/chat/completions/route");
const messagesRoute = await import("@/app/api/v1/messages/route");
const countRoute = await import("@/app/api/v1/messages/count_tokens/route");
const keyRoute = await import("@/app/api/settings/key/route");
const tokensRoute = await import("@/app/api/settings/tokens/route");
const dataRoute = await import("@/app/api/settings/data/route");
const statsRoute = await import("@/app/api/stats/route");
const seriesRoute = await import("@/app/api/stats/timeseries/route");
const healthRoute = await import("@/app/api/health/route");
const { recordError } = await import("@/lib/errors");
const requestsRoute = await import("@/app/api/requests/route");

interface Call {
  url: string;
  headers: Record<string, string>;
  body: { model: string; messages: unknown[]; stream_options?: unknown };
}
let calls: Call[];
let respond: (call: Call, n: number) => Response | Promise<Response>;

const req = (body?: unknown, headers: Record<string, string> = {}, method = "POST") =>
  new Request("http://test/", { method, headers, body: typeof body === "string" ? body : JSON.stringify(body) });
const get = (query = "") => new Request(`http://test/${query}`);
const settle = async () => {
  await Promise.all(pending);
  pending = [];
};
const send = async (route: typeof chatRoute, body: object, headers = {}) => {
  const res = await route.POST(req(body, headers));
  const text = await res.text();
  await settle();
  let data;
  try {
    data = JSON.parse(text);
  } catch {}
  return { status: res.status, headers: res.headers, text, data };
};
const chat = (content: unknown, extra = {}, headers = {}) =>
  send(chatRoute, { model: "gpt-6.2-sol", messages: [{ role: "user", content }], ...extra }, headers);
const saveKey = (provider: string, apiKey = `${provider}-secret`) => keyRoute.POST(req({ provider, apiKey }));
const stats = async () => (await statsRoute.GET()).json();

beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "postgres://test");
  vi.stubEnv("MEGABRAIN_ENCRYPTION_KEY", "chave-de-teste");
  // Esquema tal como está hoje em produção, para provar que a migração funciona sobre dados existentes.
  await pg.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, github_login TEXT NOT NULL, name TEXT, email TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE TABLE cache_entries (id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      prompt TEXT NOT NULL, vector JSONB NOT NULL, response TEXT NOT NULL, hits INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE TABLE usage_stats (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, total_requests INTEGER NOT NULL DEFAULT 0,
      cache_hits INTEGER NOT NULL DEFAULT 0, tier_local INTEGER NOT NULL DEFAULT 0, tier_mid INTEGER NOT NULL DEFAULT 0,
      tier_premium INTEGER NOT NULL DEFAULT 0, tokens_saved_estimate INTEGER NOT NULL DEFAULT 0);
    INSERT INTO users (id, github_login) VALUES ('old', 'old');
    INSERT INTO cache_entries (user_id, prompt, vector, response) VALUES ('old', 'prompt em claro', '{}', 'r');
    INSERT INTO usage_stats (user_id, total_requests) VALUES ('old', 7);
  `);
  await ensureSchema();
  await ensureSchema(); // tem de poder correr mais do que uma vez
});

beforeEach(async () => {
  session = "u1";
  calls = [];
  await pg.exec("DELETE FROM users WHERE id <> 'old'; INSERT INTO users (id, github_login) VALUES ('u1', 'a'), ('u2', 'b')");
  respond = ({ url }, n) =>
    Response.json(
      url.includes("anthropic")
        ? { content: [{ type: "text", text: `R${n}` }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 90 } }
        : { choices: [{ message: { content: `R${n}` }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 5 } },
    );
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const call = { url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) };
    calls.push(call);
    return respond(call, calls.length);
  });
});

afterEach(() => vi.restoreAllMocks());

it("migrates an existing database: keeps stats, drops the old plain-text cache", async () => {
  expect((await pg.query("SELECT * FROM cache_entries")).rows).toEqual([]);
  session = "old";
  expect(await stats()).toMatchObject({ totalRequests: 7, costSavedUsd: 0 });
});

it("requires a session or a valid token everywhere", async () => {
  session = null;
  for (const res of [
    await chatRoute.POST(req({})),
    await messagesRoute.POST(req({})),
    await countRoute.POST(req({})),
    await statsRoute.GET(),
    await seriesRoute.GET(get()),
    await requestsRoute.GET(get()),
    await keyRoute.GET(),
    await keyRoute.POST(req({})),
    await keyRoute.DELETE(req({})),
    await tokensRoute.GET(),
    await tokensRoute.POST(req({})),
    await tokensRoute.DELETE(req({})),
    await dataRoute.DELETE(req({ scope: "account" })),
  ]) {
    expect(res.status).toBe(401);
  }
  expect((await chat("olá", {}, { authorization: "Bearer mb_inventado" })).status).toBe(401);
  expect((await pg.query("SELECT 1 FROM users WHERE id = 'u1'")).rows).toHaveLength(1);
});

it("personal tokens work from any SDK, are stored hashed, and stop working when revoked", async () => {
  await saveKey("openai");
  await saveKey("anthropic");
  const { token } = await (await tokensRoute.POST(req({ name: "portátil" }))).json();
  expect(token).toMatch(/^mb_[\w-]{43}$/);
  expect(JSON.stringify((await pg.query("SELECT * FROM api_tokens")).rows)).not.toContain(token);

  session = null;
  expect((await chat("olá", {}, { authorization: `Bearer ${token}` })).status).toBe(200);
  const viaAnthropic = await send(
    messagesRoute,
    { model: "claude-sonnet-5-6", max_tokens: 9, messages: [{ role: "user", content: "olá" }] },
    { "x-api-key": token, "anthropic-beta": "b1" },
  );
  expect(viaAnthropic.status).toBe(200);
  expect(calls.map((c) => c.headers.Authorization ?? c.headers["x-api-key"])).toEqual(["Bearer openai-secret", "anthropic-secret"]);
  expect(calls[1].headers["anthropic-beta"]).toBe("b1");

  session = "u2"; // outro utilizador não vê nem revoga
  expect((await (await tokensRoute.GET()).json()).tokens).toEqual([]);
  session = "u1";
  const [{ id, last_used_at }] = (await (await tokensRoute.GET()).json()).tokens as ApiToken[];
  expect(last_used_at).not.toBeNull();
  session = "u2";
  await tokensRoute.DELETE(req({ id }));
  session = null;
  expect((await chat("x", {}, { authorization: `Bearer ${token}` })).status).toBe(200);
  session = "u1";
  await tokensRoute.DELETE(req({ id }));
  session = null;
  expect((await chat("y", {}, { authorization: `Bearer ${token}` })).status).toBe(401);
});

it("limits the number of tokens", async () => {
  for (let i = 0; i < 10; i++) expect((await tokensRoute.POST(req({}))).status).toBe(200);
  expect((await tokensRoute.POST(req({}))).status).toBe(400);
});

it("caches only identical requests, per user, encrypted and without the prompt", async () => {
  await saveKey("openai");
  expect((await chat("Quanto é 2 + 2?")).data.choices[0].message.content).toBe("R1");
  const hit = await chat("Quanto é 2 + 2?");
  expect(hit.data).toMatchObject({ megabrain: { cache_hit: true }, choices: [{ message: { content: "R1" } }] });
  expect((await chat("Quanto é 9 * 7?")).data.choices[0].message.content).toBe("R2");

  const [row] = (await pg.query<{ response: string; prompt: string }>("SELECT * FROM cache_entries ORDER BY id")).rows;
  expect(row.prompt).toBe("");
  expect(row.response).not.toContain("R1");

  // 10 input + 5 output de gpt-6.2-sol ($2/$10 por milhão), poupados uma vez.
  const total = await stats();
  expect(total).toMatchObject({ totalRequests: 3, cacheHits: 1, tokensSavedEstimate: 15, tierCounts: { local: 2 } });
  expect(total.costSavedUsd).toBeCloseTo(70 / 1e6, 10);
  const { points } = await (await seriesRoute.GET(get())).json();
  expect(points).toHaveLength(14);
  expect(points.at(-1)).toMatchObject({ requests: 3, cacheHits: 1, tokensSaved: 15 });

  session = "u2";
  await saveKey("openai");
  expect((await chat("Quanto é 2 + 2?")).data.megabrain.cache_hit).toBe(false);
});

it("ignores expired cache entries", async () => {
  await saveKey("openai");
  await chat("olá");
  await pg.exec("UPDATE cache_entries SET created_at = now() - interval '8 days'");
  expect((await chat("olá")).data.megabrain.cache_hit).toBe(false);
  expect((await chat("olá")).data.megabrain.cache_hit).toBe(true);
});

it("streams through, asks for usage, and caches the finished answer", async () => {
  await saveKey("openai");
  const sse = 'data: {"choices":[{"delta":{"content":"olá"}}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":3,"completion_tokens":1}}\n\ndata: [DONE]\n\n';
  respond = () => new Response(sse);
  const first = await chat("s", { stream: true });
  // O evento do consumo só segue para quem o pediu; muitos clientes leem sempre `choices[0]`.
  expect(first.text).toBe(sse.replace(/data: \{"choices":\[\].*\n\n/, ""));
  expect((await chat("t", { stream: true, stream_options: { include_usage: true } })).text).toBe(sse);
  expect(calls[0].body.stream_options).toEqual({ include_usage: true });
  const second = await chat("s", { stream: true });
  expect(second.headers.get("x-megabrain-cache")).toBe("exact");
  expect(second.text).toContain('"content":"olá"');
});

it("does not cache or hang when a stream breaks or the client leaves", async () => {
  await saveKey("openai");
  const half = new TextEncoder().encode('data: {"choices":[{"delta":{"content":"a"}}]}\n\n');
  respond = () =>
    new Response(new ReadableStream({ start: (c) => c.enqueue(half), pull: (c) => c.error(new Error("caiu")) }, { highWaterMark: 0 }));
  await expect(chat("s", { stream: true })).rejects.toThrow("caiu");
  await settle();

  respond = () => new Response(new ReadableStream({ start: (c) => c.enqueue(half) }));
  const res = await chatRoute.POST(req({ model: "gpt-6.2-sol", stream: true, messages: [{ role: "user", content: "s" }] }));
  const reader = res.body!.getReader();
  await reader.read();
  await reader.cancel();
  await settle();
  expect((await pg.query("SELECT 1 FROM cache_entries")).rows).toEqual([]);
});

it("sends each model to its own provider", async () => {
  for (const p of ["groq", "gemini", "openai"]) await saveKey(p);
  for (const model of ["gemini-3.8-flash", "openai/gpt-oss-20b", "gpt-6-luna"]) await chat("olá", { model });
  expect(calls.map((c) => new URL(c.url).host)).toEqual(["generativelanguage.googleapis.com", "api.groq.com", "api.openai.com"]);
  expect(calls[1].url).toBe("https://api.groq.com/openai/v1/chat/completions");
});

it("auto picks by tier and moves on when a provider fails", async () => {
  await saveKey("groq");
  await saveKey("openai");
  const normal = respond;
  respond = (call, n) => (n === 1 ? new Response("{}", { status: 429 }) : normal(call, n));
  expect((await chat("olá", { model: "auto" })).data.megabrain).toMatchObject({ tier: "local", provider: "openai" });
  expect(calls.map((c) => c.body.model)).toEqual(["openai/gpt-oss-20b", "gpt-6.2-sol"]);
  calls = [];
  respond = normal;
  await chat("explica a arquitetura", { model: "auto" });
  expect(calls.map((c) => c.body.model)).toEqual(["gpt-6.2-sol"]);
});

it("explains a missing key, a rejected key and a malformed body", async () => {
  expect((await chat("olá")).data.error.message).toContain("OpenAI key");
  await saveKey("openai");
  respond = () => Response.json({ error: "x" }, { status: 401 });
  const rejected = await chat("olá");
  expect([rejected.status, rejected.data.error.message]).toEqual([401, expect.stringContaining("rejected your API key")]);
  expect((await chatRoute.POST(req("{nope"))).status).toBe(400);
});

it("treats an undecryptable key as missing instead of crashing", async () => {
  await saveKey("openai");
  vi.stubEnv("MEGABRAIN_ENCRYPTION_KEY", "outra");
  expect((await chat("olá")).status).toBe(400);
  vi.stubEnv("MEGABRAIN_ENCRYPTION_KEY", "chave-de-teste");
});

it("still answers when statistics cannot be written", async () => {
  await saveKey("openai");
  vi.spyOn(console, "error").mockImplementation(() => {});
  await pg.exec("ALTER TABLE usage_stats RENAME TO tmp; ALTER TABLE cache_entries RENAME TO tmp2");
  try {
    expect((await chat("olá")).data.choices[0].message.content).toBe("R1");
  } finally {
    await pg.exec("ALTER TABLE tmp RENAME TO usage_stats; ALTER TABLE tmp2 RENAME TO cache_entries");
  }
});

it("rate limits per user", async () => {
  await saveKey("openai");
  await pg.exec("INSERT INTO request_log (user_id, endpoint, provider, cache_hit) SELECT 'u1', 'x', 'x', false FROM generate_series(1, 30)");
  expect((await chat("olá")).status).toBe(429);
  session = "u2";
  await saveKey("openai");
  expect((await chat("olá")).status).toBe(200);
});

it("records Anthropic prompt-cache tokens", async () => {
  await saveKey("anthropic");
  await send(messagesRoute, { model: "claude-sonnet-5-6", max_tokens: 9, messages: [{ role: "user", content: "olá" }] });
  expect((await stats()).providerCacheReadTokens).toBe(90);
  expect((await (await requestsRoute.GET(get())).json()).requests[0]).toMatchObject({ provider: "anthropic", tokens_estimate: 105 });
});

it("validates keys, never returns them, and deletes them", async () => {
  expect((await saveKey("inventado")).status).toBe(400);
  expect((await saveKey("openai", "curta")).status).toBe(400);
  expect((await saveKey("openai", "sk-com\nquebra-de-linha")).status).toBe(400);
  await saveKey("openai", "  sk-segredo-123  ");
  expect(JSON.stringify(await (await keyRoute.GET()).json())).not.toContain("segredo");
  await chat("olá");
  expect(calls[0].headers.Authorization).toBe("Bearer sk-segredo-123");
  await keyRoute.DELETE(req({ provider: "openai" }));
  expect((await (await keyRoute.GET()).json()).keys).toEqual([]);
});

it("deletes the cache, or the whole account and nobody else's", async () => {
  await saveKey("openai");
  await tokensRoute.POST(req({}));
  await chat("olá");
  session = "u2";
  await saveKey("openai");
  session = "u1";
  await dataRoute.DELETE(req({ scope: "cache" }));
  expect((await pg.query("SELECT 1 FROM cache_entries")).rows).toEqual([]);
  expect((await dataRoute.DELETE(req({ scope: "tudo" }))).status).toBe(400);
  await dataRoute.DELETE(req({ scope: "account" }));
  for (const table of ["api_keys", "api_tokens", "request_log", "usage_stats"]) {
    expect((await pg.query(`SELECT 1 FROM ${table} WHERE user_id = 'u1'`)).rows).toEqual([]);
  }
  expect((await pg.query("SELECT 1 FROM api_keys WHERE user_id = 'u2'")).rows).toHaveLength(1);
  // A sessão antiga noutro browser deixa de valer.
  expect((await chat("olá")).status).toBe(401);
  expect((await tokensRoute.POST(req({}))).status).toBe(401);
});

it("removes request records older than 90 days, only for that user", async () => {
  await saveKey("openai");
  await pg.exec(`INSERT INTO request_log (user_id, endpoint, provider, cache_hit, created_at)
    SELECT u, 'x', 'x', false, now() - d * interval '1 day' FROM unnest(ARRAY['u1', 'u2']) u, unnest(ARRAY[89, 91]) d`);
  await chat("olá");
  const count = async (user: string) => (await pg.query("SELECT 1 FROM request_log WHERE user_id = $1", [user])).rows.length;
  expect([await count("u1"), await count("u2")]).toEqual([2, 2]);
});

it("limits the history and the chart period to sane values", async () => {
  await pg.exec("INSERT INTO request_log (user_id, endpoint, provider, cache_hit) SELECT 'u1', 'x', 'x', false FROM generate_series(1, 60)");
  const requests = async (q: string) => (await (await requestsRoute.GET(get(q))).json()).requests.length;
  expect([await requests("?limit=6"), await requests("?limit=9999"), await requests("?limit=-1"), await requests("")]).toEqual([6, 60, 50, 50]);
  const days = async (q: string) => (await (await seriesRoute.GET(get(q))).json()).points.length;
  expect([await days("?days=30"), await days("?days=9999"), await days("?days=x")]).toEqual([30, 90, 14]);
});

it("answers errors in the language of the interface", async () => {
  const pt = await chat("olá", {}, { cookie: "a=1; mb_lang=pt" });
  expect(pt.data.error.message).toContain("Falta uma chave OpenAI");
  expect((await chat("olá")).data.error.message).toContain("Add one in Settings");
});

it("health turns red after a server error, without exposing what it was", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await pg.exec("DELETE FROM error_log");
  expect((await healthRoute.GET()).status).toBe(200);
  await recordError("/dashboard", new TypeError("segredo da pessoa"));
  const res = await healthRoute.GET();
  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({ ok: false, database: true, errors: 1, commit: null });
  expect(JSON.stringify((await pg.query("SELECT * FROM error_log")).rows)).not.toContain("segredo");
  await pg.exec("UPDATE error_log SET created_at = now() - interval '3 hours'");
  expect((await healthRoute.GET()).status).toBe(200);
  await pg.exec("ALTER TABLE error_log RENAME TO x");
  await recordError("/dashboard", new Error("y")); // não pode rebentar
  expect((await (await healthRoute.GET()).json()).database).toBe(false);
  await pg.exec("ALTER TABLE x RENAME TO error_log");
});
