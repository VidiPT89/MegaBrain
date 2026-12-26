import type { Metadata, Viewport } from "next";
import { Geist_Mono, Instrument_Sans, Sofia_Sans_Condensed } from "next/font/google";
import { getPrefs } from "@/lib/prefs";
import Providers from "./ui/Providers";
import "./globals.css";

const text = Instrument_Sans({ variable: "--font-text", subsets: ["latin"] });
const display = Sofia_Sans_Condensed({ variable: "--font-display", subsets: ["latin"], weight: "800" });
const mono = Geist_Mono({ variable: "--font-code", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://megabrain.ividi.dev"),
  title: { default: "MegaBrain", template: "%s · MegaBrain" },
  description: "Cut your LLM spend with your own API keys: response caching, cost-tier routing and a live savings dashboard.",
  openGraph: { type: "website", siteName: "MegaBrain", url: "/", images: ["/icon.png"] },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { lang, theme } = await getPrefs();
  return (
    <html
      lang={lang === "pt" ? "pt-PT" : "en"}
      data-theme={theme === "system" ? undefined : theme}
      className={`${text.variable} ${display.variable} ${mono.variable}`}
    >
      <body>
        <Providers lang={lang} theme={theme}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
