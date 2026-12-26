import { pageTitle } from "@/lib/prefs";
import Connect from "./Connect";

export const generateMetadata = () => pageTitle("Connect", "Ligar");

export default function Page() {
  return <Connect />;
}
