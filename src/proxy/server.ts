import { once } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { SemanticCache, type CacheMatch } from "../cache/semantic-cache.js";
import {
  apiUrl,
  buildCachedResponse,
  cacheKey,
  DEFAULT_MODELS,
  estimateTokens,
  fetchHeadersWithin,
  injectAnthropicPromptCaching,
  isAutoModel,
  isCacheableRequest,
  isChatRequest,
  isMultiTurn,
  lastUserText,
  ResponseCollector,
  routeRequest,
  savedUsd,
  type ApiFormat,
  type ChatRequest,
  type Tier,
  type Usage,
} from "../core.js";
import { installedModels, pickModel } from "../router/ollama.js";
import { premiumTarget, resolveProviders, type ProviderTarget } from "../router/provider-router.js";
import { StatsTracker } from "../stats/tracker.js";
import { t } from "../i18n.js";
import { isTrustedRequest, listenHost, requestPath } from "./guard.js";

const MAX_BODY_BYTES = 50 * 1024 * 1024;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function anthropicBaseUrl(): string {
  return (process.env.MEGABRAIN_ANTHROPIC_BASE_URL || "https://api.anthropic.com").replace(/\/+$/, "");
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, "request body too large");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}

const HOP_BY_HOP = ["connection", "keep-alive", "transfer-encoding", "te", "trailer", "upgrade", "expect"];
const DROP_REQUEST = new Set([...HOP_BY_HOP, "host", "content-length", "accept-encoding", "cookie", "origin", "referer"]);
const DROP_RESPONSE = new Set([...HOP_BY_HOP, "content-encoding", "content-length", "set-cookie"]);

/** Estatísticas e cache são secundárias: um disco cheio não pode estragar uma resposta já paga. */
function bestEffort<T>(work: () => T): T | null {
  try {
    return work();
  } catch (err) {
    console.error(`MegaBrain: ${t("local files failed", "falha nos ficheiros locais")}: ${(err as Error).message}`);
    return null;
  }
}

/** Cabeçalhos do cliente a reencaminhar (inclui `anthropic-beta`, `authorization`, etc.). */
function clientHeaders(req: IncomingMessage): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined || DROP_REQUEST.has(name) || name.startsWith("x-megabrain-")) continue;
    headers[name] = Array.isArray(value) ? value.join(", ") : value;
  }
  return headers;
}

function responseHeaders(upstream: Response): Record<string, string> {
  return Object.fromEntries([...upstream.headers].filter(([name]) => !DROP_RESPONSE.has(name)));
}

function anthropicHeaders(req: IncomingMessage): Record<string, string> {
  const headers = clientHeaders(req);
  if (!headers["x-api-key"] && !headers.authorization) headers["x-api-key"] = process.env.ANTHROPIC_API_KEY ?? "";
  headers["anthropic-version"] ??= "2023-06-01";
  return headers;
}

function openaiHeaders(req: IncomingMessage, target: ProviderTarget, isPremium: boolean): Record<string, string> {
  // A chave do cliente só pode seguir para o provider a que se destina.
  if (!isPremium) return { "content-type": "application/json", authorization: `Bearer ${target.apiKey}` };
  const headers = clientHeaders(req);
  headers.authorization ??= `Bearer ${target.apiKey}`;
  return headers;
}

/** Reencaminha o corpo respeitando a velocidade do cliente. */
async function pipeBody(
  upstream: Response,
  res: ServerResponse,
  signal: AbortSignal,
  onText?: (text: string) => void,
): Promise<void> {
  const decoder = new TextDecoder();
  if (upstream.body) {
    for await (const chunk of upstream.body) {
      onText?.(decoder.decode(chunk, { stream: true }));
      if (!res.write(chunk)) await once(res, "drain", { signal });
    }
  }
  res.end();
}

export interface ProxyOptions {
  port: number;
  host?: string;
  /** Pasta dos dados; por omissão `~/.megabrain`. */
  home?: string;
  /** Não escreve nada ao arrancar. */
  quiet?: boolean;
}

