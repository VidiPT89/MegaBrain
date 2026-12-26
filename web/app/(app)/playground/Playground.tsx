"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { formatDuration } from "@/lib/format";
import { PROVIDER_INFO, type Provider } from "@/lib/models";
import { readStream } from "@/lib/readStream";
import { useApi } from "@/lib/useApi";
import CopyButton from "../../ui/CopyButton";
import Icon from "../../ui/Icon";
import { useApp } from "../../ui/Providers";
import { providerName, tierName } from "../RequestsTable";

interface Turn {
  id: number;
  prompt: string;
  model: string;
  text: string;
  /** Pergunta repetida: não conta para o histórico, para a conversa não ficar com voltas duplicadas. */
  repeat: boolean;
  state: "waiting" | "done" | "failed" | "stopped";
  answeredBy?: string;
  cached?: boolean;
  provider?: string;
  tier?: string;
  ms?: number;
}

const isClaude = (model: string) => PROVIDER_INFO.anthropic.models.some((m) => m.id === model);

export default function Playground() {
  const { t, lang } = useApp();
  const keys = useApi<{ keys: { provider: Provider }[] }>("/api/settings/key");
  const [chosen, setChosen] = useState("");
  const [prompt, setPrompt] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const nextId = useRef(1);
  const abort = useRef<AbortController>(null);
  const thread = useRef<HTMLDivElement>(null);
  const followedTo = useRef(0);
  const busy = turns.some((turn) => turn.state === "waiting");

  useEffect(() => {
    // Acompanha a resposta, exceto se a pessoa subiu para ler; ao voltar ao fundo, volta a acompanhar.
    const el = thread.current;
    if (!el || el.scrollTop < followedTo.current - 4) return;
    el.scrollTop = el.scrollHeight;
    followedTo.current = el.scrollTop;
  }, [turns]);
  useEffect(() => () => abort.current?.abort(), []);

  const providers = keys.data?.keys.map((k) => k.provider) ?? [];
  const hasAuto = providers.some((p) => p !== "anthropic");
  const model = chosen || (hasAuto ? "auto" : (providers[0] && PROVIDER_INFO[providers[0]].models[0].id));

  /** `history` são as voltas anteriores a enviar com o pedido. */
  async function send(text: string, history: Turn[], usedModel: string, repeat = false) {
    if (!text.trim() || !usedModel || busy) return;
    const id = nextId.current++;
    followedTo.current = 0;
    const update = (change: (turn: Turn) => Partial<Turn>) =>
      setTurns((all) => all.map((turn) => (turn.id === id ? { ...turn, ...change(turn) } : turn)));
    setTurns((all) => [...all, { id, prompt: text, model: usedModel, text: "", repeat, state: "waiting" }]);

    const controller = new AbortController();
    abort.current = controller;
    const started = performance.now();
    const claude = isClaude(usedModel);
    const messages = [
      ...history.filter((h) => h.state === "done" && !h.repeat).flatMap((h) => [
        { role: "user", content: h.prompt },
        { role: "assistant", content: h.text },
      ]),
      { role: "user", content: text },
    ];
    try {
      const res = await fetch(claude ? "/api/v1/messages" : "/api/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: usedModel, messages, stream: true, ...(claude && { max_tokens: 4096 }) }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error?.message ?? `HTTP ${res.status}`);
      }
      const cached = res.headers.get("x-megabrain-cache") === "exact";
      update(() => ({
        cached,
        provider: res.headers.get("x-megabrain-provider") ?? undefined,
        tier: res.headers.get("x-megabrain-tier") ?? undefined,
      }));
      await readStream(
        res.body,
        (chunk) => update((turn) => ({ text: turn.text + chunk })),
        (answeredBy) => update(() => ({ answeredBy })),
      );
      update((turn) => ({
        state: "done",
        ms: performance.now() - started,
        text: turn.text || t("(no text in the answer)", "(resposta sem texto)"),
      }));
    } catch (err) {
      if (controller.signal.aborted) update(() => ({ state: "stopped" }));
      else update((turn) => ({ state: "failed", text: `${turn.text}${turn.text ? "\n\n" : ""}${(err as Error).message}` }));
    }
  }

  function submit() {
    if (busy || !prompt.trim()) return;
    void send(prompt.trim(), turns, model);
    setPrompt("");
  }

  const ideas = [
    t("Explain what a cache is in one sentence", "Explica o que é uma cache numa frase"),
    t("Write a regex that matches a date like 2026-12-26", "Escreve uma regex para datas como 2026-12-26"),
    t("Suggest three names for a coffee shop", "Sugere três nomes para um café"),
  ];

  if (keys.data && providers.length === 0) {
    return (
      <div className="page narrow">
        <h1>Playground</h1>
        <div className="empty">
          <p>{t("Add a provider key to start. Gemini and Groq give you one for free.", "Adiciona uma chave para começar. O Gemini e a Groq dão-te uma grátis.")}</p>
          <Link href="/settings#keys" className="btn">
            {t("Add key", "Adicionar chave")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="play">
      <header className="row-head">
        <h1>Playground</h1>
        {turns.length > 0 && (
          <button
            type="button"
            className="btn quiet small"
            onClick={() => {
              abort.current?.abort();
              setTurns([]);
            }}
          >
            <Icon name="plus" size={16} /> {t("New chat", "Nova conversa")}
          </button>
        )}
      </header>

      <div
        ref={thread}
        className="thread"
        tabIndex={0} role="log" aria-label={t("Conversation", "Conversa")} aria-busy={busy}>
        {turns.length === 0 && (
          <div className="empty">
            <p>{t("Ask something, then ask it again to see the cache answer.", "Faz uma pergunta e depois repete-a para veres a cache a responder.")}</p>
            <div className="ideas">
              {ideas.map((idea) => (
                <button key={idea} type="button" className="btn quiet small" disabled={!model} onClick={() => send(idea, [], model)}>
                  {idea}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((turn, i) => (
          <article key={turn.id} className="section">
            <p className="mine">{turn.prompt}</p>
            <div className={turn.state === "failed" ? "reply failed" : "reply"}>
              {turn.text ? <Answer text={turn.text} /> : turn.state === "waiting" && <Typing label={t("Waiting for the answer", "À espera da resposta")} />}
              {turn.state === "stopped" && <p className="soft">{t("Stopped.", "Parado.")}</p>}
              {turn.state !== "waiting" && (
                <div className="reply-meta">
                  {turn.state === "done" && (
                    <>
                      <span className={turn.cached ? "badge hit" : "badge"}>
                        {turn.cached ? t("From cache", "Da cache") : providerName(turn.provider ?? "", t)}
                      </span>
                      <span className="num">{formatDuration(turn.ms ?? 0, lang)}</span>
                      {!turn.cached && <code>{turn.answeredBy ?? turn.model}</code>}
                      {turn.tier && <span>{tierName(turn.tier, t)}</span>}
                      <CopyButton text={turn.text} />
                    </>
                  )}
                  <button type="button" className="btn quiet small" disabled={busy} onClick={() => send(turn.prompt, turns.slice(0, i), turn.model, true)}>
                    <Icon name="repeat" size={16} /> {t("Ask again", "Perguntar de novo")}
                  </button>
                </div>
              )}
            </div>
          </article>
        ))}
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <textarea
          rows={1}
          aria-label={t("Your message", "A tua mensagem")}
          placeholder={t("Write a message", "Escreve uma mensagem")}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="composer-bar">
          <select className="select" aria-label={t("Model", "Modelo")} value={model ?? ""} onChange={(e) => setChosen(e.target.value)}>
            {hasAuto && <option value="auto">{t("Auto: cheapest that fits", "Auto: o mais barato que serve")}</option>}
            {providers.map((p) => (
              <optgroup key={p} label={PROVIDER_INFO[p].label}>
                {PROVIDER_INFO[p].models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {busy ? (
            <button type="button" className="btn dark" aria-label={t("Stop", "Parar")} onClick={() => abort.current?.abort()}>
              <Icon name="stop" />
            </button>
          ) : (
            <button type="submit" className="btn" aria-label={t("Send", "Enviar")} disabled={!prompt.trim() || !model}>
              <Icon name="send" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

/** Texto simples, com os blocos de código entre ``` destacados. */
function Answer({ text }: { text: string }) {
  return (
    <div className="reply-text">
      {text.split(/```(?:[\w+-]*\n)?/).map((part, i) => (i % 2 ? <pre key={i} tabIndex={0}>{part.trimEnd()}</pre> : <span key={i}>{part}</span>))}
    </div>
  );
}

function Typing({ label }: { label: string }) {
  return (
    <span className="typing">
      <span className="sr">{label}</span>
      <i />
      <i />
      <i />
    </span>
  );
}
