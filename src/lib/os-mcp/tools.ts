// Alati Skeylo OS MCP servera. Svaki vraća JSON sa id-jevima. Opisi su ono što Claude
// čita na početku svakog chata: kratko, srpski, šta radi, kada se koristi i, kod upisa,
// šta klijent vidi. Klijenti, periodi i faze se nikad ne upisuju u opise: Claude ih uzima
// iz os_info i list_*. Faze, formati i tipovi perioda dolaze iz src/lib/os-schema.ts.
// Vault (šifre naloga) nema nijedan alat, a od modela se čita samo ime.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { OS_COLS, OS_SCHEMA, REPORT_CHUNK } from "@/lib/os-schema";
import { scriptBody, scriptText } from "./markdown";
import {
  byClaude,
  dbSchemaVersion,
  doc,
  docs,
  fail,
  modelNames,
  newId,
  OsError,
  undo,
  write,
  type Data,
  type Doc,
  type Me,
  type Op,
} from "./os";

export const MCP_VERSION = "1.0.0";
/* Faza 2 (upis) je uključena od 2026-12-11. Gašenje u hitnom slučaju: OS_MCP_WRITE=0 na Vercelu pa redeploy. */
export const writeEnabled = () => process.env.OS_MCP_WRITE !== "0";

/* ---------------- sitnice ---------------- */

const TZ = "Europe/Belgrade";
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const addDays = (d: string, n: number) =>
  new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const iso = (ms: unknown) =>
  typeof ms === "number" && ms > 0 ? new Date(ms).toISOString() : null;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
const arr = <T = unknown>(v: unknown): T[] => (Array.isArray(v) ? v : []);
const fold = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/đ/g, "dj")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "…" : s);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = [
  "januar",
  "februar",
  "mart",
  "april",
  "maj",
  "jun",
  "jul",
  "avgust",
  "septembar",
  "oktobar",
  "novembar",
  "decembar",
];

function page<T>(list: T[], limit = 50, cursor?: string) {
  const from = Math.max(0, Number(cursor) || 0);
  const n = Math.min(Math.max(1, limit || 50), 500);
  const items = list.slice(from, from + n);
  return {
    items,
    total: list.length,
    nextCursor: from + n < list.length ? String(from + n) : null,
  };
}

/* podaci koji trebaju većini alata, učitani najviše jednom po zahtevu */
function loader(me: Me) {
  const memo = new Map<string, Promise<unknown>>();
  const once = <T>(k: string, f: () => Promise<T>): Promise<T> => {
    if (!memo.has(k)) memo.set(k, f());
    return memo.get(k) as Promise<T>;
  };
  return {
    clients: () =>
      once("clients", async () =>
        (await docs(me.sb, OS_COLS.clients)).sort(
          (a, b) => num(a.d.order) - num(b.d.order),
        ),
      ),
    items: () => once("items", () => docs(me.sb, OS_COLS.items)),
    models: () => once("models", () => modelNames(me.sb)),
    team: () =>
      once("team", async () => {
        const { data, error } = await me.sb
          .from("people")
          .select("slug,name,role")
          .order("slug");
        if (error) throw error;
        return (data || []) as { slug: string; name: string; role: string }[];
      }),
  };
}
type L = ReturnType<typeof loader>;

/* ---------------- prepoznavanje klijenta, perioda, faze, osobe ---------------- */

async function resolveClient(L: L, arg: string): Promise<Doc> {
  const all = await L.clients();
  const f = fold(arg);
  const hit =
    all.find((c) => c.id === arg) ||
    all.find((c) => fold(c.d.name) === f) ||
    all.find((c) => c.id.toLowerCase() === f);
  if (hit) return hit;
  const part = all.filter(
    (c) =>
      fold(c.d.name).includes(f) ||
      (f.length > 2 && f.includes(fold(c.d.name))),
  );
  if (part.length === 1) return part[0];
  return fail(
    `Klijent "${arg}" ${part.length ? "nije jednoznačan" : "ne postoji"}. Klijenti: ${all
      .map((c) => `${str(c.d.name)} (${c.id})`)
      .join(", ")}.`,
  );
}

const periodLabel = (p: Doc) =>
  str(p.d.title) +
  (p.d.type === "month" && p.d.year && !/\d{4}/.test(str(p.d.title))
    ? " " + p.d.year
    : "");

/* aktuelni mesec klijenta: tekući mesec, inače poslednji pre njega */
function currentPeriod(periods: Doc[], date = today()): Doc | null {
  const ym = +date.slice(0, 4) * 12 + +date.slice(5, 7) - 1;
  const months = periods
    .filter((p) => p.d.type === "month" && p.d.year && p.d.month)
    .map((p) => ({ p, k: num(p.d.year) * 12 + num(p.d.month) - 1 }));
  return (
    months.find((m) => m.k === ym)?.p ||
    months.filter((m) => m.k < ym).sort((a, b) => b.k - a.k)[0]?.p ||
    null
  );
}

async function periodsOf(L: L, clientId: string) {
  const typeIx = (t: unknown) => {
    const i = (OS_SCHEMA.periodTypes as readonly string[]).indexOf(str(t));
    return i < 0 ? 99 : i;
  };
  return (await L.items())
    .filter((p) => p.d.clientId === clientId)
    .sort(
      (a, b) =>
        typeIx(a.d.type) - typeIx(b.d.type) ||
        num(a.d.year) * 12 +
          num(a.d.month) -
          (num(b.d.year) * 12 + num(b.d.month)) ||
        num(a.d.order) - num(b.d.order),
    );
}

async function resolvePeriod(
  L: L,
  clientId: string,
  arg: string,
): Promise<Doc> {
  const ps = await periodsOf(L, clientId);
  const byId = ps.find((p) => p.id === arg);
  if (byId) return byId;
  const f = fold(arg);
  let m: RegExpExecArray | null;
  let hits: Doc[] = [];
  if ((m = /^(\d{4})-(\d{1,2})$/.exec(f)))
    hits = ps.filter(
      (p) =>
        p.d.type === "month" &&
        num(p.d.year) === +m![1] &&
        num(p.d.month) === +m![2],
    );
  else {
    const year = /\b(\d{4})\b/.exec(f)?.[1];
    const word = f.replace(/\b\d{4}\b/, "").trim();
    const mi = MONTHS.findIndex((x) => word.length >= 3 && x.startsWith(word));
    if (mi >= 0)
      hits = ps
        .filter(
          (p) =>
            p.d.type === "month" &&
            num(p.d.month) === mi + 1 &&
            (!year || num(p.d.year) === +year),
        )
        .sort((a, b) => num(b.d.year) - num(a.d.year))
        .slice(0, 1);
    if (!hits.length) hits = ps.filter((p) => fold(p.d.title) === f);
    if (!hits.length) hits = ps.filter((p) => fold(p.d.title).includes(f));
  }
  if (hits.length === 1) return hits[0];
  return fail(
    `Period "${arg}" ${hits.length ? "nije jednoznačan" : "ne postoji"} za ovog klijenta. Periodi: ${ps
      .map((p) => `${periodLabel(p)} (${p.id})`)
      .join(", ")}.`,
  );
}

function resolveStatus(arg: string): string {
  const f = fold(arg);
  const s = OS_SCHEMA.statuses.find(
    (x) => x.id === f || fold(x.name) === f || fold(x.client) === f,
  );
  if (s) return s.id;
  return fail(
    `Faza '${arg}' ne postoji. Dozvoljene: ${OS_SCHEMA.statuses.map((x) => x.id).join(", ")}.`,
  );
}
const statusName = (id: unknown) =>
  OS_SCHEMA.statuses.find((x) => x.id === (str(id) || "write"))?.name ||
  str(id);
const statusIx = (id: unknown) => {
  const i = OS_SCHEMA.statuses.findIndex((x) => x.id === (str(id) || "write"));
  return i < 0 ? 99 : i;
};

function resolveFormat(arg: string): string {
  if (!arg.trim()) return "";
  const f = fold(arg);
  const x = OS_SCHEMA.formats.find((v) => fold(v.name) === f);
  if (x) return x.name;
  return fail(
    `Format '${arg}' ne postoji. Dozvoljeni: ${OS_SCHEMA.formats.map((v) => v.name).join(", ")}.`,
  );
}

async function resolvePerson(L: L, me: Me, arg: string): Promise<string> {
  const f = fold(arg);
  if (["me", "ja", "mene", "meni"].includes(f)) return me.slug;
  const team = await L.team();
  const p = team.find((t) => t.slug === f || fold(t.name) === f);
  if (p) return p.slug;
  return fail(
    `Osoba '${arg}' nije u timu. Tim: ${team.map((t) => `${t.name} (${t.slug})`).join(", ")}.`,
  );
}

const nameOf = async (L: L, slug: unknown) =>
  (await L.team()).find((t) => t.slug === slug)?.name || str(slug) || null;
const clientName = async (L: L, id: unknown) =>
  str((await L.clients()).find((c) => c.id === id)?.d.name) || str(id) || null;

