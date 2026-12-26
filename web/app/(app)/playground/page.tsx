import type { Metadata } from "next";
import Playground from "./Playground";

export const metadata: Metadata = { title: "Playground" };

export default function Page() {
  return <Playground />;
}
