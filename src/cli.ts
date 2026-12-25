#!/usr/bin/env node
import { homedir, platform } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { SemanticCache } from "./cache/semantic-cache.js";
import { DEFAULT_MODELS, estimateTokens, route } from "./core.js";
import { StatsTracker } from "./stats/tracker.js";
import { startProxy } from "./proxy/server.js";
import { loadEnvFile } from "./proxy/env.js";
import { startDashboard } from "./dashboard/server.js";

const HOME = join(homedir(), ".megabrain");
loadEnvFile(); // .env da pasta atual tem prioridade
loadEnvFile(join(HOME, ".env")); // configuração global, para o CLI instalado com -g
const cache = new SemanticCache(join(HOME, "cache.json"));
const stats = new StatsTracker(join(HOME, "stats.json"));

function printUsage(): void {
  console.log(`megabrain <comando>

Comandos:
  ask "<prompt>"        Verifica cache/tier para um prompt (não chama nenhum LLM)
  remember "<prompt>" "<resposta>"   Guarda uma resposta no cache semântico
  stats                 Mostra estatísticas de poupança
  cache clear           Limpa o cache semântico
  proxy [porta]         Inicia o proxy compatível com OpenAI/Anthropic (default porta 8787)
  dashboard [porta]     Abre o dashboard visual de poupança (default porta 4321)
  init                  Configura o .env (deteta Ollama) e mostra a primeira poupança
  start                 Liga tudo de uma vez: Ollama (se preciso), proxy e dashboard
  --version             Mostra a versão instalada
`);
}

async function isOllamaRunning(): Promise<boolean> {
  try {
    const res = await fetch("http://localhost:11434/api/version", { signal: AbortSignal.timeout(1000) });
    return res.ok;
  } catch {
    return false;
  }
}

function openBrowser(url: string): void {
  if (platform() === "win32") spawnQuietly("cmd", ["/c", "start", "", url]);
  else spawnQuietly(platform() === "darwin" ? "open" : "xdg-open", [url]);
}

/** Um comando em falta (ollama por instalar, servidor sem browser) não pode deitar o proxy abaixo. */
function spawnQuietly(command: string, args: string[]): void {
  const child = spawn(command, args, { detached: true, stdio: "ignore" });
  child.on("error", () => console.warn(`Não foi possível executar "${command}".`));
  child.unref();
}

function exitOnListenError(server: Server, port: number): void {
  server.on("error", (err: NodeJS.ErrnoException) => {
    console.error(err.code === "EADDRINUSE" ? `A porta ${port} já está a ser usada.` : err.message);
    process.exit(1);
  });
}

function runProxy(port: number): void {
  exitOnListenError(startProxy({ port }), port);
}

function runDashboard(port: number): void {
  exitOnListenError(startDashboard(port), port);
}

function parsePort(value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const port = Number(value);
  if (Number.isInteger(port) && port > 0 && port < 65536) return port;
  console.error(`Porta inválida: ${value}`);
  process.exit(1);
}

/** Primeiro modelo de conversa instalado no Ollama, para o .env apontar para algo que existe. */
async function installedOllamaModel(): Promise<string | null> {
  try {
    const res = await fetch("http://localhost:11434/api/tags", { signal: AbortSignal.timeout(1000) });
    const { models = [] } = (await res.json()) as { models?: { name: string }[] };
    const names = models.map((m) => m.name).filter((n) => !n.includes("embed"));
    return names.find((n) => n === DEFAULT_MODELS.ollama) ?? names[0] ?? null;
  } catch {
    return null;
  }
}

