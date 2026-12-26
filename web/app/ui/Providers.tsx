"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { translator, type Lang, type Theme, type Translate } from "@/lib/i18n";

interface AppContext {
  lang: Lang;
  theme: Theme;
  t: Translate;
  setLang: (lang: Lang) => void;
  setTheme: (theme: Theme) => void;
  toast: (message: string) => void;
}

const Context = createContext<AppContext | null>(null);

export function useApp(): AppContext {
  const value = useContext(Context);
  if (!value) throw new Error("useApp fora de <Providers>");
  return value;
}

function remember(name: string, value: string) {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
}

export default function Providers({ lang, theme, children }: { lang: Lang; theme: Theme; children: React.ReactNode }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const toast = useCallback((next: string) => {
    clearTimeout(timer.current);
    setMessage(next);
    timer.current = setTimeout(() => setMessage(""), 4000);
  }, []);

  const value = useMemo<AppContext>(
    () => ({
      lang,
      theme,
      t: translator(lang),
      toast,
      setLang: (next) => {
        remember("mb_lang", next);
        router.refresh();
      },
      setTheme: (next) => {
        remember("mb_theme", next);
        router.refresh();
      },
    }),
    [lang, theme, router, toast],
  );

  return (
    <Context.Provider value={value}>
      {children}
      <div className="toast" role="status" data-open={message !== ""}>
        {message}
      </div>
    </Context.Provider>
  );
}
