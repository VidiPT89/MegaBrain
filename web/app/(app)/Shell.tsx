"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Translate } from "@/lib/i18n";
import Icon, { Mark, type IconName } from "../ui/Icon";
import { useApp } from "../ui/Providers";

const pages = (t: Translate): { href: string; icon: IconName; label: string }[] => [
  { href: "/dashboard", icon: "overview", label: t("Overview", "Resumo") },
  { href: "/playground", icon: "playground", label: "Playground" },
  { href: "/activity", icon: "activity", label: t("Activity", "Atividade") },
  { href: "/connect", icon: "connect", label: t("Connect", "Ligar") },
  { href: "/settings", icon: "settings", label: t("Settings", "Definições") },
];

const never = () => () => {};

const SignOut = createContext<() => Promise<void>>(async () => {});
export const useSignOut = () => useContext(SignOut);

export default function Shell({ name, signOut, children }: { name: string; signOut: () => Promise<void>; children: React.ReactNode }) {
  const { t } = useApp();
  const pathname = usePathname();
  const shortcut = useSyncExternalStore(never, () => (/Mac|iP/.test(navigator.platform) ? "⌘K" : "Ctrl K"), () => "⌘K");
  const palette = useRef<HTMLDialogElement>(null);
  const open = () => palette.current?.showModal();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      if (palette.current?.open) palette.current.close();
      else if (!document.querySelector("dialog[open]")) palette.current?.showModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <SignOut.Provider value={signOut}>
      <div className="shell">
        <header className="topbar">
          <Link href="/dashboard" className="brand">
            <Mark /> MegaBrain
          </Link>
          <button type="button" className="icon-btn" onClick={open} aria-label={t("Search", "Pesquisar")}>
            <Icon name="search" />
          </button>
        </header>
        <aside className="side" aria-label={t("Menu", "Menu")}>
          <Link href="/dashboard" className="brand">
            <Mark /> MegaBrain
          </Link>
          <button type="button" className="find" onClick={open}>
            <Icon name="search" size={18} /> {t("Search", "Pesquisar")} <kbd>{shortcut}</kbd>
          </button>
          <nav className="nav" aria-label={t("Main", "Principal")}>
            {pages(t).map((page) => (
              <Link key={page.href} href={page.href} aria-current={pathname === page.href ? "page" : undefined}>
                <Icon name={page.icon} /> {page.label}
              </Link>
            ))}
          </nav>
          <div className="who">
            <span className="avatar" aria-hidden>
              {name.charAt(0).toUpperCase()}
            </span>
            <span>{name}</span>
            <form action={signOut}>
              <button type="submit" className="icon-btn" aria-label={t("Sign out", "Sair")} title={t("Sign out", "Sair")}>
                <Icon name="out" />
              </button>
            </form>
          </div>
        </aside>
        <main>{children}</main>
      </div>
      <Palette dialog={palette} />
    </SignOut.Provider>
  );
}

function Palette({ dialog }: { dialog: React.RefObject<HTMLDialogElement | null> }) {
  const { t, lang, theme, setLang, setTheme } = useApp();
  const router = useRouter();
  const signOut = useSignOut();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);

  const commands: { icon: IconName; label: string; run: () => void }[] = [
    ...pages(t).map((p) => ({ icon: p.icon, label: p.label, run: () => router.push(p.href) })),
    { icon: "plus", label: t("Add a provider key", "Adicionar chave de provider"), run: () => router.push("/settings#keys") },
    ...(theme !== "dark" ? [{ icon: "settings" as const, label: t("Use dark theme", "Usar tema escuro"), run: () => setTheme("dark") }] : []),
    ...(theme !== "light" ? [{ icon: "settings" as const, label: t("Use light theme", "Usar tema claro"), run: () => setTheme("light") }] : []),
    { icon: "settings", label: lang === "en" ? "Mudar para português" : "Switch to English", run: () => setLang(lang === "en" ? "pt" : "en") },
    { icon: "out", label: t("Sign out", "Sair"), run: () => void signOut() },
  ];
  const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const found = commands.filter((c) => plain(c.label).includes(plain(query.trim())));

  function run(index: number) {
    const command = found[index];
    if (!command) return;
    dialog.current?.close();
    command.run();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (found.length) setSelected((selected + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(selected);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="dialog palette"
      aria-label={t("Search", "Pesquisar")}
      onClose={() => {
        setQuery("");
        setSelected(0);
      }}
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
    >
      <input
        autoFocus
        role="combobox"
        aria-expanded
        aria-controls="palette-list"
        aria-activedescendant={found.length ? `palette-${selected}` : undefined}
        aria-label={t("Search pages and actions", "Pesquisar páginas e ações")}
        placeholder={t("Search pages and actions", "Pesquisar páginas e ações")}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setSelected(0);
        }}
        onKeyDown={onKeyDown}
      />
      <ul id="palette-list" role="listbox" aria-label={t("Results", "Resultados")}>
        {found.map((c, i) => (
          <li key={c.label} id={`palette-${i}`} role="option" aria-selected={i === selected} onMouseMove={() => setSelected(i)} onClick={() => run(i)}>
            <Icon name={c.icon} /> {c.label}
          </li>
        ))}
      </ul>
      {found.length === 0 && <p>{t("Nothing found.", "Nada encontrado.")}</p>}
    </dialog>
  );
}
