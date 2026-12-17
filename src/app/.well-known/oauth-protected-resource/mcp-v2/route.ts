// RFC 9728 metapodaci za resurs /mcp-v2 (adresa iz WWW-Authenticate odgovora MCP v2).
import { originOf } from "@/lib/os-mcp/server";
import { resourceMetadata2 } from "@/lib/os-mcp2/server";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return Response.json(resourceMetadata2(originOf(req), "/mcp-v2"), {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
