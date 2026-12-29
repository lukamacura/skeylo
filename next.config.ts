import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

const nextConfig: NextConfig = {
  // Fontovi i znak za naslovnu sliku izveštaja (src/lib/report-card) idu uz serversku funkciju.
  outputFileTracingIncludes: {
    "/crm/**": ["./src/lib/report-card/*.{ttf,png}"],
  },
  // Fajlovi editora za crteže: nazivi u assets sadrže hash, a fontovi se menjaju samo sa
  // novom verzijom Excalidraw-a. Bez ovoga bi se svi proveravali pri svakom otvaranju.
  async headers() {
    return [
      {
        source: "/os-app/draw/assets/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/os-app/draw/fonts/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }],
      },
      // Fontovi OS-a i CRM-a (fonts.css): menjaju se samo sa novim imenom fajla.
      {
        source: "/os-app/fonts/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }],
      },
    ];
  },
  async redirects() {
    return [
      // Zakazivanje je bilo na /poziv pre nego što je preimenovano u sastanak.
      { source: "/poziv", destination: "/sastanak", permanent: false },
      // CRM Infinity Laser-a je sa /crm prešao na /crm/ils; stari linkovi (i #… u njima) i dalje rade.
      { source: "/crm", destination: "/crm/ils", permanent: false },
      // Neto ponude su bile na /bojan i /bojan/redizajn.
      {
        source: "/bojan/:path*",
        destination: "/neto/:path*",
        permanent: false,
      },
      // Filipov raspored (iPhone widget, WhatsApp poruke): modul Daily/Weekly Organisation (org.js).
      // ?w= i ?d= idu kroz (/os?w=next#weekly); app.js ih na startu prebaci u hash.
      {
        source: "/os/daily",
        destination: "/os#daily",
        permanent: false,
      },
      {
        source: "/os/weekly",
        destination: "/os#weekly",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return [
      // Skeylo OS je samostalna aplikacija u public/os-app (hash rute).
      { source: "/os", destination: "/os-app/index.html" },
      // CRM klijenata čita iste podatke iz OS-a. Isti app.js, svaki klijent svoja adresa i tema:
      // Infinity Laser = public/crm-app, Neto = public/crm-app/neto (scripts/crm-theme.mjs).
      { source: "/crm/ils", destination: "/crm-app/index.html" },
      { source: "/crm/neto", destination: "/crm-app/neto/index.html" },
      // Upload-ovi iz OS-a: app.js ih čuva kao "/_blob/<id>".
      ...(supabaseUrl
        ? [
            {
              source: "/_blob/:id",
              destination: `${supabaseUrl}/storage/v1/object/public/os-assets/:id`,
            },
          ]
        : []),
    ];
  },
};

export default nextConfig;
