"use client";

import Link from "next/link";
import { useState } from "react";
import { formatDay, formatNumber, formatUsd } from "@/lib/format";
import type { DailyPoint, RequestRow } from "@/lib/requestLog";
import type { Stats } from "@/lib/stats";
import { useApi } from "@/lib/useApi";
import Icon from "../../ui/Icon";
import { useApp } from "../../ui/Providers";
import Segmented from "../../ui/Segmented";
import RequestsTable, { tierName } from "../RequestsTable";

const POLL_MS = 10_000;

export default function Overview() {
  const { t, lang } = useApp();
  const [days, setDays] = useState(30);
  const stats = useApi<Stats>("/api/stats", POLL_MS);
  const series = useApi<{ points: DailyPoint[] }>(`/api/stats/timeseries?days=${days}`, POLL_MS);
  const recent = useApi<{ requests: RequestRow[] }>("/api/requests?limit=6", POLL_MS);

  const s = stats.data;
  const points = series.data?.points ?? [];
  // Enquanto carrega reserva o espaço, para a página não saltar.
  const hasBars = !series.data || points.some((p) => p.requests > 0);
  const failed = stats.error || series.error || recent.error;
  const percent = s && s.totalRequests > 0 ? Math.round((s.cacheHits / s.totalRequests) * 100) : 0;
  const range = [7, 30, 90].map((value) => ({ value, label: t(`${value} days`, `${value} dias`) }));

  return (
    <div className="page">
      <header className="page-head">
        <h1>{t("Overview", "Resumo")}</h1>
        <Segmented label={t("Chart period", "Período do gráfico")} value={days} options={range} onChange={setDays} />
      </header>

      {failed && (
        <p role="alert" className="notice">
          {t("Could not refresh the numbers. Trying again shortly.", "Não foi possível atualizar os números. Vou tentar de novo daqui a pouco.")}
        </p>
      )}

      <section className={hasBars ? "savings" : "savings idle"} aria-label={t("Estimated savings", "Poupança estimada")}>
        <div className="savings-text">
          <p>{t("Estimated savings, all time", "Poupança estimada, desde o início")}</p>
          <p className="display num">{s ? formatUsd(s.costSavedUsd, lang) : "…"}</p>
          <p>
            {percent > 0
              ? t(`${percent}% of your requests were answered from the cache.`, `${percent}% dos teus pedidos foram respondidos pela cache.`)
              : t("Repeat a request and it will be answered from the cache.", "Repete um pedido e a resposta vem da cache.")}
          </p>
        </div>
        {hasBars && <Bars points={points} />}
      </section>

      {s?.totalRequests === 0 && <FirstSteps />}

      {s && s.totalRequests > 0 && (
        <>
          <dl className="figures num">
            <Figure label={t("Requests", "Pedidos")} value={formatNumber(s.totalRequests, lang)} />
            <Figure label={t("Answered from cache", "Respondidos pela cache")} value={formatNumber(s.cacheHits, lang)} />
            <Figure label={t("Tokens not paid again", "Tokens não pagos de novo")} value={formatNumber(s.tokensSavedEstimate, lang)} />
            <Figure label={t("Tokens Anthropic cached", "Tokens na cache da Anthropic")} value={formatNumber(s.providerCacheReadTokens, lang)} />
          </dl>
          <Split stats={s} />
        </>
      )}

      {recent.data && recent.data.requests.length > 0 && (
        <section className="section">
          <div className="row-head">
            <h2>{t("Latest requests", "Últimos pedidos")}</h2>
            <Link href="/activity" className="btn quiet small">
              {t("See all", "Ver todos")} <Icon name="arrow" size={16} />
            </Link>
          </div>
          <RequestsTable requests={recent.data.requests} />
        </section>
      )}
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Bars({ points }: { points: DailyPoint[] }) {
  const { t, lang } = useApp();
  const [day, setDay] = useState<string | null>(null);
  const max = Math.max(1, ...points.map((p) => p.requests));
  const shown = points.find((p) => p.day === day);
  const total = (key: "requests" | "cacheHits") => points.reduce((sum, p) => sum + p[key], 0);
  const describe = (requests: number, hits: number) =>
    t(`${formatNumber(requests, lang)} requests, ${formatNumber(hits, lang)} from cache`, `${formatNumber(requests, lang)} pedidos, ${formatNumber(hits, lang)} da cache`);
  const summary = describe(total("requests"), total("cacheHits"));

  return (
    <div className="bars">
      <p className="bars-note">
        {shown ? formatDay(shown.day, lang) : t(`Last ${points.length} days`, `Últimos ${points.length} dias`)}
        <br />
        {shown ? describe(shown.requests, shown.cacheHits) : summary}
      </p>
      <div className="bars-plot" role="img" aria-label={summary} onMouseLeave={() => setDay(null)}>
        {points.map((p) => (
          <div key={p.day} className="bar" onMouseEnter={() => setDay(p.day)} onClick={() => setDay(p.day)}>
            {p.requests === 0 && <i className="none" />}
            {p.requests > p.cacheHits && <i style={{ height: `${((p.requests - p.cacheHits) / max) * 100}%` }} />}
            {p.cacheHits > 0 && <i className="hit" style={{ height: `${(p.cacheHits / max) * 100}%` }} />}
          </div>
        ))}
      </div>
    </div>
  );
}

function Split({ stats }: { stats: Stats }) {
  const { t, lang } = useApp();
  const parts = [
    { label: "Cache", value: stats.cacheHits, color: "var(--orange)" },
    { label: tierName("local", t), value: stats.tierCounts.local, color: "var(--amber)" },
    { label: tierName("mid", t), value: stats.tierCounts.mid, color: "var(--soft)" },
    { label: tierName("premium", t), value: stats.tierCounts.premium, color: "var(--ink)" },
  ];
  return (
    <section className="section">
      <header>
        <h2>{t("What you asked for", "O que pediste")}</h2>
        <p>
          {t(
            "Repeated requests come from the cache. New ones are rated by difficulty, and the “auto” model uses that to pick a provider.",
            "Os pedidos repetidos vêm da cache. Os novos são avaliados pela dificuldade, e o modelo “auto” usa isso para escolher o provider.",
          )}
        </p>
      </header>
      <div className="split" aria-hidden>
        {parts.filter((p) => p.value > 0).map((p) => (
          <i key={p.label} style={{ "--n": p.value, "--c": p.color } as React.CSSProperties} />
        ))}
      </div>
      <ul className="split-list">
        {parts.map((p) => (
          <li key={p.label}>
            <b className="num">{formatNumber(p.value, lang)}</b>
            <span className="key" style={{ "--c": p.color } as React.CSSProperties}>
              {p.label}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function FirstSteps() {
  const { t } = useApp();
  const keys = useApi<{ keys: unknown[] }>("/api/settings/key");
  const tokens = useApi<{ tokens: unknown[] }>("/api/settings/tokens");
  const steps = [
    {
      title: t("Add a provider key", "Adiciona uma chave"),
      text: t("Gemini and Groq give you one for free.", "O Gemini e a Groq dão-te uma grátis."),
      action: t("Add key", "Adicionar chave"),
      href: "/settings#keys",
      done: Boolean(keys.data?.keys.length),
    },
    {
      title: t("Send a first request", "Envia o primeiro pedido"),
      text: t("Send it twice and watch the second one come from the cache.", "Envia-o duas vezes e vê a segunda resposta vir da cache."),
      action: t("Open playground", "Abrir playground"),
      href: "/playground",
      done: false,
    },
    {
      title: t("Connect your app", "Liga a tua app"),
      text: t("Create a token and change one address in your code.", "Cria um token e muda um endereço no teu código."),
      action: t("Get the code", "Ver o código"),
      href: "/connect",
      done: Boolean(tokens.data?.tokens.length),
    },
  ];
  return (
    <section className="section">
      <h2>{t("Three steps to start saving", "Três passos para começar a poupar")}</h2>
      <ol className="steps">
        {steps.map((step) => (
          <li key={step.href}>
            <h3>{step.title}</h3>
            <p>{step.text}</p>
            {step.done ? (
              <span className="done">
                <Icon name="check" size={18} /> {t("Done", "Feito")}
              </span>
            ) : (
              <Link href={step.href} className="btn small">
                {step.action}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
