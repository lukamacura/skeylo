// /crm/<klijent>/izvestaj/<id>: link izveštaja koji se šalje klijentu („Kopiraj izveštaj“ u OS-u).
// CRM koristi hash rute, a deo posle # nikad ne stigne do servera, pa WhatsApp, Viber i Slack
// ne bi znali o kom izveštaju je reč. Ova stranica im daje naziv i naslovnu sliku (slika/), a
// klijenta odmah prebaci na izveštaj u CRM-u (tamo i dalje važi prijava).
// Bez prijave se vide samo naziv izveštaja; sadržaj nikad.
import { createHash } from "node:crypto";
import { getLinkedReport, isCrmClient, reportTitle } from "@/lib/report-link";

export const dynamic = "force-dynamic";

const NAMES: Record<string, string> = {
  ils: "Infinity Laser",
  neto: "Neto Market",
};

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

export async function GET(
  req: Request,
  { params }: { params: Promise<{ client: string; id: string }> },
) {
  const { client, id } = await params;
  if (!isCrmClient(client)) return new Response("Not found", { status: 404 });

  const r = await getLinkedReport(client, id);
  // obrisan ili nepoznat izveštaj: samo CRM
  if (!r?.monthId)
    return new Response(null, {
      status: 307,
      headers: { Location: `/crm/${client}` },
    });

  const type = r.chunks === 0 ? "loom" : "pisani"; // isto kao hasDoc u OS-u i CRM-u
  const to = `/crm/${client}#reporting.${encodeURIComponent(r.monthId)}.${type}.${encodeURIComponent(id)}`;
  const origin = new URL(req.url).origin;
  const name = reportTitle(r);
  const v = createHash("sha1").update(name).digest("hex").slice(0, 8);
  const image = `${origin}/crm/${client}/izvestaj/${encodeURIComponent(id)}/slika?v=${v}`;
  const title = esc(name);

  return new Response(
    `<!doctype html>
<html lang="sr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="robots" content="noindex">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${esc(NAMES[client] || "Skeylo")}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<style>html{background:#140a0e}a{color:#fff;font:16px sans-serif}</style>
<script>location.replace(${JSON.stringify(to).replace(/</g, "\\u003c")})</script>
</head><body><noscript><a href="${esc(to)}">Otvori izveštaj</a></noscript></body></html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  );
}
