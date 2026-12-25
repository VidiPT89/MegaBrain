"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PROVIDER_INFO, type Provider } from "@/lib/models";

/** "auto" deixa o MegaBrain escolher; precisa de pelo menos um provider compatível com OpenAI. */
type Choice = Provider | "auto";

const modelsOf = (choice: Choice) =>
  choice === "auto" ? [{ id: "auto", label: "Cheapest capable model" }] : PROVIDER_INFO[choice].models;

export default function TryItConsole({ onDone }: { onDone: () => void }) {
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [provider, setProvider] = useState<Choice>("auto");
  const [model, setModel] = useState<string>("");
  const [prompt, setPrompt] = useState("");
  const [response, setResponse] = useState<string | null>(null);
  const [meta, setMeta] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/settings/key")
      .then((r) => (r.ok ? r.json() : { keys: [] }))
      .then((data: { keys: { provider: Provider }[] }) => {
        const providers = data.keys.map((k) => k.provider);
        const next: Choice[] = providers.some((p) => p !== "anthropic") ? ["auto", ...providers] : providers;
        setChoices(next);
        if (next.length > 0) {
          setProvider(next[0]);
          setModel(modelsOf(next[0])[0].id);
        }
      })
      .catch(() => setChoices([]));
  }, []);

  function changeProvider(p: Choice) {
    setProvider(p);
    setModel(modelsOf(p)[0].id);
  }

  async function send() {
    if (!prompt.trim() || !model || loading) return;
    setLoading(true);
    setResponse(null);
    setMeta(null);

    const isAnthropic = provider === "anthropic";
    const endpoint = isAnthropic ? "/api/v1/messages" : "/api/v1/chat/completions";
    const body = isAnthropic
      ? { model, max_tokens: 1024, messages: [{ role: "user", content: prompt }] }
      : { model, messages: [{ role: "user", content: prompt }] };

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setResponse(`Error: ${data.error?.message ?? "unknown"}`);
      } else {
        const text = isAnthropic
          ? data.content?.find((b: { type: string }) => b.type === "text")?.text
          : data.choices?.[0]?.message?.content;
        setResponse(text || "(no text in response)");
        setMeta(
          data.megabrain?.cache_hit
            ? "Cache hit: instant, 0 tokens"
            : `Answered by ${data.model ?? model} · tier: ${data.megabrain?.tier}`,
        );
      }
    } catch {
      setResponse("Error: could not reach the server.");
    } finally {
      setLoading(false);
      onDone();
    }
  }

  if (choices === null) return <p className="text-sm opacity-60">Loading…</p>;

  if (choices.length === 0) {
    return (
      <p className="text-sm">
        Add a key in{" "}
        <Link href="/settings" className="mb-link">
          Settings
        </Link>{" "}
        to try the proxy here.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2 flex-wrap">
        {choices.map((p) => (
          <button
            key={p}
            className="mb-pill"
            aria-pressed={provider === p}
            onClick={() => changeProvider(p)}
          >
            {p === "auto" ? "Auto" : PROVIDER_INFO[p].label}
          </button>
        ))}
        <select
          aria-label="Model"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          className="mb-pill bg-transparent"
          style={{ borderColor: "var(--border)" }}
        >
          {modelsOf(provider).map((m) => (
            <option key={m.id} value={m.id} style={{ background: "var(--paper)" }}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        aria-label="Prompt"
        placeholder="Ask something. Send it twice to see the cache at work."
        rows={2}
        className="mb-input text-sm"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
        }}
      />

      <button className="mb-btn" onClick={send} disabled={loading || !prompt.trim()}>
        {loading ? (
          <span className="flex items-center gap-2">
            <span className="mb-spinner" /> Sending…
          </span>
        ) : (
          "Send"
        )}
      </button>

      {response && (
        <div role="status" className="mb-card p-4 text-sm space-y-1 mb-fade-in">
          <p className="whitespace-pre-wrap">{response}</p>
          {meta && <p className="opacity-70 text-xs">{meta}</p>}
        </div>
      )}
    </div>
  );
}
