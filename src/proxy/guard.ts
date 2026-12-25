import type { IncomingMessage } from "node:http";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

function hostname(value: string): string | null {
  try {
    return new URL(value.includes("://") ? value : `http://${value}`).hostname;
  } catch {
    return null;
  }
}

/** Só a própria máquina, por omissão: o proxy gasta as chaves de API de quem o corre. */
export function listenHost(): string {
  return process.env.MEGABRAIN_HOST || "127.0.0.1";
}

/**
 * Um site aberto no browser consegue fazer pedidos a localhost. Recusa pedidos
 * vindos de outra origem e, em loopback, nomes de host estranhos (DNS rebinding).
 */
export function isTrustedRequest(req: IncomingMessage, host = listenHost()): boolean {
  const origin = req.headers.origin;
  if (origin && !LOOPBACK.has(hostname(origin) ?? "")) return false;
  if (LOOPBACK.has(host)) return LOOPBACK.has(hostname(req.headers.host ?? "") ?? "");
  return true;
}

/** Caminho sem query. Não usa `new URL`, que lança exceção com caminhos como `//`. */
export function requestPath(req: IncomingMessage): string {
  return (req.url ?? "/").split("?", 1)[0];
}
