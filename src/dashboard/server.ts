import { createServer } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { t } from "../i18n.js";
import { isTrustedRequest, listenHost, requestPath } from "../proxy/guard.js";
import { StatsTracker } from "../stats/tracker.js";
import { renderDashboard } from "./page.js";

export function startDashboard(port: number, home = join(homedir(), ".megabrain")) {
  const stats = new StatsTracker(join(home, "stats.json"));
  const html = renderDashboard();
  const host = listenHost();

  const server = createServer((req, res) => {
    const pathname = requestPath(req);
    if (!isTrustedRequest(req, host)) {
      res.writeHead(403).end();
    } else if (pathname === "/api/stats") {
      let body: string;
      try {
        body = JSON.stringify(stats.snapshot());
      } catch (err) {
        console.error(`MegaBrain: ${t("could not read the statistics", "não foi possível ler as estatísticas")}: ${(err as Error).message}`);
        res.writeHead(500).end();
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(body);
    } else if (pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
    } else {
      res.writeHead(404).end();
    }
  });

  server.listen(port, host, () => console.log(`MegaBrain dashboard: http://localhost:${port}`));
  return server;
}
