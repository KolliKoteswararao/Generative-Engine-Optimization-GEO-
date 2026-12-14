import type { Metadata, Viewport } from "next";
import { Geist, JetBrains_Mono } from "next/font/google";
import { connection } from "next/server";
import { MotionProvider } from "@/components/motion-provider";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

export const metadata: Metadata = {
  title: "GEO Radar — see if AI recommends your brand",
  description:
    "GEO Radar asks ChatGPT and Gemini the questions your buyers ask, tracks who gets recommended, and gives you the exact fixes to get named.",
};

export const viewport: Viewport = {
  themeColor: "#09090b",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The CSP nonce is new on every request, so no page can be prerendered.
  await connection();
  return (
    <html lang="en" className={`${geist.variable} ${jetbrains.variable}`}>
      <body className="min-h-dvh">
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
