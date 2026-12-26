#!/usr/bin/env node
import { homedir, platform } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import type { ReadableStream as WebStream } from "node:stream/web";
import { SemanticCache } from "./cache/semantic-cache.js";
import { DEFAULT_MODELS } from "./core.js";
import { t } from "./i18n.js";
import { doctor } from "./doctor.js";
import { installedModels, pickModel } from "./router/ollama.js";
import { localTarget, resolveProviders } from "./router/provider-router.js";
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
  console.log(
    t(
      `megabrain <command>

Commands:
  start                 Run everything: Ollama (if needed), proxy and dashboard
  ask "<question>"      Answer from the cache or the cheapest provider that fits
  init                  Create a .env here (detects Ollama)
  doctor                Check Ollama, models, keys and ports
  proxy [port]          Run only the OpenAI/Anthropic-compatible proxy (default 8787)
  dashboard [port]      Run only the savings dashboard (default 4321)
  stats [--json]        Show what you saved
  cache clear           Delete the cached answers
  --version             Show the installed version

MEGABRAIN_LANG=pt mostra tudo em português.
`,
      `megabrain <comando>

Comandos:
  start                 Liga tudo: Ollama (se preciso), proxy e dashboard
  ask "<pergunta>"      Responde pela cache ou pelo provider mais barato que serve
  init                  Cria um .env nesta pasta (deteta o Ollama)
  doctor                Verifica o Ollama, os modelos, as chaves e as portas
  proxy [porta]         Liga só o proxy compatível com OpenAI/Anthropic (8787 por omissão)
  dashboard [porta]     Liga só o dashboard de poupança (4321 por omissão)
  stats [--json]        Mostra quanto poupaste
  cache clear           Apaga as respostas em cache
  --version             Mostra a versão instalada
`,
    ),
  );
}

function openBrowser(url: string): void {
  if (platform() === "win32") spawnQuietly("cmd", ["/c", "start", "", url]);
  else spawnQuietly(platform() === "darwin" ? "open" : "xdg-open", [url]);
}

/** Um comando em falta (ollama por instalar, servidor sem browser) não pode deitar o proxy abaixo. */
function spawnQuietly(command: string, args: string[]): void {
  const child = spawn(command, args, { detached: true, stdio: "ignore" });
  child.on("error", () => console.warn(`${t("Could not run", "Não foi possível executar")} "${command}".`));
  child.unref();
}

