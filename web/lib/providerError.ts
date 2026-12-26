import type { Translate } from "./i18n";

/** Traduz erros crus dos providers numa mensagem que diz ao utilizador o que fazer. */
export function providerErrorMessage(status: number, detail: string, t: Translate): string {
  const raw = detail.toLowerCase();
  if (status === 401 || status === 403 || raw.includes("invalid_api_key") || raw.includes("valid api key")) {
    return t("The provider rejected your API key. Check it in Settings, or generate a new one.", "O provider recusou a tua chave. Confirma-a nas Definições ou cria uma nova.");
  }
  if (status === 429 || raw.includes("resource_exhausted")) {
    return t("The provider's quota or rate limit was reached. Wait a moment or check your plan with them.", "Atingiste o limite do provider. Espera um pouco ou confirma o teu plano com ele.");
  }
  if (status === 404) return t("The provider does not know this model. Check the model name.", "O provider não conhece este modelo. Confirma o nome.");
  if (status >= 500) return t("The provider had an internal error. Try again shortly.", "O provider teve um erro interno. Tenta de novo daqui a pouco.");
  return t("The provider rejected the request.", "O provider recusou o pedido.");
}
