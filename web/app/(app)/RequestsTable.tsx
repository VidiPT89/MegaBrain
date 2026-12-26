"use client";

import { formatNumber, timeAgo } from "@/lib/format";
import type { Translate } from "@/lib/i18n";
import { isProvider, PROVIDER_INFO } from "@/lib/models";
import type { RequestRow } from "@/lib/requestLog";
import { useApp } from "../ui/Providers";

export const tierName = (tier: string, t: Translate) =>
  ({ local: t("Simple", "Simples"), mid: t("Medium", "Médio"), premium: t("Hard", "Difícil") })[tier] ?? tier;

export const providerName = (provider: string, t: Translate) =>
  isProvider(provider) ? PROVIDER_INFO[provider].label : provider ? "Cache" : t("Not sent", "Não enviado");

export default function RequestsTable({ requests }: { requests: RequestRow[] }) {
  const { t, lang } = useApp();
  return (
    <table className="table">
      <thead>
        <tr>
          <th>{t("Answered by", "Respondido por")}</th>
          <th>{t("Model", "Modelo")}</th>
          <th>{t("Difficulty", "Dificuldade")}</th>
          <th>{t("When", "Quando")}</th>
          <th>Tokens</th>
        </tr>
      </thead>
      <tbody>
        {requests.map((r) => (
          <tr key={r.id}>
            <td>
              <span className={r.cache_hit ? "badge hit" : "badge"}>{providerName(r.provider, t)}</span>
            </td>
            <td className="model">
              <code>{r.model}</code>
            </td>
            <td className="tier soft">{r.tier && tierName(r.tier, t)}</td>
            <td className="when soft">{timeAgo(r.created_at, lang)}</td>
            <td className="result num">
              {r.cache_hit
                ? t(`${formatNumber(r.tokens_estimate, lang)} saved`, `${formatNumber(r.tokens_estimate, lang)} poupados`)
                : r.provider && r.tokens_estimate > 0
                  ? formatNumber(r.tokens_estimate, lang)
                  : t("No answer", "Sem resposta")}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
