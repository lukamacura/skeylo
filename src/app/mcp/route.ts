// Skeylo OS MCP server: Claude ga dodaje kao custom connector (https://www.skeylo.com/mcp).
// Prijava ide preko Supabase OAuth 2.1 servera (stranica /os/oauth/consent), a svaki
// zahtev radi sa tokenom te osobe i istim RLS pravilima kao OS. Kod je u src/lib/os-mcp,
// uputstvo i lista provere u docs/os/MCP.md.
import { handleMcp } from "@/lib/os-mcp/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = handleMcp;
export const POST = handleMcp;
export const DELETE = handleMcp;
