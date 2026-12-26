import { pageTitle } from "@/lib/prefs";
import Activity from "./Activity";

export const generateMetadata = () => pageTitle("Activity", "Atividade");

export default function Page() {
  return <Activity />;
}
