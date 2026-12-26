/** Inglês por omissão; `MEGABRAIN_LANG=pt` muda o CLI para português. */
export function t(en: string, pt: string): string {
  return process.env.MEGABRAIN_LANG?.toLowerCase().startsWith("pt") ? pt : en;
}