function exitOnListenError(server: Server, port: number): void {
  server.on("error", (err: NodeJS.ErrnoException) => {
    console.error(err.code === "EADDRINUSE" ? t(`Port ${port} is already in use.`, `A porta ${port} já está a ser usada.`) : err.message);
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
  console.error(`${t("Invalid port", "Porta inválida")}: ${value}`);
  process.exit(1);
}

async function cmdInit(): Promise<void> {
  const envPath = join(process.cwd(), ".env");
  const installed = await installedModels(localTarget().baseUrl);
  const ollamaUp = installed !== null;
  const model = pickModel(installed ?? []);

  if (!existsSync(envPath)) {
    const lines = ollamaUp
      ? [
          t("# MegaBrain: local Ollama found, used by default (free, no key)", "# MegaBrain: Ollama local detetado, a usar por omissão (grátis, sem chave)"),
          "MEGABRAIN_OPENAI_BASE_URL=http://localhost:11434",
          "OPENAI_API_KEY=ollama",
          `MEGABRAIN_LOCAL_MODEL=${model ?? DEFAULT_MODELS.ollama}`,
          `MEGABRAIN_PREMIUM_MODEL=${model ?? DEFAULT_MODELS.ollama}`,
        ]
      : [
          t("# MegaBrain: Ollama not found. Install it from https://ollama.com or fill in a key below.", "# MegaBrain: Ollama não detetado. Instala-o em https://ollama.com ou preenche uma chave abaixo."),
          "# OPENAI_API_KEY=sk-...",
          "# ANTHROPIC_API_KEY=sk-ant-...",
          t("# Free tiers, no credit card:", "# Planos gratuitos, sem cartão de crédito:"),
          "# MEGABRAIN_GROQ_API_KEY=gsk_...",
          "# MEGABRAIN_GEMINI_API_KEY=AIza...",
        ];
    writeFileSync(envPath, lines.join("\n") + "\n", { mode: 0o600 });
    console.log(`${t("Created", "Criado")}: ${envPath}`);
  } else {
    console.log(`${t("Already there, not changed", "Já existe, não foi alterado")}: ${envPath}`);
  }

  console.log(ollamaUp ? t("Ollama: running", "Ollama: a correr") : t("Ollama: not found (optional, free)", "Ollama: não detetado (opcional, grátis)"));
  if (ollamaUp && !model) console.log(`${t("It has no model yet. Run", "Falta um modelo. Corre")}: ollama pull ${DEFAULT_MODELS.ollama}`);

  console.log(`\n${t("Next: `megabrain start` runs the proxy and the dashboard.", "A seguir: `megabrain start` liga o proxy e o dashboard.")}`);
}

const isLocalhost = (url: string) => /\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(url);

async function cmdStart(): Promise<void> {
  // Só se liga o Ollama quando é ele que vai responder a tudo; com chaves na nuvem é opcional.
  const { baseUrl } = localTarget();
  if (resolveProviders("premium")[0]?.provider === "ollama" && isLocalhost(baseUrl)) {
    let models = await installedModels(baseUrl);
    if (!models) {
      console.log(t("Starting Ollama...", "A ligar o Ollama..."));
      spawnQuietly("ollama", ["serve"]);
      for (let i = 0; i < 20 && !models; i++) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        models = await installedModels(baseUrl);
      }
    }
    if (!models) console.warn(t("Ollama did not start. Run `megabrain doctor` to see why.", "O Ollama não arrancou. Corre `megabrain doctor` para veres porquê."));
    else if (!models.length) console.warn(`${t("Ollama has no model yet. Run", "Falta um modelo ao Ollama. Corre")}: ollama pull ${DEFAULT_MODELS.ollama}`);
  }

  runProxy(8787);
  runDashboard(4321);

  console.log(t("\nMegaBrain is ready:", "\nO MegaBrain está pronto:"));
  console.log("  Proxy:     http://localhost:8787");
  console.log("  Dashboard: http://localhost:4321\n");

  openBrowser("http://localhost:4321");
}

/** Passa pelo mesmo proxy que as apps usam: mesma cache, mesmo roteamento, mesmas estatísticas. */
async function cmdAsk(prompt: string): Promise<void> {
  const started = performance.now();
  const server = startProxy({ port: 0, host: "127.0.0.1", quiet: true });
  try {
    await once(server, "listening");
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/chat/completions`, {
      method: "POST",
      body: JSON.stringify({ model: "auto", stream: true, messages: [{ role: "user", content: prompt }] }),
    });
    if (!res.ok || !res.body) {
      const detail = (await res.text()).slice(0, 300);
      throw new Error(
        `${t("No provider answered. Run `megabrain doctor` to see what is missing.", "Nenhum provider respondeu. Corre `megabrain doctor` para veres o que falta.")}\n${detail}`,
      );
    }
    const lines = createInterface({ input: Readable.fromWeb(res.body as WebStream) });
    for await (const line of lines) {
      if (line.startsWith("data: {")) process.stdout.write(JSON.parse(line.slice(6)).choices?.[0]?.delta?.content ?? "");
    }
    const from = res.headers.get("x-megabrain-provider") ?? "cache";
    console.log();
    // Em stderr, para `megabrain ask ... > ficheiro` guardar só a resposta.
    console.error(`\n[${from}, ${((performance.now() - started) / 1000).toFixed(2)} s]`);
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

function cmdStats(asJson: boolean): void {
  const data = stats.snapshot();
  if (asJson) return console.log(JSON.stringify(data, null, 2));
  const rate = data.totalRequests ? Math.round((data.cacheHits / data.totalRequests) * 100) : 0;
  const rows: [string, string][] = [
    [t("Estimated savings", "Poupança estimada"), `$${data.costSavedUsd.toFixed(data.costSavedUsd < 1 ? 4 : 2)}`],
    [t("Requests", "Pedidos"), String(data.totalRequests)],
    [t("From cache", "Da cache"), `${data.cacheHits} (${rate}%)`],
    [t("Tokens not paid again", "Tokens não pagos de novo"), String(data.tokensSavedEstimate)],
    ...Object.entries(data.providerCounts).map(([name, count]): [string, string] => [`  ${name}`, String(count)]),
  ];
  for (const [label, value] of rows) console.log(`${label.padEnd(26)}${value}`);
}

function cmdCacheClear(): void {
  cache.clear();
  console.log(t("Cache cleared.", "Cache limpa."));
}

async function main(): Promise<void> {
  const [, , command, ...args] = process.argv;

  switch (command) {
    case "ask":
      args[0] ? await cmdAsk(args[0]) : printUsage();
      break;
    case "stats":
      cmdStats(args.includes("--json"));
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
    case "doctor":
      if (!(await doctor())) process.exitCode = 1;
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
      console.error(`${t("Unknown command", "Comando desconhecido")}: ${command}\n`);
      printUsage();
      process.exitCode = 1;
  }
}

main().catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
