// Skeylo OS MCP server: Claude ga dodaje kao custom connector (https://www.skeylo.com/mcp).
// Prijava ide preko Supabase OAuth 2.1 servera (stranica /os/oauth/consent), a svaki
// zahtev radi sa tokenom te osobe i istim RLS pravilima kao OS. Od 17. 12. 2026 ovde radi
// v2 (9 alata nad registrom, src/lib/os-mcp2); uputstvo i provere u docs/os/MCP-v2.md.
import { handleMcp2 } from "@/lib/os-mcp2/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const handle = (req: Request) => handleMcp2(req, "/mcp");
export const GET = handle;
export const POST = handle;
export const DELETE = handle;
