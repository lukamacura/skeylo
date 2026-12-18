// Skeylo OS MCP v2: isti tok kao v1 (token → osoba iz tima → odgovor), ali sa niskim nivoom
// SDK-a, da definicije alata budu tačno onakve kakve su napisane (bez $schema) i da se meri
// trajanje i veličina svakog odgovora (os.mcp_log, kolone ms i chars).
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { authenticate, OsError } from "@/lib/os-mcp/os";
import { Ctx } from "./ctx";
import { callTool, instructions, TOOLS, WRITE_TOOLS } from "./tools";

export const MCP2_VERSION = "2.1.0";

/* Upis je uključen. Gašenje u hitnom slučaju: OS_MCP_WRITE=0 na Vercelu pa redeploy
   (alati za upis se tada ne prikazuju Claude-u). */
export const writeEnabled = () => process.env.OS_MCP_WRITE !== "0";

/* javna adresa sajta (iza Vercel proxy-ja) */
export function originOf(req: Request): string {
  const h = req.headers;
  const host =
    h.get("x-forwarded-host") || h.get("host") || new URL(req.url).host;
  const proto =
    h.get("x-forwarded-proto") ||
    (/^(localhost|127\.|\[::1\])/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

function json(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

/* da li zahtev sadrži initialize (samo tada treba uputstvo sa imenima iz baze) */
async function wantsInit(req: Request): Promise<boolean> {
  if (req.method !== "POST") return false;
  try {
    const b = await req.clone().json();
    const list = Array.isArray(b) ? b : [b];
    return list.some((m) => m && m.method === "initialize");
  } catch {
    return false;
  }
}

/* path = adresa ovog servera (/mcp) */
export async function handleMcp2(
  req: Request,
  path: string,
): Promise<Response> {
  const origin = originOf(req);
  const meta = `${origin}/.well-known/oauth-protected-resource${path}`;
  const challenge = {
    "WWW-Authenticate": `Bearer resource_metadata="${meta}"`,
  };
  const token = /^Bearer\s+(\S+)$/i.exec(
    req.headers.get("authorization") || "",
  )?.[1];
  if (!token)
    return json(
      401,
      { error: "invalid_token", error_description: "Sign-in required." },
      challenge,
    );

  let auth;
  try {
    auth = await authenticate(token);
  } catch (e) {
    console.error("[mcp2] auth", e);
    return json(503, {
      error: "temporarily_unavailable",
      error_description: "The OS database is not responding.",
    });
  }
  if (!auth.ok)
    return json(
      auth.status,
      {
        error: auth.status === 401 ? "invalid_token" : "insufficient_scope",
        error_description:
          auth.status === 401
            ? "Sign-in expired."
            : "No access: this account is not on the Skeylo team.",
      },
      auth.status === 401
        ? {
            "WWW-Authenticate": `${challenge["WWW-Authenticate"]}, error="invalid_token"`,
          }
        : {},
    );

  const x = new Ctx(auth.me);
  const canWrite = writeEnabled();
  const tools = TOOLS.filter((t) => canWrite || !WRITE_TOOLS.has(t.name));
  const server = new Server(
    { name: "skeylo-os", title: "Skeylo OS", version: MCP2_VERSION },
    {
      capabilities: { tools: {} },
      instructions: (await wantsInit(req))
        ? (await instructions(x)) +
          (canWrite ? "" : "\nWrites are switched off for now.")
        : undefined,
    },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools as never,
  }));
  server.setRequestHandler(CallToolRequestSchema, async (r) => {
    const name = r.params.name;
    const args = (r.params.arguments || {}) as Record<string, unknown>;
    const t0 = Date.now();
    let text: string;
    let isError = false;
    let entity: string | undefined;
    try {
      if (!tools.some((t) => t.name === name))
        throw new OsError(`Unknown tool ${name}.`);
      const out = await callTool(name, args, x);
      text = out.text;
      entity = out.entity;
    } catch (e) {
      isError = true;
      if (e instanceof OsError) text = JSON.stringify({ error: e.message });
      else {
        console.error("[mcp2]", name, e);
        text = JSON.stringify({
          error:
            "OS error: " +
            String((e as { message?: string })?.message || e).slice(0, 300),
        });
      }
    }
    // trajanje i veličina odgovora (posle migracije mcp_v2; pre nje se tiho preskače)
    try {
      const row = {
        p_tool: name,
        p_entity:
          entity || (typeof args.entity === "string" ? args.entity : null),
        p_ms: Date.now() - t0,
        p_chars: text.length,
        p_error: isError,
      };
      // kako se čita dug tekst (os_get part/outline/section/max_chars), posle
      // docs/os/mcp-log-args.sql; bez te migracije red se upiše kao ranije, bez args
      const la = logArgs(args);
      const r = await x.sb.rpc(
        "mcp_log_call",
        la ? { ...row, p_args: la } : row,
      );
      if (la && r?.error) await x.sb.rpc("mcp_log_call", row);
    } catch {
      // log nije bitan za odgovor
    }
    return {
      content: [{ type: "text" as const, text }],
      ...(isError ? { isError: true } : {}),
    };
  });

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req, {
      authInfo: {
        token,
        clientId: auth.me.oauthClient || "",
        scopes: [],
        extra: { slug: auth.me.slug },
      },
    });
  } finally {
    void server.close().catch(() => {});
  }
}

/* parametri čitanja dugog teksta za os.mcp_log.args; null kad ih nema */
function logArgs(a: Record<string, unknown>) {
  const o: Record<string, unknown> = {};
  for (const k of ["part", "outline", "section", "max_chars"])
    if (a[k] !== undefined && a[k] !== null && a[k] !== false && a[k] !== "")
      o[k] = typeof a[k] === "string" ? String(a[k]).slice(0, 120) : a[k];
  return Object.keys(o).length ? o : null;
}

/* RFC 9728 metapodaci za resurs na putanji path */
export function resourceMetadata2(origin: string, path: string) {
  return {
    resource: `${origin}${path}`,
    authorization_servers: [`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`],
    bearer_methods_supported: ["header"],
    resource_name: "Skeylo OS",
    resource_documentation: `${origin}/os`,
  };
}
