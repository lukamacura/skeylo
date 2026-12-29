// Slika za pregled linka izveštaja: naziv u dizajnu klijenta (src/lib/report-card/card.tsx).
import { reportCard } from "@/lib/report-card/card";
import { getLinkedReport, isCrmClient, reportTitle } from "@/lib/report-link";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ client: string; id: string }> },
) {
  const { client, id } = await params;
  if (!isCrmClient(client)) return new Response("Not found", { status: 404 });
  try {
    const r = await getLinkedReport(client, id);
    if (r)
      return new Response(await reportCard(client, reportTitle(r)), {
        headers: {
          "Content-Type": "image/png",
          // adresa nosi ?v= iz naziva, pa promena naziva odmah daje novu sliku
          "Cache-Control": "public, max-age=3600, s-maxage=86400",
        },
      });
  } catch (e) {
    console.error("[izvestaj/slika]", e);
  }
  // rezerva: samo logo klijenta
  return new Response(null, {
    status: 307,
    headers: { Location: `/crm-app/img/link-${client}.jpg` },
  });
}
