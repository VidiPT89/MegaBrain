import { ensureSchema } from "../lib/db.ts";

// Corre antes do build na Vercel. Só produção tem base de dados; uma falha aqui
// impede o deploy, e a versão anterior continua no ar.
if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") {
  console.log("Preview: migration skipped.");
} else {
  await ensureSchema();
  console.log("Database schema is up to date.");
}
