// RFC 9728 metapodaci za resurs /mcp (adresa iz WWW-Authenticate odgovora MCP servera).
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
