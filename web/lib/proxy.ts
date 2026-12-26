import { after } from "next/server";
import { findCached, storeCache } from "./cache";
import { candidatesFor, OPENAI_COMPATIBLE_BASE } from "./candidates";
import {
  apiUrl,
  buildCachedResponse,
  cacheKey,
  fetchHeadersWithin,
  injectAnthropicPromptCaching,
  isCacheableRequest,
  isChatRequest,
  ResponseCollector,
  routeRequest,
  savedUsd,
  type ApiFormat,
  type ChatRequest,
  type Tier,
} from "./core";
import { getUserApiKeys } from "./keys";
import { PROVIDER_INFO, type Provider } from "./models";
import { providerErrorMessage } from "./providerError";
import { recordError } from "./errors";
import { finishRequest, MAX_REQUESTS_PER_MINUTE, startRequest } from "./requestLog";
import { apiUserId, requestT, unauthorized } from "./session";
import { recordStats } from "./stats";

function errorResponse(status: number, message: string, detail?: unknown): Response {
  return Response.json({ error: { type: "megabrain_error", message, detail } }, { status });
}

/** Estatísticas e cache são secundárias: uma falha aqui nunca pode estragar uma resposta já paga. */
async function bestEffort<T>(label: string, work: Promise<T>): Promise<T | null> {
  try {
    return await work;
  } catch (err) {
    await recordError(label, err);
    return null;
  }
}

function anthropicHeaders(req: Request, apiKey: string): Record<string, string> {
  const beta = req.headers.get("anthropic-beta");
  return {
    "Content-Type": "application/json",
    "x-api-key": apiKey,
    "anthropic-version": req.headers.get("anthropic-version") ?? "2023-06-01",
    ...(beta && { "anthropic-beta": beta }),
  };
}

interface Upstream {
  response: Response;
  provider: Provider;
  model: string;
}

/** Evento final `choices: []` com o consumo: há clientes que leem sempre `choices[0]` e falham se não o pediram. */
function isUsageOnly(event: string): boolean {
  return /"choices":\s*\[\s*\]/.test(event) && /"usage":\s*\{/.test(event);
}

/** Reencaminha o stream e entrega o texto lido; `onEnd` corre sempre, também se o cliente ou o provider desligarem. */
function tapStream(
  body: ReadableStream<Uint8Array>,
  hideUsage: boolean,
  onText: (text: string) => void,
  onEnd: (completed: boolean) => void,
) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let pending = "";
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) {
            if (pending) controller.enqueue(encoder.encode(pending));
            onEnd(true);
            controller.close();
            return;
          }
          const text = decoder.decode(value, { stream: true });
          onText(text);
          if (!hideUsage) {
            controller.enqueue(value);
            return;
          }
          // Só reencaminha eventos completos, para poder retirar o do consumo.
          const events = (pending + text).split(/(?<=\r?\n\r?\n)/);
          pending = /\r?\n\r?\n$/.test(events.at(-1) ?? "") ? "" : (events.pop() ?? "");
          const visible = events.filter((e) => !isUsageOnly(e)).join("");
          if (visible) {
            controller.enqueue(encoder.encode(visible));
            return;
          }
        }
      } catch (err) {
        onEnd(false);
        controller.error(err);
      }
    },
    async cancel(reason) {
      onEnd(false);
      await reader.cancel(reason);
    },
  });
}

