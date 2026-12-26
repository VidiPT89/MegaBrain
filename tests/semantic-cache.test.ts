import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StatsTracker } from "../src/stats/tracker.js";
import { SemanticCache } from "../src/cache/semantic-cache.js";

const similar = (prompt: string, response: string) => ({ key: prompt, context: "c", prompt, response });

describe("SemanticCache", () => {
  let dir: string;
  let path: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "megabrain-test-"));
    path = join(dir, "cache.json");
    // Força o fallback por palavras: determinístico, haja ou não um Ollama a correr.
    vi.stubEnv("MEGABRAIN_EMBEDDING_URL", "http://localhost:1");
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("hits on a slightly reworded prompt and misses on an unrelated one", async () => {
    const cache = new SemanticCache(path);
    expect(await cache.find("qual a capital de Portugal", "c")).toBeNull();
    await cache.store(similar("qual a capital de Portugal", "Lisboa"));
    const match = await cache.find("qual é a capital de Portugal", "c");
    expect(match?.entry.response).toBe("Lisboa");
    expect(match?.method).toBe("normalized");
    expect(await cache.find("como faço um bolo de chocolate", "c")).toBeNull();
  });

  it.each([
    ["Quanto é 2 + 2?", "Quanto é 9 * 7?"],
    ["Quanto é 2 + 2?", "Quanto é 2 * 2?"],
    ["converte euros para dolares agora", "converte dolares para euros agora"],
    ["capital da França?", "capital da Itália?"],
    ["posso tomar este medicamento com álcool hoje à noite", "não posso tomar este medicamento com álcool hoje à noite"],
  ])("does not confuse %j with %j", async (a, b) => {
    const cache = new SemanticCache(path);
    await cache.store(similar(a, "A"));
    expect(await cache.find(b, "c")).toBeNull();
  });

  it("expires old answers and ignores entries from older versions", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    writeFileSync(path, JSON.stringify([{ prompt: "antiga", response: "x", createdAt: new Date().toISOString() }]));
    const cache = new SemanticCache(path, { ttlHours: 1 });
    expect(cache.size).toBe(0);
    await cache.store({ key: "k", response: "R" });
    expect(cache.findExact("k")?.entry.response).toBe("R");
    vi.advanceTimersByTime(2 * 3_600_000);
    expect(cache.findExact("k")).toBeNull();
  });

  it("keeps the newest entries within the limit and replaces repeated ones", async () => {
    const cache = new SemanticCache(path, { maxEntries: 2 });
    for (const key of ["a", "b", "b", "c"]) await cache.store({ key, response: key });
    expect(cache.size).toBe(2);
    expect(cache.findExact("a")).toBeNull();
    expect(cache.findExact("c")?.entry.response).toBe("c");
  });

  it("sees entries written by another process", async () => {
    const proxy = new SemanticCache(path);
    expect(proxy.size).toBe(0);
    await new SemanticCache(path).store({ key: "olá", response: "mundo" });
    expect(proxy.size).toBe(1);
    new SemanticCache(path).clear();
    expect(proxy.size).toBe(0);
  });

  it("sets a corrupted file aside instead of crashing", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    writeFileSync(path, '{"x');
    expect(new SemanticCache(path).size).toBe(0);
    expect(readdirSync(dir)[0]).toMatch(/^cache\.json\.corrupt-/);
  });
});

it("does not lose updates made by two processes at once", async () => {
  const dir = mkdtempSync(join(tmpdir(), "megabrain-race-"));
  const module = join(process.cwd(), "src/stats/tracker.ts");
  const script = `import { StatsTracker } from ${JSON.stringify(module)}; const t = new StatsTracker(${JSON.stringify(join(dir, "s.json"))}); for (let i = 0; i < 150; i++) t.recordRoute("local");`;
  const run = () => promisify(execFile)(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script]);
  await Promise.all([run(), run(), run()]);
  expect(new StatsTracker(join(dir, "s.json")).snapshot().totalRequests).toBe(450);
  expect(readdirSync(dir)).toEqual(["s.json"]);
  rmSync(dir, { recursive: true, force: true });
}, 20_000);

it("serves an exact repeat while the embedding is still being computed", async () => {
  const dir = mkdtempSync(join(tmpdir(), "megabrain-slow-"));
  let release!: (res: Response) => void;
  vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => (release = resolve)));
  try {
    const cache = new SemanticCache(join(dir, "c.json"));
    const stored = cache.store({ ...similar("olá", "R"), key: "k" });
    expect(cache.findExact("k")?.entry.response).toBe("R");
    release(Response.json({ embedding: [1, 0] }));
    await stored;
    expect(cache.findExact("k")?.entry.embedding).toEqual([1, 0]);
  } finally {
    vi.unstubAllGlobals();
    rmSync(dir, { recursive: true, force: true });
  }
});

it("never matches swapped words, even when the embeddings are identical", async () => {
  const dir = mkdtempSync(join(tmpdir(), "megabrain-swap-"));
  vi.stubGlobal("fetch", async () => Response.json({ embedding: [1, 0] }));
  try {
    const cache = new SemanticCache(join(dir, "c.json"));
    await cache.store(similar("converte euros para dólares", "R"));
    expect(await cache.find("converte dólares para euros", "c")).toBeNull();
    expect((await cache.find("converter euros para dólares", "c"))?.method).toBe("embedding");
  } finally {
    vi.unstubAllGlobals();
    rmSync(dir, { recursive: true, force: true });
  }
});
