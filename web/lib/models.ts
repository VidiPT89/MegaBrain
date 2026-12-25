// Importado também por componentes de browser: não depender daqui de core.ts (usa node:crypto).
export const PROVIDERS = ["gemini", "groq", "anthropic", "openai"] as const;
export type Provider = (typeof PROVIDERS)[number];
export type OpenAICompatible = Exclude<Provider, "anthropic">;

export function isProvider(value: unknown): value is Provider {
  return PROVIDERS.includes(value as Provider);
}

export const PROVIDER_INFO: Record<
  Provider,
  { label: string; placeholder: string; freeKeyUrl?: string; models: { id: string; label: string }[] }
> = {
  gemini: {
    label: "Gemini",
    placeholder: "AIza...",
    freeKeyUrl: "https://aistudio.google.com/apikey",
    models: [
      { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (free tier)" },
      { id: "gemini-helium", label: "Gemini Helium (free tier)" },
      { id: "gemini-4-neon", label: "Gemini 4 Neon" },
      { id: "gemini-4-carbon", label: "Gemini 4 Carbon" },
    ],
  },
  groq: {
    label: "Groq",
    placeholder: "gsk_...",
    freeKeyUrl: "https://console.groq.com/keys",
    models: [
      { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B (fastest)" },
      { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B" },
    ],
  },
  anthropic: {
    label: "Anthropic",
    placeholder: "sk-ant-...",
    models: [
      { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6" },
      { id: "claude-opus-5-6", label: "Claude Opus 5.6" },
      { id: "claude-haiku-5-5", label: "Claude Haiku 5.5" },
    ],
  },
  openai: {
    label: "OpenAI",
    placeholder: "sk-...",
    models: [
      { id: "gpt-6.2-sol", label: "GPT-6.2 Sol" },
      { id: "gpt-6.1-terra", label: "GPT-6.1 Terra" },
      { id: "gpt-6-luna", label: "GPT-6 Luna" },
      { id: "gpt-6.3-astra", label: "GPT-6.3 Astra" },
    ],
  },
};
