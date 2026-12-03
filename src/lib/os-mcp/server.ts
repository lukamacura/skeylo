// Jedan MCP zahtev: provera tokena → osoba iz tima → server sa alatima → odgovor.
// Server je bez sesije (stateless Streamable HTTP, JSON odgovori): svaki zahtev nosi
// token, pa ga Vercel može obraditi na bilo kojoj instanci.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticate } from "./os";
import { MCP_VERSION, registerTools, writeEnabled } from "./tools";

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

/* RFC 9728: gde Claude nalazi prijavu (Supabase OAuth 2.1 server) */
export function resourceMetadata(origin: string) {
  return {
    resource: `${origin}/mcp`,
    authorization_servers: [`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`],
    bearer_methods_supported: ["header"],
    resource_name: "Skeylo OS",
    resource_documentation: `${origin}/os`,
  };
}

const INSTRUCTIONS = `Skeylo OS je interni sistem agencije Skeylo: klijenti, periodi (meseci, ciklusi, projekti), skripte u Content Manageru po fazama, Final Creatives, komentari klijenata, rasporedi snimanja, izveštaji, taskovi, stranice General-a i Skeylo Finance.
Radiš kao prijavljena osoba i vidiš tačno ono što ona vidi u OS-u. Tačna imena faza, formata i klijenata uzmi iz os_info, periode iz list_periods; ne izmišljaj id-jeve.
Klijent u svom CRM-u vidi skripte, faze, komentare, kreative i izveštaje. Alati označeni sa VIDLJIVO KLIJENTU traže potvrdu korisnika pre izvršavanja.
Svaki upis vraća undo_token (24 sata) za alat undo. Šifre naloga (Vault) i kontakti modela nisu dostupni kroz ove alate.`;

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

export async function handleMcp(req: Request): Promise<Response> {
  const origin = originOf(req);
  const challenge = {
    "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`,
  };
  const token = /^Bearer\s+(\S+)$/i.exec(
    req.headers.get("authorization") || "",
  )?.[1];
  if (!token)
    return json(
      401,
      { error: "invalid_token", error_description: "Prijava je potrebna." },
      challenge,
    );

  let auth;
  try {
    auth = await authenticate(token);
  } catch (e) {
    console.error("[mcp] auth", e);
    return json(503, {
      error: "temporarily_unavailable",
      error_description: "OS baza trenutno ne odgovara.",
    });
  }
  if (!auth.ok)
    return json(
      auth.status,
      {
        error: auth.status === 401 ? "invalid_token" : "insufficient_scope",
        error_description: auth.msg,
      },
      auth.status === 401
        ? {
            "WWW-Authenticate": `${challenge["WWW-Authenticate"]}, error="invalid_token"`,
          }
        : {},
    );

  const server = new McpServer(
    { name: "skeylo-os", title: "Skeylo OS", version: MCP_VERSION },
    {
      instructions:
        INSTRUCTIONS +
        (writeEnabled()
          ? ""
          : "\nUpis je za sada isključen (faza 1: samo čitanje)."),
    },
  );
  registerTools(server, auth.me);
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
    // odgovor je već ceo napravljen (JSON), pa se server odmah gasi
    void server.close().catch(() => {});
  }
}