type RouteMode = Tier | "auto" | "off";

function routeMode(req: IncomingMessage): RouteMode {
  const value = String(req.headers["x-megabrain-route"] ?? process.env.MEGABRAIN_ROUTING ?? "auto").toLowerCase();
  return (["local", "mid", "premium", "off"] as const).find((m) => m === value) ?? "auto";
}

export function startProxy(options: ProxyOptions) {
  const home = options.home ?? join(homedir(), ".megabrain");
  const host = options.host ?? listenHost();
  const ttlHours = Number(process.env.MEGABRAIN_CACHE_TTL_HOURS);
  const cache = new SemanticCache(join(home, "cache.json"), { ttlHours: ttlHours > 0 ? ttlHours : undefined });
  const stats = new StatsTracker(join(home, "stats.json"));
  const semantic = process.env.MEGABRAIN_SEMANTIC_CACHE === "true";
  const cacheDisabled = process.env.MEGABRAIN_DISABLE_CACHE === "true";

  const server = createServer(async (req, res) => {
    const abort = new AbortController();
    // Cliente desligou-se: parar também o pedido ao provider, para não pagar tokens que ninguém lê.
    res.on("close", () => {
      if (!res.writableFinished) abort.abort();
    });
    try {
      if (!isTrustedRequest(req, host)) throw new HttpError(403, "cross-origin requests are not allowed");
      const pathname = requestPath(req);
      if (req.method === "POST" && pathname === "/v1/chat/completions") await handleChat(req, res, "openai", abort.signal);
      else if (req.method === "POST" && pathname === "/v1/messages") await handleChat(req, res, "anthropic", abort.signal);
      else if (pathname.startsWith("/v1/")) await passthrough(req, res, abort.signal);
      else throw new HttpError(404, "not found");
    } catch (err) {
      if (abort.signal.aborted) return;
      if (res.headersSent) {
        res.destroy(); // a meio de um stream já não há como enviar um erro: cortar a ligação para o cliente perceber
        return;
      }
      const status = err instanceof HttpError ? err.status : 502;
      const cause = (err as { cause?: { code?: string } }).cause?.code;
      sendJson(res, status, {
        error: { type: "megabrain_error", message: `${(err as Error).message}${cause ? ` (${cause})` : ""}` },
      });
    }
  });

  /** Endpoints que o MegaBrain não otimiza (count_tokens, models, embeddings...) seguem sem alterações. */
  async function passthrough(req: IncomingMessage, res: ServerResponse, signal: AbortSignal): Promise<void> {
    const url = req.url!;
    const isAnthropic =
      url.startsWith("/v1/messages") || req.headers["anthropic-version"] !== undefined || req.headers["x-api-key"] !== undefined;
    const target = premiumTarget();
    const hasBody = req.method !== "GET" && req.method !== "HEAD";
    const upstream = await fetch(isAnthropic ? `${anthropicBaseUrl()}${url}` : apiUrl(target.baseUrl, url.slice("/v1".length)), {
      method: req.method,
      headers: isAnthropic ? anthropicHeaders(req) : openaiHeaders(req, target, true),
      body: hasBody ? new Uint8Array(await readBody(req)) : undefined,
      signal,
    });
    res.writeHead(upstream.status, responseHeaders(upstream));
    await pipeBody(upstream, res, signal);
  }

  async function findCached(body: ChatRequest, key: string, context: string | undefined): Promise<CacheMatch | null> {
    const exact = bestEffort(() => cache.findExact(key));
    if (exact || !context) return exact;
    return cache.find(lastUserText(body), context).catch(() => null);
  }

  async function handleChat(req: IncomingMessage, res: ServerResponse, format: ApiFormat, signal: AbortSignal): Promise<void> {
    let body: unknown;
    try {
      body = JSON.parse((await readBody(req)).toString("utf-8"));
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(400, "invalid JSON body");
    }
    if (!isChatRequest(body)) throw new HttpError(400, "body must include `model` and a non-empty `messages` array");

    const chat = body;
    const mode = format === "openai" ? routeMode(req) : "off";
    const cacheable = !cacheDisabled && req.headers["x-megabrain-cache"] !== "off" && isCacheableRequest(body);
    const key = cacheKey(format, body, mode);
    const context = cacheable && semantic ? semanticContext(format, body, mode) : undefined;

    const cached = cacheable ? await findCached(body, key, context) : null;
    if (cached) {
      const { response } = cached.entry;
      const usage: Usage = cached.entry.usage ?? {
        input: estimateTokens(lastUserText(body)),
        output: estimateTokens(response),
        cacheRead: 0,
      };
      bestEffort(() => stats.recordCacheHit(usage.input + usage.output, savedUsd(chat.model, null, usage)));
      res.writeHead(200, {
        "Content-Type": body.stream ? "text/event-stream" : "application/json",
        "X-MegaBrain-Cache": cached.method,
      });
      res.end(buildCachedResponse(format, body.model, response, Boolean(body.stream)));
      return;
    }

    const tier: Tier = mode === "auto" || mode === "off" ? routeRequest(body) : mode;
    bestEffort(() => stats.recordRoute(tier));

    const { upstream, target } =
      format === "anthropic" ? await callAnthropic(req, body, signal) : await callOpenAI(req, body, mode, tier, signal);
    if (upstream.ok) bestEffort(() => stats.recordProvider(target.provider));

    const headers = {
      ...responseHeaders(upstream),
      "x-megabrain-cache": "miss",
      "x-megabrain-tier": tier,
      "x-megabrain-provider": target.provider,
    };
    const collector = new ResponseCollector(format);
    if (body.stream && upstream.ok) {
      res.writeHead(upstream.status, headers);
      await pipeBody(upstream, res, signal, (text) => collector.push(text));
    } else {
      const text = await upstream.text();
      let payload: unknown;
      try {
        payload = JSON.parse(text);
      } catch {
        // Página de erro HTML ou corpo vazio: devolver tal como veio, com o estado original.
      }
      if (payload && typeof payload === "object" && !Array.isArray(payload)) {
        if (upstream.ok) collector.payload(payload);
        res.writeHead(upstream.status, headers);
        res.end(JSON.stringify({ ...payload, megabrain: { cache_hit: false, tier, provider: target.provider } }));
      } else {
        res.writeHead(upstream.status, headers);
        res.end(text);
      }
    }
    if (!upstream.ok) return;

    const { text, reusable, usage } = collector.result();
    if (usage) {
      const servedBy = target.provider === "ollama" ? null : (target.model ?? body.model);
      bestEffort(() => stats.recordUsage(savedUsd(chat.model, servedBy, usage), format === "anthropic" ? usage.cacheRead : 0));
    }
    if (cacheable && reusable) {
      await cache
        .store({ key, response: text, usage: usage ?? undefined, ...(context && { context, prompt: lastUserText(body) }) })
        .catch((err: Error) => console.error(`MegaBrain: ${t("could not write the cache", "não foi possível guardar em cache")}: ${err.message}`));
    }
  }

  async function callAnthropic(req: IncomingMessage, body: ChatRequest, signal: AbortSignal) {
    const outgoing = process.env.MEGABRAIN_DISABLE_PROMPT_CACHING === "true" ? body : injectAnthropicPromptCaching(body);
    const search = req.url!.slice(requestPath(req).length);
    const upstream = await fetch(`${anthropicBaseUrl()}/v1/messages${search}`, {
      method: "POST",
      headers: anthropicHeaders(req),
      body: JSON.stringify(outgoing),
      signal,
    });
    const target: ProviderTarget = { provider: "anthropic", baseUrl: anthropicBaseUrl(), apiKey: "" };
    return { upstream, target };
  }

  /** Modelo em falta no Ollama -> o instalado que o substitui, para só o procurar uma vez. */
  const replacements = new Map<string, string>();

  /** Tenta os providers por ordem de custo; um que esteja em baixo ou recuse o pedido passa a vez ao seguinte. */
  async function callOpenAI(req: IncomingMessage, body: ChatRequest, mode: RouteMode, tier: Tier, signal: AbortSignal) {
    const premium = premiumTarget();
    const clientHasAuth = req.headers.authorization !== undefined;
    const targets = mode === "off" ? [{ ...premium, model: undefined }] : resolveProviders(tier, clientHasAuth);
    let lastError: unknown;
    for (const [i, target] of targets.entries()) {
      const isLast = i === targets.length - 1;
      const isPremium = target.baseUrl === premium.baseUrl && target.apiKey === premium.apiKey;
      const model = target.model ?? (isAutoModel(body.model) ? DEFAULT_MODELS[target.provider === "ollama" ? "ollama" : "openai"] : body.model);
      try {
        const url = apiUrl(target.baseUrl, "/chat/completions");
        const send = (name: string) => {
          const init = { method: "POST", headers: openaiHeaders(req, target, isPremium), body: JSON.stringify({ ...body, model: name }) };
          return isLast ? fetch(url, { ...init, signal }) : fetchHeadersWithin(url, init, signal, limit);
        };
        // Sem stream, os cabeçalhos só chegam com a resposta pronta; um modelo local pode demorar.
        const limit = target.provider === "ollama" ? 120_000 : 60_000;
        let used = replacements.get(`${target.baseUrl} ${model}`) ?? model;
        let upstream = await send(used);
        // 404 do Ollama: o modelo não está instalado. Com `route: off` a pessoa quer mesmo aquele, e vê o erro.
        if (upstream.status === 404 && target.provider === "ollama" && mode !== "off") {
          const other = pickModel((await installedModels(target.baseUrl)) ?? []);
          if (other && other !== used) {
            await upstream.body?.cancel();
            if (!options.quiet) console.warn(`MegaBrain: ${t(`${used} is not installed in Ollama, using ${other}`, `${used} não está instalado no Ollama, a usar ${other}`)}`);
            replacements.set(`${target.baseUrl} ${model}`, other);
            used = other;
            upstream = await send(used);
          }
        }
        if (upstream.ok || isLast) return { upstream, target: { ...target, model: used } };
        await upstream.body?.cancel();
        console.warn(`MegaBrain: ${target.provider} ${t("answered", "respondeu")} ${upstream.status}, ${t("trying the next provider", "a tentar o provider seguinte")}`);
      } catch (err) {
        if (signal.aborted || isLast) throw err;
        lastError = err;
        console.warn(`MegaBrain: ${target.provider} ${t("is unreachable, trying the next provider", "inacessível, a tentar o provider seguinte")}`);
      }
    }
    throw lastError ?? new HttpError(502, "no provider configured");
  }

  server.listen(options.port, host, () => {
    if (options.quiet) return;
    console.log(`${t("MegaBrain proxy running at", "Proxy MegaBrain a correr em")} http://localhost:${options.port}`);
    console.log(`  POST /v1/chat/completions (${t("providers to try, in order", "providers a tentar, por ordem")}):`);
    for (const tier of ["local", "mid", "premium"] as const) {
      console.log(`    ${tier.padEnd(7)} -> ${resolveProviders(tier).map((t) => t.provider).join(" -> ")}`);
    }
    console.log(`  POST /v1/messages -> ${anthropicBaseUrl()}`);
    console.log(`  Cache: ${cacheDisabled ? t("off", "desligada") : semantic ? t("exact + similarity (heuristic)", "exata + semelhança (heurística)") : t("exact", "exata")}`);
  });

  return server;
}

/** Só perguntas únicas e em texto simples podem ser comparadas por semelhança. */
function semanticContext(format: ApiFormat, body: ChatRequest, mode: RouteMode): string | undefined {
  const last = body.messages.at(-1)!;
  const plainText = typeof last.content === "string" || last.content?.every((b) => b.type === "text");
  if (isMultiTurn(body.messages) || last.role !== "user" || !plainText || !lastUserText(body)) return undefined;
  return cacheKey(format, { ...body, messages: body.messages.with(-1, { role: "user", content: "" }) }, mode);
}
