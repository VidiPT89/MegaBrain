import { pageTitle } from "@/lib/prefs";
import SettingsPage from "./SettingsPage";

export const generateMetadata = () => pageTitle("Settings", "Definições");

export default function Page() {
  return <SettingsPage />;
}
