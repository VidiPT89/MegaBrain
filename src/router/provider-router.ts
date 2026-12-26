import { DEFAULT_MODELS, type Tier } from "../core.js";

export interface ProviderTarget {
  /** Nome do provider escolhido, para logging e dashboard. */
  provider: string;
  baseUrl: string;
  apiKey: string;
  /** Se definido, substitui o `model` pedido pelo cliente antes de reencaminhar. */
  model?: string;
}

type Env = Record<string, string | undefined>;

export function premiumTarget(env: Env = process.env): ProviderTarget {
  return {
    provider: (env.MEGABRAIN_OPENAI_BASE_URL ?? "").includes(":11434") ? "ollama" : "openai",
    baseUrl: env.MEGABRAIN_OPENAI_BASE_URL || "https://api.openai.com",
    apiKey: env.OPENAI_API_KEY ?? "",
    model: env.MEGABRAIN_PREMIUM_MODEL || undefined,
  };
}

function freeTargets(env: Env): ProviderTarget[] {
  const targets: ProviderTarget[] = [];
  if (env.MEGABRAIN_GROQ_API_KEY) {
    targets.push({
      provider: "groq",
      baseUrl: env.MEGABRAIN_GROQ_BASE_URL || "https://api.groq.com/openai/v1",
      apiKey: env.MEGABRAIN_GROQ_API_KEY,
      model: env.MEGABRAIN_GROQ_MODEL || DEFAULT_MODELS.groq,
    });
  }
  if (env.MEGABRAIN_GEMINI_API_KEY) {
    targets.push({
      provider: "gemini",
      baseUrl: env.MEGABRAIN_GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai",
      apiKey: env.MEGABRAIN_GEMINI_API_KEY,
      model: env.MEGABRAIN_GEMINI_MODEL || DEFAULT_MODELS.gemini,
    });
  }
  return targets;
}

export function localTarget(env: Env = process.env): ProviderTarget {
  return {
    provider: "ollama",
    baseUrl: env.MEGABRAIN_LOCAL_BASE_URL || "http://localhost:11434",
    apiKey: env.MEGABRAIN_LOCAL_API_KEY || "ollama",
    model: env.MEGABRAIN_LOCAL_MODEL || DEFAULT_MODELS.ollama,
  };
}

const host = (target: ProviderTarget) => target.baseUrl.replace(/\/+$/, "").replace("127.0.0.1", "localhost");

/**
 * Providers a tentar por ordem, do mais barato capaz de servir o tier até ao
 * premium. Se um falhar, o proxy passa ao seguinte. Só se desce abaixo do tier
 * pedido quando não há nenhuma credencial premium: é preferível um modelo mais
 * fraco a um erro de autenticação garantido.
 */
export function resolveProviders(tier: Tier, clientHasAuth = false, env: Env = process.env): ProviderTarget[] {
  const premium = premiumTarget(env);
  const premiumTargets = premium.apiKey || clientHasAuth ? [premium] : [];
  const free = freeTargets(env);
  const local = localTarget(env);

  // Com o Ollama também como premium, repetir o mesmo modelo no mesmo sítio só atrasa o erro.
  const sameAsLocal = premium.provider === "ollama" && host(premium) === host(local) && (premium.model ?? local.model) === local.model;
  if (tier === "local") return [local, ...free, ...(sameAsLocal ? [] : premiumTargets)];
  if (tier === "mid") return [...free, ...(premiumTargets.length ? premiumTargets : [local])];
  return premiumTargets.length ? premiumTargets : [...free, local];
}
