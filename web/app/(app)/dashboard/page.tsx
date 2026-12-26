import { pageTitle } from "@/lib/prefs";
import Overview from "./Overview";

export const generateMetadata = () => pageTitle("Overview", "Resumo");

export default function Page() {
  return <Overview />;
}
