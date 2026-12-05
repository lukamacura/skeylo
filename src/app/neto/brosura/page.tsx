import type { Metadata } from "next";
import localFont from "next/font/local";
import Brosura from "@/components/site/neto/brosura/Brosura";

/* The Neto offer on four A4 sheets, for print: Neto OS (the ERP), the
   knowledge base and how it finds things (RAG), and the whole offer with
   its price. Outside the (site) group, so no site header or footer ends up
   on paper. Same type as the decks, from the same local files. */
const rubik = localFont({
  src: [
    {
      path: "../../(site)/neto/fonts/Rubik.woff2",
      weight: "300 900",
      style: "normal",
    },
    {
      path: "../../(site)/neto/fonts/Rubik-Italic.woff2",
      weight: "300 900",
      style: "italic",
    },
  ],
  variable: "--font-neto",
  display: "block",
});

const plexMono = localFont({
  src: [
    {
      path: "../../(site)/neto/fonts/IBMPlexMono-Regular.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../(site)/neto/fonts/IBMPlexMono-SemiBold.woff2",
      weight: "600",
      style: "normal",
    },
  ],
  variable: "--font-neto-mono",
  display: "block",
});

export const metadata: Metadata = {
  title: "Neto OS · brošura",
  description: "Potrebna je lozinka.",
  robots: { index: false, follow: false, nocache: true },
};

export default function NetoBrosuraPage() {
  return <Brosura fontClass={`${rubik.variable} ${plexMono.variable}`} />;
}
