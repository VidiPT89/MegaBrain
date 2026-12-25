import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import {
  apiUrl,
  buildCachedResponse,
  cacheKey,
  costUsd,
  fetchHeadersWithin,
  injectAnthropicPromptCaching,
  isCacheableRequest,
  isChatRequest,
  isMultiTurn,
  ResponseCollector,
  route,
  routeRequest,
  savedUsd,
  type ApiFormat,
  type ChatRequest,
} from "../src/core.js";

const ask = (content: ChatRequest["messages"][number]["content"], extra = {}): ChatRequest => ({
  model: "gpt-6.2-sol",
  messages: [{ role: "user", content }],
  ...extra,
});

it("web/lib/core.ts is an exact copy of src/core.ts (run `npm run sync:core`)", () => {
  expect(readFileSync("web/lib/core.ts", "utf-8")).toBe(readFileSync("src/core.ts", "utf-8"));
});

describe("route", () => {
  it.each([
    ["traduz: bom dia", "local"],
    ["translate: good morning", "local"],
    ["What is the capital of Portugal?", "local"],
    ["explica a arquitetura de microserviços com trade-offs de latência", "premium"],
    ["Compare these two approaches and analyze the risks", "premium"],
    ["corrige este código:\n```js\nfunction f() {}\n```", "premium"],
    ["palavra ".repeat(80), "mid"],
  ])("%s -> %s", (prompt, tier) => expect(route(prompt).tier).toBe(tier));

  it("never sends tools, images or structured output to a small model", () => {
    expect(routeRequest(ask("olá", { tools: [{ type: "function" }] })).tier).toBe("premium");
    expect(routeRequest(ask([{ type: "image_url" }, { type: "text", text: "olá" }])).tier).toBe("premium");
    expect(routeRequest(ask("olá", { response_format: { type: "json_object" } })).tier).toBe("premium");
  });

  it("does not downgrade a long conversation because its last message is short", () => {
    const messages = [
      { role: "user", content: "texto ".repeat(4000) },
      { role: "assistant", content: "ok" },
      { role: "user", content: "sim" },
    ];
    expect(routeRequest({ model: "m", messages }).tier).toBe("premium");
    expect(routeRequest({ model: "m", messages: [{ role: "user", content: "olá" }, ...messages.slice(1)] }).tier).toBe("mid");
  });
});

describe("apiUrl", () => {
  it.each([
    ["https://api.openai.com", "https://api.openai.com/v1/chat/completions"],
    ["https://api.openai.com/v1/", "https://api.openai.com/v1/chat/completions"],
    ["http://localhost:11434", "http://localhost:11434/v1/chat/completions"],
    ["https://api.groq.com/openai/v1", "https://api.groq.com/openai/v1/chat/completions"],
    [
      "https://generativelanguage.googleapis.com/v1beta/openai",
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    ],
  ])("%s", (base, expected) => expect(apiUrl(base, "/chat/completions")).toBe(expected));
});

describe("cacheKey", () => {
  const key = (body: ChatRequest) => cacheKey("openai", body);

  it("ignores key order and streaming", () => {
    expect(key({ messages: [{ content: "a", role: "user" }], model: "m", stream: true })).toBe(
      key({ model: "m", messages: [{ role: "user", content: "a" }] }),
    );
  });

  it.each<[string, ChatRequest]>([
    ["question", ask("Quanto é 9 * 7?")],
    ["model", ask("Quanto é 2 + 2?", { model: "outro" })],
    ["temperature", ask("Quanto é 2 + 2?", { temperature: 1 })],
    ["system prompt", { model: "gpt-6.2-sol", messages: [{ role: "system", content: "x" }, { role: "user", content: "Quanto é 2 + 2?" }] }],
  ])("changes with the %s", (_, other) => expect(key(other)).not.toBe(key(ask("Quanto é 2 + 2?"))));

  it("refuses requests whose answer is more than one text", () => {
    expect(isCacheableRequest(ask("a"))).toBe(true);
    expect(isCacheableRequest(ask("a", { tools: [{}] }))).toBe(false);
    expect(isCacheableRequest(ask("a", { n: 2 }))).toBe(false);
  });
});

