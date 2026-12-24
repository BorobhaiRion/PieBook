import type { Metadata } from "next";
import { Libre_Franklin, Source_Serif_4 } from "next/font/google";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const franklin = Libre_Franklin({ variable: "--font-franklin", subsets: ["latin"] });
const sourceSerif = Source_Serif_4({ variable: "--font-source-serif", subsets: ["latin"], axes: ["opsz"] });

const description = "International news told in figures, each one built from a named source and checked before it is published.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "PieBook: international news in figures", template: "%s | PieBook" },
  description,
  openGraph: { siteName: "PieBook", type: "website", locale: "en_GB", description },
  twitter: { card: "summary_large_image" },
  // The code from Google Search Console, which proves the site is ours. Not a secret: it stands in every page.
  verification: { google: process.env.GOOGLE_SITE_VERIFICATION || "2LuTFFMSyts2WntKZuEv-q4dActvQ9YKenEEsHeRVPI" },
  alternates: { types: { "application/rss+xml": "/feed.xml" } },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${franklin.variable} ${sourceSerif.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
