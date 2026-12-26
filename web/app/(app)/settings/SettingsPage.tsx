"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { formatDate } from "@/lib/format";
import { PROVIDER_INFO, PROVIDERS, type Provider } from "@/lib/models";
import { call, useApi } from "@/lib/useApi";
import { useApp } from "../../ui/Providers";
import Segmented from "../../ui/Segmented";
import { useSignOut } from "../Shell";

export default function SettingsPage() {
  const { t, lang, theme, setLang, setTheme } = useApp();
  return (
    <div className="page narrow">
      <h1>{t("Settings", "Definições")}</h1>
      <Keys />
      <section className="section">
        <h2>{t("Appearance and language", "Aparência e idioma")}</h2>
        <div>
          <div className="setting">
            <h3>{t("Theme", "Tema")}</h3>
            <Segmented
              label={t("Theme", "Tema")}
              value={theme}
              onChange={setTheme}
              options={[
                { value: "system", label: t("System", "Sistema") },
                { value: "light", label: t("Light", "Claro") },
                { value: "dark", label: t("Dark", "Escuro") },
              ]}
            />
          </div>
          <div className="setting">
            <h3>{t("Language", "Idioma")}</h3>
            <Segmented
              label={t("Language", "Idioma")}
              value={lang}
              onChange={setLang}
              options={[
                { value: "en", label: "English" },
                { value: "pt", label: "Português" },
              ]}
            />
          </div>
        </div>
      </section>
      <Account />
    </div>
  );
}

function Keys() {
  const { t, lang, toast } = useApp();
  const { data, error, reload } = useApi<{ keys: { provider: Provider; updated_at: string }[] }>("/api/settings/key");
  const [editing, setEditing] = useState<Provider>();
  const [apiKey, setApiKey] = useState("");

  function edit(provider?: Provider) {
    setEditing(provider);
    setApiKey("");
  }

  async function save(e: React.FormEvent, provider: Provider) {
    e.preventDefault();
    const result = await call("/api/settings/key", "POST", { provider, apiKey });
    if (result.error !== undefined) return toast(result.error);
    toast(t(`${PROVIDER_INFO[provider].label} key saved`, `Chave ${PROVIDER_INFO[provider].label} guardada`));
    edit();
    reload();
  }

  async function remove(provider: Provider) {
    const result = await call("/api/settings/key", "DELETE", { provider });
    toast(result.error ?? t(`${PROVIDER_INFO[provider].label} key removed`, `Chave ${PROVIDER_INFO[provider].label} removida`));
    reload();
  }

  return (
    <section id="keys" className="section">
      <header>
        <h2>{t("Provider keys", "Chaves dos providers")}</h2>
        <p>{t("Stored encrypted and used only to forward your requests.", "Guardadas encriptadas e usadas só para encaminhar os teus pedidos.")}</p>
      </header>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      <ul className="list">
        {PROVIDERS.map((provider) => {
          const info = PROVIDER_INFO[provider];
          const saved = data?.keys.find((k) => k.provider === provider);
          return (
            <li key={provider}>
              <div>
                <h3>{info.label}</h3>
                <p>
                  {saved
                    ? t(`Saved ${formatDate(saved.updated_at, lang)}`, `Guardada a ${formatDate(saved.updated_at, lang)}`)
                    : info.freeKeyUrl
                      ? t("Free tier, no credit card", "Plano gratuito, sem cartão de crédito")
                      : t("Paid account needed", "Precisa de conta paga")}
                </p>
              </div>
              {editing !== provider && (
                <div className="actions">
                  <button type="button" className={saved ? "btn quiet small" : "btn small"} aria-label={`${saved ? t("Replace", "Substituir") : t("Add key", "Adicionar chave")}: ${info.label}`} onClick={() => edit(provider)}>
                    {saved ? t("Replace", "Substituir") : t("Add key", "Adicionar chave")}
                  </button>
                  {saved && (
                    <button type="button" className="btn quiet small" aria-label={`${t("Remove", "Remover")}: ${info.label}`} onClick={() => remove(provider)}>
                      {t("Remove", "Remover")}
                    </button>
                  )}
                </div>
              )}
              {editing === provider && (
                <form className="inline-form" onSubmit={(e) => save(e, provider)}>
                  <input
                    className="input"
                    type="password"
                    autoComplete="off"
                    autoFocus
                    required
                    aria-label={t(`${info.label} API key`, `Chave de API ${info.label}`)}
                    placeholder={info.placeholder}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                  />
                  <button type="submit" className="btn">
                    {t("Save key", "Guardar chave")}
                  </button>
                  <button type="button" className="btn quiet" onClick={() => edit()}>
                    {t("Cancel", "Cancelar")}
                  </button>
                  {info.freeKeyUrl && (
                    <a className="link" href={info.freeKeyUrl} target="_blank" rel="noopener noreferrer">
                      {t(`Get a free ${info.label} key`, `Obter uma chave ${info.label} grátis`)}
                    </a>
                  )}
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Account() {
  const { t, toast } = useApp();
  const signOut = useSignOut();
  const dialog = useRef<HTMLDialogElement>(null);

  async function clear() {
    const result = await call("/api/settings/data", "DELETE", { scope: "cache" });
    toast(result.error ?? t("Cache cleared", "Cache limpa"));
  }

  async function deleteAccount() {
    const result = await call("/api/settings/data", "DELETE", { scope: "account" });
    if (result.error === undefined) return signOut();
    dialog.current?.close();
    toast(result.error);
  }

  return (
    <section className="section">
      <header>
        <h2>{t("Account and data", "Conta e dados")}</h2>
        <p>
          {t("Cached answers expire after 7 days.", "As respostas em cache expiram ao fim de 7 dias.")}{" "}
          <Link className="link" href="/privacy">
            {t("What is stored", "O que é guardado")}
          </Link>
        </p>
      </header>
      <div className="actions">
        <button type="button" className="btn quiet" onClick={clear}>
          {t("Clear cache", "Limpar cache")}
        </button>
        <form action={signOut}>
          <button type="submit" className="btn quiet">
            {t("Sign out", "Sair")}
          </button>
        </form>
        <button type="button" className="btn danger" onClick={() => dialog.current?.showModal()}>
          {t("Delete account", "Apagar conta")}
        </button>
      </div>
      <dialog ref={dialog} className="dialog" aria-labelledby="delete-title">
        <h2 id="delete-title">{t("Delete your account?", "Apagar a tua conta?")}</h2>
        <p>{t("Your keys, tokens, cache and history are deleted right away. This cannot be undone.", "As tuas chaves, tokens, cache e histórico são apagados de imediato. Não dá para desfazer.")}</p>
        <div className="actions">
          <button type="button" className="btn quiet" onClick={() => dialog.current?.close()}>
            {t("Keep my account", "Manter a conta")}
          </button>
          <button type="button" className="btn danger" onClick={deleteAccount}>
            {t("Delete everything", "Apagar tudo")}
          </button>
        </div>
      </dialog>
    </section>
  );
}
