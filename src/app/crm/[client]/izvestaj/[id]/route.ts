// /crm/<klijent>/izvestaj/<id>: link izveštaja koji se šalje klijentu („Kopiraj izveštaj“ u OS-u).
// CRM koristi hash rute, a deo posle # nikad ne stigne do servera, pa WhatsApp, Viber i Slack
// ne bi znali o kom izveštaju je reč. Ova stranica im daje naziv i sliku iz Loom-a, a
// klijenta odmah prebaci na izveštaj u CRM-u (tamo i dalje važi prijava).
// Bez prijave se vide samo naziv izveštaja i slika videa; sadržaj nikad.
import { supabaseAdmin } from "@/lib/supabase-admin";
import { CRM_CLIENTS } from "@/lib/crm-clients";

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

/* slika videa; null ako je nema ili servis ne odgovori na vreme */
async function videoImage(url: string): Promise<string | null> {
  const yt =
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/))([\w-]{11})/.exec(
      url,
    );
  if (yt) return `https://i.ytimg.com/vi/${yt[1]}/hqdefault.jpg`;

  const loom = /loom\.com\/(?:share|embed)\/([0-9a-z]{10,})/i.exec(url);
  if (!loom) return null;
  try {
    const signal = AbortSignal.timeout(3000);
    const r = await fetch(
      `https://www.loom.com/v1/oembed?url=https://www.loom.com/share/${loom[1]}`,
      { signal, cache: "no-store" },
    );
    if (!r.ok) return null;
    const thumb = (await r.json()).thumbnail_url;
    if (typeof thumb !== "string" || !thumb.startsWith("https://cdn.loom.com/"))
      return null;
    // Loom daje GIF od preko 1 MB, što WhatsApp ne prikaže; ista slika postoji i kao mali JPG
    const jpg = thumb.replace(/\.gif$/, ".jpg");
    const h = await fetch(jpg, { method: "HEAD", signal, cache: "no-store" });
    return h.ok ? jpg : null;
  } catch {
    return null;
  }
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ client: string; id: string }> },
) {
  const { client, id } = await params;
  if (!Object.hasOwn(CRM_CLIENTS, client))
    return new Response("Not found", { status: 404 });

  // docs/os/report-link.sql: server nema pristup os.docs, samo ova četiri polja
  const { data, error } = await supabaseAdmin
    .schema("os")
    .rpc("report_link_get", { p_client: CRM_CLIENTS[client], p_id: id });
  if (error) console.error("[izvestaj]", error.message);

  const r = data as {
    title?: string;
    monthId?: string;
    loom?: string;
    chunks?: number;
  } | null;
  // obrisan ili nepoznat izveštaj: samo CRM
  if (!r?.monthId)
    return new Response(null, {
      status: 307,
      headers: { Location: `/crm/${client}` },
    });

  const type = r.chunks === 0 ? "loom" : "pisani"; // isto kao hasDoc u OS-u i CRM-u
  const to = `/crm/${client}#reporting.${encodeURIComponent(r.monthId)}.${type}.${encodeURIComponent(id)}`;
  const origin = new URL(req.url).origin;
  const image =
    (await videoImage(r.loom || "")) ||
    `${origin}/crm-app/img/link-${client}.jpg`;
  const title = esc(r.title || "Izveštaj");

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