async function cmdInit(): Promise<void> {
  const envPath = join(process.cwd(), ".env");
  const ollamaUp = await isOllamaRunning();

  const model = ollamaUp ? await installedOllamaModel() : null;

  if (!existsSync(envPath)) {
    const lines = ollamaUp
      ? [
          "# MegaBrain: Ollama local detetado, a usar por omissão (grátis, sem chave)",
          "MEGABRAIN_OPENAI_BASE_URL=http://localhost:11434",
          "OPENAI_API_KEY=ollama",
          `MEGABRAIN_LOCAL_MODEL=${model ?? DEFAULT_MODELS.ollama}`,
          `MEGABRAIN_PREMIUM_MODEL=${model ?? DEFAULT_MODELS.ollama}`,
        ]
      : [
          "# MegaBrain: Ollama não detetado. Instala com `brew install ollama` ou preenche uma chave paga abaixo.",
          "# OPENAI_API_KEY=sk-...",
          "# ANTHROPIC_API_KEY=sk-ant-...",
          "# Tiers mid mais baratos (opcional): MEGABRAIN_GROQ_API_KEY / MEGABRAIN_GEMINI_API_KEY",
        ];
    writeFileSync(envPath, lines.join("\n") + "\n", { mode: 0o600 });
    console.log(`.env criado em ${envPath}`);
  } else {
    console.log(`.env já existe em ${envPath}, não foi alterado.`);
  }

  console.log(ollamaUp ? "Ollama local: a correr ✅" : "Ollama local: não detetado (opcional, mas grátis)");
  if (ollamaUp && !model) console.log(`Falta um modelo: corre \`ollama pull ${DEFAULT_MODELS.ollama}\`.`);

  const sample = "resume isto: o MegaBrain acabou de ser configurado";
  const decision = route(sample);
  console.log(`\nTeste com um pedido de exemplo: "${sample}"`);
  console.log(`  tier recomendado: ${decision.tier} (${decision.reason})`);
  console.log(`  tokens estimados: ~${decision.estimatedTokens}`);
  console.log(`\nPróximo passo: \`megabrain start\` liga o proxy + dashboard e mostra a poupança ao vivo.`);
}

async function cmdStart(): Promise<void> {
  const usingLocalOllama = (process.env.MEGABRAIN_OPENAI_BASE_URL ?? "").includes("localhost:11434");

  if (usingLocalOllama && !(await isOllamaRunning())) {
    console.log("A ligar o Ollama local...");
    spawnQuietly("ollama", ["serve"]);
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }

  runProxy(8787);
  runDashboard(4321);

  console.log("\nMegaBrain está pronto:");
  console.log("  Proxy:     http://localhost:8787");
  console.log("  Dashboard: http://localhost:4321\n");

  openBrowser("http://localhost:4321");
}

async function cmdAsk(prompt: string): Promise<void> {
  const cached = await cache.find(prompt);
  if (cached) {
    stats.recordCacheHit(estimateTokens(prompt) + estimateTokens(cached.entry.response));
    console.log(`[cache hit via ${cached.method}] similaridade=${cached.similarity.toFixed(2)}`);
    console.log(cached.entry.response);
    return;
  }

  const decision = route(prompt);
  stats.recordRoute(decision.tier);
  console.log(`[cache miss] tier recomendado: ${decision.tier} (${decision.reason})`);
  console.log(`tokens estimados: ~${decision.estimatedTokens}`);
}

async function cmdRemember(prompt: string, response: string): Promise<void> {
  await cache.store(prompt, response);
  console.log(`Guardado no cache. Total de entradas: ${cache.size}`);
}

function cmdStats(): void {
  console.log(JSON.stringify(stats.snapshot(), null, 2));
}

function cmdCacheClear(): void {
  cache.clear();
  console.log("Cache limpo.");
}

async function main(): Promise<void> {
  const [, , command, ...args] = process.argv;

  switch (command) {
    case "ask":
      args[0] ? await cmdAsk(args[0]) : printUsage();
      break;
    case "remember":
      args[0] && args[1] ? await cmdRemember(args[0], args[1]) : printUsage();
      break;
    case "stats":
      cmdStats();
      break;
    case "cache":
      args[0] === "clear" ? cmdCacheClear() : printUsage();
      break;
    case "proxy":
      runProxy(parsePort(args[0], 8787));
      break;
    case "dashboard":
      runDashboard(parsePort(args[0], 4321));
      break;
    case "init":
      await cmdInit();
      break;
    case "start":
      await cmdStart();
      break;
    case "--version":
    case "-v":
      console.log(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf-8")).version);
      break;
    case undefined:
    case "help":
    case "--help":
    case "-h":
      printUsage();
      break;
    default:
      console.error(`Comando desconhecido: ${command}\n`);
      printUsage();
      process.exitCode = 1;
  }
}

main().catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
