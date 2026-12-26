import { cookies } from "next/headers";
import { translator, type Lang, type Theme } from "./i18n";

/** Idioma e tema vêm de cookies, para a página já sair do servidor certa e sem piscar. */
export async function getPrefs() {
  const jar = await cookies();
  const lang: Lang = jar.get("mb_lang")?.value === "pt" ? "pt" : "en";
  const saved = jar.get("mb_theme")?.value;
  const theme: Theme = saved === "light" || saved === "dark" ? saved : "system";
  return { lang, theme, t: translator(lang) };
}

export async function pageTitle(en: string, pt: string) {
  return { title: (await getPrefs()).t(en, pt) };
}
