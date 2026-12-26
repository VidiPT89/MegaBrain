import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, request, type IncomingHttpHeaders, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { startDashboard } from "../src/dashboard/server.js";
import { startProxy } from "../src/proxy/server.js";

interface Seen {
  url: string;
  headers: IncomingHttpHeaders;
  body: any;
}

const DEAD = "http://127.0.0.1:1";
let home: string;
let seen: Seen[];
let servers: Server[];
let upstreamUrl: string;
let respond: (res: ServerResponse, n: number, call: Seen) => void;

const json = (res: ServerResponse, payload: unknown, status = 200) =>
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(payload));

async function listen(server: Server): Promise<string> {
  servers.push(server);
  if (!server.listening) await once(server, "listening");
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const proxy = () => listen(startProxy({ port: 0, home }));

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  home = mkdtempSync(join(tmpdir(), "megabrain-proxy-"));
  seen = [];
  servers = [];
  respond = (res, n, { url }) =>
    json(
      res,
      url.includes("/messages")
        ? { content: [{ type: "text", text: `R${n}` }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } }
        : { choices: [{ message: { content: `R${n}` }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 5 } },
    );
  upstreamUrl = await listen(
    createServer(async (req, res) => {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const call = { url: req.url!, headers: req.headers, body: raw ? JSON.parse(raw) : null };
      seen.push(call);
      respond(res, seen.length, call);
    }).listen(0, "127.0.0.1"),
  );
  for (const key of Object.keys(process.env)) if (/^(MEGABRAIN_|OPENAI_|ANTHROPIC_)/.test(key)) vi.stubEnv(key, undefined);
  vi.stubEnv("MEGABRAIN_EMBEDDING_URL", DEAD);
  vi.stubEnv("MEGABRAIN_LOCAL_BASE_URL", upstreamUrl);
  vi.stubEnv("MEGABRAIN_ANTHROPIC_BASE_URL", upstreamUrl);
});

afterEach(() => {
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(home, { recursive: true, force: true });
});

async function post(base: string, path: string, body: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {}
  return { status: res.status, headers: res.headers, text, data };
}

const chat = (base: string, content: unknown, extra: object = {}, headers = {}) =>
  post(base, "/v1/chat/completions", { model: "gpt-6.2-sol", messages: [{ role: "user", content }], ...extra }, headers);
const answer = (r: { data: any }) => r.data.choices?.[0]?.message.content ?? r.data.content?.[0]?.text;

it("answers an identical request from the cache, streaming or not", async () => {
  const base = await proxy();
  expect(answer(await chat(base, "olá"))).toBe("R1");
  const hit = await chat(base, "olá");
  expect(answer(hit)).toBe("R1");
  expect(hit.data.megabrain.cache_hit).toBe(true);
  const stream = await chat(base, "olá", { stream: true });
  expect(stream.headers.get("content-type")).toBe("text/event-stream");
  expect(stream.text).toContain('"content":"R1"');
  expect(seen).toHaveLength(1);
});

it("never shares an answer between different requests", async () => {
  const base = await proxy();
  const system = (content: string) => ({ messages: [{ role: "system", content }, { role: "user", content: "diz bom dia" }] });
  const answers = [
    await chat(base, "Quanto é 2 + 2?"),
    await chat(base, "Quanto é 9 * 7?"),
    await chat(base, "converte euros para dólares"),
    await chat(base, "converte dólares para euros"),
    await chat(base, "", system("Responde em francês")),
    await chat(base, "", system("Responde em japonês")),
  ].map(answer);
  expect(new Set(answers).size).toBe(6);

  const image = (url: string) =>
    post(base, "/v1/messages", {
      model: "claude-sonnet-5-6",
      max_tokens: 9,
      messages: [{ role: "user", content: [{ type: "image", source: { type: "url", url } }, { type: "text", text: "descreve" }] }],
    });
  expect(answer(await image("a"))).not.toBe(answer(await image("b")));
});

it("does not cache tool calls or truncated answers", async () => {
  const base = await proxy();
  respond = (res) => json(res, { choices: [{ message: { content: "x", tool_calls: [{ id: "t" }] }, finish_reason: "tool_calls" }] });
  await chat(base, "tempo");
  expect((await chat(base, "tempo")).data.choices[0].message.tool_calls).toHaveLength(1);
  respond = (res) => json(res, { choices: [{ message: { content: "corta" }, finish_reason: "length" }] });
  await chat(base, "poema");
  await chat(base, "poema");
  expect(seen).toHaveLength(4);
});

it("honours x-megabrain-cache: off", async () => {
  const base = await proxy();
  await chat(base, "olá", {}, { "x-megabrain-cache": "off" });
  await chat(base, "olá", {}, { "x-megabrain-cache": "off" });
  expect(seen).toHaveLength(2);
});

