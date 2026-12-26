import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { apiUrl, DEFAULT_MODELS } from "./core.js";
import { t } from "./i18n.js";
import { installedModels, pickModel } from "./router/ollama.js";
import { localTarget, premiumTarget, resolveProviders } from "./router/provider-router.js";

type State = "ok" | "off" | "bad";
interface Check {
  state: State;
  name: string;
  detail: string;
}

/** Lista os modelos do provider: confirma a chave sem gastar tokens. */
async function checkKey(name: string, url: string, headers: Record<string, string>): Promise<Check> {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
    await res.body?.cancel();
    if (res.ok) return { state: "ok", name, detail: t("key works", "a chave funciona") };
    // O Gemini responde 400 a uma chave inválida.
    if ([400, 401, 403].includes(res.status)) return { state: "bad", name, detail: t("the key was rejected", "a chave foi recusada") };
    return { state: "bad", name, detail: `HTTP ${res.status}` };
  } catch {
    return { state: "bad", name, detail: t("could not be reached", "não foi possível contactar") };
  }
}

async function checkOllama(): Promise<Check> {
  const { baseUrl, model } = localTarget();
  const installed = await installedModels(baseUrl);
  const name = "Ollama";
  if (!installed) return { state: "off", name, detail: t("not running. Start it with: ollama serve", "desligado. Liga-o com: ollama serve") };
  const used = pickModel(installed, model);
  if (!used) return { state: "bad", name, detail: `${t("no model installed. Run", "sem modelos. Corre")}: ollama pull ${DEFAULT_MODELS.ollama}` };
  const missing = process.env.MEGABRAIN_LOCAL_MODEL && used.replace(/:latest$/, "") !== model?.replace(/:latest$/, "");
  if (missing) return { state: "ok", name, detail: t(`${model} is not installed, using ${used}`, `${model} não está instalado, a usar ${used}`) };
  return { state: "ok", name, detail: t(`running, using ${used}`, `a correr, a usar ${used}`) };
}

function checkKeys(): Promise<Check>[] {
  const none = (name: string): Promise<Check> => Promise.resolve({ state: "off", name, detail: t("no key", "sem chave") });
  const cloud = resolveProviders("mid").filter((p) => p.provider === "groq" || p.provider === "gemini");
  const premium = premiumTarget();
  const checks = ["groq", "gemini"].map((id) => {
    const target = cloud.find((p) => p.provider === id);
    const name = id === "groq" ? "Groq" : "Gemini";
    return target ? checkKey(name, apiUrl(target.baseUrl, "/models"), { Authorization: `Bearer ${target.apiKey}` }) : none(name);
  });
  if (premium.provider === "openai") {
    checks.push(premium.apiKey ? checkKey("OpenAI", apiUrl(premium.baseUrl, "/models"), { Authorization: `Bearer ${premium.apiKey}` }) : none("OpenAI"));
  }
  const anthropic = process.env.ANTHROPIC_API_KEY;
  const anthropicUrl = process.env.MEGABRAIN_ANTHROPIC_BASE_URL || "https://api.anthropic.com";
  checks.push(anthropic ? checkKey("Anthropic", apiUrl(anthropicUrl, "/models"), { "x-api-key": anthropic, "anthropic-version": "2023-06-01" }) : none("Anthropic"));
  return checks;
}

async function checkPort(name: string, port: number): Promise<Check> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(2000) });
    if (/megabrain/i.test(await res.text())) return { state: "ok", name, detail: t(`running on port ${port}`, `a correr na porta ${port}`) };
  } catch (err) {
    if ((err as { cause?: { code?: string } }).cause?.code === "ECONNREFUSED") {
      return { state: "off", name, detail: t(`not running, port ${port} is free`, `desligado, a porta ${port} está livre`) };
    }
  }
  return { state: "bad", name, detail: t(`port ${port} is used by another program`, `a porta ${port} está ocupada por outro programa`) };
}

/** Mostra o que está bem e o que falta. Devolve false se nenhum provider puder responder. */
export async function doctor(): Promise<boolean> {
  const env = [join(process.cwd(), ".env"), join(homedir(), ".megabrain", ".env")].filter((path) => existsSync(path));
  const config: Check = env.length
    ? { state: "ok", name: t("Settings", "Configuração"), detail: env.join(", ") }
    : { state: "off", name: t("Settings", "Configuração"), detail: t("no .env file. Create one with: megabrain init", "sem ficheiro .env. Cria um com: megabrain init") };

  const [providers, ports] = await Promise.all([
    Promise.all([checkOllama(), ...checkKeys()]),
    Promise.all([checkPort("Proxy", 8787), checkPort("Dashboard", 4321)]),
  ]);

  const mark = { ok: "✓", off: "-", bad: "✗" };
  for (const { state, name, detail } of [config, ...providers, ...ports]) console.log(`${mark[state]} ${name.padEnd(14)}${detail}`);

  const working = providers.filter((p) => p.state === "ok").map((p) => p.name);
  const onlyAnthropic = working.length === 1 && working[0] === "Anthropic";
  if (onlyAnthropic) {
    console.log(
      t(
        "\nOnly apps that use the Anthropic format, such as Claude Code, can get answers. For `ask` and the rest, start Ollama or add another key.",
        "\nSó as apps que usam o formato da Anthropic, como o Claude Code, têm resposta. Para o `ask` e o resto, liga o Ollama ou põe outra chave.",
      ),
    );
  } else if (working.length) {
    console.log(t("\nMegaBrain can answer.", "\nO MegaBrain consegue responder."));
  } else {
    console.log(t("\nNo provider can answer yet. Start Ollama, or add a key to .env.", "\nAinda nenhum provider pode responder. Liga o Ollama ou põe uma chave no .env."));
  }
  return working.length > 0;
}
