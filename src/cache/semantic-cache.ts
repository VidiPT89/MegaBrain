import { JsonFile } from "../storage/json-file.js";
import type { Usage } from "../core.js";
import { getEmbedding, cosineSimilarityArray } from "./embeddings.js";

export interface CacheEntry {
  /** Hash exato do pedido (ver cacheKey em core.ts). Ausente nas entradas criadas com `remember`. */
  key?: string;
  /** Hash de tudo menos a pergunta; duas perguntas só são comparadas dentro do mesmo contexto. */
  context?: string;
  prompt: string;
  embedding?: number[];
  response: string;
  usage?: Usage;
  createdAt: string;
  hits: number;
}

export interface CacheMatch {
  entry: CacheEntry;
  similarity: number;
  method: "exact" | "embedding" | "normalized";
}

export interface CacheOptions {
  embeddingThreshold?: number;
  /** Validade das respostas vindas do proxy. As de `remember` não expiram. */
  ttlHours?: number;
  maxEntries?: number;
}

function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+|[+*/%=<>^-]/gu) ?? [];
}

const FILLER = new Set(["a", "o", "as", "os", "um", "uma", "é", "the", "an", "is", "please"]);

function contentTokens(text: string): string[] {
  const tokens = tokenize(text);
  const content = tokens.filter((t) => !FILLER.has(t));
  return content.length ? content : tokens;
}

/**
 * Sem embeddings não há como saber se duas palavras diferentes querem dizer o
 * mesmo ("França" e "Itália" pontuam alto em qualquer contagem de palavras).
 * Só se aceita a mesma frase, a menos de pontuação, maiúsculas e artigos.
 */
function normalized(text: string): string {
  return contentTokens(text).join(" ");
}

/** "euros para dólares" e "dólares para euros" têm embeddings quase iguais (0,99): as palavras em comum têm de vir pela mesma ordem. */
function sameOrder(a: string, b: string): boolean {
  const [x, y] = [contentTokens(a), contentTokens(b)];
  return x.filter((t) => y.includes(t)).join(" ") === y.filter((t) => x.includes(t)).join(" ");
}

const NEGATIONS = new Set(["não", "nao", "nunca", "sem", "nem", "no", "not", "never", "without", "don", "doesn", "isn", "can"]);

/** Números, operadores e negações mudam a resposta mesmo quando o resto da frase é igual: têm de coincidir. */
function criticalTokens(text: string): string {
  return tokenize(text)
    .filter((t) => /\p{N}/u.test(t) || /^[+*/%=<>^-]$/.test(t) || NEGATIONS.has(t))
    .join(" ");
}

export class SemanticCache {
  private readonly file: JsonFile<CacheEntry[]>;
  private readonly embeddingThreshold: number;
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private embeddingRetryAt = 0;

  constructor(filePath: string, options: CacheOptions = {}) {
    this.file = new JsonFile(filePath, (raw) => (Array.isArray(raw) ? (raw as CacheEntry[]) : []));
    this.embeddingThreshold = options.embeddingThreshold ?? 0.93;
    this.ttlMs = (options.ttlHours ?? 168) * 3_600_000;
    this.maxEntries = options.maxEntries ?? 1000;
  }

  private entries(): CacheEntry[] {
    return this.fresh(this.file.read());
  }

  private fresh(entries: CacheEntry[]): CacheEntry[] {
    const oldest = Date.now() - this.ttlMs;
    return entries.filter((e) => !e.key || Date.parse(e.createdAt) >= oldest);
  }

  private async tryGetEmbedding(text: string): Promise<number[] | null> {
    if (Date.now() < this.embeddingRetryAt) return null;
    const embedding = await getEmbedding(text);
    // Serviço em baixo: não pagar o timeout em todos os pedidos, mas voltar a tentar passado um minuto.
    if (!embedding) this.embeddingRetryAt = Date.now() + 60_000;
    return embedding;
  }

  /** Resposta guardada para exatamente este pedido. */
  findExact(key: string): CacheMatch | null {
    const entry = this.entries().find((e) => e.key === key);
    if (!entry) return null;
    entry.hits += 1;
    return { entry, similarity: 1, method: "exact" };
  }

  /** Procura por semelhança. Heurístico: pode confundir perguntas muito próximas. */
  async find(prompt: string, context?: string): Promise<CacheMatch | null> {
    const critical = criticalTokens(prompt);
    const candidates = this.entries().filter(
      (e) => e.context === context && criticalTokens(e.prompt) === critical && sameOrder(e.prompt, prompt),
    );
    if (candidates.length === 0) return null;

    const embedding = await this.tryGetEmbedding(prompt);
    const text = normalized(prompt);
    let best: CacheMatch | null = null;
    for (const entry of candidates) {
      const useEmbedding = embedding !== null && entry.embedding !== undefined;
      const similarity = useEmbedding
        ? cosineSimilarityArray(embedding, entry.embedding!)
        : Number(normalized(entry.prompt) === text);
      const threshold = useEmbedding ? this.embeddingThreshold : 1;
      if (similarity >= threshold && (!best || similarity > best.similarity)) {
        best = { entry, similarity, method: useEmbedding ? "embedding" : "normalized" };
      }
    }
    if (best) best.entry.hits += 1;
    return best;
  }

  async store(
    prompt: string,
    response: string,
    extra: Pick<CacheEntry, "key" | "context" | "usage"> & { embed?: boolean } = {},
  ): Promise<void> {
    const { embed = true, ...fields } = extra;
    const entry: CacheEntry = {
      ...fields,
      prompt,
      response,
      createdAt: new Date().toISOString(),
      hits: 0,
    };
    const isSame = (e: CacheEntry) => (fields.key ? e.key === fields.key : e.key === undefined && e.prompt === prompt);
    this.file.update((all) => [...this.fresh(all).filter((e) => !isSame(e)), entry].slice(-this.maxEntries));
    if (!embed) return;

    // Só depois de gravar: um pedido igual não tem de esperar. O prazo é longo porque
    // cancelar cedo aborta o arranque do modelo, e ele nunca chegaria a ficar carregado.
    const embedding = await getEmbedding(prompt, 30_000);
    if (!embedding) return;
    this.embeddingRetryAt = 0;
    this.file.update((all) => all.map((e) => (isSame(e) && e.createdAt === entry.createdAt ? { ...e, embedding } : e)));
  }

  clear(): void {
    this.file.update(() => []);
  }

  get size(): number {
    return this.entries().length;
  }
}
