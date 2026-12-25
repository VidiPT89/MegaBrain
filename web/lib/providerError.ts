/** Traduz erros crus dos providers numa mensagem que diz ao utilizador o que fazer. */
export function providerErrorMessage(status: number, detail: string): string {
  const raw = detail.toLowerCase();
  if (status === 401 || status === 403 || raw.includes("invalid_api_key") || raw.includes("valid api key")) {
    return "The provider rejected your API key. Check it in Settings, or generate a new one.";
  }
  if (status === 429 || raw.includes("resource_exhausted")) {
    return "The provider's quota or rate limit was reached. Wait a moment or check your plan with them.";
  }
  if (status === 404) return "The provider does not know this model. Check the model name.";
  if (status >= 500) return "The provider had an internal error. Try again shortly.";
  return "The provider rejected the request.";
}
