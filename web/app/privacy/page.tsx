import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy" };

const SECTIONS = [
  {
    title: "What is stored",
    items: [
      "Your GitHub id, username, name and public email, to identify your account.",
      "Your provider API keys, encrypted (AES-256-GCM).",
      "A hash of each personal token. The token itself is shown once and never stored.",
      "Answers in the response cache, encrypted, for up to 7 days. Prompts are not stored, only a hash of the request.",
      "Usage records: time, provider, model, tier and token counts. Individual records are removed after 90 days, on your next request.",
    ],
  },
  {
    title: "Who receives your prompts",
    items: ["Only the AI provider that answers the request, using your own key. Its own privacy terms apply."],
  },
  {
    title: "Where it runs",
    items: ["The app is hosted on Vercel and the database on Neon. Sign-in uses a session cookie; there is no advertising or analytics tracking."],
  },
  {
    title: "Deleting your data",
    items: ["In Settings you can remove keys, revoke tokens, clear the cache, or delete your account and everything linked to it immediately."],
  },
];

export default function PrivacyPage() {
  return (
    <main className="flex-1 max-w-2xl mx-auto w-full px-6 py-16 space-y-8">
      <Link href="/" className="mb-link text-sm">
        ← MegaBrain
      </Link>
      <h1 className="text-3xl font-bold">Privacy</h1>
      {SECTIONS.map((section) => (
        <section key={section.title} className="space-y-2">
          <h2 className="font-semibold">{section.title}</h2>
          <ul className="list-disc pl-5 space-y-1 text-sm opacity-90">
            {section.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}
      <p className="text-sm opacity-90">
        Questions? Reach out through{" "}
        <a className="mb-link" href="https://ividi.dev">
          ividi.dev
        </a>
        .
      </p>
    </main>
  );
}