/* imena modela skripte: iz baze modela (samo ime), inače sačuvana imena */
async function scriptModels(L: L, d: Data): Promise<string[]> {
  const names = await L.models();
  const ids = arr<string>(d.models);
  const out = ids.map((id) => names.get(id)).filter(Boolean) as string[];
  return out.length
    ? out
    : arr<string>(d.modelNames).filter((x) => typeof x === "string");
}

/* ---------------- registracija ---------------- */

type Shape = Record<string, z.ZodType>;
type Ann = {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
};

export function registerTools(server: McpServer, me: Me) {
  const L = loader(me);
  const canWrite = writeEnabled();

  const reply = (out: unknown) => ({
    content: [{ type: "text" as const, text: JSON.stringify(out) }],
  });
  const oops = (e: unknown) => {
    const msg =
      e instanceof OsError
        ? e.message
        : "Greška u OS-u: " +
          ((e as { message?: string })?.message || String(e)).slice(0, 300);
    if (!(e instanceof OsError)) console.error("[mcp]", e);
    return { isError: true, content: [{ type: "text" as const, text: msg }] };
  };

  function tool<S extends Shape>(
    name: string,
    title: string,
    description: string,
    shape: S,
    ann: Ann,
    fn: (a: z.infer<z.ZodObject<S>>) => Promise<unknown>,
  ) {
    const writes = !ann.readOnlyHint;
    if (writes && !canWrite) return;
    server.registerTool(
      name,
      {
        title,
        description,
        inputSchema: shape,
        annotations: { ...ann, openWorldHint: false },
      },
      (async (a: z.infer<z.ZodObject<S>>) => {
        try {
          return reply(await fn(a));
        } catch (e) {
          return oops(e);
        }
      }) as never,
    );
  }
  const R: Ann = { readOnlyHint: true };
  const W: Ann = { readOnlyHint: false, destructiveHint: false };
  const D: Ann = { readOnlyHint: false, destructiveHint: true };

  const limit = z
    .number()
    .int()
    .min(1)
    .max(500)
    .optional()
    .describe("Koliko stavki (podrazumevano 50).");
  const cursor = z
    .string()
    .optional()
    .describe("nextCursor iz prethodnog odgovora, za sledeću stranu.");
  const clientArg = z
    .string()
    .describe("Klijent: id iz list_clients ili ime (npr. Infinity Laser).");
  const periodArg = z
    .string()
    .describe(
      "Period: id iz list_periods, ili mesec rečima (decembar, 2026-12), ili naslov ciklusa/projekta.",
    );

  /* ======================= čitanje ======================= */

  tool(
    "os_info",
    "Skeylo OS: osnovno",
    "Osnovno o Skeylo OS-u: ko je prijavljen, faze skripti (pipeline), formati, tipovi perioda, spisak klijenata i verzije. Pozovi prvo kad ti trebaju tačna imena faza ili klijenata.",
    {},
    R,
    async () => {
      const [clients, dbv] = await Promise.all([
        L.clients(),
        dbSchemaVersion(me.sb),
      ]);
      return {
        me: { slug: me.slug, name: me.name, role: me.role },
        today: today(),
        osVersion: (process.env.VERCEL_GIT_COMMIT_SHA || "dev").slice(0, 7),
        mcpVersion: MCP_VERSION,
        schemaVersion: OS_SCHEMA.version,
        dbSchemaVersion: dbv,
        writeEnabled: canWrite && dbv === OS_SCHEMA.version,
        statuses: OS_SCHEMA.statuses.map((s) => ({
          id: s.id,
          name: s.name,
          clientName: s.client,
        })),
        formats: OS_SCHEMA.formats.map((f) => f.name),
        periodTypes: OS_SCHEMA.periodTypes,
        clients: clients.map((c) => ({
          id: c.id,
          name: str(c.d.name),
          kind: str(c.d.kind),
        })),
      };
    },
  );

  tool(
    "get_dashboard",
    "Dashboard",
    "Pregled dana kao na OS dashboardu: taskovi za danas i oni koji kasne, skripte po fazama u aktuelnom mesecu svakog klijenta, otvoreni komentari klijenata i snimanja sutra.",
    {
      date: z
        .string()
        .regex(DATE)
        .optional()
        .describe("Dan (YYYY-MM-DD), podrazumevano danas."),
    },
    R,
    async ({ date }) => {
      const day = date || today();
      const next = addDays(day, 1);
      const [clients, items, tasks, scripts, cm, ccm, sch] = await Promise.all([
        L.clients(),
        L.items(),
        docs(me.sb, OS_COLS.tasks, (q) => q.eq("data->>done", "false")),
        docs(me.sb, OS_COLS.scripts),
        docs(me.sb, OS_COLS.comments, (q) => q.eq("data->>resolved", "false")),
        docs(me.sb, OS_COLS.creativeComments, (q) =>
          q.eq("data->>resolved", "false"),
        ),
        docs(me.sb, OS_COLS.schedules, (q) => q.eq("data->>date", next)),
      ]);
      const team = await L.team();
      const who = (s: string) => team.find((t) => t.slug === s)?.name || s;
      const cname = (id: unknown) =>
        str(clients.find((c) => c.id === id)?.d.name) || str(id);

      const todayTasks = tasks
        .filter((t) =>
          t.d.kind === "task"
            ? !!t.d.due && str(t.d.due) <= day
            : t.d.kind === "event" && str(t.d.start).slice(0, 10) === day,
        )
        .sort((a, b) =>
          (str(a.d.due) || str(a.d.start)).localeCompare(
            str(b.d.due) || str(b.d.start),
          ),
        )
        .map((t) => ({
          id: t.id,
          title: str(t.d.title),
          kind: str(t.d.kind),
          due: str(t.d.due) || null,
          start: str(t.d.start) || null,
          late: t.d.kind === "task" && str(t.d.due) < day,
          assignees: arr<string>(t.d.assignees).map(who),
          mine: arr<string>(t.d.assignees).includes(me.slug),
          client: cname(t.d.clientId),
        }));

      const pipeline = clients
        .map((c) => {
          const p = currentPeriod(
            items.filter((i) => i.d.clientId === c.id),
            day,
          );
          if (!p) return null;
          const ss = scripts.filter((s) => s.d.monthId === p.id);
          const byStatus: Record<string, number> = {};
          for (const st of OS_SCHEMA.statuses)
            byStatus[st.id] = ss.filter(
              (s) => (str(s.d.status) || "write") === st.id,
            ).length;
          return {
            client: { id: c.id, name: str(c.d.name) },
            period: { id: p.id, title: periodLabel(p) },
            total: ss.length,
            byStatus,
          };
        })
        .filter(Boolean);

      const sTitle = new Map(scripts.map((s) => [s.id, str(s.d.title)]));
      const crIds = [...new Set(ccm.map((x) => str(x.d.creativeId)))].slice(
        0,
        200,
      );
      const cTitles = new Map(
        (crIds.length
          ? await docs(me.sb, OS_COLS.creatives, (q) => q.in("id", crIds))
          : []
        ).map((c) => [c.id, str(c.d.title)]),
      );
      const comments = [
        ...cm.map((x) => ({
          id: x.id,
          kind: "script",
          on: {
            id: str(x.d.scriptId),
            title: sTitle.get(str(x.d.scriptId)) || null,
          },
          x,
        })),
        ...ccm.map((x) => ({
          id: x.id,
          kind: "creative",
          on: {
            id: str(x.d.creativeId),
            title: cTitles.get(str(x.d.creativeId)) || null,
          },
          x,
        })),
      ]
        .sort((a, b) => num(b.x.d.createdAt) - num(a.x.d.createdAt))
        .map(({ x, ...r }) => ({
          ...r,
          client: cname(x.d.clientId),
          author: str(x.d.authorName) || null,
          text: cut(str(x.d.text), 240),
          at: iso(x.d.createdAt),
        }));

      return {
        date: day,
        me: me.name,
        tasks: todayTasks,
        scripts: pipeline,
        openComments: { count: comments.length, items: comments.slice(0, 30) },
        shootsTomorrow: sch.map((s) => ({
          scheduleId: s.id,
          client: cname(s.d.clientId),
          date: str(s.d.date),
          start: s.d.start ?? null,
          end: s.d.end ?? null,
          scenes: arr<Data>(s.d.items)
            .filter((i) => i.k === "scene")
            .map((i) => str(i.title)),
          modelNames: arr<string>(s.d.models),
          locations: arr<string>(s.d.locations),
        })),
      };
    },
  );

  tool(
    "list_clients",
    "Klijenti",
    "Spisak klijenata (id, ime) sa aktuelnim periodom (tekući mesec).",
    {},
    R,
    async () => {
      const [clients, items] = await Promise.all([L.clients(), L.items()]);
      return clients.map((c) => {
        const p = currentPeriod(items.filter((i) => i.d.clientId === c.id));
        return {
          id: c.id,
          name: str(c.d.name),
          kind: str(c.d.kind),
          activePeriod: p
            ? { id: p.id, title: periodLabel(p), type: str(p.d.type) }
            : null,
        };
      });
    },
  );

  tool(
    "list_periods",
    "Periodi klijenta",
    "Periodi jednog klijenta (meseci, ciklusi, platforma, projekti): id, naslov, godina/mesec. Aktuelni mesec ima current: true. Id perioda (monthId) treba za skripte, kreative i izveštaje.",
    {
      clientId: clientArg,
      type: z
        .enum(OS_SCHEMA.periodTypes as unknown as [string, ...string[]])
        .optional()
        .describe("Samo jedan tip perioda."),
    },
    R,
    async ({ clientId, type }) => {
      const c = await resolveClient(L, clientId);
      const ps = await periodsOf(L, c.id);
      const cur = currentPeriod(ps);
      return {
        client: { id: c.id, name: str(c.d.name) },
        items: ps
          .filter((p) => !type || p.d.type === type)
          .map((p) => ({
            id: p.id,
            title: periodLabel(p),
            type: str(p.d.type),
            year: p.d.year ?? null,
            month: p.d.month ?? null,
            order: p.d.order ?? null,
            current: cur?.id === p.id,
          })),
      };
    },
  );

  tool(
    "list_scripts",
    "Skripte",
    "Skripte klijenta iz Content Managera, bez teksta: id, naslov, faza, format, ugao, modeli, lokacija, broj otvorenih komentara. Filtriraj po periodu, fazi ili reči iz naslova i teksta. Ceo tekst daje get_script.",
    {
      clientId: clientArg,
      monthId: periodArg.optional(),
      status: z
        .string()
        .optional()
        .describe("Faza (id ili naziv iz os_info), npr. edit ili To Edit."),
      query: z
        .string()
        .optional()
        .describe("Reč iz naslova ili teksta skripte."),
      limit,
      cursor,
    },
    R,
    async ({ clientId, monthId, status, query, limit: n, cursor: cur }) => {
      const c = await resolveClient(L, clientId);
      const p = monthId ? await resolvePeriod(L, c.id, monthId) : null;
      const st = status ? resolveStatus(status) : null;
      const [all, cm, ps] = await Promise.all([
        docs(me.sb, OS_COLS.scripts, (q) =>
          p
            ? q.eq("client_id", c.id).eq("data->>monthId", p.id)
            : q.eq("client_id", c.id),
        ),
        docs(me.sb, OS_COLS.comments, (q) =>
          q.eq("client_id", c.id).eq("data->>resolved", "false"),
        ),
        periodsOf(L, c.id),
      ]);
      const open = new Map<string, number>();
      for (const x of cm)
        open.set(str(x.d.scriptId), (open.get(str(x.d.scriptId)) || 0) + 1);
      const f = query ? fold(query) : "";
      const list = all
        .filter((s) => !st || (str(s.d.status) || "write") === st)
        .filter(
          (s) =>
            !f ||
            fold(
              [
                s.d.title,
                s.d.angle,
                s.d.format,
                s.d.location,
                scriptText(s.d),
              ].join(" "),
            ).includes(f),
        )
        .sort(
          (a, b) =>
            statusIx(a.d.status) - statusIx(b.d.status) ||
            num(a.d.order) - num(b.d.order),
        );
      const pg = page(list, n, cur);
      const items = [];
      for (const s of pg.items) {
        const per = ps.find((x) => x.id === s.d.monthId);
        items.push({
          id: s.id,
          title: str(s.d.title),
          status: str(s.d.status) || "write",
          statusName: statusName(s.d.status),
          format: str(s.d.format),
          angle: str(s.d.angle),
          modelNames: await scriptModels(L, s.d),
          location: str(s.d.location),
          period: per
            ? { id: per.id, title: periodLabel(per) }
            : { id: str(s.d.monthId) },
          openComments: open.get(s.id) || 0,
          updatedAt: iso(s.d.updatedAt),
        });
      }
      return { client: { id: c.id, name: str(c.d.name) }, ...pg, items };
    },
  );

  tool(
    "get_script",
    "Skripta",
    "Cela skripta: tekst (Markdown, kao u OS editoru), faza, format, ugao, modeli, lokacija, rekviziti i komentari klijenta.",
    { scriptId: z.string().describe("Id skripte iz list_scripts.") },
    R,
    async ({ scriptId }) => {
      const s = await doc(me.sb, OS_COLS.scripts, scriptId);
      if (!s) fail(`Skripta ${scriptId} ne postoji.`);
      const [cm, ps] = await Promise.all([
        docs(me.sb, OS_COLS.comments, (q) => q.eq("data->>scriptId", scriptId)),
        periodsOf(L, str(s!.d.clientId)),
      ]);
      const per = ps.find((x) => x.id === s!.d.monthId);
      return {
        id: s!.id,
        title: str(s!.d.title),
        client: {
          id: str(s!.d.clientId),
          name: await clientName(L, s!.d.clientId),
        },
        period: per
          ? { id: per.id, title: periodLabel(per) }
          : { id: str(s!.d.monthId) },
        status: str(s!.d.status) || "write",
        statusName: statusName(s!.d.status),
        format: str(s!.d.format),
        angle: str(s!.d.angle),
        modelNames: await scriptModels(L, s!.d),
        location: str(s!.d.location),
        props: str(s!.d.props),
        body: scriptText(s!.d),
        updatedAt: iso(s!.d.updatedAt),
        updatedBy: str(s!.d.updatedBy) || null,
        comments: cm
          .sort((a, b) => num(a.d.createdAt) - num(b.d.createdAt))
          .map((x) => ({
            id: x.id,
            text: str(x.d.text),
            quote: str(x.d.quote) || null,
            author: str(x.d.authorName) || null,
            resolved: !!x.d.resolved,
            at: iso(x.d.createdAt),
          })),
      };
    },
  );

  tool(
    "list_comments",
    "Komentari klijenata",
    "Komentari klijenata na skripte i kreative: tekst, citirani deo skripte, vreme u videu ili slajd, autor. Podrazumevano samo otvoreni (nerešeni).",
    {
      clientId: clientArg.optional(),
      scriptId: z.string().optional(),
      creativeId: z.string().optional(),
      resolved: z
        .boolean()
        .optional()
        .describe("true = samo rešeni, false = samo otvoreni (podrazumevano)."),
      limit,
      cursor,
    },
    R,
    async ({
      clientId,
      scriptId,
      creativeId,
      resolved,
      limit: n,
      cursor: cur,
    }) => {
      const c = clientId ? await resolveClient(L, clientId) : null;
      const res = resolved === true ? "true" : "false";
      const want = (k: "script" | "creative") =>
        (k === "script" && !creativeId) || (k === "creative" && !scriptId);
      const [cm, ccm] = await Promise.all([
        want("script")
          ? docs(me.sb, OS_COLS.comments, (q) => {
              let x = q.eq("data->>resolved", res);
              if (c) x = x.eq("client_id", c.id);
              if (scriptId) x = x.eq("data->>scriptId", scriptId);
              return x;
            })
          : [],
        want("creative")
          ? docs(me.sb, OS_COLS.creativeComments, (q) => {
              let x = q.eq("data->>resolved", res);
              if (c) x = x.eq("client_id", c.id);
              if (creativeId) x = x.eq("data->>creativeId", creativeId);
              return x;
            })
          : [],
      ]);
      const ids = (xs: Doc[], k: string) =>
        [...new Set(xs.map((x) => str(x.d[k])))].slice(0, 300);
      const [ss, cs] = await Promise.all([
        cm.length
          ? docs(me.sb, OS_COLS.scripts, (q) => q.in("id", ids(cm, "scriptId")))
          : [],
        ccm.length
          ? docs(me.sb, OS_COLS.creatives, (q) =>
              q.in("id", ids(ccm, "creativeId")),
            )
          : [],
      ]);
      const t = new Map([...ss, ...cs].map((x) => [x.id, str(x.d.title)]));
      const list = [
        ...cm.map((x) => ({
          kind: "script" as const,
          x,
          on: str(x.d.scriptId),
        })),
        ...ccm.map((x) => ({
          kind: "creative" as const,
          x,
          on: str(x.d.creativeId),
        })),
      ].sort((a, b) => num(b.x.d.createdAt) - num(a.x.d.createdAt));
      const pg = page(list, n, cur);
      const items = [];
      for (const { kind, x, on } of pg.items)
        items.push({
          id: x.id,
          kind,
          client: await clientName(L, x.d.clientId),
          [kind === "script" ? "scriptId" : "creativeId"]: on,
          on: t.get(on) || null,
          text: str(x.d.text),
          quote: str(x.d.quote) || null,
          atSecond: typeof x.d.at === "number" ? x.d.at : null,
          slide: typeof x.d.slide === "number" ? x.d.slide + 1 : null,
          author: str(x.d.authorName) || null,
          resolved: !!x.d.resolved,
          createdAt: iso(x.d.createdAt),
        });
      return { ...pg, items };
    },
  );

  /* Final Creatives: redosled i imena kao Export All u OS-u (app.js fcExportAll) */
  const fcSafe = (s: unknown) =>
    String(s || "")
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "Kreativa";
  const NN = (i: number) => String(i + 1).padStart(2, "0");
  const EXT: Record<string, string> = {
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
  };
  const extOf = (x: Data) =>
    /\.([a-z0-9]{2,5})$/i.exec(str(x.name))?.[1].toLowerCase() ||
    EXT[str(x.type)] ||
    "bin";
  const kindOf = (c: Data) => {
    const fs = arr<Data>(c.files);
    return (
      str(c.kind) ||
      (fs.length > 1
        ? "carousel"
        : /^video\//.test(str(fs[0]?.type))
          ? "video"
          : "image")
    );
  };
  async function monthCreatives(monthId: string) {
    const [items, cs] = await Promise.all([
      L.items(),
      docs(me.sb, OS_COLS.creatives, (q) => q.eq("data->>monthId", monthId)),
    ]);
    const it = items.find((i) => i.id === monthId);
    const folders = arr<Data>(it?.d.fcFolders)
      .filter((f) => f && f.id)
      .sort((a, b) => num(a.order) - num(b.order));
    cs.sort(
      (a, b) =>
        num(a.d.order) - num(b.d.order) ||
        num(a.d.createdAt) - num(b.d.createdAt),
    );
    const fid = (c: Doc) =>
      c.d.folderId && folders.some((f) => f.id === c.d.folderId)
        ? str(c.d.folderId)
        : null;
    /* folder u folderu: f.parentId (roditelj koji ne postoji ili petlja = koren),
       redosled i putanje isti kao Export All u OS-u */
    const ids = new Set(folders.map((f) => str(f.id)));
    const up = new Map<string, string | null>();
    for (const f of folders) {
      const p = str(f.parentId);
      up.set(str(f.id), p && p !== str(f.id) && ids.has(p) ? p : null);
    }
    for (const f of folders) {
      const seen = new Set([str(f.id)]);
      for (let q = up.get(str(f.id)); q; q = up.get(q) ?? null) {
        if (q === str(f.id)) {
          up.set(q, null);
          break;
        }
        if (seen.has(q)) break;
        seen.add(q);
      }
    }
    const groups: {
      folder: Data | null;
      path: string | null;
      dir: string;
      list: Doc[];
    }[] = [
      { folder: null, path: null, dir: "", list: cs.filter((c) => !fid(c)) },
    ];
    const walk = (pid: string | null, path: string, dir: string, d: number) => {
      for (const f of folders) {
        if (up.get(str(f.id)) !== pid) continue;
        const name = str(f.name) || "Folder";
        const fp = path ? `${path} / ${name}` : name;
        const fd = dir + fcSafe(name) + "/";
        groups.push({
          folder: f,
          path: fp,
          dir: fd,
          list: cs.filter((c) => fid(c) === f.id),
        });
        if (d < 32) walk(str(f.id), fp, fd, d + 1);
      }
    };
    walk(null, "", "", 0);
    return { it, groups };
  }
  const entriesOf = (c: Data, prefix: string) => {
    const fs = arr<Data>(c.files);
    if (kindOf(c) === "carousel" || fs.length > 1)
      return fs.map((x, i) => ({ x, name: `${prefix}/${NN(i)}.${extOf(x)}` }));
    return fs.slice(0, 1).map((x) => ({ x, name: `${prefix}.${extOf(x)}` }));
  };

  tool(
    "list_creatives",
    "Final Creatives",
    "Gotove kreative jednog perioda (Final Creatives): id, naslov, tip (video, slika, karusel), folder, broj fajlova, veličina, trajanje, verzija i otvoreni komentari klijenta i beleške tima. Redosled je isti kao u OS-u.",
    { clientId: clientArg, monthId: periodArg },
    R,
    async ({ clientId, monthId }) => {
      const c = await resolveClient(L, clientId);
      const p = await resolvePeriod(L, c.id, monthId);
      const [{ groups }, ccm, cn] = await Promise.all([
        monthCreatives(p.id),
        docs(me.sb, OS_COLS.creativeComments, (q) =>
          q.eq("data->>monthId", p.id).eq("data->>resolved", "false"),
        ),
        docs(me.sb, OS_COLS.creativeNotes, (q) =>
          q.eq("data->>monthId", p.id).eq("data->>resolved", "false"),
        ),
      ]);
      const cnt = (xs: Doc[], id: string) =>
        xs.filter((x) => x.d.creativeId === id).length;
      return {
        client: { id: c.id, name: str(c.d.name) },
        period: { id: p.id, title: periodLabel(p) },
        items: groups.flatMap((g) =>
          g.list.map((cr, i) => {
            const fs = arr<Data>(cr.d.files);
            const size = fs.reduce((a, x) => a + num(x.size), 0);
            const dur = fs.reduce((a, x) => a + num(x.dur), 0);
            return {
              id: cr.id,
              n: NN(i),
              title: str(cr.d.title),
              kind: kindOf(cr.d),
              folder: g.path,
              files: fs.length,
              sizeMB: Math.round((size / 1048576) * 10) / 10,
              durationSec: dur ? Math.round(dur) : null,
              version: num(cr.d.v) || 1,
              openComments: cnt(ccm, cr.id),
              openNotes: cnt(cn, cr.id),
              createdAt: iso(cr.d.createdAt),
            };
          }),
        ),
      };
    },
  );

  tool(
    "get_creative_download",
    "Preuzimanje kreativa",
    "Potpisani linkovi do originalnih fajlova kreativa (jedna kreativa ili ceo period), važe 1 sat. Imena su ista kao kod Export All u OS-u (01 Naziv.mp4, 02 Naziv/01.jpg, folderi kao podfolderi). Fajlovi se preuzimaju direktno sa linkova, ne kroz chat.",
    {
      creativeId: z.string().optional().describe("Jedna kreativa."),
      clientId: clientArg.optional().describe("Za ceo period: klijent."),
      monthId: periodArg.optional().describe("Za ceo period: period."),
    },
    R,
    async ({ creativeId, clientId, monthId }) => {
      let mid: string;
      let only: string | null = null;
      if (creativeId) {
        const cr = await doc(me.sb, OS_COLS.creatives, creativeId);
        if (!cr) fail(`Kreativa ${creativeId} ne postoji.`);
        mid = str(cr!.d.monthId);
        only = creativeId;
      } else {
        if (!clientId || !monthId)
          fail("Pošalji creativeId, ili clientId i monthId za ceo period.");
        const c = await resolveClient(L, clientId!);
        mid = (await resolvePeriod(L, c.id, monthId!)).id;
      }
      const { it, groups } = await monthCreatives(mid);
      const cname = await clientName(L, it?.d.clientId);
      const ents: { x: Data; name: string; cid: string }[] = [];
      for (const g of groups)
        g.list.forEach((cr, i) => {
          if (only && cr.id !== only) return;
          for (const e of entriesOf(
            cr.d,
            `${g.dir}${NN(i)} ${fcSafe(cr.d.title)}`,
          ))
            ents.push({ ...e, cid: cr.id });
        });
      if (!ents.length) fail("U ovom periodu nema kreativa sa fajlovima.");
      const expires = 3600;
      const files = await Promise.all(
        ents.map(async (e) => {
          const path = str(e.x.path);
          const bucket = path ? "creatives" : e.x.asset ? "os-assets" : null;
          const key = path ? path.replace(/^creatives\//, "") : str(e.x.asset);
          const base = {
            name: e.name,
            creativeId: e.cid,
            type: str(e.x.type) || null,
            sizeMB: Math.round((num(e.x.size) / 1048576) * 10) / 10,
          };
          if (!bucket || !key)
            return {
              ...base,
              url: null,
              error: "Fajl je sačuvan u delovima; preuzmi ga iz OS-a.",
            };
          const { data, error } = await me.sb.storage
            .from(bucket)
            .createSignedUrl(key, expires, {
              download: e.name.split("/").pop(),
            });
          return error
            ? {
                ...base,
                url: null,
                error: "Link nije napravljen: " + error.message,
              }
            : { ...base, url: data.signedUrl };
        }),
      );
      return {
        client: cname,
        period: it ? periodLabel(it) : mid,
        expiresAt: new Date(Date.now() + expires * 1000).toISOString(),
        suggestedFolder: `~/Skeylo/Final Creatives/${fcSafe(cname)}/${fcSafe(it ? periodLabel(it) : mid)}/`,
        files,
      };
    },
  );

  tool(
    "list_schedules",
    "Rasporedi snimanja",
    "Rasporedi snimanja: datum, vreme, scene, imena modela i lokacije. Podrazumevano od danas pa nadalje.",
    {
      clientId: clientArg.optional(),
      from: z
        .string()
        .regex(DATE)
        .optional()
        .describe("Od datuma (YYYY-MM-DD), podrazumevano danas."),
      to: z.string().regex(DATE).optional().describe("Do datuma (YYYY-MM-DD)."),
    },
    R,
    async ({ clientId, from, to }) => {
      const c = clientId ? await resolveClient(L, clientId) : null;
      const a = from || today();
      const list = await docs(me.sb, OS_COLS.schedules, (q) => {
        let x = q.gte("data->>date", a);
        if (to) x = x.lte("data->>date", to);
        if (c) x = x.eq("client_id", c.id);
        return x;
      });
      const out = [];
      for (const s of list.sort((x, y) =>
        str(x.d.date).localeCompare(str(y.d.date)),
      ))
        out.push({
          id: s.id,
          client: await clientName(L, s.d.clientId),
          date: str(s.d.date),
          start: s.d.start ?? null,
          end: s.d.end ?? null,
          scenes: arr<Data>(s.d.items)
            .filter((i) => i.k === "scene")
            .map((i) => ({
              start: i.start ?? null,
              title: str(i.title),
              location: str(i.location),
            })),
          modelNames: arr<string>(s.d.models),
          locations: arr<string>(s.d.locations),
        });
      return out;
    },
  );

  tool(
    "get_schedule",
    "Dan snimanja",
    "Jedan dan snimanja sa vremenskom linijom: scene (vreme, trajanje, naslov, modeli, lokacija, rekviziti, tekst scene), pauze i putovanja. Po id-ju rasporeda ili po datumu.",
    {
      scheduleId: z.string().optional(),
      date: z.string().regex(DATE).optional().describe("Datum (YYYY-MM-DD)."),
      clientId: clientArg.optional(),
    },
    R,
    async ({ scheduleId, date, clientId }) => {
      if (!scheduleId && !date) fail("Pošalji scheduleId ili date.");
      const c = clientId ? await resolveClient(L, clientId) : null;
      const list = scheduleId
        ? [await doc(me.sb, OS_COLS.schedules, scheduleId)].filter(Boolean)
        : await docs(me.sb, OS_COLS.schedules, (q) => {
            const x = q.eq("data->>date", date!);
            return c ? x.eq("client_id", c.id) : x;
          });
      if (!list.length)
        fail(
          scheduleId
            ? `Raspored ${scheduleId} ne postoji.`
            : `Nema snimanja ${date}.`,
        );
      const out = [];
      for (const s of list as Doc[])
        out.push({
          id: s.id,
          client: await clientName(L, s.d.clientId),
          date: str(s.d.date),
          start: s.d.start ?? null,
          end: s.d.end ?? null,
          modelNames: arr<string>(s.d.models),
          locations: arr<string>(s.d.locations),
          timeline: arr<Data>(s.d.items).map((i) =>
            i.k === "scene"
              ? {
                  k: "scene",
                  start: i.start ?? null,
                  end: i.end ?? null,
                  minutes: num(i.dur),
                  title: str(i.title),
                  modelNames: arr<string>(i.models),
                  location: str(i.location),
                  props: str(i.props),
                  lines: arr<string>(i.lines),
                }
              : {
                  k: str(i.k),
                  start: i.start ?? null,
                  end: i.end ?? null,
                  minutes: num(i.dur),
                },
          ),
        });
      return out;
    },
  );

  tool(
    "list_reports",
    "Izveštaji",
    "Izveštaji klijenta: naslov, Loom link, da li ima pisani (HTML) deo, period.",
    { clientId: clientArg, monthId: periodArg.optional() },
    R,
    async ({ clientId, monthId }) => {
      const c = await resolveClient(L, clientId);
      const p = monthId ? await resolvePeriod(L, c.id, monthId) : null;
      const [list, ps] = await Promise.all([
        docs(me.sb, OS_COLS.reports, (q) => {
          const x = q.eq("client_id", c.id);
          return p ? x.eq("data->>monthId", p.id) : x;
        }),
        periodsOf(L, c.id),
      ]);
      return list
        .sort((a, b) => num(b.d.createdAt) - num(a.d.createdAt))
        .map((r) => {
          const per = ps.find((x) => x.id === r.d.monthId);
          return {
            id: r.id,
            title: str(r.d.title),
            loom: str(r.d.loom) || null,
            href: str(r.d.href) || null,
            hasWritten: num(r.d.chunks) > 0,
            period: per
              ? { id: per.id, title: periodLabel(per) }
              : { id: str(r.d.monthId) },
            createdAt: iso(r.d.createdAt),
            createdBy: str(r.d.createdBy) || null,
          };
        });
    },
  );

  tool(
    "list_tasks",
    "Taskovi",
    "Taskovi tima: naslov, rok ili termin, ko radi, klijent, da li kasni. Podrazumevano otvoreni.",
    {
      assignee: z
        .string()
        .optional()
        .describe("Osoba (slug ili ime iz tima), ili me za prijavljenu osobu."),
      clientId: clientArg.optional(),
      status: z
        .enum(["open", "done", "all"])
        .optional()
        .describe("open (podrazumevano), done ili all."),
      due: z
        .string()
        .optional()
        .describe(
          "today (danas i kasni), overdue, week (sledećih 7 dana) ili datum YYYY-MM-DD.",
        ),
      limit,
      cursor,
    },
    R,
    async ({ assignee, clientId, status, due, limit: n, cursor: cur }) => {
      const who = assignee ? await resolvePerson(L, me, assignee) : null;
      const c = clientId ? await resolveClient(L, clientId) : null;
      const st = status || "open";
      const all = await docs(me.sb, OS_COLS.tasks, (q) => {
        let x = q;
        if (st !== "all")
          x = x.eq("data->>done", st === "done" ? "true" : "false");
        if (c) x = x.eq("client_id", c.id);
        return x;
      });
      const day = today();
      const when = (t: Doc) =>
        t.d.kind === "task"
          ? str(t.d.due)
          : t.d.kind === "event"
            ? str(t.d.start).slice(0, 10)
            : "";
      const okDue = (t: Doc) => {
        if (!due) return true;
        const w = when(t);
        if (!w) return false;
        if (due === "today") return w <= day;
        if (due === "overdue") return t.d.kind === "task" && w < day;
        if (due === "week") return w <= addDays(day, 7);
        if (DATE.test(due)) return w === due;
        return fail("due: today, overdue, week ili datum YYYY-MM-DD.");
      };
      const list = all
        .filter((t) => !who || arr<string>(t.d.assignees).includes(who))
        .filter(okDue)
        .sort(
          (a, b) =>
            (when(a) || "9999").localeCompare(when(b) || "9999") ||
            num(a.d.createdAt) - num(b.d.createdAt),
        );
      const pg = page(list, n, cur);
      const items = [];
      for (const t of pg.items)
        items.push({
          id: t.id,
          title: str(t.d.title),
          kind: str(t.d.kind) || "none",
          due: str(t.d.due) || null,
          start: str(t.d.start) || null,
          end: str(t.d.end) || null,
          done: !!t.d.done,
          doneAt: iso(t.d.doneAt),
          late:
            !t.d.done && t.d.kind === "task" && !!t.d.due && str(t.d.due) < day,
          assignees: await Promise.all(
            arr<string>(t.d.assignees).map((s) => nameOf(L, s)),
          ),
          client: await clientName(L, t.d.clientId),
          createdBy: await nameOf(L, t.d.createdBy),
        });
      return { ...pg, items };
    },
  );

  /* stranice: bez md, samo ono što treba za spisak */
  async function pagesList() {
    const out: {
      id: string;
      title: string | null;
      parentId: string | null;
      spaceId: string | null;
      icon: string | null;
      updatedAt: number | null;
    }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await me.sb
        .from("docs")
        .select(
          "id,title:data->>title,parentId:data->>parentId,spaceId:data->>spaceId,icon:data->>icon,updatedAt:data->updatedAt",
        )
        .eq("col", OS_COLS.notes)
        .order("id")
        .range(from, from + 999);
      if (error) throw error;
      out.push(...((data || []) as typeof out));
      if (!data || data.length < 1000) return out;
    }
  }

  tool(
    "list_projects",
    "Projekti i stranice",
    "Projekti i njihove stranice (General): glavni General, projekti (npr. Skeylo → Performance) i meseci koji imaju stranice. Svaka stranica: id, naslov, roditelj. Sadržaj daje get_project_page.",
    { clientId: clientArg.optional() },
    R,
    async ({ clientId }) => {
      const c = clientId ? await resolveClient(L, clientId) : null;
      const [items, pages, clients] = await Promise.all([
        L.items(),
        pagesList(),
        L.clients(),
      ]);
      const pg = (sp: string | null) =>
        pages
          .filter((p) => (p.spaceId || null) === sp)
          .map((p) => ({
            id: p.id,
            title: p.title || "Bez naslova",
            parentId: p.parentId || null,
            icon: p.icon || null,
            updatedAt: iso(p.updatedAt),
          }));
      const spaces = [];
      if (!c || c.id === "skeylo")
        spaces.push({
          id: null,
          title: "General",
          client: "Skeylo",
          type: "general",
          pages: pg(null),
        });
      for (const it of items) {
        if (c && it.d.clientId !== c.id) continue;
        const ps = pg(it.id);
        if (it.d.type !== "project" && !ps.length) continue;
        spaces.push({
          id: it.id,
          title: periodLabel(it),
          client:
            str(clients.find((x) => x.id === it.d.clientId)?.d.name) ||
            str(it.d.clientId),
          type: str(it.d.type),
          pages: ps,
        });
      }
      return spaces;
    },
  );

  tool(
    "get_project_page",
    "Stranica",
    "Sadržaj jedne stranice iz General-a ili projekta (Markdown), sa podstranicama.",
    { pageId: z.string().describe("Id stranice iz list_projects.") },
    R,
    async ({ pageId }) => {
      const p = await doc(me.sb, OS_COLS.notes, pageId);
      if (!p) fail(`Stranica ${pageId} ne postoji (ili je privatna).`);
      const [kids, items] = await Promise.all([pagesList(), L.items()]);
      const sp = items.find((i) => i.id === p!.d.spaceId);
      return {
        id: p!.id,
        title: str(p!.d.title) || "Bez naslova",
        icon: str(p!.d.icon) || null,
        space: sp
          ? { id: sp.id, title: periodLabel(sp) }
          : { id: null, title: "General" },
        parentId: str(p!.d.parentId) || null,
        private: !!p!.d.privateTo,
        content: str(p!.d.md),
        subpages: kids
          .filter((k) => k.parentId === pageId)
          .map((k) => ({ id: k.id, title: k.title || "Bez naslova" })),
        updatedAt: iso(p!.d.updatedAt),
        updatedBy: str(p!.d.updatedBy) || null,
      };
    },
  );

  tool(
    "get_finances",
    "Finansije",
    "Skeylo Finance: uplate klijenata, isplate timu i troškovi po mesecima (mesec kome stavka pripada), zbir po klijentu i mesecu. Iznosi u RSD, EUR preračunat po fiksnom kursu OS-a. Fakture nisu uključene.",
    {
      from: z
        .string()
        .optional()
        .describe("Od meseca (YYYY-MM), podrazumevano januar tekuće godine."),
      to: z
        .string()
        .optional()
        .describe("Do meseca (YYYY-MM), podrazumevano tekući mesec."),
      clientId: clientArg.optional(),
      limit: limit.describe("Koliko pojedinačnih stavki (podrazumevano 100)."),
    },
    R,
    async ({ from, to, clientId, limit: n }) => {
      const ym = (s: string | undefined, def: string) => {
        if (!s) return def;
        const m = /^(\d{4})-(\d{2})/.exec(s);
        return m
          ? `${m[1]}-${m[2]}`
          : fail(`Mesec '${s}' nije u obliku YYYY-MM.`);
      };
      const t = today();
      const a = ym(from, t.slice(0, 4) + "-01");
      const b = ym(to, t.slice(0, 7));
      const c = clientId ? await resolveClient(L, clientId) : null;
      const [lg, fin, ex, team, clients] = await Promise.all([
        docs(me.sb, OS_COLS.ledger),
        docs(me.sb, OS_COLS.finances),
        docs(me.sb, OS_COLS.expenses),
        L.team(),
        L.clients(),
      ]);
      const rate = OS_SCHEMA.eurToRsd;
      const key = (y: unknown, m: unknown, date: string) =>
        num(y) && num(m)
          ? `${num(y)}-${String(num(m)).padStart(2, "0")}`
          : date.slice(0, 7);
      type Row = {
        kind: "in" | "pay" | "exp";
        month: string;
        date: string | null;
        amount: number;
        cur: "RSD" | "EUR";
        rsd: number;
        who: string | null;
        clientId: string | null;
        note: string;
        id: string;
      };
      const rows: Row[] = [];
      const push = (r: Omit<Row, "rsd">) =>
        rows.push({
          ...r,
          rsd: Math.round(r.cur === "EUR" ? r.amount * rate : r.amount),
        });
      for (const d of lg) {
        const k = str(d.d.kind);
        if (
          !["in", "pay", "exp"].includes(k) ||
          !(num(d.d.amount) > 0) ||
          !DATE.test(str(d.d.date))
        )
          continue;
        push({
          id: d.id,
          kind: k as Row["kind"],
          month: key(d.d.year, d.d.month, str(d.d.date)),
          date: str(d.d.date),
          amount: num(d.d.amount),
          cur: d.d.cur === "EUR" ? "EUR" : "RSD",
          who: str(d.d.who) || null,
          clientId: str(d.d.clientId) || null,
          note: str(d.d.note),
        });
      }
      for (const f of fin) {
        if (!f.d.year || !f.d.month) continue;
        const base = {
          month: key(f.d.year, f.d.month, ""),
          date: null,
          clientId: str(f.d.clientId) || null,
          note: "podela meseca",
        };
        const paid = (f.d.paid || {}) as Data;
        if (num(paid.amount) > 0)
          push({
            ...base,
            id: `fin:${f.id}:in`,
            kind: "in",
            amount: num(paid.amount),
            cur: paid.cur === "EUR" ? "EUR" : "RSD",
            who: null,
          });
        for (const [slug, v] of Object.entries(
          (f.d.shares || {}) as Record<string, Data>,
        ))
          if (num(v?.amount) > 0)
            push({
              ...base,
              id: `fin:${f.id}:${slug}`,
              kind: "pay",
              amount: num(v.amount),
              cur: v.cur === "EUR" ? "EUR" : "RSD",
              who: slug,
            });
      }
      for (const x of ex) {
        if (!(num(x.d.amount) > 0)) continue;
        const date = DATE.test(str(x.d.date))
          ? str(x.d.date)
          : iso(x.d.createdAt)?.slice(0, 10) || "";
        if (!date) continue;
        push({
          id: `exp:${x.id}`,
          kind: "exp",
          month: key(x.d.year, x.d.month, date),
          date,
          amount: num(x.d.amount),
          cur: x.d.cur === "EUR" ? "EUR" : "RSD",
          who: str(x.d.member) || null,
          clientId: null,
          note: str(x.d.note),
        });
      }
      const sel = rows.filter(
        (r) => r.month >= a && r.month <= b && (!c || r.clientId === c.id),
      );
      const sum = (rs: Row[], k: Row["kind"]) =>
        rs.filter((r) => r.kind === k).reduce((s, r) => s + r.rsd, 0);
      const tot = (rs: Row[]) => {
        const i = sum(rs, "in"),
          p = sum(rs, "pay"),
          e = sum(rs, "exp");
        return {
          incomeRSD: i,
          payoutsRSD: p,
          expensesRSD: e,
          restRSD: i - p - e,
        };
      };
      const months = [...new Set(sel.map((r) => r.month))].sort();
      const cIds = [
        ...new Set(
          sel.filter((r) => r.kind === "in").map((r) => r.clientId || ""),
        ),
      ];
      const tName = (s: string | null) =>
        s ? team.find((x) => x.slug === s)?.name || s : null;
      const cName = (id: string | null) =>
        id ? str(clients.find((x) => x.id === id)?.d.name) || id : null;
      return {
        from: a,
        to: b,
        client: c ? str(c.d.name) : null,
        eurToRsd: rate,
        total: tot(sel),
        byMonth: months.map((m) => ({
          month: m,
          ...tot(sel.filter((r) => r.month === m)),
        })),
        byClient: cIds.map((id) => ({
          client: cName(id || null) || "bez klijenta",
          incomeRSD: sum(
            sel.filter((r) => (r.clientId || "") === id),
            "in",
          ),
        })),
        payoutsByPerson: [
          ...new Set(
            sel.filter((r) => r.kind === "pay").map((r) => r.who || ""),
          ),
        ].map((w) => ({
          person: tName(w || null) || "?",
          payoutsRSD: sum(
            sel.filter((r) => (r.who || "") === w),
            "pay",
          ),
        })),
        entries: sel
          .sort((x, y) => (y.date || y.month).localeCompare(x.date || x.month))
          .slice(0, n || 100)
          .map((r) => ({
            id: r.id,
            kind: r.kind,
            month: r.month,
            date: r.date,
            amount: r.amount,
            cur: r.cur,
            rsd: r.rsd,
            person: tName(r.who),
            client: cName(r.clientId),
            note: r.note || null,
          })),
      };
    },
  );

  /* ======================= upis (faza 2, gasi se sa OS_MCP_WRITE=0) ======================= */

  const now = () => Date.now();
  const stamp = () => ({ updatedAt: now(), updatedBy: byClaude(me) });
  const undoNote = "undo_token važi 24 sata (alat undo).";

  tool(
    "create_script",
    "Nova skripta",
    `Upisuje novu skriptu u Content Manager klijenta, u izabrani period i fazu (podrazumevano write = To Write). body je tekst skripte u Markdown-u (**podebljano**, _kurziv_, liste, ---). Faze i formate uzmi iz os_info. Klijent skriptu odmah vidi u CRM-u. ${undoNote}`,
    {
      clientId: clientArg,
      monthId: periodArg,
      title: z.string().min(1).max(200),
      body: z.string().max(100000).describe("Tekst skripte (Markdown)."),
      format: z.string().optional().describe("Format iz os_info (npr. Skit)."),
      status: z.string().optional().describe("Faza, podrazumevano write."),
      angle: z
        .string()
        .max(120)
        .optional()
        .describe("Ugao (npr. Bol, Rezultati)."),
      location: z.string().max(300).optional(),
      props: z.string().max(1000).optional().describe("Rekviziti."),
    },
    W,
    async (a) => {
      const c = await resolveClient(L, a.clientId);
      const p = await resolvePeriod(L, c.id, a.monthId);
      const status = a.status ? resolveStatus(a.status) : "write";
      const format = a.format ? resolveFormat(a.format) : "";
      const same = await docs(me.sb, OS_COLS.scripts, (q) =>
        q.eq("data->>monthId", p.id),
      );
      const order =
        same
          .filter((s) => (str(s.d.status) || "write") === status)
          .reduce((m, s) => Math.max(m, num(s.d.order)), 0) + 1000;
      const id = newId();
      const r = await write(me, "create_script", [
        {
          op: "set",
          col: OS_COLS.scripts,
          id,
          data: {
            monthId: p.id,
            clientId: c.id,
            title: a.title.trim(),
            status,
            angle: (a.angle || "").trim(),
            format,
            models: [],
            location: (a.location || "").trim(),
            props: (a.props || "").trim(),
            ...scriptBody(a.body),
            order,
            createdBy: me.slug,
            createdAt: now(),
            ...stamp(),
          },
        },
      ]);
      return {
        id,
        title: a.title.trim(),
        client: str(c.d.name),
        period: { id: p.id, title: periodLabel(p) },
        status,
        statusName: statusName(status),
        undo_token: r.undo_token,
      };
    },
  );

  tool(
    "update_script",
    "Izmena skripte",
    `Menja polja postojeće skripte: naslov, tekst (body, Markdown, menja ceo tekst), format, fazu, ugao, lokaciju, rekvizite. Šalji samo polja koja se menjaju. Klijent izmene vidi u CRM-u. ${undoNote}`,
    {
      scriptId: z.string(),
      title: z.string().min(1).max(200).optional(),
      body: z
        .string()
        .max(100000)
        .optional()
        .describe("Ceo novi tekst (Markdown)."),
      format: z.string().optional(),
      status: z.string().optional(),
      angle: z.string().max(120).optional(),
      location: z.string().max(300).optional(),
      props: z.string().max(1000).optional(),
    },
    W,
    async (a) => {
      const s = await doc(me.sb, OS_COLS.scripts, a.scriptId);
      if (!s) fail(`Skripta ${a.scriptId} ne postoji.`);
      const patch: Data = {};
      if (a.title !== undefined) patch.title = a.title.trim();
      if (a.body !== undefined) Object.assign(patch, scriptBody(a.body));
      if (a.format !== undefined) patch.format = resolveFormat(a.format);
      if (a.status !== undefined) patch.status = resolveStatus(a.status);
      if (a.angle !== undefined) patch.angle = a.angle.trim();
      if (a.location !== undefined) patch.location = a.location.trim();
      if (a.props !== undefined) patch.props = a.props.trim();
      if (!Object.keys(patch).length)
        fail("Nije poslato nijedno polje za izmenu.");
      const r = await write(me, "update_script", [
        {
          op: "patch",
          col: OS_COLS.scripts,
          id: s!.id,
          data: { ...patch, ...stamp() },
          expect: {
            field: "updatedAt",
            value: s!.d.updatedAt == null ? "" : String(s!.d.updatedAt),
          },
        },
      ]);
      return {
        id: s!.id,
        changed: Object.keys(patch).filter((k) => k !== "md" && k !== "mdSig"),
        title: str(patch.title ?? s!.d.title),
        status: str(patch.status ?? s!.d.status) || "write",
        undo_token: r.undo_token,
      };
    },
  );

  tool(
    "update_script_status",
    "Faza skripte",
    `Pomera skriptu (ili više njih odjednom) u drugu fazu pipeline-a. Faze uzmi iz os_info. Klijent u CRM-u vidi novu fazu odmah. ${undoNote}`,
    {
      scriptId: z.string().optional(),
      scriptIds: z.array(z.string()).max(100).optional(),
      status: z.string().describe("Nova faza (id ili naziv)."),
    },
    W,
    async ({ scriptId, scriptIds, status }) => {
      const ids = [
        ...new Set([...(scriptIds || []), ...(scriptId ? [scriptId] : [])]),
      ];
      if (!ids.length) fail("Pošalji scriptId ili scriptIds.");
      const st = resolveStatus(status);
      const found = await docs(me.sb, OS_COLS.scripts, (q) => q.in("id", ids));
      const missing = ids.filter((id) => !found.some((s) => s.id === id));
      if (missing.length)
        fail(`Ove skripte ne postoje: ${missing.join(", ")}.`);
      /* na kraj kolone nove faze, kao kad se skripta prevuče u OS-u */
      const months = [...new Set(found.map((s) => str(s.d.monthId)))];
      const peers = await docs(me.sb, OS_COLS.scripts, (q) =>
        q.in("data->>monthId", months),
      );
      const top = new Map<string, number>();
      for (const s of peers)
        if ((str(s.d.status) || "write") === st)
          top.set(
            str(s.d.monthId),
            Math.max(top.get(str(s.d.monthId)) || 0, num(s.d.order)),
          );
      const ops: Op[] = [];
      const out = [];
      for (const s of found) {
        const from = str(s.d.status) || "write";
        out.push({ id: s.id, title: str(s.d.title), from, to: st });
        if (from === st) continue;
        const m = str(s.d.monthId);
        const order = (top.get(m) || 0) + 1000;
        top.set(m, order);
        ops.push({
          op: "patch",
          col: OS_COLS.scripts,
          id: s.id,
          data: { status: st, order, ...stamp() },
          expect: { field: "status", value: str(s.d.status) },
        });
      }
      if (!ops.length)
        return { scripts: out, statusName: statusName(st), changed: 0 };
      const r = await write(me, "update_script_status", ops);
      return {
        scripts: out,
        statusName: statusName(st),
        changed: ops.length,
        undo_token: r.undo_token,
      };
    },
  );

  tool(
    "delete_script",
    "Brisanje skripte",
    `VIDLJIVO KLIJENTU: skripta i komentari na nju nestaju iz OS-a i CRM-a. Pre izvršavanja pitaj korisnika. Vraća undo_token (24 sata) koji vraća skriptu sa komentarima.`,
    { scriptId: z.string() },
    D,
    async ({ scriptId }) => {
      const s = await doc(me.sb, OS_COLS.scripts, scriptId);
      if (!s) fail(`Skripta ${scriptId} ne postoji.`);
      const r = await write(me, "delete_script", [
        { op: "delete", col: OS_COLS.scripts, id: scriptId },
      ]);
      return {
        deleted: { id: scriptId, title: str(s!.d.title) },
        undo_token: r.undo_token,
      };
    },
  );

  tool(
    "resolve_comment",
    "Rešavanje komentara",
    `VIDLJIVO KLIJENTU: označava komentar klijenta kao rešen (klijent u CRM-u vidi da je rešen). Pre izvršavanja pitaj korisnika. kind: script za komentar na skriptu, creative za komentar na kreativu. ${undoNote}`,
    {
      commentId: z.string(),
      kind: z.enum(["script", "creative"]),
    },
    W,
    async ({ commentId, kind }) => {
      const col =
        kind === "script" ? OS_COLS.comments : OS_COLS.creativeComments;
      const x = await doc(me.sb, col, commentId);
      if (!x) fail(`Komentar ${commentId} (${kind}) ne postoji.`);
      if (x!.d.resolved)
        return { id: commentId, resolved: true, already: true };
      const r = await write(me, "resolve_comment", [
        {
          op: "patch",
          col,
          id: commentId,
          data: {
            resolved: true,
            resolvedAt: now(),
            resolvedBy: me.slug,
            updatedBy: byClaude(me),
          },
        },
      ]);
      return {
        id: commentId,
        kind,
        resolved: true,
        text: cut(str(x!.d.text), 120),
        undo_token: r.undo_token,
      };
    },
  );

  tool(
    "add_creative_note",
    "Beleška na kreativi",
    `Ostavlja belešku tima na kreativi (npr. Filip → Mihajlo: šta da se ispravi u montaži). Klijent je ne vidi. at = sekunda u videu, slide = broj slajda karusela (od 1). ${undoNote}`,
    {
      creativeId: z.string(),
      text: z.string().min(1).max(2000),
      at: z.number().min(0).optional().describe("Sekunda u videu."),
      slide: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe("Slajd karusela (od 1)."),
    },
    W,
    async ({ creativeId, text, at, slide }) => {
      const cr = await doc(me.sb, OS_COLS.creatives, creativeId);
      if (!cr) fail(`Kreativa ${creativeId} ne postoji.`);
      const id = newId();
      const t = now();
      const r = await write(me, "add_creative_note", [
        {
          op: "set",
          col: OS_COLS.creativeNotes,
          id,
          data: {
            clientId: cr!.d.clientId,
            creativeId,
            monthId: cr!.d.monthId,
            text: text.trim(),
            at: at ?? null,
            slide: slide != null ? slide - 1 : null,
            author: "team",
            authorId: me.slug,
            authorName: me.name,
            createdAt: t,
            order: t,
            resolved: false,
            updatedBy: byClaude(me),
          },
        },
      ]);
      return {
        id,
        creativeId,
        creative: str(cr!.d.title),
        undo_token: r.undo_token,
      };
    },
  );

  tool(
    "add_report",
    "Nov izveštaj",
    `VIDLJIVO KLIJENTU: dodaje izveštaj klijentu u izabrani period; klijent ga odmah vidi u CRM-u. Pre izvršavanja pitaj korisnika. loom = Loom link, html = pisani deo (cela HTML stranica); bar jedno od ta dva. ${undoNote}`,
    {
      clientId: clientArg,
      monthId: periodArg,
      title: z.string().min(1).max(200),
      loom: z.string().url().optional(),
      html: z.string().max(5_000_000).optional(),
    },
    W,
    async ({ clientId, monthId, title, loom, html }) => {
      if (!loom && !html) fail("Pošalji loom link, html ili oba.");
      if (loom && !/^https:\/\//i.test(loom))
        fail("Loom link mora da počinje sa https://.");
      const c = await resolveClient(L, clientId);
      const p = await resolvePeriod(L, c.id, monthId);
      const id = newId();
      const h = html || "";
      const n = h ? Math.ceil(h.length / REPORT_CHUNK) : 0;
      const t = now();
      const ops: Op[] = [];
      for (let i = 0; i < n; i++)
        ops.push({
          op: "set",
          col: OS_COLS.reportChunks,
          id: `${id}_${i}`,
          data: {
            reportId: id,
            clientId: c.id,
            i,
            data: h.slice(i * REPORT_CHUNK, (i + 1) * REPORT_CHUNK),
          },
        });
      ops.push({
        op: "set",
        col: OS_COLS.reports,
        id,
        data: {
          monthId: p.id,
          clientId: c.id,
          title: title.trim(),
          loom: loom || "",
          chunks: n,
          size: h.length,
          createdAt: t,
          order: t,
          createdBy: me.slug,
          updatedBy: byClaude(me),
        },
      });
      const r = await write(me, "add_report", ops);
      return {
        id,
        title: title.trim(),
        client: str(c.d.name),
        period: { id: p.id, title: periodLabel(p) },
        chunks: n,
        undo_token: r.undo_token,
      };
    },
  );

  const taskShape = {
    title: z.string().min(1).max(300),
    assignee: z
      .union([z.string(), z.array(z.string()).max(10)])
      .optional()
      .describe(
        "Ko radi: slug ili ime iz tima (jedno ili više), me = prijavljena osoba.",
      ),
    clientId: clientArg.optional().describe("Klijent, podrazumevano Skeylo."),
    due: z.string().regex(DATE).optional().describe("Rok (YYYY-MM-DD)."),
    start: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
      .optional()
      .describe(
        "Za događaj/sastanak: početak YYYY-MM-DDTHH:MM (lokalno vreme).",
      ),
    end: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
      .optional()
      .describe("Za događaj: kraj YYYY-MM-DDTHH:MM."),
  };
  async function people(v: string | string[] | undefined) {
    const list = v === undefined ? [] : Array.isArray(v) ? v : [v];
    return [
      ...new Set(await Promise.all(list.map((x) => resolvePerson(L, me, x)))),
    ];
  }

  tool(
    "create_task",
    "Nov task",
    `Pravi task u OS-u (Task Board). Sa due je task sa rokom, sa start je događaj (sastanak), bez oba je task bez roka. Tim dobija obaveštenje u Telegram grupi. ${undoNote}`,
    taskShape,
    W,
    async (a) => {
      if (a.due && a.start)
        fail("Task ima rok (due) ili termin (start), ne oba.");
      const assignees = await people(a.assignee ?? "me");
      const c = a.clientId ? await resolveClient(L, a.clientId) : null;
      const kind = a.start ? "event" : a.due ? "task" : "none";
      const id = newId();
      const t = now();
      const r = await write(me, "create_task", [
        {
          op: "set",
          col: OS_COLS.tasks,
          id,
          data: {
            title: a.title.trim(),
            assignees,
            clientId: c ? c.id : "skeylo",
            projectId: "",
            kind,
            due: kind === "task" ? a.due : "",
            start: kind === "event" ? a.start : "",
            end: kind === "event" && a.end && a.end >= a.start! ? a.end : "",
            done: false,
            doneAt: null,
            createdBy: me.slug,
            createdAt: t,
            order: t,
            updatedBy: byClaude(me),
          },
        },
      ]);
      return {
        id,
        title: a.title.trim(),
        kind,
        assignees: await Promise.all(assignees.map((s) => nameOf(L, s))),
        undo_token: r.undo_token,
      };
    },
  );

  tool(
    "update_task",
    "Izmena taska",
    `Menja task: naslov, ko radi, klijent, rok ili termin, status (done = završen, open = ponovo otvoren). Šalji samo ono što se menja. ${undoNote}`,
    {
      taskId: z.string(),
      title: taskShape.title.optional(),
      assignee: taskShape.assignee,
      clientId: taskShape.clientId,
      due: z
        .string()
        .regex(/^(\d{4}-\d{2}-\d{2})?$/)
        .optional()
        .describe("Nov rok (YYYY-MM-DD), prazno = bez roka."),
      start: taskShape.start,
      end: taskShape.end,
      status: z.enum(["open", "done"]).optional(),
    },
    W,
    async (a) => {
      const t = await doc(me.sb, OS_COLS.tasks, a.taskId);
      if (!t) fail(`Task ${a.taskId} ne postoji.`);
      const patch: Data = {};
      if (a.title !== undefined) patch.title = a.title.trim();
      if (a.assignee !== undefined) patch.assignees = await people(a.assignee);
      if (a.clientId !== undefined)
        patch.clientId = (await resolveClient(L, a.clientId)).id;
      if (a.due !== undefined) {
        patch.due = a.due;
        patch.kind = a.due ? "task" : "none";
        patch.start = "";
        patch.end = "";
      }
      if (a.start !== undefined) {
        patch.kind = "event";
        patch.start = a.start;
        patch.due = "";
        patch.end = a.end && a.end >= a.start ? a.end : "";
      } else if (a.end !== undefined) patch.end = a.end;
      if (a.status !== undefined) {
        const done = a.status === "done";
        patch.done = done;
        patch.doneAt = done ? now() : null;
        patch.doneBy = me.slug;
      }
      if (!Object.keys(patch).length)
        fail("Nije poslato nijedno polje za izmenu.");
      const r = await write(me, "update_task", [
        {
          op: "patch",
          col: OS_COLS.tasks,
          id: t!.id,
          data: { ...patch, updatedBy: byClaude(me) },
        },
      ]);
      return {
        id: t!.id,
        changed: Object.keys(patch),
        undo_token: r.undo_token,
      };
    },
  );

  tool(
    "delete_task",
    "Brisanje taska",
    "Briše task iz OS-a. Vraća undo_token (24 sata) koji ga vraća (alat undo).",
    { taskId: z.string() },
    D,
    async ({ taskId }) => {
      const t = await doc(me.sb, OS_COLS.tasks, taskId);
      if (!t) fail(`Task ${taskId} ne postoji.`);
      const r = await write(me, "delete_task", [
        { op: "delete", col: OS_COLS.tasks, id: taskId },
      ]);
      return {
        deleted: { id: taskId, title: str(t!.d.title) },
        undo_token: r.undo_token,
      };
    },
  );

  tool(
    "update_project_page",
    "Izmena stranice",
    `Dopisuje (append) ili zamenjuje (replace) sadržaj stranice iz General-a ili projekta. content je Markdown. Ako neko istovremeno piše na istoj stranici u OS-u, OS spaja izmene. ${undoNote}`,
    {
      pageId: z.string(),
      content: z.string().max(200000),
      mode: z.enum(["append", "replace"]),
    },
    W,
    async ({ pageId, content, mode }) => {
      for (let n = 0; ; n++) {
        const p = await doc(me.sb, OS_COLS.notes, pageId);
        if (!p) fail(`Stranica ${pageId} ne postoji (ili je privatna).`);
        const cur = str(p!.d.md);
        const add = content.replace(/\r\n?/g, "\n").trim();
        const md =
          mode === "replace"
            ? add
              ? add + "\n"
              : ""
            : (cur.trimEnd() ? cur.trimEnd() + "\n\n" : "") + add + "\n";
        try {
          const r = await write(me, "update_project_page", [
            {
              op: "patch",
              col: OS_COLS.notes,
              id: pageId,
              data: { md, ...stamp() },
              expect: { field: "md", value: cur },
            },
          ]);
          return {
            id: pageId,
            title: str(p!.d.title),
            mode,
            length: md.length,
            undo_token: r.undo_token,
          };
        } catch (e) {
          if (
            n >= 2 ||
            !(e instanceof OsError) ||
            !/upravo izmenio/.test(e.message)
          )
            throw e;
        }
      }
    },
  );

  tool(
    "undo",
    "Poništi",
    "Vraća zapis kakav je bio pre MCP upisa (obrisan ili izmenjen), po undo_token-u iz tog upisa. Važi 24 sata, samo za osobu koja je upisala, i samo ako niko posle toga nije menjao isti zapis.",
    { undo_token: z.string().min(16).max(128) },
    W,
    async ({ undo_token }) => {
      const r = await undo(me, undo_token);
      return { undone: r.tool, restored: r.restored, docs: r.docs };
    },
  );
}
