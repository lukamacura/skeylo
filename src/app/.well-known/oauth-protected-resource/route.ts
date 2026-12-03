// RFC 9728 metapodaci za /mcp: Claude odavde saznaje da se prijava radi preko
// Supabase OAuth 2.1 servera ovog projekta. Ista adresa sa /mcp na kraju je u mcp/route.ts.
import { originOf, resourceMetadata } from "@/lib/os-mcp/server";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return Response.json(resourceMetadata(originOf(req)), {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
