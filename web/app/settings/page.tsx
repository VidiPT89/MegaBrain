import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import SettingsClient from "./SettingsClient";

export const metadata: Metadata = { title: "Settings" };

async function signOutHome() {
  "use server";
  await signOut({ redirectTo: "/" });
}

export default async function SettingsPage() {
  const session = await auth();
  if (!session?.user) redirect("/");
  return (
    <main className="flex-1 max-w-xl mx-auto w-full px-6 py-12 space-y-6">
      <div className="mb-fade-in">
        <Link href="/dashboard" className="mb-link text-sm">
          ← Dashboard
        </Link>
        <h1 className="text-2xl font-bold mt-4">Settings</h1>
      </div>
      <SettingsClient signOut={signOutHome} />
    </main>
  );
}
