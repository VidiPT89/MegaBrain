import Link from "next/link";
import { redirect } from "next/navigation";
import { auth, signIn } from "@/auth";
import { candidatesFor } from "@/lib/candidates";
import { route } from "@/lib/core";
import type { Translate } from "@/lib/i18n";
import { PROVIDER_INFO } from "@/lib/models";
import { getPrefs } from "@/lib/prefs";
import CopyButton from "./ui/CopyButton";
import { GitHubIcon, Mark } from "./ui/Icon";
import RouteDemo, { type Scenario } from "./ui/RouteDemo";
import Snippets from "./ui/Snippets";

const INSTALL = "npm install -g megabrain-cli && megabrain init";

function demo(t: Translate): { ends: string[]; scenarios: Scenario[] } {
  const providers = ["groq", "gemini", "openai"] as const;
  const ends = ["Cache", ...providers.map((p) => PROVIDER_INFO[p].label)];
  const easy = t("Translate “good morning” to French", "Traduz “bom dia” para francês");
  const hard = t("Design the architecture of a payments system", "Desenha a arquitetura de um sistema de pagamentos");
  const [first, second] = candidatesFor("auto", route(easy).tier);
  const [best] = candidatesFor("auto", route(hard).tier);
  const endOf = (c: { provider: (typeof providers)[number] }) => providers.indexOf(c.provider) + 1;
  const name = (c: { provider: (typeof providers)[number] }) => PROVIDER_INFO[c.provider].label;
  return {
    ends,
    scenarios: [
      {
        pick: t("Simple question", "Pergunta simples"),
        prompt: easy,
        end: endOf(first),
        result: t(`A small model is enough, so it goes to ${name(first)}, which has a free tier.`, `Um modelo pequeno chega, por isso vai para a ${name(first)}, que tem um plano gratuito.`),
      },
      {
        pick: t("Same question again", "A mesma pergunta"),
        prompt: easy,
        end: 0,
        result: t("Already answered. It comes from the cache and no provider is called.", "Já foi respondida. Vem da cache e nenhum provider é chamado."),
      },
      {
        pick: t("Hard question", "Pergunta difícil"),
        prompt: hard,
        end: endOf(best),
        result: t(`This needs a stronger model, so it goes to ${name(best)}.`, `Precisa de um modelo mais forte, por isso vai para a ${name(best)}.`),
      },
      {
        pick: t("Provider down", "Provider em baixo"),
        prompt: easy,
        end: endOf(second),
        result: t(`${name(first)} does not answer, so ${name(second)} takes over. Your app sees no error.`, `A ${name(first)} não responde, por isso segue para o ${name(second)}. A tua app não vê nenhum erro.`),
      },
    ],
  };
}

export default async function Home() {
  const session = await auth();
  if (session?.user) redirect("/dashboard");
  const { t } = await getPrefs();

  const facts = [
    [t("Repeats cost nothing", "As repetições não custam nada"), t("An identical request is answered from your private cache for 7 days.", "Um pedido igual é respondido pela tua cache privada durante 7 dias.")],
    [t("You keep your keys", "As chaves são tuas"), t("Use your own Gemini, Groq, OpenAI or Anthropic keys. You pay each provider directly.", "Usa as tuas chaves do Gemini, Groq, OpenAI ou Anthropic. Pagas diretamente a cada provider.")],
    [t("Prompts are never stored", "Os prompts nunca são guardados"), t("Only a hash of the request is kept. Keys and cached answers are encrypted.", "Só fica um hash do pedido. As chaves e as respostas em cache são encriptadas.")],
    [t("You see what you saved", "Vês quanto poupaste"), t("Requests, tokens and estimated dollars, updated as your app runs.", "Pedidos, tokens e dólares estimados, atualizados enquanto a tua app trabalha.")],
  ];

  async function start() {
    "use server";
    await signIn("github", { redirectTo: "/dashboard" });
  }

  return (
    <>
      <header className="band hero">
        <div className="site-nav">
          <Link href="/" className="brand">
            <Mark size={32} /> MegaBrain
          </Link>
          <nav aria-label={t("Site", "Site")}>
            <a className="optional" href="#connect">{t("How to connect", "Como ligar")}</a>
            <a className="optional" href="#self-host">{t("Run it yourself", "Correr no teu computador")}</a>
            <a href="https://github.com/VidiPT89/MegaBrain">GitHub</a>
          </nav>
        </div>
        <div className="hero-grid">
          <div className="hero-text">
            <h1>{t("Stop paying twice for the same answer", "Não pagues duas vezes pela mesma resposta")}</h1>
            <p>
              {t(
                "MegaBrain sits between your app and the AI providers. It reuses answers you already paid for and sends each new question to the cheapest model that can handle it.",
                "O MegaBrain fica entre a tua app e os providers de IA. Reutiliza respostas que já pagaste e envia cada pergunta nova para o modelo mais barato que a consegue resolver.",
              )}
            </p>
            <form action={start}>
              <button type="submit" className="btn dark">
                <GitHubIcon /> {t("Sign in with GitHub", "Entrar com o GitHub")}
              </button>
            </form>
            <small>{t("Gemini and Groq have free tiers, so you can start without a credit card.", "O Gemini e a Groq têm planos gratuitos, por isso podes começar sem cartão de crédito.")}</small>
          </div>
          <RouteDemo {...demo(t)} />
        </div>
      </header>

      <main>
        <section id="connect" className="band block">
          <div className="two">
            <div>
              <h2>{t("Change the address, keep your code", "Muda o endereço, mantém o código")}</h2>
              <p>
                {t(
                  "It speaks the OpenAI and Anthropic APIs, streaming included. Point your SDK at MegaBrain and use a personal token as the key.",
                  "Fala as APIs da OpenAI e da Anthropic, com streaming incluído. Aponta o teu SDK para o MegaBrain e usa um token pessoal como chave.",
                )}
              </p>
            </div>
            <Snippets />
          </div>
        </section>

        <section className="band block facts">
          <div>
            <h2>{t("Built to spend less, safely", "Feito para gastar menos, em segurança")}</h2>
            <ul>
              {facts.map(([title, text]) => (
                <li key={title}>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="self-host" className="band block own">
          <div className="two">
            <div>
              <h2>{t("Or run it on your own machine", "Ou corre-o no teu computador")}</h2>
              <p>{t("The open source CLI is the same proxy, and it can use local models through Ollama.", "O CLI de código aberto é o mesmo proxy e pode usar modelos locais através do Ollama.")}</p>
            </div>
            <div className="command">
              <code>{INSTALL}</code>
              <CopyButton text={INSTALL} />
            </div>
          </div>
        </section>
      </main>

      <footer className="band footer">
        <div>
          <span>MegaBrain</span>
          <nav aria-label={t("Footer", "Rodapé")}>
            <a href="https://github.com/VidiPT89/MegaBrain">GitHub</a>
            <a href="https://www.npmjs.com/package/megabrain-cli">npm</a>
            <Link href="/privacy">{t("Privacy", "Privacidade")}</Link>
            <a href="https://ividi.dev">ividi.dev</a>
          </nav>
        </div>
      </footer>
    </>
  );
}
