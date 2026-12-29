// Podaci izveštaja za javni link /crm/<klijent>/izvestaj/<id> (stranica i njena slika).
// docs/os/report-link.sql: server nema pristup os.docs, samo ova četiri polja.
import "server-only";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { CRM_CLIENTS } from "@/lib/crm-clients";

export type LinkedReport = {
  title?: string;
  monthId?: string;
  loom?: string;
  chunks?: number;
};

export const isCrmClient = (client: string) =>
  Object.hasOwn(CRM_CLIENTS, client);

export const reportTitle = (r: LinkedReport) =>
  (r.title || "").replace(/\s+/g, " ").trim() || "Izveštaj";

export async function getLinkedReport(
  client: string,
  id: string,
): Promise<LinkedReport | null> {
  const { data, error } = await supabaseAdmin
    .schema("os")
    .rpc("report_link_get", { p_client: CRM_CLIENTS[client], p_id: id });
  if (error) console.error("[izvestaj]", error.message);
  return (data as LinkedReport | null) ?? null;
}
