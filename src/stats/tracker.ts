import { JsonFile } from "../storage/json-file.js";

export interface StatsSnapshot {
  totalRequests: number;
  cacheHits: number;
  tierCounts: Record<string, number>;
  providerCounts: Record<string, number>;
  /** Tokens (input + output) que não foi preciso voltar a pagar graças à cache. */
  tokensSavedEstimate: number;
  /** Poupança estimada em USD, cache e roteamento, face ao modelo pedido pelo cliente. */
  costSavedUsd: number;
  /** Tokens que o próprio provider serviu a partir da cache de prefixo dele. */
  providerCacheReadTokens: number;
}

function parseStats(raw: unknown): StatsSnapshot {
  const loaded = (raw ?? {}) as Partial<StatsSnapshot>;
  return {
    totalRequests: 0,
    cacheHits: 0,
    tokensSavedEstimate: 0,
    costSavedUsd: 0,
    providerCacheReadTokens: 0,
    ...loaded,
    tierCounts: { local: 0, mid: 0, premium: 0, ...loaded.tierCounts },
    providerCounts: { ...loaded.providerCounts },
  };
}

export class StatsTracker {
  private readonly file: JsonFile<StatsSnapshot>;

  constructor(filePath: string) {
    this.file = new JsonFile(filePath, parseStats);
  }

  private update(change: (data: StatsSnapshot) => void): void {
    this.file.update((data) => {
      change(data);
      return data;
    });
  }

  recordCacheHit(tokensSaved: number, costSavedUsd = 0): void {
    this.update((d) => {
      d.totalRequests += 1;
      d.cacheHits += 1;
      d.tokensSavedEstimate += tokensSaved;
      d.costSavedUsd += costSavedUsd;
    });
  }

  recordRoute(tier: string): void {
    this.update((d) => {
      d.totalRequests += 1;
      d.tierCounts[tier] = (d.tierCounts[tier] ?? 0) + 1;
    });
  }

  recordProvider(provider: string): void {
    this.update((d) => {
      d.providerCounts[provider] = (d.providerCounts[provider] ?? 0) + 1;
    });
  }

  recordUsage(costSavedUsd: number, providerCacheReadTokens: number): void {
    if (!costSavedUsd && !providerCacheReadTokens) return;
    this.update((d) => {
      d.costSavedUsd += costSavedUsd;
      d.providerCacheReadTokens += providerCacheReadTokens;
    });
  }

  snapshot(): StatsSnapshot {
    return this.file.read();
  }
}
