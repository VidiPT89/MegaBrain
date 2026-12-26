import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import Shell from "./Shell";

async function signOutHome() {
  "use server";
  await signOut({ redirectTo: "/" });
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/");
  return (
    <Shell name={session.user.name ?? session.user.email ?? "GitHub"} signOut={signOutHome}>
      {children}
    </Shell>
  );
}