describe("ResponseCollector", () => {
  const fromPayload = (format: ApiFormat, payload: unknown) => {
    const c = new ResponseCollector(format);
    c.payload(payload);
    return c.result();
  };

  it.each(["openai", "anthropic"] as const)("round-trips its own cached %s responses", (format) => {
    expect(fromPayload(format, JSON.parse(buildCachedResponse(format, "m", "olá\n\nmundo", false)))).toMatchObject({
      text: "olá\n\nmundo",
      reusable: true,
    });
    const c = new ResponseCollector(format);
    for (const char of buildCachedResponse(format, "m", "olá\n\nmundo", true)) c.push(char); // pior caso de fragmentação
    expect(c.result()).toMatchObject({ text: "olá\n\nmundo", reusable: true });
  });

  it("does not reuse truncated, tool or empty answers", () => {
    const openai = (message: object, finish_reason: string) => fromPayload("openai", { choices: [{ message, finish_reason }] });
    expect(openai({ content: "a" }, "length").reusable).toBe(false);
    expect(openai({ content: "a", tool_calls: [{}] }, "stop").reusable).toBe(false);
    expect(openai({ content: null }, "stop").reusable).toBe(false);
    expect(fromPayload("anthropic", { content: [{ type: "text", text: "a" }], stop_reason: "max_tokens" }).reusable).toBe(false);
    expect(
      fromPayload("anthropic", { content: [{ type: "text", text: "a" }, { type: "tool_use" }], stop_reason: "end_turn" }).reusable,
    ).toBe(false);
  });

  it("does not reuse a stream that was cut before finishing", () => {
    const c = new ResponseCollector("openai");
    c.push('data: {"choices":[{"delta":{"content":"metade"}}]}\r\n\r\n');
    expect(c.result()).toMatchObject({ text: "metade", reusable: false });
  });

  it("adds up Anthropic usage across stream events", () => {
    const c = new ResponseCollector("anthropic");
    c.push('data: {"type":"message_start","message":{"usage":{"input_tokens":10,"cache_read_input_tokens":90,"output_tokens":1}}}\n\n');
    c.push('data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":25}}\n\n');
    expect(c.result().usage).toEqual({ input: 100, output: 25, cacheRead: 90 });
  });
});

describe("injectAnthropicPromptCaching", () => {
  const mark = { cache_control: { type: "ephemeral" } };

  it("marks the system prompt and the end of the previous turn", () => {
    const result = injectAnthropicPromptCaching({
      model: "m",
      system: "sistema",
      messages: [
        { role: "user", content: "1" },
        { role: "assistant", content: "2" },
        { role: "user", content: "3" },
      ],
    });
    expect(result.system).toEqual([{ type: "text", text: "sistema", ...mark }]);
    expect(result.messages[1].content).toEqual([{ type: "text", text: "2", ...mark }]);
    expect(result.messages[2].content).toBe("3");
  });

  it("never marks thinking or empty text blocks, which the API rejects", () => {
    const thinking = { type: "thinking", thinking: "…", signature: "s" };
    const messages = [
      { role: "assistant", content: [{ type: "text", text: "ok" }, thinking, { type: "text", text: "" }] },
      { role: "user", content: "x" },
    ];
    const result = injectAnthropicPromptCaching({ model: "m", messages });
    expect(result.messages[0].content).toEqual([{ type: "text", text: "ok", ...mark }, thinking, { type: "text", text: "" }]);
    const onlyThinking = { model: "m", messages: [{ role: "assistant", content: [thinking] }, { role: "user", content: "x" }] };
    expect(injectAnthropicPromptCaching(onlyThinking)).toEqual(onlyThinking);
  });

  it("leaves the request alone when the client manages its own breakpoints", () => {
    const body: ChatRequest = {
      model: "m",
      system: [{ type: "text", text: "a" }],
      messages: [{ role: "user", content: [{ type: "tool_result", content: [{ type: "text", text: "a", ...mark }] }] }],
    };
    expect(injectAnthropicPromptCaching(body)).toBe(body);
  });
});

describe("prices", () => {
  const usage = { input: 1_000_000, output: 1_000_000, cacheRead: 0 };

  it("knows dated ids but never guesses a similar model", () => {
    expect(costUsd("claude-haiku-4-5-20251001", usage)).toBe(6);
    expect(costUsd("gpt-4o-mini", usage)).toBeCloseTo(0.75);
    expect(costUsd("gpt-4o-audio", usage)).toBeNull();
  });

  it("prices cached input at the cached rate", () => {
    expect(costUsd("claude-opus-5-6", { input: 100_000, output: 0, cacheRead: 100_000 })).toBeCloseTo(0.02);
    expect(costUsd("claude-haiku-5-5", { input: 200_000, output: 0, cacheRead: 0 })).toBeCloseTo(0.1);
  });

  it("measures savings against the requested model and never goes negative", () => {
    expect(savedUsd("gpt-6.2-sol", null, usage)).toBe(12);
    expect(savedUsd("gpt-6.2-sol", "openai/gpt-oss-20b", usage)).toBeCloseTo(11.47);
    expect(savedUsd("gpt-6-luna", "gpt-6.3-astra", usage)).toBe(0);
    expect(savedUsd("desconhecido", null, usage)).toBe(0);
  });
});

it("fetchHeadersWithin gives up on a silent server but not on a slow body", async () => {
  const server = createServer((req, res) => {
    if (req.url === "/mudo") return;
    res.write("a");
    setTimeout(() => res.end("b"), 150);
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const { signal } = new AbortController();
  await expect(fetchHeadersWithin(`${base}/mudo`, {}, signal, 50)).rejects.toThrow("no response");
  expect(await (await fetchHeadersWithin(base, {}, signal, 100)).text()).toBe("ab");
  server.closeAllConnections();
  server.close();
});

it("isMultiTurn ignores system messages", () => {
  expect(isMultiTurn([{ role: "system" }, { role: "user" }])).toBe(false);
  expect(isMultiTurn([{ role: "user" }, { role: "assistant" }, { role: "user" }])).toBe(true);
});

it("isChatRequest rejects malformed bodies", () => {
  for (const bad of [null, [], {}, { model: "m" }, { model: "m", messages: [] }, { model: "m", messages: [null] }]) {
    expect(isChatRequest(bad)).toBe(false);
  }
});
