import type { Instrumentation } from "next";

/** Chamado pelo Next.js em cada erro do servidor que ninguém tratou. */
export const onRequestError: Instrumentation.onRequestError = async (err, _request, context) => {
  // Separadores abertos antes de uma publicação, e bots, pedem ações que já não existem.
  if (err instanceof Error && err.message.includes("Server Action")) return;
  const { recordError } = await import("./lib/errors");
  await recordError(context.routePath, err);
};
