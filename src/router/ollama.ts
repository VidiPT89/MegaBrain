import { DEFAULT_MODELS } from "../core.js";

interface OllamaModel {
  name: string;
  size?: number;
  remote_host?: string;
  details?: { family?: string };
}

/**
 * Modelos de conversa instalados, do mais leve para o mais pesado; null se o
 * Ollama não responder. Ficam de fora os de embeddings e os que correm na
 * nuvem: escolher um desses sozinho mandaria o prompt para fora do computador.
 */
export async function installedModels(baseUrl: string): Promise<string[] | null> {
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/api/tags`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return null;
    const { models } = (await res.json()) as { models?: OllamaModel[] };
    return (models ?? [])
      .filter((m) => !/embed/i.test(m.name) && !/bert/i.test(m.details?.family ?? "") && !m.remote_host && !/[:-]cloud$/.test(m.name))
      .sort((a, b) => (a.size ?? 0) - (b.size ?? 0))
      .map((m) => m.name);
  } catch {
    return null;
  }
}

/** O modelo a usar: o pedido, se existir; senão o de omissão; senão o mais leve instalado. */
export function pickModel(installed: string[], wanted: string = DEFAULT_MODELS.ollama): string | undefined {
  const has = (name: string) => installed.find((m) => m === name || m === `${name}:latest`);
  return has(wanted) ?? has(DEFAULT_MODELS.ollama) ?? installed[0];
}
