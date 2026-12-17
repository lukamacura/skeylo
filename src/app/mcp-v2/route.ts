// Skeylo OS MCP v2 (9 alata nad registrom, docs/os/MCP-v2.md). Dok prolazi proveru radi na
// ovoj adresi, povezan samo kod Luke; posle toga ga služi i /mcp.
import { handleMcp2 } from "@/lib/os-mcp2/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const handle = (req: Request) => handleMcp2(req, "/mcp-v2");
export const GET = handle;
export const POST = handle;
export const DELETE = handle;
