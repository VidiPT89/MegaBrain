"use client";

import { useCallback, useEffect, useState } from "react";
import { PROVIDER_INFO, PROVIDERS, type Provider } from "@/lib/models";
import type { ApiToken } from "@/lib/tokens";

interface StoredKey {
  provider: Provider;
  updated_at: string;
}

async function call(path: string, method: "GET" | "POST" | "DELETE", body?: object) {
  try {
    const res = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    const data = await res.json();
    return res.ok ? { data } : { error: typeof data.error === "string" ? data.error : "Something went wrong." };
  } catch {
    return { error: "Could not reach the server." };
  }
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function SettingsClient({ signOut }: { signOut: () => Promise<void> }) {
  return (
    <>
      <KeysSection />
      <TokensSection />
      <DataSection signOut={signOut} />
    </>
  );
}

function Section({ id, title, intro, children }: { id: string; title: string; intro: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mb-card mb-fade-in p-6 space-y-4">
      <div>
        <h2 id={`${id}-title`} className="font-semibold">
          {title}
        </h2>
        <p className="opacity-70 text-sm mt-1">{intro}</p>
      </div>
      {children}
    </section>
  );
}

function KeysSection() {
  const [provider, setProvider] = useState<Provider>("gemini");
  const [apiKey, setApiKey] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [keys, setKeys] = useState<StoredKey[]>([]);
  const info = PROVIDER_INFO[provider];

  const load = useCallback(async () => {
    const { data, error } = await call("/api/settings/key", "GET");
    if (error) setStatus(error);
    else setKeys(data.keys);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carregar ao montar
    load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setStatus("Saving…");
    const { error } = await call("/api/settings/key", "POST", { provider, apiKey });
    setStatus(error ?? `${info.label} key saved.`);
    if (error) return;
    setApiKey("");
    load();
  }

  async function remove(target: Provider) {
    const { error } = await call("/api/settings/key", "DELETE", { provider: target });
    setStatus(error ?? `${PROVIDER_INFO[target].label} key removed.`);
    load();
  }

  return (
    <Section id="keys" title="Provider keys" intro="Encrypted before being stored, and only decrypted on the server to forward your requests.">
      {keys.length > 0 && (
        <ul className="space-y-3">
          {keys.map((k) => (
            <li key={k.provider} className="flex items-center justify-between gap-3 text-sm">
              <span>
                {PROVIDER_INFO[k.provider].label} <span className="opacity-60">· saved {formatDate(k.updated_at)}</span>
              </span>
              <button className="mb-pill" aria-label={`Remove ${PROVIDER_INFO[k.provider].label} key`} onClick={() => remove(k.provider)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={save} className="space-y-4">
        <div role="group" aria-label="Provider" className="flex flex-wrap gap-2">
          {PROVIDERS.map((p) => (
            <button key={p} type="button" className="mb-pill" aria-pressed={provider === p} onClick={() => setProvider(p)}>
              {PROVIDER_INFO[p].label}
              {PROVIDER_INFO[p].freeKeyUrl && " (free tier)"}
            </button>
          ))}
        </div>

        {info.freeKeyUrl && (
          <p className="text-sm opacity-80">
            Get a free key, no credit card needed, at{" "}
            <a href={info.freeKeyUrl} target="_blank" rel="noopener noreferrer" className="mb-link">
              {info.freeKeyUrl.replace("https://", "")}
            </a>
            .
          </p>
        )}

        <label className="block text-sm space-y-1">
          <span>{info.label} API key</span>
          <input
            type="password"
            autoComplete="off"
            required
            placeholder={info.placeholder}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            className="mb-input"
          />
        </label>
        <button type="submit" className="mb-btn">
          Save key
        </button>
        <p role="status" className="text-sm opacity-80">
          {status}
        </p>
      </form>
    </Section>
  );
}

function TokensSection() {
  const [tokens, setTokens] = useState<ApiToken[]>([]);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await call("/api/settings/tokens", "GET");
    if (error) setStatus(error);
    else setTokens(data.tokens);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carregar ao montar
    load();
  }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const { data, error } = await call("/api/settings/tokens", "POST", { name });
    setStatus(error ?? null);
    if (error) return;
    setCreated(data.token);
    setName("");
    load();
  }

  async function revoke(token: ApiToken) {
    const { error } = await call("/api/settings/tokens", "DELETE", { id: token.id });
    setStatus(error ?? `Token “${token.name}” revoked.`);
    load();
  }

  async function copy() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created);
      setStatus("Copied.");
    } catch {
      setStatus("Could not copy. Select the token and copy it by hand.");
    }
  }

  return (
    <Section id="tokens" title="Personal tokens" intro="Use a token as the API key in your SDK or in Claude Code. Anyone who has it can spend your provider keys.">
      {tokens.length > 0 && (
        <ul className="space-y-3">
          {tokens.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 break-words">
                {t.name}{" "}
                <span className="opacity-60">
                  · <code>{t.hint}…</code> · {t.last_used_at ? `last used ${formatDate(t.last_used_at)}` : "never used"}
                </span>
              </span>
              <button className="mb-pill" aria-label={`Revoke token ${t.name}`} onClick={() => revoke(t)}>
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}

      {created && (
        <div className="space-y-2">
          <p className="text-sm">Copy your token now. It will not be shown again.</p>
          <code className="mb-code" tabIndex={0} aria-label="New token">
            {created}
          </code>
          <button className="mb-pill" onClick={copy}>
            Copy token
          </button>
        </div>
      )}

      <form onSubmit={create} className="space-y-4">
        <label className="block text-sm space-y-1">
          <span>Token name</span>
          <input value={name} maxLength={60} required onChange={(e) => setName(e.target.value)} placeholder="My laptop" className="mb-input" />
        </label>
        <button type="submit" className="mb-btn">
          Create token
        </button>
        <p role="status" className="text-sm opacity-80">
          {status}
        </p>
      </form>
    </Section>
  );
}

function DataSection({ signOut }: { signOut: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  async function clear() {
    const { error } = await call("/api/settings/data", "DELETE", { scope: "cache" });
    setStatus(error ?? "Cached answers deleted.");
  }

  async function deleteAccount() {
    const { error } = await call("/api/settings/data", "DELETE", { scope: "account" });
    if (error) setStatus(error);
    else await signOut();
  }

  return (
    <Section id="data" title="Your data" intro="Cached answers expire after 7 days. Deleting your account removes keys, tokens, cache and history right away.">
      <div className="flex flex-wrap gap-2">
        <button className="mb-pill" onClick={clear}>
          Clear cache
        </button>
        {confirming ? (
          <>
            <button className="mb-pill" style={{ borderColor: "var(--orange)" }} onClick={deleteAccount}>
              Yes, delete everything
            </button>
            <button className="mb-pill" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button className="mb-pill" onClick={() => setConfirming(true)}>
            Delete account
          </button>
        )}
      </div>
      <p role="status" className="text-sm opacity-80">
        {status}
      </p>
    </Section>
  );
}