export async function handleChat(req: Request, format: ApiFormat): Promise<Response> {
  const userId = await apiUserId(req);
  if (!userId) return unauthorized();

  const body: unknown = await req.json().catch(() => null);
  if (!isChatRequest(body)) return errorResponse(400, "Body must be JSON with `model` and a non-empty `messages` array.");

  const endpoint = format === "openai" ? "chat/completions" : "messages";
  const requestId = await startRequest(userId, endpoint, body.model);
  if (!requestId) {
    return errorResponse(429, requestT(req)(
        `Too many requests: the limit is ${MAX_REQUESTS_PER_MINUTE} per minute. Wait a moment and try again.`,
        `Demasiados pedidos: o limite é ${MAX_REQUESTS_PER_MINUTE} por minuto. Espera um pouco e tenta de novo.`,
      ));
  }

  const cacheable = isCacheableRequest(body) && req.headers.get("x-megabrain-cache") !== "off";
  const key = cacheKey(format, body);
  const cached = cacheable ? await bestEffort("findCached", findCached(userId, key)) : null;
  if (cached) {
    const tokens = cached.usage.input + cached.usage.output;
    const costSaved = savedUsd(body.model, null, cached.usage);
    await Promise.all([
      bestEffort("recordStats", recordStats(userId, { cacheHit: true, tokensSaved: tokens, costSaved })),
      bestEffort("finishRequest", finishRequest(requestId, { provider: "cache", model: body.model, tier: null, cacheHit: true, tokens })),
    ]);
    return new Response(buildCachedResponse(format, body.model, cached.response, Boolean(body.stream)), {
      headers: {
        "Content-Type": body.stream ? "text/event-stream" : "application/json",
        "Cache-Control": "no-store",
        "X-MegaBrain-Cache": "exact",
      },
    });
  }

  const tier = routeRequest(body);
  const keys = await getUserApiKeys(userId);
  let upstream: Upstream | Response;
  try {
    upstream = format === "openai" ? await callOpenAI(req, body, tier, keys) : await callAnthropic(req, body, keys.anthropic);
  } catch (err) {
    console.error("provider inacessível:", err);
    upstream = errorResponse(502, requestT(req)("Could not reach the provider. Try again shortly.", "Não foi possível contactar o provider. Tenta de novo daqui a pouco."));
  }
  if (upstream instanceof Response) return upstream;

  const { response, provider, model } = upstream;
  const collector = new ResponseCollector(format);
  const finish = async (completed: boolean) => {
    const { text, reusable, usage } = collector.result();
    const tokens = usage ? usage.input + usage.output : 0;
    await Promise.all([
      bestEffort("finishRequest", finishRequest(requestId, { provider, model, tier, cacheHit: false, tokens })),
      bestEffort(
        "recordStats",
        recordStats(userId, {
          tier,
          costSaved: usage ? savedUsd(body.model, model, usage) : 0,
          providerCacheRead: format === "anthropic" ? usage?.cacheRead : 0,
        }),
      ),
      completed && cacheable && reusable && usage
        ? bestEffort("storeCache", storeCache(userId, key, text, usage))
        : null,
    ]);
  };
  const headers = {
    "Cache-Control": "no-store",
    "X-MegaBrain-Cache": "miss",
    "X-MegaBrain-Tier": tier,
    "X-MegaBrain-Provider": provider,
  };

  if (!response.ok) {
    const detail = await response.text();
    after(() => finish(false));
    const res = errorResponse(response.status, providerErrorMessage(response.status, detail, requestT(req)), detail.slice(0, 2000));
    const retryAfter = response.headers.get("retry-after");
    if (retryAfter) res.headers.set("Retry-After", retryAfter);
    return res;
  }

  if (body.stream && response.body) {
    const hideUsage = format === "openai" && !(body.stream_options as { include_usage?: boolean } | undefined)?.include_usage;
    let end!: (completed: boolean) => void;
    const ended = new Promise<boolean>((resolve) => (end = resolve));
    // Em serverless a função pode ser congelada assim que a resposta acaba; `after` mantém-na viva até gravar.
    after(async () => finish(await ended));
    return new Response(
      tapStream(response.body, hideUsage, (text) => collector.push(text), end),
      { headers: { ...headers, "Content-Type": "text/event-stream" } },
    );
  }

  const payload = await response.json().catch(() => null);
  if (!payload || typeof payload !== "object") return errorResponse(502, "The provider sent an unreadable response.");
  collector.payload(payload);
  after(() => finish(true));
  return Response.json({ ...payload, megabrain: { cache_hit: false, tier, provider } }, { headers });
}

async function callOpenAI(
  req: Request,
  body: ChatRequest,
  tier: Tier,
  keys: Partial<Record<Provider, string>>,
): Promise<Upstream | Response> {
  const wanted = candidatesFor(body.model, tier);
  const candidates = wanted.filter((c) => keys[c.provider]);
  if (candidates.length === 0) {
    const names = wanted.map((c) => PROVIDER_INFO[c.provider].label).join(", ");
    return errorResponse(400, requestT(req)(
        `No usable ${names} key for model "${body.model}". Add one in Settings.`,
        `Falta uma chave ${names} para o modelo "${body.model}". Adiciona-a nas Definições.`,
      ));
  }

  for (const [i, { provider, model }] of candidates.entries()) {
    const isLast = i === candidates.length - 1;
    try {
      const url = apiUrl(OPENAI_COMPATIBLE_BASE[provider], "/chat/completions");
      const init = {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${keys[provider]}` },
        body: JSON.stringify({ ...body, model, ...(body.stream && { stream_options: { ...(body.stream_options as object), include_usage: true } }) }),
      };
      const response = isLast
        ? await fetch(url, { ...init, signal: req.signal })
        : await fetchHeadersWithin(url, init, req.signal, 60_000);
      if (response.ok || isLast) return { response, provider, model };
      await response.body?.cancel();
    } catch (err) {
      if (isLast || req.signal.aborted) throw err;
    }
  }
  throw new Error("unreachable");
}

async function callAnthropic(req: Request, body: ChatRequest, apiKey: string | undefined): Promise<Upstream | Response> {
  if (!apiKey) return errorResponse(400, requestT(req)("No usable Anthropic key. Add one in Settings.", "Falta uma chave Anthropic. Adiciona-a nas Definições."));
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: anthropicHeaders(req, apiKey),
    body: JSON.stringify(injectAnthropicPromptCaching(body)),
    signal: req.signal,
  });
  return { response, provider: "anthropic", model: body.model };
}

/** Contagem de tokens: gratuita na Anthropic e usada pelo Claude Code; segue sem alterações. */
export async function handleCountTokens(req: Request): Promise<Response> {
  const userId = await apiUserId(req);
  if (!userId) return unauthorized();
  const { anthropic } = await getUserApiKeys(userId);
  if (!anthropic) return errorResponse(400, requestT(req)("No usable Anthropic key. Add one in Settings.", "Falta uma chave Anthropic. Adiciona-a nas Definições."));
  const response = await fetch("https://api.anthropic.com/v1/messages/count_tokens", {
    method: "POST",
    headers: anthropicHeaders(req, anthropic),
    body: await req.text(),
    signal: req.signal,
  });
  return new Response(await response.text(), { status: response.status, headers: { "Content-Type": "application/json" } });
}
