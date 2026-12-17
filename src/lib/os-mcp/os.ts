// Skeylo OS MCP: prijava, čitanje i upis. Sve ide sa tokenom osobe koja je povezala
// Claude-a (Supabase OAuth 2.1), nikad sa service-role ključem: važe ista RLS pravila
// kao u OS-u. Upis ide samo kroz os.mcp_write (docs/os/mcp.sql): jedna transakcija,
// red u os.mcp_log i undo_token.
import { createClient } from "@supabase/supabase-js";
import { OS_COLS, OS_SCHEMA } from "@/lib/os-schema";

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL as string;
const SB_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string;

/* Greška koju Claude vidi kao poruku (srpski, jasno šta dalje). */
export class OsError extends Error {}
export function fail(msg: string): never {
  throw new OsError(msg);
}

const noAuth = {
  persistSession: false,
  autoRefreshToken: false,
  detectSessionInUrl: false,
};

let verifier: ReturnType<typeof createClient> | null = null;
/* samo za proveru potpisa tokena (JWKS se čuva u memoriji između zahteva) */
function verifierClient() {
  if (!verifier) verifier = createClient(SB_URL, SB_KEY, { auth: noAuth });
  return verifier;
}

function userClient(token: string) {
  return createClient(SB_URL, SB_KEY, {
    db: { schema: "os" },
    accessToken: async () => token,
    auth: noAuth,
  });
}
export type OsClient = ReturnType<typeof userClient>;

export type Me = {
  uid: string;
  slug: string;
  name: string;
  role: string | null;
  oauthClient: string | null;
  sb: OsClient;
};

export type AuthResult =
  | { ok: true; me: Me }
  | { ok: false; status: 401 | 403; msg: string };

/* Token → osoba iz tima. Klijentski nalozi (CRM) i nepoznati dobijaju "Nema pristupa". */
export async function authenticate(token: string): Promise<AuthResult> {
  const bad = {
    ok: false,
    status: 401,
    msg: "Prijava nije važeća ili je istekla.",
  } as const;
  let c;
  try {
    const { data, error } = await verifierClient().auth.getClaims(token);
    if (error) return bad;
    c = data?.claims;
  } catch {
    return bad; // pokvaren token (ne JWT, loš potpis…)
  }
  if (!c || !c.sub || c.role !== "authenticated") return bad;
  const sb = userClient(token);
  const { data: p, error: e } = await sb
    .from("people")
    .select("slug,name,role")
    .eq("user_id", c.sub)
    .maybeSingle();
  if (e) throw e;
  if (!p)
    return {
      ok: false,
      status: 403,
      msg: "Nema pristupa: ovaj nalog nije član Skeylo tima.",
    };
  const oc = (c as Record<string, unknown>).client_id;
  return {
    ok: true,
    me: {
      uid: c.sub,
      slug: p.slug,
      name: p.name || p.slug,
      role: p.role || null,
      oauthClient: typeof oc === "string" ? oc : null,
      sb,
    },
  };
}

/* ---------------- čitanje ---------------- */

export type Data = Record<string, unknown>;
export type Doc = { id: string; v: number; d: Data };

/* filtri koje alati koriste nad upitom (PostgREST, npr. "data->>monthId") */
export type Filter = {
  eq(column: string, value: unknown): Filter;
  in(column: string, values: readonly unknown[]): Filter;
  gte(column: string, value: unknown): Filter;
  lte(column: string, value: unknown): Filter;
};

/* svi dokumenti kolekcije (po 1000), uz opcioni filter */
export async function docs(
  sb: OsClient,
  col: string,
  where?: (q: Filter) => Filter,
): Promise<Doc[]> {
  const out: Doc[] = [];
  for (let from = 0; ; from += 1000) {
    let q = sb.from("docs").select("id,data,v").eq("col", col);
    if (where) q = where(q as unknown as Filter) as unknown as typeof q;
    const { data, error } = await q.order("id").range(from, from + 999);
    if (error) throw error;
    for (const r of data || [])
      out.push({ id: r.id, v: r.v, d: (r.data || {}) as Data });
    if (!data || data.length < 1000) return out;
  }
}

export async function doc(
  sb: OsClient,
  col: string,
  id: string,
): Promise<Doc | null> {
  const { data, error } = await sb
    .from("docs")
    .select("id,data,v")
    .eq("col", col)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data ? { id: data.id, v: data.v, d: (data.data || {}) as Data } : null;
}

