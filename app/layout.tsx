import fs from "node:fs";
import path from "node:path";
import type { Metadata, Viewport } from "next";
import "../styles/globals.css";
import Footer from "./components/Footer";
import Head from "./components/Head";
import Header from "./components/Header";
import ClarityAnalytics from "./components/ClarityAnalytics";
import ScrollToTop from "./components/ScrollToTop";
import UpdateNotice from "./components/UpdateNotice";
import OfflineSaver from "./components/offline/OfflineSaver";
import { sans, serif } from "./fonts";
import { verificationMetadata } from "./lib/seo/verification.mjs";

export const metadata: Metadata = {
  title: {
    default: "Moedim.dev - Appointed Times",
    template: "%s — Moedim.dev",
  },
  description: "Messianic Judaism and beyond",
  metadataBase: new URL(process.env.SITE_URL || "https://moedim.dev"),
  verification: verificationMetadata(),
  openGraph: {
    siteName: "Moedim.dev",
    type: "website",
    locale: "en_US",
    images: [{ url: "/images/icon-512.png", width: 512, height: 512, alt: "Moedim.dev shofar logo" }],
  },
  twitter: { card: "summary" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

const themeInit = fs.readFileSync(
  path.join(process.cwd(), "app/components/theme-init.js"),
  "utf8"
);

export default function RootLayout({
  children
}: {
  children: React.ReactNode
}) {

  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${serif.variable}`}>
        <head>
          <script dangerouslySetInnerHTML={{ __html: themeInit }} />
          <Head/>
        </head>
        <body className="flex min-h-screen flex-col bg-canvas font-sans text-ink antialiased">
          <a href="#main" className="skip-link">Skip to content</a>
          <ClarityAnalytics />
          <Header/>
          <main id="main" tabIndex={-1} className="site-container w-full flex-1 py-8 md:py-12 focus:outline-none">
            {children}
          </main>
          <Footer/>
          <ScrollToTop />
          <UpdateNotice />
          <OfflineSaver />
        </body>
    </html>
  );
}
