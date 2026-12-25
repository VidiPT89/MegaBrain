import type { Metadata } from "next";
import { auth, signOut } from "@/auth";
import { redirect } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import StatsClient from "./StatsClient";
import UsageSnippet from "../UsageSnippet";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user) redirect("/");

  return (
    <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-12 space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4 mb-fade-in">
        <div className="flex items-center gap-3">
          <Image src="/icon.png" alt="" width={40} height={40} className="rounded-xl" style={{ boxShadow: "0 0 24px -4px var(--glow)" }} />
          <div>
            <h1 className="text-2xl font-bold">
              <span className="mb-accent">MegaBrain</span>
            </h1>
            <p className="text-sm opacity-60">Signed in as {session.user.name ?? session.user.email}</p>
          </div>
        </div>
        <div className="flex gap-3 items-center">
          <Link href="/settings" className="mb-pill">
            Settings
          </Link>
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/" });
            }}
          >
            <button type="submit" className="mb-pill">
              Sign out
            </button>
          </form>
        </div>
      </header>

      <StatsClient />

      <div className="mb-card mb-card-hover mb-fade-in p-6 text-sm opacity-80 space-y-2" style={{ animationDelay: "460ms" }}>
        <p className="font-semibold opacity-100 flex items-center gap-2">
          <span className="mb-accent">▸</span> Use it from your app
        </p>
        <p>
          Create a personal token in{" "}
          <Link href="/settings#tokens" className="mb-link">
            Settings
          </Link>
          , then point your SDK here. Use <code>auto</code> as the model to let MegaBrain pick the cheapest capable one.
        </p>
        <UsageSnippet />
      </div>
    </main>
  );
}
