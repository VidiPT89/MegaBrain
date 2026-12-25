import { auth, signIn } from "@/auth";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import UsageSnippet from "./UsageSnippet";

const FEATURES = [
  { icon: "⚡", title: "Response cache", desc: "The exact same request is answered instantly, without paying for it twice." },
  { icon: "◆", title: "Cost-tier routing", desc: "Ask for the “auto” model and each prompt goes to the cheapest provider that can handle it." },
  { icon: "◎", title: "Bring your own key", desc: "Gemini, Groq, OpenAI or Anthropic. Your keys, your usage, your bill." },
  { icon: "▤", title: "Live dashboard", desc: "Requests, cache hit rate, tokens and estimated dollars saved." },
];

export default async function Home() {
  const session = await auth();
  if (session?.user) redirect("/dashboard");

  return (
    <>
      <main className="flex-1 flex flex-col items-center gap-14 px-6 pt-20 pb-16 text-center">
        <div className="space-y-5 max-w-xl mb-fade-in">
          <Image
            src="/icon.png"
            alt=""
            width={64}
            height={64}
            priority
            className="rounded-2xl mx-auto"
            style={{ boxShadow: "0 0 40px -6px var(--glow)" }}
          />
          <h1 className="text-5xl font-bold tracking-tight">
            <span className="mb-shimmer-text">MegaBrain</span>
          </h1>
          <p className="text-lg opacity-90">
            Cut your LLM spend without changing your code. A drop-in proxy for the OpenAI and Anthropic APIs that caches
            repeated requests, routes each prompt by cost and shows what you saved.
          </p>

          <form
            action={async () => {
              "use server";
              await signIn("github", { redirectTo: "/dashboard" });
            }}
          >
            <button type="submit" className="mb-btn text-base px-8 py-3">
              Sign in with GitHub
            </button>
          </form>

          <p className="text-sm opacity-70 max-w-md mx-auto">
            Gemini and Groq have free tiers, so you can try it without a credit card. Keys and cached answers are
            encrypted at rest, and prompts are never stored.
          </p>
        </div>

        <section aria-labelledby="how" className="max-w-2xl w-full min-w-0 space-y-3">
          <h2 id="how" className="font-semibold">
            Two lines to switch
          </h2>
          <UsageSnippet />
        </section>

        <section aria-label="Features" className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl w-full text-left">
          {FEATURES.map((f, i) => (
            <div key={f.title} className="mb-card mb-card-hover p-5 mb-fade-in" style={{ animationDelay: `${120 + i * 80}ms` }}>
              <div aria-hidden className="text-xl mb-2" style={{ color: "var(--orange)" }}>
                {f.icon}
              </div>
              <h2 className="font-semibold text-sm">{f.title}</h2>
              <p className="text-sm opacity-70 mt-1">{f.desc}</p>
            </div>
          ))}
        </section>

        <section className="max-w-xl w-full min-w-0 space-y-3">
          <h2 className="font-semibold">Prefer to run it yourself?</h2>
          <p className="text-sm opacity-70">The open source CLI runs the same proxy on your machine, with local models through Ollama.</p>
          <code className="mb-code" tabIndex={0} aria-label="Install command">
            npm install -g megabrain-cli && megabrain init
          </code>
        </section>
      </main>
      <footer className="px-6 pb-10 text-center text-sm flex flex-wrap justify-center gap-x-5 gap-y-2">
        <a className="mb-link" href="https://github.com/VidiPT89/MegaBrain">GitHub</a>
        <a className="mb-link" href="https://www.npmjs.com/package/megabrain-cli">npm</a>
        <Link className="mb-link" href="/privacy">Privacy</Link>
        <a className="mb-link" href="https://ividi.dev">ividi.dev</a>
      </footer>
    </>
  );
}