it("semantic mode is opt-in and still separates numbers, order and system prompts", async () => {
  vi.stubEnv("MEGABRAIN_SEMANTIC_CACHE", "true");
  const base = await proxy();
  const first = answer(await chat(base, "qual a capital de Portugal"));
  expect(answer(await chat(base, "qual é a capital de Portugal"))).toBe(first);
  await chat(base, "Quanto é 2 + 2?");
  expect((await chat(base, "Quanto é 9 * 7?")).data.megabrain.cache_hit).toBe(false);
  await chat(base, "converte euros para dólares agora");
  expect((await chat(base, "converte dólares para euros agora")).data.megabrain.cache_hit).toBe(false);
  const other = await chat(base, "", {
    messages: [{ role: "system", content: "Responde em inglês" }, { role: "user", content: "qual a capital de Portugal" }],
  });
  expect(other.data.megabrain.cache_hit).toBe(false);
});

it("falls back to the paid provider with the original model when Ollama is down", async () => {
  vi.stubEnv("MEGABRAIN_LOCAL_BASE_URL", DEAD);
  vi.stubEnv("MEGABRAIN_OPENAI_BASE_URL", upstreamUrl);
  vi.stubEnv("OPENAI_API_KEY", "sk-paga");
  const res = await chat(await proxy(), "capital da Mongólia");
  expect(res.status).toBe(200);
  expect(res.data.megabrain.provider).toBe("openai");
  expect(seen[0].body.model).toBe("gpt-6.2-sol");
  expect(seen[0].headers.authorization).toBe("Bearer sk-paga");
});

it("tries the next provider when one rejects the request, without leaking the client's key", async () => {
  vi.stubEnv("MEGABRAIN_GROQ_API_KEY", "gsk");
  vi.stubEnv("MEGABRAIN_GROQ_BASE_URL", `${upstreamUrl}/openai/v1`);
  vi.stubEnv("MEGABRAIN_OPENAI_BASE_URL", upstreamUrl);
  const normal = respond;
  respond = (res, n, call) => (n === 1 ? json(res, { error: "quota" }, 429) : normal(res, n, call));
  const res = await chat(await proxy(), "palavra ".repeat(80), {}, { authorization: "Bearer do-cliente" });
  expect(res.data.megabrain).toMatchObject({ tier: "mid", provider: "openai" });
  expect(seen.map((s) => [s.url, s.headers.authorization])).toEqual([
    ["/openai/v1/chat/completions", "Bearer gsk"],
    ["/v1/chat/completions", "Bearer do-cliente"],
  ]);
});

it("x-megabrain-route: off keeps the client's own model", async () => {
  vi.stubEnv("MEGABRAIN_OPENAI_BASE_URL", upstreamUrl);
  await chat(await proxy(), "olá", {}, { "x-megabrain-route": "off", authorization: "Bearer c" });
  expect(seen[0].body.model).toBe("gpt-6.2-sol");
});

it("works as a Claude Code backend: query string, auth and beta headers, count_tokens, models", async () => {
  const base = await proxy();
  const headers = { authorization: "Bearer oauth", "anthropic-beta": "b1", "anthropic-version": "2023-06-01" };
  const body = { model: "claude-sonnet-5-6", max_tokens: 9, messages: [{ role: "user", content: "olá" }] };
  expect((await post(base, "/v1/messages?beta=true", body, headers)).status).toBe(200);
  expect((await post(base, "/v1/messages/count_tokens?beta=true", body, headers)).status).toBe(200);
  expect((await fetch(`${base}/v1/models`, { headers })).status).toBe(200);
  expect(seen.map((s) => s.url)).toEqual(["/v1/messages?beta=true", "/v1/messages/count_tokens?beta=true", "/v1/models"]);
  for (const call of seen) {
    expect(call.headers).toMatchObject({ authorization: "Bearer oauth", "anthropic-beta": "b1" });
    expect(call.headers["x-api-key"]).toBeUndefined();
  }
});

it("accepts OpenAI content arrays and answers 400 to malformed bodies", async () => {
  const base = await proxy();
  expect((await chat(base, [{ type: "text", text: "olá" }])).status).toBe(200);
  expect((await post(base, "/v1/chat/completions", "{nope")).status).toBe(400);
  expect((await post(base, "/v1/messages", { model: "m" })).status).toBe(400);
});

it("passes provider errors through, even when they are not JSON", async () => {
  const base = await proxy();
  respond = (res) => res.writeHead(503, { "content-type": "text/html", "retry-after": "7" }).end("<h1>down</h1>");
  const res = await chat(base, "olá");
  expect([res.status, res.text, res.headers.get("retry-after")]).toEqual([503, "<h1>down</h1>", "7"]);
});

