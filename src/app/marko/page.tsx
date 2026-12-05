import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import MarkoDeck from "@/components/site/marko/MarkoDeck";

/* The catalogue it pitches is black and acid lime with tall condensed
   headlines, so the deck wears the same: Anton for the headlines, Inter
   for the copy, JetBrains Mono for the small tracked labels. Local files
   (next/font/google trips Turbopack), latin + latin-ext for š, đ, č, ć, ž.
   OFL next to them. */
const anton = localFont({
  src: "./fonts/Anton.woff2",
  weight: "400",
  variable: "--font-mr-display",
  display: "swap",
});

const inter = localFont({
  src: "./fonts/Inter.woff2",
  weight: "400 800",
  variable: "--font-mr-body",
  display: "swap",
});

const jetbrains = localFont({
  src: "./fonts/JetBrainsMono.woff2",
  weight: "100 800",
  variable: "--font-mr-mono",
  display: "swap",
});

const TITLE = "Katalog za Marka · Ponuda";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: "Brzi mobilni affiliate katalog, admin panel i održavanje.",
  robots: { index: false, follow: false, nocache: true },
};

export const viewport: Viewport = { themeColor: "#0A0A0A" };

export default function MarkoOfferPage() {
  return (
    <MarkoDeck
      fontClass={`${anton.variable} ${inter.variable} ${jetbrains.variable}`}
    />
  );
}
