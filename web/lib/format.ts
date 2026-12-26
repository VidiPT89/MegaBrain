import { locale, type Lang } from "./i18n";

export const formatNumber = (value: number, lang: Lang) => value.toLocaleString(locale(lang));

export const formatUsd = (value: number, lang: Lang) =>
  value.toLocaleString(locale(lang), {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: value > 0 && value < 1 ? 4 : 2,
    maximumFractionDigits: value > 0 && value < 1 ? 4 : 2,
  });

export const formatDate = (iso: string, lang: Lang) =>
  new Date(iso).toLocaleDateString(locale(lang), { day: "numeric", month: "short", year: "numeric" });

export const formatDay = (day: string, lang: Lang) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(locale(lang), { day: "numeric", month: "short", timeZone: "UTC" });

export function timeAgo(iso: string, lang: Lang): string {
  const format = new Intl.RelativeTimeFormat(locale(lang), { numeric: "auto", style: "short" });
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return format.format(0, "second");
  if (minutes < 60) return format.format(-minutes, "minute");
  if (minutes < 1440) return format.format(-Math.floor(minutes / 60), "hour");
  return format.format(-Math.floor(minutes / 1440), "day");
}

export const formatDuration = (ms: number, lang: Lang) =>
  ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toLocaleString(locale(lang), { maximumFractionDigits: 1 })} s`;
