/**
 * Núcleo partilhado entre o CLI e a app web: roteamento, chave de cache, leitura
 * de respostas e preços. `web/lib/core.ts` é uma cópia gerada por
 * `npm run sync:core` (a Vercel só publica a pasta `web/`); editar sempre em
 * `src/core.ts`. Um teste falha se as duas cópias divergirem.
 */
import { createHash } from "node:crypto";

export type ApiFormat = "openai" | "anthropic";
export type Tier = "local" | "mid" | "premium";

export interface ContentBlock {
  type: string;
  text?: string;
  cache_control?: unknown;
  [key: string]: unknown;
}

export interface ChatMessage {
  role: string;
  content?: string | ContentBlock[] | null;
  [key: string]: unknown;
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  stream?: boolean;
  [key: string]: unknown;
}

/** Valida o mínimo necessário; o resto do pedido é da responsabilidade do provider. */
export function isChatRequest(value: unknown): value is ChatRequest {
  if (!value || typeof value !== "object") return false;
  const { model, messages } = value as Partial<ChatRequest>;
  return (
    typeof model === "string" &&
    Array.isArray(messages) &&
    messages.length > 0 &&
    messages.every((m) => m !== null && typeof m === "object" && typeof m.role === "string")
  );
}

function messageText(message: ChatMessage | undefined): string {
  if (!message?.content) return "";
  if (typeof message.content === "string") return message.content;
  return message.content
    .filter((block) => block?.type === "text" && block.text)
    .map((block) => block.text)
    .join("\n");
}

/** Texto da última mensagem do utilizador, em qualquer dos dois formatos. */
export function lastUserText(body: ChatRequest): string {
  return messageText([...body.messages].reverse().find((m) => m.role === "user"));
}

