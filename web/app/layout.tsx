import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://megabrain.ividi.dev"),
  title: { default: "MegaBrain", template: "%s · MegaBrain" },
  description: "Cut your LLM spend with your own API keys: response caching, cost-tier routing and a live savings dashboard.",
  openGraph: { type: "website", siteName: "MegaBrain", url: "/", images: ["/icon.png"] },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
