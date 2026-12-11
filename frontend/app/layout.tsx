import type { Metadata } from "next";
import { Suspense } from "react";
import { Archivo, IBM_Plex_Mono, Newsreader } from "next/font/google";
import "./globals.css";
import { GlassNav, ShellInset } from "@/components/glass-nav";
import { SessionProvider } from "@/components/session-provider";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

const archivo = Archivo({
  subsets: ["latin"],
  variable: "--font-archivo",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-newsreader",
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "PayNet",
  description: "Move rupees between your accounts on this computer. No real money moves.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${archivo.variable} ${newsreader.variable} ${plexMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-graphite-950 text-fog-100">
        <SessionProvider>
          <Suspense fallback={<div className="h-14" />}>
            <SiteHeader />
          </Suspense>
          <ShellInset>
            <main>{children}</main>
            <SiteFooter />
          </ShellInset>
          <GlassNav />
        </SessionProvider>
      </body>
    </html>
  );
}