export function isMultiTurn(messages: { role: string }[]): boolean {
  return messages.filter((m) => m.role === "user" || m.role === "assistant").length > 1;
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

// ---------------------------------------------------------------- roteamento

export interface RouteDecision {
  tier: Tier;
  reason: string;
  estimatedTokens: number;
}

// Inícios de palavra, sem acentos: "analis" apanha analisa/análise, "analy" apanha analyze/analysis.
const COMPLEX_RE =
  /\b(arquitet|architect|refactor|refator|design|porque|por que|why|compar|analis|analy|estrateg|strateg|trade-?off|debug|optimi[sz]|otimiz|prove|demonstra)/;
const SIMPLE_RE = /\b(traduz|translat|resum[eao]|summar|formata|format|lista|list|converte|convert|corrige ortografia|fix spelling)/;
const CODE_RE = /```|\bfunction\b.*\(|\bconst \w+ ?=|\bclass \w+ ?[({:]|\bdef \w+\(|^\s*import .+/m;

/** Classificação heurística por custo. Não chama nenhum modelo. */
export function route(prompt: string): RouteDecision {
  const text = prompt.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  const hasCode = CODE_RE.test(prompt);
  const estimatedTokens = estimateTokens(prompt);

  if (SIMPLE_RE.test(text) && wordCount < 60 && !hasCode) {
    return { tier: "local", reason: "tarefa simples e curta (tradução/formatação/lista)", estimatedTokens };
  }
  if (COMPLEX_RE.test(text) || hasCode || wordCount > 200) {
    return { tier: "premium", reason: "raciocínio complexo, código ou texto extenso", estimatedTokens };
  }
  if (wordCount < 40) return { tier: "local", reason: "pergunta curta e direta", estimatedTokens };
  return { tier: "mid", reason: "complexidade intermédia", estimatedTokens };
}

/**
 * Classifica o pedido inteiro. Ferramentas, imagens e formatos estruturados vão
 * sempre para premium (os modelos pequenos falham aí), e um "sim" no fim de uma
 * conversa longa não a pode mandar para o modelo mais fraco.
 */
export function routeRequest(body: ChatRequest): RouteDecision {
  const totalTokens = estimateTokens(body.messages.map(messageText).join("\n"));
  const needsCapableModel =
    hasItems(body.tools) ||
    hasItems(body.functions) ||
    body.response_format !== undefined ||
    body.messages.some((m) => Array.isArray(m.content) && m.content.some((b) => b?.type !== "text"));
  if (needsCapableModel) {
    return { tier: "premium", reason: "usa ferramentas, imagens ou formato estruturado", estimatedTokens: totalTokens };
  }
  if (totalTokens > 4000) return { tier: "premium", reason: "contexto longo", estimatedTokens: totalTokens };

  const decision = route(lastUserText(body));
  if (decision.tier === "local" && isMultiTurn(body.messages)) {
    return { tier: "mid", reason: "continuação de uma conversa", estimatedTokens: totalTokens };
  }
  return { ...decision, estimatedTokens: totalTokens };
}

function hasItems(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0;
}

/** Modelos por omissão de cada provider, usados quando é o MegaBrain a escolher. */
export const DEFAULT_MODELS = {
  ollama: "qwen2.5-coder:7b",
  groq: "openai/gpt-oss-20b",
  gemini: "gemini-3.8-flash",
  openai: "gpt-6.2-sol",
} as const;

/** `model: "auto"` pede explicitamente ao MegaBrain que escolha o modelo. */
export function isAutoModel(model: string): boolean {
  return model === "auto" || model === "megabrain/auto";
}

/** Junta a base ao endpoint, quer a base já traga a versão (`/openai/v1`, `/v1beta/openai`) quer não. */
export function apiUrl(baseUrl: string, endpoint: string): string {
  const base = baseUrl.replace(/\/+$/, "");
  return /\/v\d[^/]*(\/openai)?$/.test(base) ? `${base}${endpoint}` : `${base}/v1${endpoint}`;
}

/**
 * Pedido com limite de tempo só até chegarem os cabeçalhos: um provider que
 * aceita a ligação e não responde não pode impedir a passagem ao seguinte. O
 * corpo (stream) já não tem limite.
 */
export async function fetchHeadersWithin(url: string, init: RequestInit, signal: AbortSignal, ms: number): Promise<Response> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(new Error(`no response after ${ms / 1000}s`)), ms);
  try {
    return await fetch(url, { ...init, signal: AbortSignal.any([signal, timeout.signal]) });
  } finally {
    clearTimeout(timer);
  }
}

// --------------------------------------------------------------------- cache

// Não alteram o conteúdo da resposta, por isso ficam fora da chave.
const KEY_IGNORED = new Set(["stream", "stream_options", "metadata", "user", "store", "service_tier"]);

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, canonical(v)]),
    );
  }
  return value;
}

/**
 * Chave exata do pedido: modelo, system, histórico, imagens e parâmetros. Dois
 * pedidos só partilham resposta se forem o mesmo pedido.
 */
export function cacheKey(format: ApiFormat, body: ChatRequest, variant = ""): string {
  const relevant = Object.fromEntries(Object.entries(body).filter(([k]) => !KEY_IGNORED.has(k)));
  return createHash("sha256").update(JSON.stringify([format, variant, canonical(relevant)])).digest("hex");
}

/** Pedidos cuja resposta não cabe em "um texto" (ferramentas, várias escolhas, áudio) nunca vão à cache. */
export function isCacheableRequest(body: ChatRequest): boolean {
  return !(
    hasItems(body.tools) ||
    hasItems(body.functions) ||
    hasItems(body.mcp_servers) ||
    (typeof body.n === "number" && body.n > 1) ||
    body.logprobs ||
    body.audio ||
    body.web_search_options
  );
}

// ------------------------------------------------------- leitura de respostas

export interface Usage {
  input: number;
  output: number;
  /** Parte do input servida pela cache do próprio provider. */
  cacheRead: number;
}

export interface CollectedResponse {
  text: string;
  /** Só texto e terminou naturalmente; é a condição para poder ser reutilizada. */
  reusable: boolean;
  usage: Usage | null;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- payloads externos, lidos sempre com acesso opcional */

/** Lê uma resposta, em stream ou de uma só vez, e diz se pode ser guardada. */
export class ResponseCollector {
  private buffer = "";
  private text = "";
  private finished = false;
  private plain = true;
  private usage: Usage | null = null;

  constructor(private readonly format: ApiFormat) {}

  push(chunk: string): void {
    this.buffer += chunk;
    const events = this.buffer.split(/\r?\n\r?\n/);
    this.buffer = events.pop() ?? "";
    events.forEach((e) => this.event(e));
  }

  payload(payload: any): void {
    if (this.format === "openai") {
      this.openai(payload, payload?.choices?.[0]?.message);
    } else {
      for (const block of payload?.content ?? []) this.anthropicBlock(block);
      this.anthropicStop(payload?.stop_reason);
      this.anthropicUsage(payload?.usage);
    }
  }

  result(): CollectedResponse {
    if (this.buffer.trim()) {
      this.event(this.buffer);
      this.buffer = "";
    }
    return { text: this.text, reusable: this.plain && this.finished && this.text !== "", usage: this.usage };
  }

  private event(raw: string): void {
    const data = raw
      .split(/\r?\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim())
      .join("\n");
    if (!data || data === "[DONE]") return;
    let parsed: any;
    try {
      parsed = JSON.parse(data);
    } catch {
      this.plain = false; // evento ilegível: não arriscar guardar uma resposta incompleta
      return;
    }
    if (this.format === "openai") {
      this.openai(parsed, parsed?.choices?.[0]?.delta);
      return;
    }
    if (parsed?.type === "message_start") this.anthropicUsage(parsed.message?.usage);
    if (parsed?.type === "content_block_start") this.anthropicBlock(parsed.content_block);
    if (parsed?.type === "content_block_delta") {
      if (parsed.delta?.type === "text_delta") this.text += parsed.delta.text ?? "";
      else this.plain = false;
    }
    if (parsed?.type === "message_delta") {
      this.anthropicStop(parsed.delta?.stop_reason);
      this.anthropicUsage(parsed.usage);
    }
    if (parsed?.type === "error") this.plain = false;
  }

  private openai(payload: any, message: any): void {
    if (typeof message?.content === "string") this.text += message.content;
    if (hasItems(message?.tool_calls) || message?.function_call || message?.refusal || message?.audio || hasItems(message?.annotations)) {
      this.plain = false;
    }
    if (payload?.error) this.plain = false;
    const finish = payload?.choices?.[0]?.finish_reason;
    if (finish) this.finished = finish === "stop";
    if (payload?.usage) {
      this.usage = {
        input: payload.usage.prompt_tokens ?? 0,
        output: payload.usage.completion_tokens ?? 0,
        cacheRead: payload.usage.prompt_tokens_details?.cached_tokens ?? 0,
      };
    }
  }

  private anthropicBlock(block: any): void {
    if (block?.type === "text" && !hasItems(block.citations)) this.text += block.text ?? "";
    else this.plain = false;
  }

  private anthropicStop(reason: unknown): void {
    if (reason) this.finished = reason === "end_turn";
  }

  private anthropicUsage(usage: any): void {
    if (!usage) return;
    const previous = this.usage ?? { input: 0, output: 0, cacheRead: 0 };
    const hasInput = typeof usage.input_tokens === "number";
    this.usage = {
      input: hasInput
        ? usage.input_tokens + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0)
        : previous.input,
      output: usage.output_tokens ?? previous.output,
      cacheRead: usage.cache_read_input_tokens ?? previous.cacheRead,
    };
  }
}

/* eslint-enable @typescript-eslint/no-explicit-any */

/** Constrói a resposta de um cache hit: JSON, ou os eventos SSE já concatenados se for stream. */
export function buildCachedResponse(format: ApiFormat, model: string, content: string, stream: boolean): string {
  const id = `megabrain-cache-${Date.now()}`;
  const created = Math.floor(Date.now() / 1000);
  const megabrain = { cache_hit: true };

  if (format === "openai") {
    if (!stream) {
      return JSON.stringify({
        id,
        object: "chat.completion",
        created,
        model,
        choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
        usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
        megabrain,
      });
    }
    const chunk = (delta: object, finish_reason: string | null) =>
      `data: ${JSON.stringify({ id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta, finish_reason }], megabrain })}\n\n`;
    return chunk({ role: "assistant", content }, null) + chunk({}, "stop") + "data: [DONE]\n\n";
  }

  const message = { id, type: "message", role: "assistant", model, stop_sequence: null };
  if (!stream) {
    return JSON.stringify({
      ...message,
      content: [{ type: "text", text: content }],
      stop_reason: "end_turn",
      usage: { input_tokens: 0, output_tokens: 0 },
      megabrain,
    });
  }
  const event = (data: { type: string; [key: string]: unknown }) => `event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`;
  return [
    event({ type: "message_start", message: { ...message, content: [], stop_reason: null, usage: { input_tokens: 0, output_tokens: 0 } } }),
    event({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }),
    event({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: content } }),
    event({ type: "content_block_stop", index: 0 }),
    event({ type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 0 } }),
    event({ type: "message_stop" }),
  ].join("");
}

// ------------------------------------------------ prompt caching da Anthropic

const MARKABLE = new Set(["text", "image", "document", "tool_use", "tool_result"]);

/** Marca o último bloco que a API aceita marcar (nunca `thinking` nem texto vazio). */
function markLastBlock(content: string | ContentBlock[]): string | ContentBlock[] {
  const blocks: ContentBlock[] = typeof content === "string" ? [{ type: "text", text: content }] : [...content];
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i];
    if (!MARKABLE.has(block.type) || (block.type === "text" && !block.text)) continue;
    blocks[i] = { ...block, cache_control: { type: "ephemeral" } };
    return blocks;
  }
  return content;
}

function hasCacheControl(body: ChatRequest): boolean {
  const marked = (items: unknown): boolean =>
    Array.isArray(items) && items.some((i) => i?.cache_control || marked(i?.content));
  return Boolean(body.cache_control) || marked(body.system) || marked(body.tools) || marked(body.messages);
}

/**
 * Ativa a cache de prefixo da própria Anthropic no system prompt e no fim do
 * turno anterior. Se o cliente já gere as suas marcas (ex. Claude Code), o
 * pedido segue intacto: a API só aceita 4 e recusa o pedido se passar disso.
 */
export function injectAnthropicPromptCaching<T extends ChatRequest>(body: T): T {
  if (hasCacheControl(body)) return body;
  const next: ChatRequest = { ...body };
  if (typeof body.system === "string" || Array.isArray(body.system)) {
    next.system = markLastBlock(body.system as string | ContentBlock[]);
  }
  if (body.messages.length > 1) {
    const index = body.messages.length - 2;
    const target = body.messages[index];
    if (target.content) {
      next.messages = body.messages.with(index, { ...target, content: markLastBlock(target.content) });
    }
  }
  return next as T;
}

// -------------------------------------------------------------------- preços

/** USD por milhão de tokens [input, output, input em cache]. Tabelas oficiais consultadas a 2026-12-25. */
const PRICES: Record<string, [input: number, output: number, cached?: number]> = {
  "claude-fable-5-2": [8, 40, 0.2],
  "claude-fable-5-1": [10, 50, 0.25],
  "claude-fable-5": [10, 50, 1],
  "claude-opus-5-6": [4, 20, 0.2],
  "claude-opus-5-5": [4, 20, 0.2],
  "claude-opus-5": [5, 25, 0.5],
  "claude-opus-4-8": [5, 25, 0.5],
  "claude-opus-4-7": [5, 25, 0.5],
  "claude-opus-4-6": [5, 25, 0.5],
  "claude-opus-4-5": [5, 25, 0.5],
  "claude-sonnet-5-6": [2, 10, 0.1],
  "claude-sonnet-5-5": [2, 10, 0.1],
  "claude-sonnet-5": [2, 10, 0.2],
  "claude-sonnet-4-6": [3, 15, 0.3],
  "claude-haiku-5-5": [0.1, 0.5, 0.01],
  "claude-haiku-4-5": [1, 5, 0.1],
  "gpt-6.3-astra": [8, 40, 0.4],
  "gpt-6.2-astra": [8, 40, 0.4],
  "gpt-6-astra": [10, 50, 1],
  "gpt-6.2-sol": [2, 10, 0.1],
  "gpt-6.1-sol": [2, 10, 0.1],
  "gpt-6-sol": [2, 10, 0.2],
  "gpt-6.1-terra": [1, 5, 0.05],
  "gpt-6-luna": [0.1, 0.5, 0.01],
  "gpt-5.6-sol": [5, 30, 0.5],
  "gpt-5.6-terra": [2, 12, 0.2],
  "gpt-5.6-luna": [0.2, 1.2, 0.02],
  "gpt-5.4-mini": [0.75, 4.5, 0.075],
  "gpt-5.4-nano": [0.2, 1.25, 0.02],
  "gpt-5.2": [1.75, 14, 0.175],
  "gpt-5.1": [1.25, 10, 0.125],
  "gpt-4.1-mini": [0.4, 1.6, 0.1],
  "gpt-4.1": [2, 8, 0.5],
  "gpt-4o-mini": [0.15, 0.6, 0.075],
  "gpt-4o": [2.5, 10, 1.25],
  "gemini-3.8-flash": [1.5, 7.5],
  "gemini-3.6-flash": [1.5, 7.5],
  "openai/gpt-oss-120b": [0.33, 0.71],
  "openai/gpt-oss-20b": [0.17, 0.36],
};

/** Custo estimado, ou null se o preço do modelo não for conhecido (nunca inventar um valor). */
export function costUsd(model: string, usage: Usage): number | null {
  // Só aceita o modelo exato ou com sufixo de data/latest: "gpt-5.4-pro" não pode herdar o preço de outro.
  const id = Object.keys(PRICES).find((k) => model === k || new RegExp(`^${escapeRe(k)}-(\\d{4}|latest)`).test(model));
  if (!id) return null;
  const [input, output, cached = input] = PRICES[id];
  // O Haiku 5.5 custa 5 vezes mais em pedidos acima de 100 mil tokens.
  const factor = id === "claude-haiku-5-5" && usage.input > 100_000 ? 5 : 1;
  const fresh = usage.input - usage.cacheRead;
  return (factor * (fresh * input + usage.cacheRead * cached + usage.output * output)) / 1_000_000;
}

function escapeRe(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Quanto se poupou face ao modelo que o cliente pediu. `servedBy` null = cache
 * hit ou modelo local (custo zero). Nunca negativo.
 */
export function savedUsd(requested: string, servedBy: string | null, usage: Usage): number {
  const baseline = costUsd(requested, usage);
  if (baseline === null) return 0;
  const actual = servedBy === null ? 0 : costUsd(servedBy, usage);
  return actual === null ? 0 : Math.max(0, baseline - actual);
}
