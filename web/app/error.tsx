"use client";

import { useApp } from "./ui/Providers";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const { t } = useApp();
  return (
    <main className="prose">
      <h1>{t("Something went wrong", "Algo correu mal")}</h1>
      <p>{t("Your data is safe. Try to load the page again.", "Os teus dados estão seguros. Tenta carregar a página de novo.")}</p>
      <button type="button" className="btn" onClick={reset}>
        {t("Try again", "Tentar de novo")}
      </button>
    </main>
  );
}
