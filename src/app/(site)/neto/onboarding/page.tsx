import type { Metadata } from "next";
import localFont from "next/font/local";
import OnboardingDeck from "@/components/site/neto/onboarding/OnboardingDeck";

/* Neto's onboarding call: the 3-month pilot month by month, the team, how
   we work, the stores, marketing, the app and the ERP, what we need and
   next steps, with an appendix for the IT team. Same type as the offers,
   from the same local files (next/font/google trips Turbopack, see
   /neto). */
const rubik = localFont({
  src: [
    { path: "../fonts/Rubik.woff2", weight: "300 900", style: "normal" },
    { path: "../fonts/Rubik-Italic.woff2", weight: "300 900", style: "italic" },
  ],
  variable: "--font-neto",
  display: "swap",
});

const plexMono = localFont({
  src: [
    {
      path: "../fonts/IBMPlexMono-Regular.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../fonts/IBMPlexMono-SemiBold.woff2",
      weight: "600",
      style: "normal",
    },
  ],
  variable: "--font-neto-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Neto onboarding",
  description: "Potrebna je lozinka.",
  robots: { index: false, follow: false, nocache: true },
};

export default function NetoOnboardingPage() {
  return (
    <OnboardingDeck fontClass={`${rubik.variable} ${plexMono.variable}`} />
  );
}
