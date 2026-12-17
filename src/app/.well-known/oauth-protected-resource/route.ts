// RFC 9728 metapodaci za /mcp: Claude odavde saznaje da se prijava radi preko
// Supabase OAuth 2.1 servera ovog projekta. Ista adresa sa /mcp na kraju je u mcp/route.ts.
import { originOf, resourceMetadata2 } from "@/lib/os-mcp2/server";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return Response.json(resourceMetadata2(originOf(req), "/mcp"), {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
