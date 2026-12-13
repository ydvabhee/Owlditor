import type { Metadata } from "next";
import type { ReactNode } from "react";
// Self-hosted fonts (work offline at the venue): Instrument Sans for UI, Newsreader for contract text (DESIGN §3).
import "@fontsource/instrument-sans/latin-400.css";
import "@fontsource/instrument-sans/latin-500.css";
import "@fontsource/instrument-sans/latin-600.css";
import "@fontsource/newsreader/latin-400.css";
import "@fontsource/newsreader/latin-500.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Owlditor — every contract, audited before it bills",
  description: "Reads a signed contract, builds the Stripe billing, and crash-tests 12 months of invoices before billing can go live.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
