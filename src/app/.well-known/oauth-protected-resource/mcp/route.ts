// RFC 9728 metapodaci za resurs /mcp (adresa iz WWW-Authenticate odgovora MCP servera).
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
