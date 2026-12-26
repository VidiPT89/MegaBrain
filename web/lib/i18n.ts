export type Lang = "en" | "pt";
export type Theme = "system" | "light" | "dark";

/** As duas línguas ficam lado a lado no código: t("Save", "Guardar"). */
export type Translate = (en: string, pt: string) => string;

export const translator =
  (lang: Lang): Translate =>
  (en, pt) =>
    lang === "pt" ? pt : en;

export const locale = (lang: Lang) => (lang === "pt" ? "pt-PT" : "en-GB");
