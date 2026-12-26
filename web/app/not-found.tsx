import Link from "next/link";
import { getPrefs } from "@/lib/prefs";
import { Mark } from "./ui/Icon";

export default async function NotFound() {
  const { t } = await getPrefs();
  return (
    <main className="prose">
      <Mark size={84} />
      <h1>{t("This page does not exist", "Esta página não existe")}</h1>
      <p>{t("The address may be wrong, or the page was moved.", "O endereço pode estar errado ou a página mudou de sítio.")}</p>
      <Link href="/" className="btn">
        {t("Go to the start", "Ir para o início")}
      </Link>
    </main>
  );
}
