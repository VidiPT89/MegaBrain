"use client";

import Icon from "./Icon";
import { useApp } from "./Providers";

export default function CopyButton({ text, label }: { text: string; label?: string }) {
  const { t, toast } = useApp();
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast(t("Copied", "Copiado"));
    } catch {
      toast(t("Could not copy. Select the text and copy it by hand.", "Não foi possível copiar. Seleciona o texto e copia à mão."));
    }
  }
  return (
    <button type="button" className="btn quiet small" onClick={copy}>
      <Icon name="copy" size={16} />
      {label ?? t("Copy", "Copiar")}
    </button>
  );
}
