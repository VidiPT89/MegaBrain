import type { Metadata } from "next";
import Connect from "./Connect";

export const metadata: Metadata = { title: "Connect" };

export default function Page() {
  return <Connect />;
}
