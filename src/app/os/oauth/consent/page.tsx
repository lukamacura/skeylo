// /os/oauth/consent — Supabase OAuth 2.1 server šalje ovde kad Claude traži pristup
// (Authentication → OAuth Server → Authorization Path). Prijava je ista kao u OS-u i deli
// sesiju sa njim (isti storageKey), pa je ulogovan član tima odmah na ekranu Dozvoli/Odbij.
// Van grupe (site): bez headera i footera sajta.
import type { Metadata } from "next";
import { Suspense } from "react";
import Consent from "./Consent";

export const metadata: Metadata = {
  title: "Povezivanje sa Claude-om",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#0b0806] px-5 py-10 text-[#f4ebdc]">
      <Suspense>
        <Consent />
      </Suspense>
    </main>
  );
}
