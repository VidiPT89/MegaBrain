import { signOut } from "next-auth/react";
import { useCallback, useEffect, useState } from "react";

type Result<T> = { data: T; error?: undefined } | { data?: undefined; error: string };

export async function call<T = unknown>(path: string, method: "GET" | "POST" | "DELETE" = "GET", body?: object): Promise<Result<T>> {
  try {
    const res = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    // A sessão acabou, ou a conta foi apagada noutro browser: limpa o cookie e volta ao início.
    if (res.status === 401) await signOut({ redirectTo: "/" });
    const data = await res.json();
    if (res.ok) return { data };
    return { error: typeof data.error === "string" ? data.error : (data.error?.message ?? `HTTP ${res.status}`) };
  } catch {
    return { error: "Could not reach the server." };
  }
}

/** Lê um endpoint ao montar e, com `pollMs`, volta a ler enquanto o separador estiver visível. */
export function useApi<T>(path: string, pollMs = 0) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true;
    const load = async () => {
      if (document.hidden) return;
      const { data, error } = await call<T>(path);
      if (current) setState((previous) => (error ? { ...previous, error } : { data }));
    };
    load();
    const timer = pollMs ? setInterval(load, pollMs) : undefined;
    document.addEventListener("visibilitychange", load);
    return () => {
      current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [path, pollMs, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}
