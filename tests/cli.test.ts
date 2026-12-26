import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

let home: string;
let provider: Server;
let calls = 0;

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), "megabrain-cli-"));
  calls = 0;
  provider = createServer((_, res) => {
    calls++;
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    for (const content of ["Lis", "boa"]) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`);
    res.end('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
  }).listen(0, "127.0.0.1");
  await once(provider, "listening");
});

afterEach(() => {
  provider.close();
  rmSync(home, { recursive: true, force: true });
});

function megabrain(args: string[], env: Record<string, string> = {}) {
  const url = `http://127.0.0.1:${(provider.address() as AddressInfo).port}`;
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    execFile(
      process.execPath,
      ["--import", import.meta.resolve("tsx"), join(process.cwd(), "src/cli.ts"), ...args],
      { cwd: home, env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, MEGABRAIN_LOCAL_BASE_URL: url, ...env } },
      (err, stdout, stderr) => resolve({ code: err ? Number(err.code) : 0, stdout, stderr }),
    );
  });
}

it("ask answers, then repeats the answer from the cache", async () => {
  const first = await megabrain(["ask", "capital de Portugal?"]);
  expect(first).toMatchObject({ code: 0, stdout: "Lisboa\n" });
  expect(first.stderr).toContain("[ollama,");
  const second = await megabrain(["ask", "capital de Portugal?"]);
  expect(second.stdout).toBe("Lisboa\n");
  expect(second.stderr).toContain("[cache,");
  expect(calls).toBe(1);
  expect(JSON.parse((await megabrain(["stats", "--json"])).stdout)).toMatchObject({ totalRequests: 2, cacheHits: 1 });
  expect((await megabrain(["stats"], { MEGABRAIN_LANG: "pt" })).stdout).toContain("1 (50%)");
});

it("ask explains what to do when no provider answers", async () => {
  const result = await megabrain(["ask", "olá"], { MEGABRAIN_LOCAL_BASE_URL: "http://127.0.0.1:1" });
  expect(result.code).toBe(1);
  expect(result.stderr).toContain("megabrain doctor");
});

it("doctor says what is missing and fails when nothing can answer", async () => {
  const off = await megabrain(["doctor"], { MEGABRAIN_LOCAL_BASE_URL: "http://127.0.0.1:1" });
  expect(off.code).toBe(1);
  expect(off.stdout).toContain("- Ollama        not running");
  expect(off.stdout).toContain("- Groq          no key");

  provider.removeAllListeners("request").on("request", (req, res) => {
    if (req.url === "/api/tags") return res.end('{"models":[{"name":"gemma4:12b","size":2},{"name":"nomic-embed-text:latest","size":1}]}');
    res.writeHead(req.headers.authorization === "Bearer good" ? 200 : 401).end("{}");
  });
  const url = `http://127.0.0.1:${(provider.address() as AddressInfo).port}`;
  const on = await megabrain(["doctor"], {
    MEGABRAIN_GROQ_API_KEY: "good",
    MEGABRAIN_GROQ_BASE_URL: url,
    OPENAI_API_KEY: "bad-secret",
    MEGABRAIN_OPENAI_BASE_URL: url,
  });
  expect(on.code).toBe(0);
  expect(on.stdout).toContain("✓ Ollama        running, using gemma4:12b");
  expect(on.stdout).toContain("✓ Groq          key works");
  expect(on.stdout).toContain("✗ OpenAI        the key was rejected");
  expect(on.stdout).not.toContain("bad-secret");

  const claude = await megabrain(["doctor"], {
    MEGABRAIN_LOCAL_BASE_URL: "http://127.0.0.1:1",
    ANTHROPIC_API_KEY: "a",
    MEGABRAIN_ANTHROPIC_BASE_URL: url,
  });
  expect(claude.stdout).toContain("✗ Anthropic");
  provider.removeAllListeners("request").on("request", (_, res) => res.end("{}"));
  const works = await megabrain(["doctor"], {
    MEGABRAIN_LOCAL_BASE_URL: "http://127.0.0.1:1",
    ANTHROPIC_API_KEY: "a",
    MEGABRAIN_ANTHROPIC_BASE_URL: url,
  });
  expect(works.stdout).toContain("Only apps that use the Anthropic format");
});