it("cuts the client off cleanly when the provider drops mid-stream, and keeps running", async () => {
  const base = await proxy();
  const normal = respond;
  respond = (res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write('data: {"choices":[{"delta":{"content":"a"}}]}\n\n');
    setTimeout(() => res.destroy(), 30);
  };
  await expect(chat(base, "olá", { stream: true })).rejects.toThrow();
  respond = normal;
  expect(answer(await chat(base, "olá"))).toBe("R2");
});

it("aborts the provider call when the client disconnects", async () => {
  const base = await proxy();
  let closed!: () => void;
  const upstreamClosed = new Promise<void>((r) => (closed = r));
  const client = new AbortController();
  respond = (res) => {
    res.on("close", closed);
    client.abort();
  };
  await expect(
    fetch(`${base}/v1/chat/completions`, {
      method: "POST",
      body: JSON.stringify({ model: "m", messages: [{ role: "user", content: "olá" }] }),
      signal: client.signal,
    }),
  ).rejects.toThrow();
  await upstreamClosed;
});

it("only listens on loopback and rejects other origins and hosts", async () => {
  const server = startProxy({ port: 0, home });
  const base = await listen(server);
  expect((server.address() as AddressInfo).address).toBe("127.0.0.1");
  expect((await chat(base, "olá", {}, { origin: "https://evil.example" })).status).toBe(403);
  expect((await chat(base, "olá", {}, { origin: "http://localhost:3000" })).status).toBe(200);
  const rebind = request(`${base}/v1/models`, { headers: { host: "evil.example" } }).end();
  const [res] = await once(rebind, "response");
  expect(res.statusCode).toBe(403);
});

it("the dashboard shows requests made after it started, with real savings", async () => {
  const dashboard = await listen(startDashboard(0, home));
  const stats = async () => (await fetch(`${dashboard}/api/stats`)).json() as Promise<any>;
  expect((await stats()).totalRequests).toBe(0);
  const base = await proxy();
  await chat(base, "olá");
  await chat(base, "olá");
  // 10 tokens de input e 5 de output a preço de gpt-6.2-sol, poupados duas vezes: modelo local e cache.
  expect(await stats()).toMatchObject({ totalRequests: 2, cacheHits: 1, tokensSavedEstimate: 15, providerCounts: { ollama: 1 } });
  expect((await stats()).costSavedUsd).toBeCloseTo((2 * (10 * 2 + 5 * 10)) / 1e6, 10);
  expect((await fetch(dashboard)).status).toBe(200);
});

it("stores private files and does not keep the prompt in exact mode", async () => {
  await chat(await proxy(), "segredo");
  const path = join(home, "cache.json");
  expect(statSync(path).mode & 0o777).toBe(0o600);
  expect(readFileSync(path, "utf-8")).not.toContain("segredo");
});

it("survives malformed paths on both servers", async () => {
  for (const base of [await proxy(), await listen(startDashboard(0, home))]) {
    for (let i = 0; i < 2; i++) {
      const [res] = await once(request({ port: new URL(base).port, host: "127.0.0.1", path: "//" }).end(), "response");
      expect(res.statusCode).toBe(404);
      res.resume();
    }
  }
});

it("still answers when the data folder cannot be written", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  writeFileSync(join(home, "ficheiro"), "");
  const base = await listen(startProxy({ port: 0, home: join(home, "ficheiro") }));
  expect(answer(await chat(base, "olá"))).toBe("R1");
  expect(answer(await chat(base, "olá"))).toBe("R2");
});

it("uses an installed Ollama model when the wanted one is missing", async () => {
  const models = [
    { name: "big:latest", size: 9 },
    { name: "nomic-embed-text:latest", size: 1 },
    { name: "tiny:cloud", size: 0, remote_host: "https://ollama.com" },
    { name: "gemma4:12b", size: 5 },
  ];
  respond = (res, _, { url, body }) => {
    if (url === "/api/tags") return json(res, { models });
    if (body.model !== "gemma4:12b") return json(res, { error: { message: "model not found" } }, 404);
    json(res, { choices: [{ message: { content: "ok" }, finish_reason: "stop" }] });
  };
  const base = await proxy();
  expect(answer(await chat(base, "olá"))).toBe("ok");
  expect(answer(await chat(base, "adeus"))).toBe("ok");
  // Só procura uma vez; o segundo pedido já vai direto ao modelo certo.
  expect(seen.map((s) => s.body?.model ?? s.url)).toEqual(["qwen2.5-coder:7b", "/api/tags", "gemma4:12b", "gemma4:12b"]);
});

it("still reports the missing model when Ollama has none to offer", async () => {
  respond = (res, _, { url }) => (url === "/api/tags" ? json(res, { models: [] }) : json(res, { error: { message: "not found" } }, 404));
  expect((await chat(await proxy(), "olá")).status).toBe(404);
});
