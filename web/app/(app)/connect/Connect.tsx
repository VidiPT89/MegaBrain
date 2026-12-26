"use client";

import { useState } from "react";
import { formatDate } from "@/lib/format";
import type { ApiToken } from "@/lib/tokens";
import { call, useApi } from "@/lib/useApi";
import CopyButton from "../../ui/CopyButton";
import { useApp } from "../../ui/Providers";
import Snippets from "../../ui/Snippets";

export default function Connect() {
  const { t, lang, toast } = useApp();
  const { data, error, reload } = useApi<{ tokens: ApiToken[] }>("/api/settings/tokens");
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string>();

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const result = await call<{ token: string }>("/api/settings/tokens", "POST", { name });
    if (result.error !== undefined) return toast(result.error);
    setCreated(result.data.token);
    setName("");
    reload();
  }

  async function revoke(token: ApiToken) {
    const result = await call("/api/settings/tokens", "DELETE", { id: token.id });
    toast(result.error ?? t(`“${token.name}” revoked`, `“${token.name}” revogado`));
    if (created?.startsWith(token.hint)) setCreated(undefined);
    reload();
  }

  return (
    <div className="page narrow">
      <header className="page-head">
        <div>
          <h1>{t("Connect your app", "Liga a tua app")}</h1>
          <p>{t("Create a token, then use it as the API key in your code.", "Cria um token e usa-o como chave de API no teu código.")}</p>
        </div>
      </header>

      <section className="section">
        <header>
          <h2>{t("Personal tokens", "Tokens pessoais")}</h2>
          <p>{t("Anyone with a token can spend your provider keys. Use one per device, so you can revoke it alone.", "Quem tiver um token pode gastar as tuas chaves. Usa um por dispositivo, para poderes revogar só esse.")}</p>
        </header>
        <form className="inline-form" onSubmit={create}>
          <input
            className="input"
            required
            maxLength={60}
            aria-label={t("Token name", "Nome do token")}
            placeholder={t("Token name, such as “My laptop”", "Nome do token, por exemplo “Portátil”")}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="btn">
            {t("Create token", "Criar token")}
          </button>
        </form>
        {created && (
          <div className="secret" role="status">
            <p>{t("Copy it now. It will not be shown again.", "Copia-o agora. Não volta a aparecer.")}</p>
            <code>{created}</code>
            <CopyButton text={created} label={t("Copy token", "Copiar token")} />
          </div>
        )}
        {error && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
        {data && data.tokens.length > 0 && (
          <ul className="list">
            {data.tokens.map((token) => (
              <li key={token.id}>
                <div>
                  <h3>{token.name}</h3>
                  <p>
                    <code>{token.hint}…</code>{" "}
                    {token.last_used_at
                      ? t(`last used ${formatDate(token.last_used_at, lang)}`, `usado a ${formatDate(token.last_used_at, lang)}`)
                      : t("never used", "nunca usado")}
                  </p>
                </div>
                <button type="button" className="btn quiet small" aria-label={t(`Revoke ${token.name}`, `Revogar ${token.name}`)} onClick={() => revoke(token)}>
                  {t("Revoke", "Revogar")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="section">
        <header>
          <h2>{t("Your code", "O teu código")}</h2>
          <p>
            {t(
              "The model “auto” picks the cheapest provider that fits. Any other model name goes straight to its own provider.",
              "O modelo “auto” escolhe o provider mais barato que serve. Qualquer outro modelo vai direto ao seu próprio provider.",
            )}
          </p>
        </header>
        <Snippets token={created} />
        <p className="soft">
          {t("To skip the cache on a request, send the header", "Para ignorar a cache num pedido, envia o cabeçalho")} <code>x-megabrain-cache: off</code>.
        </p>
      </section>
    </div>
  );
}