/* imena modela: iz baze se čita samo ime, telefon i Instagram nikad ne napuste bazu */
export async function modelNames(sb: OsClient): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb
      .from("docs")
      .select("id,name:data->>name")
      .eq("col", OS_COLS.models)
      .order("id")
      .range(from, from + 999);
    if (error) throw error;
    for (const r of (data || []) as { id: string; name: string | null }[])
      if (r.name) m.set(r.id, r.name);
    if (!data || data.length < 1000) return m;
  }
}

export async function dbSchemaVersion(sb: OsClient): Promise<number | null> {
  const { data, error } = await sb.rpc("schema_version");
  return error ? null : Number(data);
}

/* ---------------- upis ---------------- */

/* expect_v (MCP v2): upis samo ako je dokument i dalje na toj verziji (os.docs.v), inače 'conflict' */
export type Op =
  | { op: "set"; col: string; id: string; data: Data; expect_v?: number }
  | {
      op: "patch";
      col: string;
      id: string;
      data: Data;
      expect?: { field: string; value: string };
      expect_v?: number;
    }
  | { op: "delete"; col: string; id: string; expect_v?: number };

const WRITE_ERR: [RegExp, (m: RegExpExecArray, me: Me) => string][] = [
  [
    /^schema_mismatch:(\d+)/,
    (m) =>
      `Baza je na verziji šeme ${m[1]}, a MCP je pisan za verziju ${OS_SCHEMA.version}. Upis je zaključan dok Luka ne ažurira MCP; čitanje radi normalno.`,
  ],
  [
    /^conflict:/,
    () =>
      "Neko je upravo izmenio isti dokument u OS-u. Pročitaj ga ponovo pa ponovi izmenu.",
  ],
  [/^not_found:/, () => "Dokument više ne postoji (možda je obrisan u OS-u)."],
  [/^not_granted/, (_, me) => `${me.name} nema pravo na ovaj upis u OS-u.`],
  [
    /^undo_unknown/,
    () => "Nepoznat undo_token (ili ga je dobila druga osoba).",
  ],
  [/^undo_used/, () => "Ova izmena je već vraćena."],
  [
    /^undo_expired/,
    () =>
      "undo_token je istekao (važi 24 sata). Stanje pre izmene je sačuvano u bazi; Luka može da ga vrati ručno.",
  ],
  [
    /^undo_changed:(.+)$/,
    (m) =>
      `Ne vraćam: ${m[1]} je posle toga menjan u OS-u, pa bi vraćanje obrisalo tuđu izmenu.`,
  ],
];

function writeError(e: { message?: string } | null, me: Me): never {
  const msg = (e && e.message) || "";
  for (const [re, f] of WRITE_ERR) {
    const m = re.exec(msg);
    if (m) fail(f(m, me));
  }
  if (/Could not find the function/i.test(msg))
    fail(
      "Upis nije podešen u bazi (nema os.mcp_write). Luka treba da primeni migraciju os_mcp.",
    );
  fail("Upis nije uspeo: " + (msg || "nepoznata greška"));
}

/* jedna transakcija: sve operacije ili nijedna; vraća undo_token */
export async function write(
  me: Me,
  tool: string,
  ops: Op[],
): Promise<{ undo_token: string; v: number }> {
  const { data, error } = await me.sb.rpc("mcp_write", {
    p_tool: tool,
    p_ops: ops,
    p_version: OS_SCHEMA.version,
  });
  if (error) writeError(error, me);
  return data as { undo_token: string; v: number };
}

export async function undo(me: Me, token: string) {
  const { data, error } = await me.sb.rpc("mcp_undo", {
    p_token: token,
    p_version: OS_SCHEMA.version,
  });
  if (error) writeError(error, me);
  return data as {
    restored: number;
    tool: string;
    docs: { col: string; id: string }[];
  };
}

/* id kao u OS-u (20 znakova, isti alfabet kao newId u os-db.js) */
export function newId(): string {
  const a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const r = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(r, (n) => a[n % a.length]).join("");
}

/* updatedBy za upis preko Claude-a: "Filip (Claude)" */
export const byClaude = (me: Me) => `${me.name} (Claude)`;
