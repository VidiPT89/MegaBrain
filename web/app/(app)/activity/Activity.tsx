"use client";

import Link from "next/link";
import { useState } from "react";
import type { RequestRow } from "@/lib/requestLog";
import { useApi } from "@/lib/useApi";
import { useApp } from "../../ui/Providers";
import Segmented from "../../ui/Segmented";
import RequestsTable, { providerName } from "../RequestsTable";

const PAGE = 40;

type Filter = "all" | "cache" | "sent" | "failed";

const matches: Record<Filter, (r: RequestRow) => boolean> = {
  all: () => true,
  cache: (r) => r.cache_hit,
  sent: (r) => !r.cache_hit && r.provider !== "" && r.tokens_estimate > 0,
  failed: (r) => !r.cache_hit && (r.provider === "" || r.tokens_estimate === 0),
};

export default function Activity() {
  const { t } = useApp();
  const { data, error } = useApi<{ requests: RequestRow[] }>("/api/requests?limit=200", 10_000);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(PAGE);

  const needle = query.trim().toLowerCase();
  const shown = data?.requests.filter(
    (r) => matches[filter](r) && `${r.model} ${providerName(r.provider, t)}`.toLowerCase().includes(needle),
  );

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>{t("Activity", "Atividade")}</h1>
          <p>{t("Your last 200 requests. Prompts and answers are never shown here because they are not kept.", "Os teus últimos 200 pedidos. Os prompts não aparecem aqui porque não são guardados.")}</p>
        </div>
      </header>
      <div className="section">
        <div className="tools">
          <input
            type="search"
            className="input"
            aria-label={t("Search by model or provider", "Procurar por modelo ou provider")}
            placeholder={t("Search by model or provider", "Procurar por modelo ou provider")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Segmented
            label={t("Show", "Mostrar")}
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: t("All", "Todos") },
              { value: "cache", label: t("From cache", "Da cache") },
              { value: "sent", label: t("Sent", "Enviados") },
              { value: "failed", label: t("No answer", "Sem resposta") },
            ]}
          />
        </div>
        {error && !data && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
        {data?.requests.length === 0 && (
          <div className="empty">
            <p>{t("No requests yet.", "Ainda não há pedidos.")}</p>
            <Link href="/playground" className="btn">
              {t("Send the first one", "Enviar o primeiro")}
            </Link>
          </div>
        )}
        {shown && shown.length > 0 && <RequestsTable requests={shown.slice(0, visible)} />}
        {shown && shown.length > visible && (
          <button type="button" className="btn quiet more" onClick={() => setVisible(visible + PAGE)}>
            {t("Show more", "Mostrar mais")}
          </button>
        )}
        {data && data.requests.length > 0 && shown?.length === 0 && (
          <p className="empty">{t("No request matches this search.", "Nenhum pedido corresponde a esta pesquisa.")}</p>
        )}
      </div>
    </div>
  );
}
