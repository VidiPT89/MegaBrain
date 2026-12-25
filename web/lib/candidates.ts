import { DEFAULT_MODELS, isAutoModel, type Tier } from "./core";
import type { OpenAICompatible } from "./models";

export const OPENAI_COMPATIBLE_BASE: Record<OpenAICompatible, string> = {
  groq: "https://api.groq.com/openai/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
  openai: "https://api.openai.com/v1",
};

export interface Candidate {
  provider: OpenAICompatible;
  model: string;
}

/**
 * Providers a tentar para um pedido. Um modelo concreto vai sempre para o seu
 * próprio provider; `auto` escolhe pelo tier (grátis primeiro, exceto premium).
 */
export function candidatesFor(model: string, tier: Tier): Candidate[] {
  if (isAutoModel(model)) {
    const order: OpenAICompatible[] = tier === "premium" ? ["openai", "gemini", "groq"] : ["groq", "gemini", "openai"];
    return order.map((provider) => ({ provider, model: DEFAULT_MODELS[provider] }));
  }
  if (/^(models\/)?gemini/.test(model)) return [{ provider: "gemini", model }];
  if (/^(gpt-|chatgpt-|o\d|ft:)/.test(model)) return [{ provider: "openai", model }];
  return [{ provider: "groq", model }];
}
