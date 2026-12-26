import Link from "next/link";
import { getPrefs, pageTitle } from "@/lib/prefs";
import { Mark } from "../ui/Icon";

export const generateMetadata = () => pageTitle("Privacy", "Privacidade");

export default async function PrivacyPage() {
  const { t } = await getPrefs();
  const sections = [
    {
      title: t("What is stored", "O que é guardado"),
      items: [
        t("Your GitHub id, username, name and public email, to identify your account.", "O teu id, nome de utilizador, nome e email público do GitHub, para identificar a conta."),
        t("Your provider API keys, encrypted (AES-256-GCM).", "As tuas chaves dos providers, encriptadas (AES-256-GCM)."),
        t("A hash of each personal token. The token itself is shown once and never stored.", "Um hash de cada token pessoal. O token só aparece uma vez e nunca é guardado."),
        t("Answers in the response cache, encrypted, for up to 7 days. Prompts are not stored, only a hash of the request.", "As respostas em cache, encriptadas, até 7 dias. Os prompts não são guardados, só um hash do pedido."),
        t("Usage records: time, provider, model, tier and token counts. Individual records are removed after 90 days, on your next request.", "Registos de utilização: hora, provider, modelo, nível e número de tokens. Cada registo é apagado ao fim de 90 dias, no pedido seguinte."),
        t("Server errors: the page and the type of error, for up to 30 days, not linked to you.", "Erros do servidor: a página e o tipo de erro, até 30 dias, sem ligação a ti."),
      ],
    },
    {
      title: t("Who receives your prompts", "Quem recebe os teus prompts"),
      items: [t("Only the AI provider that answers the request, using your own key. Its own privacy terms apply.", "Só o provider de IA que responde ao pedido, com a tua chave. Aplicam-se os termos de privacidade dele.")],
    },
    {
      title: t("Where it runs", "Onde corre"),
      items: [
        t("The app is hosted on Vercel and the database on Neon.", "A app está alojada na Vercel e a base de dados na Neon."),
        t("Cookies keep you signed in and remember your language and theme. There is no advertising or analytics tracking.", "Os cookies mantêm a sessão e lembram o idioma e o tema. Não há publicidade nem rastreio."),
      ],
    },
    {
      title: t("Deleting your data", "Apagar os teus dados"),
      items: [t("In the app you can remove keys, revoke tokens, clear the cache, or delete your account and everything linked to it immediately.", "Na app podes remover chaves, revogar tokens, limpar a cache ou apagar logo a conta e tudo o que lhe está ligado.")],
    },
  ];

  return (
    <main className="prose">
      <Link href="/" className="brand">
        <Mark /> MegaBrain
      </Link>
      <h1>{t("Privacy", "Privacidade")}</h1>
      {sections.map((section) => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          <ul>
            {section.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}
      <p>
        {t("Questions? Reach out through", "Dúvidas? Fala comigo em")}{" "}
        <a className="link" href="https://ividi.dev">
          ividi.dev
        </a>
        .
      </p>
    </main>
  );
}
