// Registar entiteta Skeylo OS MCP v2. Svih 9 alata radi nad njim: novo polje ili modul u OS-u
// ulazi ovde jednim redom, bez novog alata. Spisak sa oznakama je u docs/os/MCP-v2.md.
//
// Polje: k = ime za Claude-a, t = tip, db = ključ u os.docs.data (ako nije isti), w = upisivo
// (1) ili samo pri pravljenju ("c"), cv = vidi ga klijent u CRM-u, req = obavezno pri
// pravljenju, long = dug tekst (nikad u listi), heavy = samo kad se traži u fields.
// Sve što nije u registru nijedan alat ne vraća: vault, kontakti modela i leadova, kontakt
// sa /sastanak (tasks.call), javni link foldera (share), putanje fajlova u Storage-u.
import { OS_COLS, OS_SCHEMA, REPORT_CHUNK } from "@/lib/os-schema";
import { scriptBody, sig } from "@/lib/os-mcp/markdown";
import {
  byClaude,
  doc,
  docs,
  newId,
  type Data,
  type Doc,
  type Me,
  type Op,
} from "@/lib/os-mcp/os";
import M from "../../../public/os-app/meetcore.js";
import Q from "../../../public/os-app/quarters.js";
import { flat, type Ctx } from "./ctx";
import { scheduleOps } from "./schedule";
import { htmlView, mdView } from "./text";
import {
  arr,
  bad,
  DATE,
  fold,
  MONTHS,
  num,
  stamp,
  str,
  today,
  TZ,
} from "./util";

export type FT =
  | "str"
  | "text"
  | "md"
  | "html"
  | "num"
  | "bool"
  | "date"
  | "datetime"
  | "time"
  | "enum"
  | "client"
  | "period"
  | "person"
  | "persons"
  | "models"
  | "ref"
  | "quarter"
  | "stamp";

/* where {quarter}: kvartali iz filtera i njihovi meseci */
export type QSet = {
  ids: Set<string>;
  months: Set<string>;
  qs: Data[]; // ravni kvartali (quarters.js)
};

export type Field = {
  k: string;
  t: FT;
  db?: string;
  w?: 1 | "c";
  cv?: 1;
  req?: 1;
  long?: 1;
  heavy?: 1;
  vals?: readonly string[];
  ref?: string;
  note?: string;
  /* vrednost za prikaz (i za where nad izvedenim poljima) */
  get?: (d: Data, x: Ctx, doc: Doc) => unknown | Promise<unknown>;
  /* upis: vraća deo dokumenta (umesto {db: vrednost}) */
  set?: (v: unknown, x: Ctx, w: WCtx) => Data | Promise<Data>;
  /* text_edits/append: md = Markdown iz OS-a (boje ostaju), html = HTML viđen kao Markdown,
     plain = tekst kakav jeste, script = tekst skripte (md ili body) */
  edit?: "md" | "html" | "plain" | "script";
  /* polje tipa period: "quarter" = mora biti kvartal (cilj), inače kvartal nije dozvoljen */
  pt?: "quarter";
  /* t "quarter": da li zapis spada u kvartale iz filtera (podrazumevano: monthId u mesecima) */
  qm?: (d: Data, q: QSet) => boolean;
  /* polje sa db "__…" koje se ipak čita i filtrira (client stranice: izveden iz prostora) */
  show?: 1;
  /* where nad izvedenom vrednošću: gradi proveru jednom po pozivu */
  match?: (
    v: unknown,
    x: Ctx,
  ) => Promise<(doc: Doc) => boolean | Promise<boolean>>;
};

/* stanje jednog zapisa dok se gradi upis */
export type WCtx = {
  cur: Doc | null;
  input: Data;
  clientId: string;
  periodId: string;
  data: Data; // ono što je do sada izračunato
};

export type Pre = {
  clientIds?: string[];
  periodIds?: string[];
  ids?: string[];
};

export type Entity = {
  name: string;
  col: string;
  cols?: string[]; // kad entitet živi u više kolekcija (komentari)
  title: string;
  text?: string; // glavni dug tekst (section, text_edits)
  scope?: "client" | "period";
  list: string[];
  ops: string; // c = pravi, u = menja, d = briše
  desc: string;
  cv?: string;
  defaults?: Data; // podrazumevani where (npr. samo otvoreni taskovi)
  /* os_find ih izostavi (i kaže koliko) dok se ne traže preko polja omitBy ili po id-ju */
  omit?: (d: Doc) => boolean;
  omitBy?: string;
  omitNote?: string;
  sort?: (a: Doc, b: Doc) => number;
  fields: Field[];
  include?: Record<
    string,
    (x: Ctx, ds: Doc[]) => Promise<Map<string, unknown>>
  >;
  load?: (x: Ctx, pre: Pre) => Promise<Doc[]>;
  /* ključevi data koji su dovoljni za liste (bez dugog teksta): os_find ih čita umesto celog zapisa */
  light?: string[];
  /* upis: gradi ops (podrazumevano set/patch/delete jednog dokumenta) */
  create?: (x: Ctx, w: WCtx, id: string) => Promise<Op[]>;
  update?: (x: Ctx, w: WCtx, cur: Doc) => Promise<Op[]>;
  remove?: (x: Ctx, cur: Doc) => Promise<Op[]>;
  /* posle svih ops jednog poziva (npr. raspored snimanja) */
  after?: (x: Ctx, ops: Op[], before: Doc[]) => Promise<Op[]>;
  noStamp?: 1; // dokumenti bez updatedAt/updatedBy
  idName?: string; // kad id ima značenje (shoot_day: datum)
  /* ref po nečemu što nije id ni naslov (sastanak: datum, "next"); null = dalje po naslovu */
  resolve?: (x: Ctx, arg: string, clientId?: string) => Promise<string | null>;
};

/* ---------------- pomoćno ---------------- */

const by = (me: Me) => byClaude(me);
const stampOf = (x: Ctx) => ({ updatedAt: Date.now(), updatedBy: by(x.me) });
const created = (x: Ctx) => {
  const t = Date.now();
  return { createdAt: t, createdBy: x.me.slug, order: t };
};
const CANCELED: string = OS_SCHEMA.canceled.id;
const statusIds = (): string[] => [
  ...OS_SCHEMA.statuses.map((s) => s.id),
  CANCELED,
];
/* otkazana skripta pamti fazu, mesto u koloni, osobu i vreme (isto kao app.js) */
const cancelFields = (x: Ctx, from: string, order: unknown) => ({
  canceledFrom: from,
  canceledOrder: num(order),
  canceledBy: x.me.slug,
  canceledAt: Date.now(),
});
const statusIx = (id: unknown) => {
  const i = statusIds().indexOf(str(id) || "write");
  return i < 0 ? 99 : i;
};
const byOrder = (a: Doc, b: Doc) =>
  num(a.d.order) - num(b.d.order) || num(a.d.createdAt) - num(b.d.createdAt);
const byDateTime = (a: Doc, b: Doc) =>
  (str(a.d.date) + str(a.d.start)).localeCompare(
    str(b.d.date) + str(b.d.start),
  ) || num(a.d.dayOrder) - num(b.d.dayOrder);

/* id zapisa iz imena ili id-ja (pun ili prvih 8 znakova) unutar opsega */
export async function refId(
  x: Ctx,
  entity: string,
  arg: unknown,
  scope?: { clientId?: string; filter?: (d: Doc) => boolean },
): Promise<string> {
  const a = str(arg).trim();
  if (!a) return "";
  const E = ENTITY[entity];
  if (E.resolve) {
    const r = await E.resolve(x, a, scope?.clientId);
    if (r) return r;
  }
  const list = (
    await loadEntity(
      x,
      E,
      scope?.clientId ? { clientIds: [scope.clientId] } : {},
    )
  ).filter((d) => !scope?.filter || scope.filter(d));
  const exact = list.find((d) => d.id === a);
  if (exact) return exact.id;
  const pre = a.length >= 4 ? list.filter((d) => d.id.startsWith(a)) : [];
  if (pre.length === 1) return pre[0].id;
  const f = fold(a);
  const named = list.filter((d) => fold(d.d[fieldDb(E, E.title)]) === f);
  if (named.length === 1) return named[0].id;
  const part = named.length
    ? named
    : list.filter((d) => fold(d.d[fieldDb(E, E.title)]).includes(f));
  if (part.length === 1) return part[0].id;
  return bad(
    `${E.name} '${a}' ${
      part.length
        ? `matches ${part.length}: ${part
            .slice(0, 8)
            .map(
              (d) => `${str(d.d[fieldDb(E, E.title)])} (${d.id.slice(0, 8)})`,
            )
            .join(", ")}`
        : "not found"
    }.`,
  );
}

export const fieldDb = (E: Entity, k: string) => {
  const f = E.fields.find((x) => x.k === k);
  return f ? f.db || f.k : k;
};

/* učitavanje svih dokumenata entiteta (uz filtere koje baza može da primeni) */
export async function loadEntity(
  x: Ctx,
  E: Entity,
  pre: Pre = {},
  light = false,
): Promise<Doc[]> {
  if (E.load) return E.load(x, pre);
  const cols = E.cols || [E.col];
  if (light && E.light) {
    const sel = "id,v," + E.light.map((k) => `${k}:data->${k}`).join(",");
    const out: Doc[] = [];
    for (const c of cols)
      for (let from = 0; ; from += 1000) {
        let q = x.sb.from("docs").select(sel).eq("col", c);
        if (pre.ids) q = q.in("id", pre.ids);
        if (pre.clientIds && pre.clientIds.length === 1)
          q = q.eq("client_id", pre.clientIds[0]);
        else if (pre.clientIds) q = q.in("client_id", pre.clientIds);
        if (pre.periodIds && E.scope === "period")
          q = q.in("data->>monthId", pre.periodIds);
        const { data, error } = await q.order("id").range(from, from + 999);
        if (error) throw error;
        for (const r of (data || []) as unknown as Data[]) {
          const d: Data = { __col: c };
          for (const k of E.light)
            if (r[k] !== null && r[k] !== undefined) d[k] = r[k];
          out.push({ id: str(r.id), v: num(r.v), d });
        }
        if (!data || data.length < 1000) break;
      }
    return out;
  }
  const out = await Promise.all(
    cols.map((c) =>
      docs(x.sb, c, (q) => {
        let r = q;
        if (pre.ids) r = r.in("id", pre.ids);
        if (pre.clientIds && pre.clientIds.length === 1)
          r = r.eq("client_id", pre.clientIds[0]);
        else if (pre.clientIds) r = r.in("client_id", pre.clientIds);
        if (pre.periodIds && E.scope === "period")
          r = r.in("data->>monthId", pre.periodIds);
        return r;
      }).then((ds) => ds.map((d) => ({ ...d, d: { ...d.d, __col: c } }))),
    ),
  );
  return out.flat();
}

/* ---------------- polja koja se ponavljaju ---------------- */

const fClient = (w: 1 | "c" = "c", req = true): Field => ({
  k: "client",
  t: "client",
  db: "clientId",
  w,
  ...(req ? { req: 1 as const } : {}),
});
const fPeriod = (w: 1 | "c" = 1): Field => ({
  k: "period",
  t: "period",
  db: "monthId",
  w,
  note: "default current",
});
const fCreated: Field = { k: "created", t: "stamp", db: "createdAt" };
const fUpdated: Field = { k: "updated", t: "stamp", db: "updatedAt" };

/* kvartal zapisa iz njegovog meseca (samo čitanje); where {quarter} obuhvata sve mesece kvartala */
const qLabel = async (x: Ctx, p: Doc | null | undefined) =>
  p ? x.periodLabel(p.d.type === "quarter" ? p : await x.parentQuarter(p)) : "";
const fQuarter = (
  note = "read-only; where {quarter} covers all its months",
): Field => ({
  k: "quarter",
  t: "quarter",
  db: "monthId",
  note,
  get: async (d, x) => qLabel(x, await x.periodById(d.monthId)),
});

/* ---------------- skripta: tekst ---------------- */

/* tekst skripte kao Markdown: md kad odgovara body-ju (OS editor), inače iz body-ja */
export function scriptMarkdown(d: Data, colors: boolean): string {
  const body = str(d.body);
  if (typeof d.md === "string" && d.mdSig === sig(body))
    return colors ? d.md : mdView(d.md).text;
  return htmlView(body, colors).text;
}
export const scriptHasMd = (d: Data) =>
  typeof d.md === "string" && d.mdSig === sig(str(d.body));

/* kraj kolone faze u periodu, kao kad se skripta prevuče u OS-u */
async function endOrder(
  x: Ctx,
  monthId: string,
  status: string,
  taken: Map<string, number>,
) {
  const k = monthId + "|" + status;
  if (!taken.has(k)) {
    const peers = await docs(x.sb, OS_COLS.scripts, (q) =>
      q.eq("data->>monthId", monthId),
    );
    taken.set(
      k,
      peers
        .filter((s) => (str(s.d.status) || "write") === status)
        .reduce((m, s) => Math.max(m, num(s.d.order)), 0),
    );
  }
  const o = (taken.get(k) || 0) + 1000;
  taken.set(k, o);
  return o;
}

/* ---------------- entiteti ---------------- */

const E_CLIENT: Entity = {
  name: "client",
  col: OS_COLS.clients,
  title: "name",
  list: ["id", "name", "kind"],
  ops: "cu",
  desc: "client (alias in os_overview)",
  cv: "name",
  sort: byOrder,
  fields: [
    { k: "name", t: "str", w: 1, cv: 1, req: 1 },
    {
      k: "kind",
      t: "enum",
      w: "c",
      vals: ["client", "internal"],
      note: "default client",
    },
    { k: "color", t: "str", w: 1 },
    { k: "order", t: "num", w: 1 },
    { k: "logo", t: "str" },
  ],
  /* kao OS: novi klijent dobija Client Platform i tekući mesec */
  async create(x, w, id) {
    const all = await x.clients();
    const t = Date.now();
    const d = new Date(today() + "T12:00:00Z");
    const data = {
      kind: "client",
      color: "#4fbfa8",
      order: all.reduce((a, c) => Math.max(a, num(c.d.order)), 0) + 1,
      ...w.data,
      updatedBy: by(x.me),
    };
    return [
      { op: "set", col: OS_COLS.clients, id, data },
      {
        op: "set",
        col: OS_COLS.items,
        id: newId(),
        data: {
          clientId: id,
          type: "platform",
          title: "Client Platform",
          order: 0,
        },
      },
      {
        op: "set",
        col: OS_COLS.items,
        id: newId(),
        data: {
          clientId: id,
          type: "month",
          title: MONTHS[d.getUTCMonth()],
          year: d.getUTCFullYear(),
          month: d.getUTCMonth() + 1,
          order: t,
          createdBy: x.me.slug,
        },
      },
    ];
  },
};

const E_PERIOD: Entity = {
  name: "period",
  col: OS_COLS.items,
  title: "title",
  scope: "client",
  list: ["id", "title", "type", "parent"],
  ops: "cu",
  desc: "month, quarter, cycle, platform or project of a client; a month can belong to a quarter (parent), set from its date",
  cv: "title",
  fields: [
    fClient(),
    {
      k: "type",
      t: "enum",
      w: "c",
      vals: OS_SCHEMA.periodTypes,
      note: "default month",
    },
    {
      k: "title",
      t: "str",
      w: 1,
      cv: 1,
      note: 'month: default month name; quarter: default "Kvartal N YYYY"',
      get: (d, x, doc) => x.periodLabel(doc),
    },
    { k: "year", t: "num", w: 1 },
    {
      k: "month",
      t: "num",
      w: 1,
      note: '1-12; or month "2027-01" sets year too; quarter: any month of it',
      set: (v) => {
        const m = /^(\d{4})-(\d{1,2})$/.exec(str(v));
        if (m) return { year: +m[1], month: +m[2] };
        const n = num(v);
        if (!(n >= 1 && n <= 12)) bad("month: 1-12 or YYYY-MM.");
        return { month: n };
      },
    },
    {
      k: "parent",
      t: "ref",
      ref: "period",
      db: "parentId",
      w: 1,
      note: "quarter of a month; set automatically from the month's date",
      get: async (_d, x, doc) => x.periodLabel(await x.parentQuarter(doc)),
    },
    { k: "order", t: "num", w: 1 },
    {
      k: "current",
      t: "bool",
      get: async (d, x, doc) =>
        (await x.current(str(d.clientId)))?.id === doc.id,
    },
  ],
  load: async (x, pre) =>
    (await x.periods()).filter(
      (p) =>
        (!pre.clientIds || pre.clientIds.includes(str(p.d.clientId))) &&
        (!pre.ids || pre.ids.includes(p.id)),
    ),
  sort: (a, b) =>
    str(a.d.clientId).localeCompare(str(b.d.clientId)) ||
    (OS_SCHEMA.periodTypes as readonly string[]).indexOf(str(a.d.type)) -
      (OS_SCHEMA.periodTypes as readonly string[]).indexOf(str(b.d.type)) ||
    num(a.d.year) * 12 +
      num(a.d.month) -
      (num(b.d.year) * 12 + num(b.d.month)) ||
    num(a.d.order) - num(b.d.order),
  async create(x, w, id) {
    const d = { type: "month", ...w.data } as Data;
    if (d.type === "month") {
      const t = today();
      const year = num(d.year) || +t.slice(0, 4);
      const month = num(d.month);
      if (!(month >= 1 && month <= 12))
        bad("A month period needs month (1-12 or YYYY-MM).");
      const dup = (await x.periodsOf(w.clientId)).find(
        (p) =>
          p.d.type === "month" &&
          num(p.d.year) === year &&
          num(p.d.month) === month,
      );
      if (dup)
        bad(
          `${x.periodLabel(dup)} already exists for this client (${dup.id.slice(0, 8)}).`,
        );
      Object.assign(d, {
        year,
        month,
        title: str(d.title) || MONTHS[month - 1],
      });
    } else if (d.type === "quarter") {
      // godina i redni broj: iz year/month ili iz naslova ("Kvartal 2 2027", "K2 2027")
      const qp = Q.parse(str(d.title));
      const year = num(d.year) || qp?.year || 0;
      const n = num(d.month) ? Q.qOf(num(d.month)) : qp?.q || 0;
      if (!year || !n)
        bad(
          'A quarter needs year and month (any month of it, or "2027-04"), or a title like "Kvartal 2 2027".',
        );
      const dup = (await x.periodsOf(w.clientId)).find(
        (p) =>
          p.d.type === "quarter" && num(p.d.year) === year && Q.nOf(p.d) === n,
      );
      if (dup)
        bad(
          `${x.periodLabel(dup)} already exists for this client (${dup.id.slice(0, 8)}).`,
        );
      Object.assign(d, {
        year,
        month: Q.startOf(n),
        title: str(d.title) || Q.label(n, year),
      });
    } else if (!str(d.title)) bad("title is required for this period type.");
    return [
      {
        op: "set",
        col: OS_COLS.items,
        id,
        data: {
          order: Date.now(),
          createdBy: x.me.slug,
          ...d,
          clientId: w.clientId,
        },
      },
    ];
  },
  /* veza mesec → kvartal (public/os-app/quarters.js), za ceo poziv odjednom: novi mesec dobija
     kvartal, promenjen datum ga menja, novi kvartal preuzima mesece bez kvartala */
  async after(x, ops) {
    const work = new Map((await x.periods()).map((p) => [p.id, flat(p)]));
    const vOf = new Map((await x.periods()).map((p) => [p.id, p.v]));
    type W = Extract<Op, { data: Data }>;
    const mine = ops.filter(
      (o): o is W =>
        o.col === OS_COLS.items && (o.op === "set" || o.op === "patch"),
    );
    for (const o of mine)
      work.set(
        o.id,
        o.op === "set"
          ? { ...o.data, id: o.id }
          : { ...work.get(o.id), ...o.data, id: o.id },
      );
    const items = [...work.values()];
    const name = (p: Data) =>
      x.periodLabel({ id: str(p.id), v: 0, d: p } as Doc);
    for (const o of mine) {
      const it = work.get(o.id)!;
      const explicit = "parentId" in o.data;
      if (it.type !== "month") {
        if (explicit && it.parentId)
          bad(
            it.type === "quarter"
              ? "A quarter has no parent."
              : "Only a month can have a parent quarter.",
          );
        continue;
      }
      if (explicit) {
        if (!it.parentId) {
          o.data.parentId = null;
          continue;
        }
        const q = work.get(str(it.parentId));
        if (!q || !Q.isQ(q) || q.clientId !== it.clientId)
          bad(`parent: ${q ? name(q) : "it"} is not a quarter of this client.`);
        if (!Q.contains(q, it))
          bad(`parent: ${name(it)} is not in ${name(q!)}.`);
        continue;
      }
      if (o.op === "patch" && !("year" in o.data) && !("month" in o.data))
        continue;
      const q = Q.quarterFor(items, str(it.clientId), it.year, it.month);
      const want = q ? q.id : null;
      if ((it.parentId || null) !== want) {
        if (want || o.op === "patch") o.data.parentId = want;
        it.parentId = want;
      }
    }
    const extra: Op[] = [];
    for (const o of mine) {
      const q = work.get(o.id)!;
      if (o.op !== "set" || q.type !== "quarter") continue;
      for (const m of items)
        if (
          m.clientId === q.clientId &&
          Q.contains(q, m) &&
          !Q.parentOf(items, m) &&
          !mine.some((p) => p.id === m.id)
        )
          extra.push({
            op: "patch",
            col: OS_COLS.items,
            id: str(m.id),
            data: { parentId: q.id },
            expect_v: vOf.get(str(m.id)),
          });
    }
    return extra;
  },
  noStamp: 1,
};

const E_SCRIPT: Entity = {
  name: "script",
  col: OS_COLS.scripts,
  title: "title",
  text: "text",
  scope: "period",
  list: ["id", "title", "status", "format"],
  ops: "cud",
  desc: "script in the Content Manager",
  cv: "title, status, text, format",
  sort: (a, b) =>
    statusIx(a.d.status) - statusIx(b.d.status) ||
    num(a.d.order) - num(b.d.order),
  light: [
    "title",
    "status",
    "format",
    "angle",
    "location",
    "props",
    "models",
    "modelNames",
    "clientId",
    "monthId",
    "order",
    "canceledFrom",
    "canceledOrder",
    "canceledBy",
    "canceledAt",
    "createdAt",
    "createdBy",
    "updatedAt",
    "updatedBy",
  ],
  omit: (d) => str(d.d.status) === CANCELED,
  omitBy: "status",
  omitNote: `canceled scripts left out; add where {status: "${OS_SCHEMA.canceled.name}"} to see them`,
  fields: [
    fClient(),
    fPeriod(),
    fQuarter(),
    { k: "title", t: "str", w: 1, cv: 1, req: 1 },
    {
      k: "status",
      t: "enum",
      w: 1,
      cv: 1,
      vals: statusIds(),
      note: "id, name or client name; default write. canceled is not a pipeline stage: it keeps the text and comments, hides the script from the client, and remembers the stage it came from. Set status to canceledFrom to bring it back",
      get: (d) => str(d.status) || "write",
    },
    {
      k: "format",
      t: "enum",
      w: 1,
      cv: 1,
      vals: OS_SCHEMA.formats.map((f) => f.name),
    },
    { k: "angle", t: "str", w: 1 },
    { k: "location", t: "str", w: 1 },
    { k: "props", t: "text", w: 1 },
    {
      k: "models",
      t: "models",
      w: 1,
      note: "model names",
      set: async (v, x) => {
        const ids = await x.modelIds(v);
        return { models: ids, modelNames: await x.modelNames(ids) };
      },
    },
    {
      k: "text",
      t: "md",
      w: 1,
      cv: 1,
      long: 1,
      edit: "script",
      get: (d) => scriptMarkdown(d, false),
      set: (v) => scriptBody(str(v)),
    },
    { k: "canceledFrom", t: "str", note: "stage before canceling" },
    { k: "canceledBy", t: "str" },
    { k: "canceledAt", t: "stamp" },
    fUpdated,
    { k: "updatedBy", t: "str" },
  ],
  include: {
    async comments(x, ds) {
      const ids = ds.map((d) => d.id);
      const cm = ids.length
        ? await docs(x.sb, OS_COLS.comments, (q) =>
            q.in("data->>scriptId", ids),
          )
        : [];
      const m = new Map<string, unknown>();
      for (const c of cm.sort(
        (a, b) => num(a.d.createdAt) - num(b.d.createdAt),
      )) {
        const k = str(c.d.scriptId);
        const l = (m.get(k) as unknown[]) || [];
        l.push({
          id: c.id.slice(0, 8),
          author: str(c.d.authorName),
          text: str(c.d.text),
          quote: str(c.d.quote),
          resolved: !!c.d.resolved,
          at: stamp(c.d.createdAt),
        });
        m.set(k, l);
      }
      return m;
    },
  },
  async create(x, w, id) {
    const status = str(w.data.status) || "write";
    const order = await endOrder(x, w.periodId, status, orderCache(x));
    return [
      {
        op: "set",
        col: OS_COLS.scripts,
        id,
        data: {
          title: "",
          status,
          angle: "",
          format: "",
          models: [],
          location: "",
          props: "",
          ...scriptBody(""),
          ...w.data,
          ...(status === CANCELED ? cancelFields(x, "write", order) : {}),
          monthId: w.periodId,
          clientId: w.clientId,
          order,
          createdBy: x.me.slug,
          createdAt: Date.now(),
          ...stampOf(x),
        },
      },
    ];
  },
  async update(x, w, cur) {
    const patch: Data = { ...w.data };
    const to = str(patch.status);
    const was = str(cur.d.status) || "write";
    const month = str(patch.monthId) || str(cur.d.monthId);
    if (
      (to && to !== (str(cur.d.status) || "write")) ||
      month !== str(cur.d.monthId)
    )
      patch.order = await endOrder(
        x,
        month,
        to || str(cur.d.status) || "write",
        orderCache(x),
      );
    if (to === CANCELED && was !== CANCELED)
      Object.assign(patch, cancelFields(x, was, cur.d.order));
    else if (to && to !== CANCELED && was === CANCELED) {
      // nazad u istu fazu istog meseca: i na isto mesto u koloni
      if (
        to === str(cur.d.canceledFrom) &&
        month === str(cur.d.monthId) &&
        typeof cur.d.canceledOrder === "number"
      )
        patch.order = cur.d.canceledOrder;
      Object.assign(patch, {
        canceledFrom: null,
        canceledOrder: null,
        canceledBy: null,
        canceledAt: null,
      });
    }
    const ops: Op[] = [
      {
        op: "patch",
        col: OS_COLS.scripts,
        id: cur.id,
        data: { ...patch, ...stampOf(x) },
      },
    ];
    // premeštena u drugi period: komentari idu sa njom
    if (patch.monthId && patch.monthId !== cur.d.monthId) {
      const cm = await docs(x.sb, OS_COLS.comments, (q) =>
        q.eq("data->>scriptId", cur.id),
      );
      for (const c of cm)
        ops.push({
          op: "patch",
          col: OS_COLS.comments,
          id: c.id,
          data: { monthId: patch.monthId },
        });
    }
    return ops;
  },
};

const orderCaches = new WeakMap<Ctx, Map<string, number>>();
function orderCache(x: Ctx) {
  let m = orderCaches.get(x);
  if (!m) orderCaches.set(x, (m = new Map()));
  return m;
}

/* naslov skripte ili kreative na koju se odnosi komentar */
async function titlesOf(x: Ctx, col: string, ids: string[]) {
  const key = col + ":" + ids.sort().join(",");
  let m = titleCaches.get(x);
  if (!m) titleCaches.set(x, (m = new Map()));
  if (!m.has(key))
    m.set(
      key,
      ids.length
        ? docs(x.sb, col, (q) => q.in("id", ids)).then(
            (ds) => new Map(ds.map((d) => [d.id, str(d.d.title)])),
          )
        : Promise.resolve(new Map()),
    );
  return m.get(key)!;
}
const titleCaches = new WeakMap<
  Ctx,
  Map<string, Promise<Map<string, string>>>
>();
const commentTargets = new WeakMap<Ctx, Promise<Map<string, string>>>();
function targets(x: Ctx): Promise<Map<string, string>> {
  let p = commentTargets.get(x);
  if (!p) {
    p = (async () => {
      const [cm, ccm] = await Promise.all([
        docs(x.sb, OS_COLS.comments),
        docs(x.sb, OS_COLS.creativeComments),
      ]);
      const [st, ct] = await Promise.all([
        titlesOf(x, OS_COLS.scripts, [
          ...new Set(cm.map((c) => str(c.d.scriptId))),
        ]),
        titlesOf(x, OS_COLS.creatives, [
          ...new Set(ccm.map((c) => str(c.d.creativeId))),
        ]),
      ]);
      return new Map([...st, ...ct]);
    })();
    commentTargets.set(x, p);
  }
  return p;
}

const E_COMMENT: Entity = {
  name: "comment",
  col: OS_COLS.comments,
  cols: [OS_COLS.comments, OS_COLS.creativeComments],
  title: "text",
  scope: "period",
  list: ["id", "on", "author", "text"],
  ops: "ud",
  desc: "client comment on a script or creative",
  cv: "all",
  defaults: { resolved: false },
  sort: (a, b) => num(b.d.createdAt) - num(a.d.createdAt),
  fields: [
    fClient("c", false),
    { ...fPeriod(), w: undefined },
    {
      k: "kind",
      t: "enum",
      vals: ["script", "creative"],
      get: (d) =>
        d.__col === OS_COLS.creativeComments ? "creative" : "script",
    },
    {
      k: "on",
      t: "str",
      note: "script or creative title",
      get: async (d, x) =>
        (await targets(x)).get(str(d.scriptId) || str(d.creativeId)) || "",
    },
    { k: "script", t: "ref", ref: "script", db: "scriptId" },
    { k: "creative", t: "ref", ref: "creative", db: "creativeId" },
    { k: "text", t: "text", cv: 1 },
    { k: "quote", t: "text", cv: 1 },
    { k: "author", t: "str", db: "authorName", cv: 1 },
    { k: "second", t: "num", db: "at", note: "time in the video" },
    {
      k: "slide",
      t: "num",
      get: (d) => (typeof d.slide === "number" ? d.slide + 1 : ""),
    },
    {
      k: "resolved",
      t: "bool",
      w: 1,
      cv: 1,
      set: (v, x) =>
        v
          ? { resolved: true, resolvedAt: Date.now(), resolvedBy: x.me.slug }
          : { resolved: false, resolvedAt: null, resolvedBy: null },
    },
    fCreated,
  ],
  async update(x, w, cur) {
    return [
      {
        op: "patch",
        col: str(cur.d.__col) || OS_COLS.comments,
        id: cur.id,
        data: { ...w.data, updatedBy: by(x.me) },
      },
    ];
  },
  async remove(_x, cur) {
    return [
      { op: "delete", col: str(cur.d.__col) || OS_COLS.comments, id: cur.id },
    ];
  },
};

/* Final Creatives: folderi su u periodu (items.fcFolders) */
async function fcFolders(x: Ctx, monthId: string): Promise<Data[]> {
  return arr<Data>((await x.periodById(monthId))?.d.fcFolders).filter(
    (f) => f && f.id,
  );
}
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

const E_CREATIVE: Entity = {
  name: "creative",
  col: OS_COLS.creatives,
  title: "title",
  scope: "period",
  list: ["id", "title", "kind", "folder"],
  ops: "ud",
  desc: "final creative (files are uploaded in the OS)",
  cv: "all",
  sort: byOrder,
  fields: [
    fClient("c", false),
    { ...fPeriod(), w: undefined },
    fQuarter(),
    { k: "title", t: "str", w: 1, cv: 1 },
    {
      k: "kind",
      t: "enum",
      vals: ["video", "image", "carousel"],
      get: (d) => kindOf(d),
    },
    {
      k: "folder",
      t: "str",
      w: 1,
      cv: 1,
      note: 'Final Creatives folder name, "" = none',
      get: async (d, x) =>
        str(
          (await fcFolders(x, str(d.monthId))).find((f) => f.id === d.folderId)
            ?.name,
        ),
      set: async (v, x, w) => {
        const a = str(v).trim();
        if (!a) return { folderId: null };
        const fs = await fcFolders(x, str(w.cur?.d.monthId));
        const hit =
          fs.find((f) => f.id === a) ||
          fs.filter((f) => fold(f.name) === fold(a)).at(0);
        if (!hit)
          bad(
            `Folder '${a}' not found in this period. Folders: ${fs.map((f) => str(f.name)).join(", ") || "none"}.`,
          );
        return { folderId: hit!.id };
      },
    },
    { k: "order", t: "num", w: 1, cv: 1 },
    { k: "version", t: "num", db: "v", w: 1, cv: 1, get: (d) => num(d.v) || 1 },
    { k: "files", t: "num", get: (d) => arr(d.files).length },
    {
      k: "fileList",
      t: "text",
      long: 1,
      get: (d) =>
        arr<Data>(d.files).map((f, i) => ({
          n: i + 1,
          name: str(f.name),
          type: str(f.type),
          mb: Math.round((num(f.size) / 1048576) * 10) / 10,
          sec: f.dur ? Math.round(num(f.dur)) : 0,
        })),
    },
    fCreated,
  ],
  include: {
    async comments(x, ds) {
      return byParent(x, OS_COLS.creativeComments, "creativeId", ds, (c) => ({
        id: c.id.slice(0, 8),
        author: str(c.d.authorName),
        text: str(c.d.text),
        second: c.d.at,
        slide: typeof c.d.slide === "number" ? c.d.slide + 1 : null,
        resolved: !!c.d.resolved,
      }));
    },
    async notes(x, ds) {
      return byParent(x, OS_COLS.creativeNotes, "creativeId", ds, (c) => ({
        id: c.id.slice(0, 8),
        author: str(c.d.authorName),
        text: str(c.d.text),
        second: c.d.at,
        slide: typeof c.d.slide === "number" ? c.d.slide + 1 : null,
        resolved: !!c.d.resolved,
      }));
    },
  },
};

async function byParent(
  x: Ctx,
  col: string,
  key: string,
  ds: Doc[],
  row: (d: Doc) => unknown,
) {
  const ids = ds.map((d) => d.id);
  const list = ids.length
    ? await docs(x.sb, col, (q) => q.in(`data->>${key}`, ids))
    : [];
  const m = new Map<string, unknown>();
  for (const c of list.sort(
    (a, b) => num(a.d.createdAt) - num(b.d.createdAt),
  )) {
    const k = str(c.d[key]);
    m.set(k, [...((m.get(k) as unknown[]) || []), row(c)]);
  }
  return m;
}

const E_CREATIVE_NOTE: Entity = {
  name: "creative_note",
  col: OS_COLS.creativeNotes,
  title: "text",
  scope: "period",
  list: ["id", "creative", "text"],
  ops: "cud",
  desc: "team note on a creative (client never sees it)",
  cv: "never",
  sort: (a, b) => num(a.d.createdAt) - num(b.d.createdAt),
  fields: [
    {
      k: "creative",
      t: "ref",
      ref: "creative",
      db: "creativeId",
      w: "c",
      req: 1,
    },
    { k: "text", t: "text", w: 1, req: 1 },
    { k: "second", t: "num", db: "at", w: 1, note: "time in the video" },
    {
      k: "slide",
      t: "num",
      w: 1,
      note: "carousel slide from 1",
      get: (d) => (typeof d.slide === "number" ? d.slide + 1 : ""),
      set: (v) => ({
        slide: v === null || v === "" ? null : Math.max(0, num(v) - 1),
      }),
    },
    { k: "resolved", t: "bool", w: 1 },
    { k: "author", t: "str", db: "authorName" },
    fCreated,
  ],
  async create(x, w, id) {
    const cr = await doc(x.sb, OS_COLS.creatives, str(w.data.creativeId));
    if (!cr) bad("creative not found.");
    const t = Date.now();
    return [
      {
        op: "set",
        col: OS_COLS.creativeNotes,
        id,
        data: {
          at: null,
          slide: null,
          resolved: false,
          ...w.data,
          clientId: cr!.d.clientId,
          monthId: cr!.d.monthId,
          author: "team",
          authorId: x.me.slug,
          authorName: x.me.name,
          createdAt: t,
          order: t,
          updatedBy: by(x.me),
        },
      },
    ];
  },
};

/* scene i pauze menjaju raspored: posle upisa se preračunava za pogođene dane */
async function shootAfter(x: Ctx, ops: Op[], before: Doc[]): Promise<Op[]> {
  const touched = ops.filter(
    (o) => o.col === OS_COLS.entities || o.col === OS_COLS.dayItems,
  );
  if (!touched.length) return [];
  const dates = new Set<string>();
  for (const b of before) if (str(b.d.date)) dates.add(str(b.d.date));
  for (const o of touched)
    if (o.op !== "delete" && str(o.data.date)) dates.add(str(o.data.date));
  if (!dates.size) return [];
  const ds = [...dates];
  const [ents, items] = await Promise.all([
    docs(x.sb, OS_COLS.entities, (q) => q.in("data->>date", ds)),
    docs(x.sb, OS_COLS.dayItems, (q) => q.in("data->>date", ds)),
  ]);
  // stanje posle upisa
  const apply = (list: Doc[], col: string) => {
    const m = new Map(list.map((d) => [d.id, d]));
    for (const o of touched) {
      if (o.col !== col) continue;
      if (o.op === "delete") m.delete(o.id);
      else if (o.op === "set") m.set(o.id, { id: o.id, v: 0, d: o.data });
      else {
        const cur = m.get(o.id) || before.find((b) => b.id === o.id);
        if (cur) m.set(o.id, { ...cur, d: { ...cur.d, ...o.data } });
      }
    }
    return [...m.values()].filter((d) => dates.has(str(d.d.date)));
  };
  const E2 = apply(ents, OS_COLS.entities),
    I2 = apply(items, OS_COLS.dayItems);
  const pairs: [string, string][] = [];
  const old = [
    ...ents,
    ...before.filter((b) => b.d.__col === OS_COLS.entities),
  ];
  for (const e of [...E2, ...old])
    if (str(e.d.clientId) && dates.has(str(e.d.date)))
      pairs.push([str(e.d.clientId), str(e.d.date)]);
  // rasporedi tih dana koji možda više nemaju scene
  const sch = await docs(x.sb, OS_COLS.schedules, (q) =>
    q.in("data->>date", ds),
  );
  for (const s of sch) pairs.push([str(s.d.clientId), str(s.d.date)]);
  return scheduleOps(x, pairs, E2, I2);
}

const COLORS_E = [
  "#ff7eb6",
  "#a98bff",
  "#5b9cf0",
  "#4fbfa8",
  "#f3b04c",
  "#ff8a65",
  "#7fd1ff",
  "#e0679a",
];

const E_SHOOT: Entity = {
  name: "shoot",
  col: OS_COLS.entities,
  title: "name",
  scope: "period",
  list: ["id", "date", "start", "name"],
  ops: "cud",
  desc: "scene of a shoot day (the CRM schedule is rebuilt automatically)",
  cv: "via the schedule",
  sort: byDateTime,
  fields: [
    fClient("c", false),
    fPeriod(),
    { k: "script", t: "ref", ref: "script", db: "scriptId", w: 1 },
    { k: "name", t: "str", w: 1, note: 'default "Script title · Location"' },
    { k: "date", t: "date", w: 1, note: '"" = not scheduled' },
    { k: "start", t: "time", w: 1 },
    { k: "duration", t: "num", w: 1, note: "minutes" },
    { k: "location", t: "str", w: 1 },
    {
      k: "models",
      t: "models",
      w: 1,
      note: "model names",
      set: async (v, x) => ({ models: await x.modelIds(v) }),
    },
    { k: "props", t: "text", w: 1 },
    { k: "color", t: "str", w: 1 },
    {
      k: "shot",
      t: "bool",
      w: 1,
      set: (v, x) =>
        v
          ? { shot: true, shotAt: Date.now(), shotBy: x.me.slug }
          : { shot: false, shotAt: null, shotBy: null },
    },
    {
      k: "lines",
      t: "text",
      db: "blockTexts",
      long: 1,
      note: "script lines of this scene",
    },
  ],
  async create(x, w, id) {
    let s: Doc | null = null;
    if (w.data.scriptId)
      s = await doc(x.sb, OS_COLS.scripts, str(w.data.scriptId));
    const clientId = w.clientId || str(s?.d.clientId);
    if (!clientId) bad("client or script is required.");
    const monthId =
      str(w.data.monthId) ||
      str(s?.d.monthId) ||
      str((await x.current(clientId))?.id);
    const loc = str(w.data.location).trim();
    const n = await docs(x.sb, OS_COLS.entities, (q) =>
      q.eq("client_id", clientId),
    );
    const base = s
      ? loc
        ? `${str(s.d.title)} · ${loc}`
        : str(s.d.title)
      : "Scena";
    const taken = new Set(
      n.filter((e) => e.d.scriptId === s?.id).map((e) => str(e.d.name)),
    );
    let name = base;
    for (let i = 2; taken.has(name); i++) name = `${base} ${i}`;
    let dayOrder = 0;
    if (str(w.data.date)) {
      const same = await docs(x.sb, OS_COLS.entities, (q) =>
        q.eq("data->>date", str(w.data.date)),
      );
      dayOrder =
        same.reduce((m, e) => Math.max(m, num(e.d.dayOrder)), 0) + 1000;
    }
    return [
      {
        op: "set",
        col: OS_COLS.entities,
        id,
        data: {
          scriptId: "",
          name,
          color: COLORS_E[n.length % COLORS_E.length],
          blocks: [],
          blockTexts: [],
          models: [],
          props: "",
          location: "",
          duration: 30,
          date: "",
          start: "",
          dayOrder,
          ...w.data,
          clientId,
          monthId,
          ...created(x),
          ...stampOf(x),
        },
      },
    ];
  },
  after: shootAfter,
};

const E_SHOOT_ITEM: Entity = {
  name: "shoot_item",
  col: OS_COLS.dayItems,
  title: "label",
  list: ["id", "date", "start", "kind", "duration"],
  ops: "cud",
  desc: "pause or travel on a shoot day",
  cv: "via the schedule",
  sort: byDateTime,
  fields: [
    { k: "date", t: "date", w: 1, req: 1 },
    { k: "kind", t: "enum", w: 1, req: 1, vals: ["pause", "travel"] },
    { k: "start", t: "time", w: 1 },
    { k: "duration", t: "num", w: 1, note: "minutes" },
    { k: "label", t: "str", w: 1 },
  ],
  async create(x, w, id) {
    const same = await docs(x.sb, OS_COLS.dayItems, (q) =>
      q.eq("data->>date", str(w.data.date)),
    );
    return [
      {
        op: "set",
        col: OS_COLS.dayItems,
        id,
        data: {
          duration: w.data.kind === "travel" ? 20 : 30,
          start: "",
          label: "",
          dayOrder:
            same.reduce((m, e) => Math.max(m, num(e.d.dayOrder)), 0) + 1000,
          order: Date.now(),
          ...w.data,
        },
      },
    ];
  },
  after: shootAfter,
  noStamp: 1,
};

const E_SHOOT_DAY: Entity = {
  name: "shoot_day",
  col: OS_COLS.days,
  title: "date",
  list: ["id", "done"],
  ops: "u",
  desc: "shoot day; id is the date. done = organisation finished (sends Telegram)",
  idName: "date",
  fields: [
    { k: "date", t: "date", get: (_d, _x, doc) => doc.id },
    {
      k: "done",
      t: "bool",
      w: 1,
      db: "orgDone",
      set: (v, x) =>
        v
          ? { orgDone: true, orgDoneAt: Date.now(), orgDoneBy: x.me.slug }
          : { orgDone: false },
    },
  ],
  sort: (a, b) => a.id.localeCompare(b.id),
  /* dan koji još nema zapis (v < 0) se pravi */
  async update(_x, w, cur) {
    return [
      cur.v < 0
        ? {
            op: "set",
            col: OS_COLS.days,
            id: cur.id,
            data: { order: Date.now(), ...w.data },
          }
        : { op: "patch", col: OS_COLS.days, id: cur.id, data: w.data },
    ];
  },
  noStamp: 1,
};

const E_SCHEDULE: Entity = {
  name: "schedule",
  col: OS_COLS.schedules,
  title: "date",
  scope: "client",
  list: ["id", "date", "start", "end", "scenes"],
  ops: "",
  desc: "client's shoot schedule in the CRM, built from shoot and shoot_item",
  cv: "all",
  sort: (a, b) => str(a.d.date).localeCompare(str(b.d.date)),
  fields: [
    fClient("c", false),
    { k: "date", t: "date" },
    { k: "start", t: "time" },
    { k: "end", t: "time" },
    {
      k: "scenes",
      t: "num",
      get: (d) => arr<Data>(d.items).filter((i) => i.k === "scene").length,
    },
    { k: "models", t: "text", get: (d) => arr<string>(d.models).join(", ") },
    {
      k: "locations",
      t: "text",
      get: (d) => arr<string>(d.locations).join(", "),
    },
    {
      k: "timeline",
      t: "text",
      long: 1,
      get: (d) =>
        arr<Data>(d.items).map((i) =>
          i.k === "scene"
            ? {
                k: "scene",
                start: i.start,
                end: i.end,
                title: i.title,
                models: arr<string>(i.models).join(", "),
                location: i.location,
                props: i.props,
              }
            : { k: i.k, start: i.start, end: i.end },
        ),
    },
  ],
};

/* izveštaj: HTML se čuva u delovima (reportChunks), kao u OS-u */
function chunkOps(
  id: string,
  clientId: string,
  html: string,
): { ops: Op[]; n: number } {
  const n = html ? Math.ceil(html.length / REPORT_CHUNK) : 0;
  const ops: Op[] = [];
  for (let i = 0; i < n; i++)
    ops.push({
      op: "set",
      col: OS_COLS.reportChunks,
      id: `${id}_${i}`,
      data: {
        reportId: id,
        clientId,
        i,
        data: html.slice(i * REPORT_CHUNK, (i + 1) * REPORT_CHUNK),
      },
    });
  return { ops, n };
}
async function reportHtml(x: Ctx, id: string) {
  const cs = await docs(x.sb, OS_COLS.reportChunks, (q) =>
    q.eq("data->>reportId", id),
  );
  return cs
    .sort((a, b) => num(a.d.i) - num(b.d.i))
    .map((c) => str(c.d.data))
    .join("");
}

const E_REPORT: Entity = {
  name: "report",
  col: OS_COLS.reports,
  title: "title",
  text: "html",
  scope: "period",
  list: ["id", "title"],
  ops: "cud",
  desc: "report for the client (Loom and/or HTML)",
  cv: "all",
  sort: (a, b) => num(b.d.createdAt) - num(a.d.createdAt),
  fields: [
    fClient(),
    fPeriod(),
    fQuarter(),
    { k: "title", t: "str", w: 1, cv: 1, req: 1 },
    { k: "loom", t: "str", w: 1, cv: 1 },
    { k: "href", t: "str", w: 1, cv: 1, note: "link instead of HTML" },
    {
      k: "html",
      t: "html",
      w: 1,
      cv: 1,
      long: 1,
      heavy: 1,
      edit: "plain",
      get: async (_d, x, doc) => reportHtml(x, doc.id),
      set: (v) => ({ __html: str(v) }),
    },
    { k: "written", t: "bool", get: (d) => num(d.chunks) > 0 },
    fCreated,
  ],
  async create(x, w, id) {
    const html = str(w.data.__html);
    delete w.data.__html;
    if (w.data.loom && !/^https:\/\//i.test(str(w.data.loom)))
      bad("loom must start with https://.");
    const { ops, n } = chunkOps(id, w.clientId, html);
    const t = Date.now();
    return [
      ...ops,
      {
        op: "set",
        col: OS_COLS.reports,
        id,
        data: {
          loom: "",
          ...w.data,
          monthId: w.periodId,
          clientId: w.clientId,
          chunks: n,
          size: html.length,
          createdAt: t,
          order: t,
          createdBy: x.me.slug,
          updatedBy: by(x.me),
        },
      },
    ];
  },
  async update(x, w, cur) {
    const patch = { ...w.data };
    const ops: Op[] = [];
    if ("__html" in patch) {
      const html = str(patch.__html);
      delete patch.__html;
      const c = chunkOps(cur.id, str(cur.d.clientId), html);
      const old = await docs(x.sb, OS_COLS.reportChunks, (q) =>
        q.eq("data->>reportId", cur.id),
      );
      for (const o of old)
        if (!c.ops.some((n) => n.id === o.id))
          ops.push({ op: "delete", col: OS_COLS.reportChunks, id: o.id });
      ops.push(...c.ops);
      Object.assign(patch, { chunks: c.n, size: html.length });
    }
    ops.push({
      op: "patch",
      col: OS_COLS.reports,
      id: cur.id,
      data: { ...patch, updatedBy: by(x.me) },
    });
    return ops;
  },
};

const E_TASK: Entity = {
  name: "task",
  col: OS_COLS.tasks,
  title: "title",
  scope: "client",
  list: ["id", "title", "due", "assignees"],
  ops: "cud",
  desc: "task (due date) or event (start/end); new tasks post to Telegram",
  cv: "never",
  defaults: { done: false },
  sort: (a, b) =>
    (str(a.d.due) || str(a.d.start).slice(0, 10) || "9999").localeCompare(
      str(b.d.due) || str(b.d.start).slice(0, 10) || "9999",
    ) || num(a.d.createdAt) - num(b.d.createdAt),
  fields: [
    { k: "title", t: "str", w: 1, req: 1 },
    { k: "assignees", t: "persons", w: 1, note: "names or me; default me" },
    { ...fClient(1, false), note: "default Skeylo" },
    {
      k: "project",
      t: "ref",
      ref: "period",
      db: "projectId",
      w: 1,
      note: "period it belongs to, e.g. a quarter; sets client too",
      get: async (d, x) =>
        d.projectId
          ? x.periodLabel(await x.periodById(d.projectId)) || str(d.projectId)
          : "",
    },
    {
      ...fQuarter(
        "read-only; where {quarter} = project is the quarter or one of its months",
      ),
      db: "projectId",
      get: async (d, x) => qLabel(x, await x.periodById(d.projectId)),
      qm: (d, q) =>
        q.ids.has(str(d.projectId)) || q.months.has(str(d.projectId)),
    },
    {
      k: "due",
      t: "date",
      w: 1,
      note: "task deadline; for events the start",
      get: (d) => str(d.due) || str(d.start).replace("T", " "),
    },
    { k: "start", t: "datetime", w: 1, note: "event start YYYY-MM-DD HH:MM" },
    { k: "end", t: "datetime", w: 1 },
    {
      k: "meeting",
      t: "ref",
      ref: "meeting",
      db: "meetingId",
      w: 1,
      note: "meeting whose conclusion it comes from (To-do of that meeting)",
      get: async (d, x) =>
        d.meetingId ? meetingLabel(await meetingById(x, d.meetingId)) : "",
    },
    {
      k: "meeting_note",
      t: "ref",
      ref: "meeting_note",
      db: "meetingNoteId",
      w: 1,
      note: "the note whose conclusion it comes from; sets meeting and client",
    },
    {
      k: "done",
      t: "bool",
      w: 1,
      set: (v, x) =>
        v
          ? { done: true, doneAt: Date.now(), doneBy: x.me.slug }
          : { done: false, doneAt: null, doneBy: x.me.slug },
    },
    { k: "kind", t: "enum", vals: ["task", "event", "none"] },
    {
      k: "late",
      t: "bool",
      get: (d) =>
        !d.done && d.kind === "task" && !!d.due && str(d.due) < today(),
    },
    { k: "createdBy", t: "person" },
    fCreated,
  ],
  async create(x, w, id) {
    const d = { ...w.data };
    if (d.due && d.start) bad("A task has due or start, not both.");
    const kind = d.start ? "event" : d.due ? "task" : "none";
    const assignees = d.assignees ?? [x.me.slug];
    const proj = str(d.projectId) ? await x.periodById(d.projectId) : null;
    const note = str(d.meetingNoteId)
      ? (await allNotes(x)).find((n) => n.id === d.meetingNoteId)
      : null;
    const meetingId = str(d.meetingId) || str(note?.d.meetingId);
    const mt = meetingId ? await meetingById(x, meetingId) : null;
    return [
      {
        op: "set",
        col: OS_COLS.tasks,
        id,
        data: {
          title: str(d.title),
          assignees,
          clientId:
            w.clientId ||
            str(proj?.d.clientId) ||
            str(mt?.d.clientId) ||
            "skeylo",
          projectId: str(d.projectId),
          ...(meetingId ? { meetingId } : {}),
          ...(note ? { meetingNoteId: note.id } : {}),
          kind,
          due: kind === "task" ? str(d.due) : "",
          start: kind === "event" ? str(d.start) : "",
          end: kind === "event" && str(d.end) >= str(d.start) ? str(d.end) : "",
          done: false,
          doneAt: null,
          ...created(x),
          updatedBy: by(x.me),
        },
      },
    ];
  },
  async update(x, w, cur) {
    const p = { ...w.data };
    if ("due" in p) {
      Object.assign(p, { kind: p.due ? "task" : "none", start: "", end: "" });
    }
    if ("start" in p) {
      Object.assign(p, { kind: p.start ? "event" : "none", due: "" });
      if (!("end" in p) || str(p.end) < str(p.start)) p.end = "";
    }
    return [
      {
        op: "patch",
        col: OS_COLS.tasks,
        id: cur.id,
        data: { ...p, updatedBy: by(x.me) },
      },
    ];
  },
  noStamp: 1,
};

/* Stranice, folderi, fajlovi. space = "Private" (null, glavni prostor: lično), "General" klijenta
   ("k:{klijent}", folder klijenta u Projektima) ili period (mesec/projekat) */
const fSpace: Field = {
  k: "space",
  t: "str",
  db: "spaceId",
  w: 1,
  note: '"General" with client = that client\'s General (team work), "Private" = your own, or a period (client required)',
  get: async (d, x) => {
    const sp = d.spaceId ? str(d.spaceId) : "";
    if (!sp) return "Private";
    if (sp.startsWith("k:")) {
      const c = (await x.clients()).find((q) => q.id === sp.slice(2));
      return "General · " + (c ? str(c.d.name) : sp.slice(2));
    }
    return x.periodLabel(await x.periodById(sp)) || sp;
  },
  set: async (v, x, w) => {
    const a = str(v).trim();
    if (fold(a) === "general" && w.clientId)
      return { spaceId: "k:" + w.clientId };
    if (!a || fold(a) === "general" || fold(a) === "private")
      return { spaceId: null };
    if (!w.clientId) {
      const p = (await x.periods()).find(
        (q) => q.id === a || (a.length >= 4 && q.id.startsWith(a)),
      );
      if (p) return { spaceId: p.id };
      bad("space: give client too, or the period id.");
    }
    return { spaceId: (await x.period(w.clientId, a)).id };
  },
};
const fPrivate: Field = {
  k: "private",
  t: "bool",
  db: "privateTo",
  w: 1,
  note: "only you see it",
  get: (d) => !!d.privateTo,
  set: (v, x) => ({ privateTo: v ? x.me.slug : null }),
};

/* ---------------- General klijenta (nav_v2): klijent, efektivni mesec, prikačeno ----------------
   Isto računa i OS (public/os-app/general.js): ništa se ne seli u bazi, prostor ostaje. */
const YM = /^\d{4}-(0[1-9]|1[0-2])$/;
const YM_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
});
const ymOfMs = (ms: unknown) =>
  num(ms) > 0 ? YM_FMT.format(new Date(num(ms))).slice(0, 7) : "";
export const ymOfPeriod = (p: Doc) =>
  `${num(p.d.year)}-${String(num(p.d.month)).padStart(2, "0")}`;

/* klijent stavke iz njenog prostora: "k:<id>" (General) ili period klijenta; Private nema klijenta */
async function itemClient(d: Data, x: Ctx): Promise<string> {
  const sp = str(d.spaceId);
  if (!sp) return "";
  if (sp.startsWith("k:")) return sp.slice(2);
  return str((await x.periodById(sp))?.d.clientId);
}

/* podstranica pripada mesecu svoje glavne stranice (u OS-u se vidi u njoj) */
const pageMaps = new WeakMap<Ctx, Promise<Map<string, Data>>>();
function pagesById(x: Ctx) {
  if (!pageMaps.has(x))
    pageMaps.set(
      x,
      loadEntity(x, E_PAGE, {}, true).then(
        (ds) => new Map(ds.map((d) => [d.id, d.d])),
      ),
    );
  return pageMaps.get(x)!;
}
async function rootPage(d: Data, x: Ctx): Promise<Data> {
  if (!d.parentId) return d;
  const m = await pagesById(x);
  let r = d;
  for (let i = 0; i < 20 && r.parentId && m.has(str(r.parentId)); i++)
    r = m.get(str(r.parentId))!;
  return r;
}

/* efektivni mesec 'YYYY-MM' (brief 4.2): ručni month > mesec prostora > createdAt (General, Private).
   Stavka u kvartalu, ciklusu ili projektu nema mesec: pripada tom periodu. */
export async function itemMonth(d0: Data, x: Ctx): Promise<string> {
  const d = await rootPage(d0, x);
  if (YM.test(str(d.month))) return str(d.month);
  const sp = str(d.spaceId);
  if (sp && !sp.startsWith("k:")) {
    const p = await x.periodById(sp);
    if (p)
      return p.d.type === "month" && p.d.year && p.d.month ? ymOfPeriod(p) : "";
  }
  return ymOfMs(d.createdAt);
}

/* tekući mesec klijenta (tekući period), a bez klijenta današnji */
async function currentYm(x: Ctx, clientId: string): Promise<string> {
  const p = clientId ? await x.current(clientId) : null;
  return p ? ymOfPeriod(p) : today().slice(0, 7);
}

const fItemClient: Field = {
  ...fClient(1, false),
  db: "__client",
  show: 1,
  note: "derived from space (General or a period); on create without space = that client's General",
  get: async (d, x) => {
    const c = await itemClient(d, x);
    return c ? x.clientName(c) : "";
  },
  match: async (v, x) => {
    const ids = (
      await Promise.all((Array.isArray(v) ? v : [v]).map((a) => x.client(a)))
    ).map((c) => c.id);
    return async (doc) => ids.includes(await itemClient(doc.d, x));
  },
};
const fMonth: Field = {
  k: "month",
  t: "str",
  w: 1,
  note: "'YYYY-MM': the month it belongs to in the client's General (where: 'current' or 'YYYY-MM'). Set = move to that month, space stays; '' = automatic",
  get: (d, x) => itemMonth(d, x),
  set: async (v, x, w) => {
    const a = fold(v);
    if (!a || a === "auto") return { month: null };
    if (["current", "tekuci", "aktuelni"].includes(a)) {
      const cid = w.clientId || (w.cur ? await itemClient(w.cur.d, x) : "");
      return { month: await currentYm(x, cid) };
    }
    if (!YM.test(a)) bad(`month '${str(v)}': use YYYY-MM, current or ''.`);
    return { month: a };
  },
  match: async (v, x) => {
    const want = (Array.isArray(v) ? v : [v]).map(fold);
    for (const a of want)
      if (!["current", "tekuci", "aktuelni"].includes(a) && !YM.test(a))
        bad(`month '${a}': use YYYY-MM or current.`);
    const cur = new Map<string, string>();
    return async (doc) => {
      const m = await itemMonth(doc.d, x);
      if (!m) return false;
      for (const a of want) {
        if (YM.test(a)) {
          if (a === m) return true;
          continue;
        }
        const cid = await itemClient(doc.d, x);
        if (!cur.has(cid)) cur.set(cid, await currentYm(x, cid));
        if (cur.get(cid) === m) return true;
      }
      return false;
    };
  },
};
const fPinned: Field = {
  k: "pinned",
  t: "bool",
  w: 1,
  note: "shown on top of the client's General",
  get: (d) => !!d.pinned,
  set: (v) =>
    v
      ? { pinned: true, pinnedAt: Date.now() }
      : { pinned: false, pinnedAt: null },
};
/* novije iznad starijeg (po nastanku, ne po izmeni) */
const byNewest = (a: Doc, b: Doc) =>
  num(b.d.createdAt) - num(a.d.createdAt) || num(b.d.order) - num(a.d.order);
const ITEM_LIGHT = [
  "spaceId",
  "parentId",
  "folderId",
  "pageId",
  "privateTo",
  "createdAt",
  "createdBy",
  "order",
  "updatedAt",
  "updatedBy",
  "month",
  "pinned",
  "pinnedAt",
];

/* bez prostora, a sa klijentom: General tog klijenta, u tekućem mesecu */
async function generalDefault(x: Ctx, w: WCtx, d: Data) {
  if ("space" in w.input || d.parentId || !w.clientId) return;
  d.spaceId = "k:" + w.clientId;
  if (!("month" in w.input)) d.month = await currentYm(x, w.clientId);
}

const E_PAGE: Entity = {
  name: "page",
  col: OS_COLS.notes,
  title: "title",
  text: "content",
  list: ["id", "title", "space", "month"],
  ops: "cud",
  desc: "page in a client's General (grouped by month, newest first), a project or a month",
  cv: "never",
  sort: byNewest,
  light: ["title", "icon", ...ITEM_LIGHT],
  fields: [
    fItemClient,
    { k: "title", t: "str", w: 1, req: 1 },
    { k: "icon", t: "str", w: 1 },
    { k: "content", t: "md", db: "md", w: 1, long: 1, edit: "md" },
    fSpace,
    {
      k: "parent",
      t: "ref",
      ref: "page",
      db: "parentId",
      w: 1,
      note: "parent page",
    },
    { k: "folder", t: "ref", ref: "page_folder", db: "folderId", w: 1 },
    fPrivate,
    fMonth,
    fPinned,
    fCreated,
    fUpdated,
    { k: "updatedBy", t: "str" },
  ],
  include: {
    async subpages(x, ds) {
      const all = await loadEntity(x, E_PAGE);
      const m = new Map<string, unknown>();
      for (const d of ds)
        m.set(
          d.id,
          all
            .filter((p) => p.d.parentId === d.id)
            .sort(byOrder)
            .map((p) => [p.id.slice(0, 8), str(p.d.title)]),
        );
      return m;
    },
  },
  async create(x, w, id) {
    const d = { ...w.data };
    delete d.__client;
    await generalDefault(x, w, d);
    const ops: Op[] = [];
    if (d.parentId) {
      const par = await doc(x.sb, OS_COLS.notes, str(d.parentId));
      if (!par) bad("parent page not found.");
      d.spaceId = par!.d.spaceId ?? null; // podstranica nasleđuje prostor roditelja
      // kao u OS-u: veza ka podstranici u tekstu roditelja
      const md = str(par!.d.md).replace(/\n+$/, "");
      ops.push({
        op: "patch",
        col: OS_COLS.notes,
        id: par!.id,
        data: {
          md:
            (md ? md + "\n\n" : "") +
            `[${str(d.title) || "Stranica"}](#g-${id})\n`,
          ...stampOf(x),
        },
        expect_v: par!.v,
      });
    }
    ops.unshift({
      op: "set",
      col: OS_COLS.notes,
      id,
      data: {
        icon: "",
        md: "",
        parentId: null,
        spaceId: null,
        privateTo: null,
        ...d,
        ...created(x),
        ...stampOf(x),
      },
    });
    return ops;
  },
  async update(x, w, cur) {
    const d = { ...w.data };
    delete d.__client;
    return [
      {
        op: "patch",
        col: OS_COLS.notes,
        id: cur.id,
        data: { ...d, ...stampOf(x) },
      },
    ];
  },
  /* kao OS: sa stranicom idu podstranice, folderi u njima i fajlovi u tim folderima,
     a veza iz teksta roditelja se briše */
  async remove(x, cur) {
    const [pages, folders, files] = await Promise.all([
      docs(x.sb, OS_COLS.notes),
      docs(x.sb, OS_COLS.noteFolders),
      docs(x.sb, OS_COLS.files),
    ]);
    const P = [cur.id];
    for (let k = 0; k < P.length; k++)
      for (const p of pages) if (p.d.parentId === P[k]) P.push(p.id);
    const F = folders
      .filter((f) => P.includes(str(f.d.pageId)))
      .map((f) => f.id);
    for (let k = 0; k < F.length; k++)
      for (const f of folders)
        if (f.d.folderId === F[k] && !F.includes(f.id)) F.push(f.id);
    const X = files
      .filter((f) => F.includes(str(f.d.folderId)))
      .map((f) => f.id);
    const ops: Op[] = [
      ...P.map((id) => ({ op: "delete" as const, col: OS_COLS.notes, id })),
      ...F.map((id) => ({
        op: "delete" as const,
        col: OS_COLS.noteFolders,
        id,
      })),
      ...X.map((id) => ({ op: "delete" as const, col: OS_COLS.files, id })),
    ];
    const par = pages.find((p) => p.id === cur.d.parentId);
    if (par && str(par.d.md).includes(`(#g-${cur.id})`))
      ops.push({
        op: "patch",
        col: OS_COLS.notes,
        id: par.id,
        data: {
          md: str(par.d.md)
            .split("\n")
            .filter((l) => !l.includes(`(#g-${cur.id})`))
            .join("\n")
            .replace(/\n{3,}/g, "\n\n"),
          ...stampOf(x),
        },
        expect_v: par.v,
      });
    return ops;
  },
};

const E_PAGE_FOLDER: Entity = {
  name: "page_folder",
  col: OS_COLS.noteFolders,
  title: "name",
  list: ["id", "name", "space", "month"],
  ops: "cud",
  desc: "folder in General (in months from 2026-12 the client sees it); kind invoices = shown only in Finances",
  cv: "folders in months from 2026-12",
  sort: byNewest,
  fields: [
    fItemClient,
    { k: "name", t: "str", w: 1, req: 1 },
    { k: "color", t: "str", w: 1 },
    fSpace,
    {
      k: "parent",
      t: "ref",
      ref: "page_folder",
      db: "folderId",
      w: 1,
      note: "parent folder",
    },
    {
      k: "page",
      t: "ref",
      ref: "page",
      db: "pageId",
      w: 1,
      note: "folder inside a page",
    },
    fPrivate,
    fMonth,
    fPinned,
    {
      k: "kind",
      t: "enum",
      vals: ["default", "invoices"],
      w: 1,
      note: "invoices = the client's Fakture, shown in Finances",
      get: (d) => str(d.kind) || "default",
    },
    fCreated,
  ],
  async create(x, w, id) {
    const d = { ...w.data };
    delete d.__client;
    await generalDefault(x, w, d);
    return [
      {
        op: "set",
        col: OS_COLS.noteFolders,
        id,
        data: {
          color: "#a39a90",
          spaceId: null,
          folderId: null,
          pageId: null,
          privateTo: null,
          ...d,
          ...created(x),
        },
      },
    ];
  },
  async update(x, w, cur) {
    const d = { ...w.data };
    delete d.__client;
    return [
      {
        op: "patch",
        col: OS_COLS.noteFolders,
        id: cur.id,
        data: { ...d, updatedBy: by(x.me) },
      },
    ];
  },
  /* kao OS: sadržaj foldera ide u folder iznad njega */
  async remove(x, cur) {
    const up = { folderId: cur.d.folderId ?? null };
    const [pages, folders, files] = await Promise.all([
      docs(x.sb, OS_COLS.notes, (q) => q.eq("data->>folderId", cur.id)),
      docs(x.sb, OS_COLS.noteFolders, (q) => q.eq("data->>folderId", cur.id)),
      docs(x.sb, OS_COLS.files, (q) => q.eq("data->>folderId", cur.id)),
    ]);
    return [
      ...pages.map((p) => ({
        op: "patch" as const,
        col: OS_COLS.notes,
        id: p.id,
        data: up,
      })),
      ...folders.map((f) => ({
        op: "patch" as const,
        col: OS_COLS.noteFolders,
        id: f.id,
        data: { ...up, pageId: cur.d.pageId ?? null },
      })),
      ...files.map((f) => ({
        op: "patch" as const,
        col: OS_COLS.files,
        id: f.id,
        data: up,
      })),
      { op: "delete" as const, col: OS_COLS.noteFolders, id: cur.id },
    ];
  },
  noStamp: 1,
};

const E_FILE: Entity = {
  name: "file",
  col: OS_COLS.files,
  title: "name",
  list: ["id", "name", "type", "space"],
  ops: "ud",
  desc: "file in General (upload happens in the OS)",
  cv: "files in months from 2026-12",
  sort: byNewest,
  fields: [
    fItemClient,
    { k: "name", t: "str", w: 1 },
    { k: "folder", t: "ref", ref: "page_folder", db: "folderId", w: 1 },
    fSpace,
    fPrivate,
    fMonth,
    fPinned,
    fCreated,
    { k: "type", t: "str" },
    { k: "kb", t: "num", get: (d) => Math.round(num(d.size) / 1024) },
    { k: "url", t: "str" },
    fUpdated,
  ],
  async update(x, w, cur) {
    const d = { ...w.data };
    delete d.__client;
    return [
      {
        op: "patch",
        col: OS_COLS.files,
        id: cur.id,
        data: { ...d, ...stampOf(x) },
      },
    ];
  },
};

/* Skeylo Finance: ledger + stare finansije (samo čitanje, id počinje sa old:) */
const RATE = OS_SCHEMA.eurToRsd;
async function financeLoad(x: Ctx, pre: Pre): Promise<Doc[]> {
  const [lg, fin, ex] = await Promise.all([
    docs(x.sb, OS_COLS.ledger),
    docs(x.sb, OS_COLS.finances),
    docs(x.sb, OS_COLS.expenses),
  ]);
  const out: Doc[] = lg.map((d) => ({
    ...d,
    d: { ...d.d, __col: OS_COLS.ledger },
  }));
  const old = (id: string, d: Data): Doc => ({
    id: "old:" + id,
    v: 0,
    d: { ...d, __col: "old" },
  });
  for (const f of fin) {
    if (!f.d.year || !f.d.month) continue;
    const base = {
      year: f.d.year,
      month: f.d.month,
      clientId: str(f.d.clientId),
      note: "podela meseca",
    };
    const paid = (f.d.paid || {}) as Data;
    if (num(paid.amount) > 0)
      out.push(
        old(f.id + ":in", {
          ...base,
          kind: "in",
          amount: num(paid.amount),
          cur: paid.cur === "EUR" ? "EUR" : "RSD",
        }),
      );
    for (const [slug, v] of Object.entries(
      (f.d.shares || {}) as Record<string, Data>,
    ))
      if (num(v?.amount) > 0)
        out.push(
          old(`${f.id}:${slug}`, {
            ...base,
            kind: "pay",
            who: slug,
            amount: num(v.amount),
            cur: v.cur === "EUR" ? "EUR" : "RSD",
          }),
        );
  }
  for (const e of ex)
    if (num(e.d.amount) > 0)
      out.push(
        old(e.id, {
          kind: "exp",
          amount: num(e.d.amount),
          cur: e.d.cur === "EUR" ? "EUR" : "RSD",
          date: str(e.d.date),
          year: e.d.year,
          month: e.d.month,
          who: str(e.d.member),
          note: str(e.d.note),
        }),
      );
  return out.filter(
    (d) =>
      (!pre.clientIds || pre.clientIds.includes(str(d.d.clientId))) &&
      (!pre.ids || pre.ids.includes(d.id)),
  );
}
const ymOf = (d: Data) =>
  num(d.year) && num(d.month)
    ? `${num(d.year)}-${String(num(d.month)).padStart(2, "0")}`
    : str(d.date).slice(0, 7);

const inSplit = (d: Data) => !!(d.split || d.splitId);
const SPLIT_MSG =
  "This entry belongs to an invoice split; change it in Skeylo Finance in the OS.";
/* pojedinačna isplata iz raspodele: OS isplaćeno i preostalo računa iz ovih stavki, pa smeju
   da se menjaju i brišu; uplata i troškovi raspodele ne */
const splitPay = (d: Data) => d.kind === "pay" && !!d.splitId && !d.split;

const E_FINANCE: Entity = {
  name: "finance",
  col: OS_COLS.ledger,
  title: "note",
  scope: "client",
  list: ["id", "month", "kind", "amount", "cur", "note"],
  ops: "cud",
  desc: "Skeylo Finance entry: in = client payment, pay = payout to the team, exp = expense; a paid invoice adds its own entry and its split is done in the OS. A payout made from a split (pay with invoice) can be updated (amount, cur, date, month, who, note) or deleted here; the OS recounts what is left for that person",
  cv: "never",
  sort: (a, b) =>
    (ymOf(b.d) + str(b.d.date)).localeCompare(ymOf(a.d) + str(a.d.date)),
  load: financeLoad,
  fields: [
    { k: "kind", t: "enum", w: 1, req: 1, vals: ["in", "pay", "exp", "skip"] },
    { k: "amount", t: "num", w: 1, req: 1 },
    { k: "cur", t: "enum", w: 1, vals: ["RSD", "EUR"], note: "default RSD" },
    {
      k: "rsd",
      t: "num",
      note: `EUR x ${RATE}`,
      get: (d) =>
        Math.round(d.cur === "EUR" ? num(d.amount) * RATE : num(d.amount)),
    },
    { k: "date", t: "date", w: 1, note: "default today" },
    {
      k: "month",
      t: "str",
      w: 1,
      note: "YYYY-MM the entry belongs to; default from date",
      get: (d) => ymOf(d),
      set: (v) => {
        const m = /^(\d{4})-(\d{1,2})$/.exec(str(v));
        if (!m) bad("month: YYYY-MM.");
        return { year: +m![1], month: +m![2] };
      },
    },
    { ...fClient(1, false) },
    { k: "period", t: "period", db: "monthId", w: 1 },
    {
      ...fQuarter(
        "read-only; where {quarter} = entries of its months (by period, else client + month)",
      ),
      get: async (d, x) => {
        if (d.monthId) return qLabel(x, await x.periodById(d.monthId));
        if (!d.clientId) return "";
        const [y, m] = ymOf(d).split("-");
        return x.periodLabel(await x.quarterFor(str(d.clientId), y, m));
      },
      qm: (d, q) => {
        if (d.monthId) return q.months.has(str(d.monthId));
        const [y, m] = ymOf(d).split("-").map(Number);
        return q.qs.some((p) => {
          const r = Q.range(p);
          const k = y * 12 + m - 1;
          return p.clientId === d.clientId && k >= r.from && k <= r.to;
        });
      },
    },
    { k: "who", t: "person", w: 1, note: "team member for pay/exp" },
    { k: "note", t: "text", w: 1 },
    { k: "invoice", t: "str", db: "invoiceNo" },
    fCreated,
  ],
  async create(x, w, id) {
    const d = {
      cur: "RSD",
      date: today(),
      note: "",
      who: null,
      ...w.data,
    } as Data;
    if (!DATE.test(str(d.date))) bad("date: YYYY-MM-DD.");
    if (!d.year)
      Object.assign(d, {
        year: +str(d.date).slice(0, 4),
        month: +str(d.date).slice(5, 7),
      });
    return [
      {
        op: "set",
        col: OS_COLS.ledger,
        id,
        data: {
          ...d,
          clientId: w.clientId || null,
          monthId: str(d.monthId) || null,
          invoiceId: null,
          invoiceNo: null,
          fkKlijent: null,
          ...created(x),
          ...stampOf(x),
        },
      },
    ];
  },
  // zbir raspodele mora da ostane jednak uplati, a to proverava samo OS (raspodela.js)
  async update(x, w, cur) {
    const p: Data = { ...w.data };
    if (splitPay(cur.d)) {
      for (const k of ["kind", "clientId", "monthId"])
        if (k in p && str(p[k]) !== str(cur.d[k]))
          bad(
            "kind, client and period of a split payout come from its invoice; change amount, cur, date, month, who or note.",
          );
      if ("amount" in p && !(num(p.amount) > 0)) bad("amount: more than 0.");
      if ("who" in p && !str(p.who)) bad("who: a split payout needs a person.");
      // kao u OS-u: mesec zarade prati datum
      if (p.date && p.date !== cur.d.date && !p.year)
        Object.assign(p, {
          year: +str(p.date).slice(0, 4),
          month: +str(p.date).slice(5, 7),
        });
    } else if (inSplit(cur.d)) bad(SPLIT_MSG);
    return [
      {
        op: "patch",
        col: OS_COLS.ledger,
        id: cur.id,
        data: { ...p, ...stampOf(x) },
      },
    ];
  },
  async remove(_x, cur) {
    if (inSplit(cur.d) && !splitPay(cur.d)) bad(SPLIT_MSG);
    return [{ op: "delete", col: OS_COLS.ledger, id: cur.id }];
  },
};

const E_ANGLE: Entity = {
  name: "angle",
  col: OS_COLS.angles,
  title: "name",
  scope: "client",
  list: ["id", "name"],
  ops: "cud",
  desc: "script angle of a client (pain point and selling point)",
  sort: byOrder,
  fields: [
    fClient(),
    { k: "name", t: "str", w: 1, req: 1 },
    { k: "pain", t: "text", w: 1 },
    { k: "sell", t: "text", w: 1 },
    { k: "order", t: "num", w: 1 },
  ],
};

const E_GOAL: Entity = {
  name: "goal",
  col: OS_COLS.goals,
  title: "title",
  list: ["id", "title", "current", "target", "deadline"],
  ops: "cud",
  desc: "Top Goal: a team goal (no client) or a client's quarter goal (client + period)",
  sort: byOrder,
  fields: [
    { k: "title", t: "str", w: 1, req: 1 },
    {
      ...fClient(1, false),
      note: 'quarter goal of this client; "" = team goal again',
    },
    {
      k: "period",
      t: "period",
      db: "periodId",
      w: 1,
      pt: "quarter",
      note: 'the quarter, e.g. "Kvartal 1 2027" (client required)',
    },
    { k: "current", t: "num", w: 1 },
    { k: "target", t: "num", w: 1 },
    { k: "deadline", t: "date", w: 1 },
    {
      k: "done",
      t: "bool",
      w: 1,
      db: "doneAt",
      get: (d) => !!d.doneAt,
      set: (v) => ({ doneAt: v ? Date.now() : null }),
    },
  ],
  async update(x, w, cur) {
    const p = { ...w.data };
    if ("client" in w.input && !str(w.input.client).trim())
      Object.assign(p, { clientId: null, periodId: null }); // ponovo timski cilj
    else if ("clientId" in p && !("periodId" in p) && cur.d.periodId) {
      const per = await x.periodById(cur.d.periodId);
      if (!per || per.d.clientId !== p.clientId) p.periodId = null;
    }
    return [
      {
        op: "patch",
        col: OS_COLS.goals,
        id: cur.id,
        data: { ...p, ...stampOf(x) },
      },
    ];
  },
};

/* ---------------- sastanci (meetcore.js: ista pravila kao OS) ---------------- */

const MEMO = {
  meetings: new WeakMap<Ctx, Promise<Doc[]>>(),
  notes: new WeakMap<Ctx, Promise<Doc[]>>(),
};
function allMeetings(x: Ctx): Promise<Doc[]> {
  let p = MEMO.meetings.get(x);
  if (!p) MEMO.meetings.set(x, (p = docs(x.sb, OS_COLS.meetings)));
  return p;
}
function allNotes(x: Ctx): Promise<Doc[]> {
  let p = MEMO.notes.get(x);
  if (!p) MEMO.notes.set(x, (p = docs(x.sb, OS_COLS.meetingNotes)));
  return p;
}
async function meetingById(x: Ctx, id: unknown) {
  return (await allMeetings(x)).find((m) => m.id === str(id)) || null;
}
function meetingLabel(m: Doc | null | undefined) {
  return m ? str(m.d.title) || M.title(m.d.date) : "";
}
const isNext = (a: string) =>
  ["next", "sledeci", "sledeći", "upcoming", "current"].includes(fold(a));
/* "next" = sledeći otvoreni sastanak klijenta; datum "2026-12-22" ili "22.12." */
async function meetingResolve(
  x: Ctx,
  arg: string,
  clientId?: string,
): Promise<string | null> {
  const a = str(arg).trim();
  const ms = await allMeetings(x);
  if (isNext(a)) {
    const t = M.today();
    const cids = clientId
      ? [clientId]
      : [
          ...new Set(
            ms
              .filter((m) => m.d.status !== "closed" && str(m.d.date) >= t)
              .map((m) => str(m.d.clientId)),
          ),
        ];
    if (cids.length > 1)
      bad("meeting 'next': several clients have meetings; add client.");
    const n = cids.length ? M.nextOpen(ms.map(flat), cids[0], t) : null;
    if (!n)
      bad(
        `No open meeting${clientId ? " for this client" : ""}. Create one with os_create meeting.`,
      );
    return str(n!.id);
  }
  const date = M.parseDate(a);
  if (!date) return null;
  const hit = ms.filter(
    (m) =>
      str(m.d.date) === date && (!clientId || str(m.d.clientId) === clientId),
  );
  if (hit.length === 1) return hit[0].id;
  if (hit.length > 1) bad(`meeting '${a}': ${hit.length} clients; add client.`);
  return bad(`No meeting on ${M.fmt(date)}.`);
}

const E_MEETING: Entity = {
  name: "meeting",
  col: OS_COLS.meetings,
  title: "title",
  scope: "client",
  list: ["id", "title", "date", "status", "notes"],
  ops: "cu",
  desc: "client meeting (ILS: every Tuesday 18:00); its notes are meeting_note. status closed carries every note without a conclusion to the next meeting and creates that meeting if missing",
  cv: "never",
  sort: (a, b) =>
    str(a.d.date).localeCompare(str(b.d.date)) ||
    str(a.d.time).localeCompare(str(b.d.time)),
  resolve: meetingResolve,
  fields: [
    fClient("c", true),
    {
      k: "title",
      t: "str",
      w: 1,
      note: 'default "Utorak DD.MM.YYYY."',
    },
    {
      k: "date",
      t: "date",
      w: 1,
      note: "default the coming Tuesday",
    },
    { k: "time", t: "time", w: 1, note: "default 18:00" },
    {
      k: "attendees",
      t: "str",
      w: 1,
      note: "free text (guests are not team members); default from the previous meeting",
    },
    {
      k: "status",
      t: "enum",
      vals: ["open", "closed"],
      w: 1,
      note: "closed = meeting done: notes without a conclusion move to the next meeting (carried)",
    },
    { k: "closedAt", t: "stamp" },
    {
      k: "notes",
      t: "num",
      get: async (_d, x, doc) =>
        (await allNotes(x)).filter((n) => n.d.meetingId === doc.id).length,
    },
    {
      k: "open_notes",
      t: "num",
      note: "notes still without a conclusion",
      get: async (_d, x, doc) =>
        (await allNotes(x)).filter(
          (n) => n.d.meetingId === doc.id && M.noteStatus(flat(n)) === "open",
        ).length,
    },
    fCreated,
  ],
  include: {
    async notes(x, ds) {
      const ids = new Set(ds.map((d) => d.id));
      const m = new Map<string, unknown>();
      const list = (await allNotes(x))
        .filter((n) => ids.has(str(n.d.meetingId)))
        .sort(
          (a, b) =>
            Number(!!a.d.carriedFrom) - Number(!!b.d.carriedFrom) ||
            num(a.d.order) - num(b.d.order),
        );
      for (const n of list) {
        const k = str(n.d.meetingId);
        m.set(k, [
          ...((m.get(k) as unknown[]) || []),
          {
            id: n.id.slice(0, 8),
            author: await authorName(x, n.d.author),
            date: stamp(n.d.createdAt).slice(0, 10),
            text: str(n.d.text),
            conclusion: str(n.d.conclusion),
            status: M.noteStatus(flat(n)),
            ...(n.d.carriedFrom ? { carried_from_last_meeting: true } : {}),
          },
        ]);
      }
      return m;
    },
    async tasks(x, ds) {
      return byParent(x, OS_COLS.tasks, "meetingId", ds, (t) => ({
        id: t.id.slice(0, 8),
        title: str(t.d.title),
        assignees: arr(t.d.assignees).join(", "),
        due: str(t.d.due),
        done: !!t.d.done,
      }));
    },
  },
  async create(x, w, id) {
    const d = w.data;
    const t = M.today();
    const date = str(d.date) || M.upcomingTuesday(t);
    const ms = (await allMeetings(x)).filter(
      (m) => str(m.d.clientId) === w.clientId,
    );
    const dup = ms.find((m) => str(m.d.date) === date);
    if (dup)
      bad(
        `${meetingLabel(dup)} already exists (${dup.id.slice(0, 8)}). Use os_update.`,
      );
    const now = Date.now();
    const base = M.fresh(ms.map(flat), w.clientId, date, {
      now,
      me: x.me.slug,
      ...(d.time ? { time: str(d.time) } : {}),
      ...("attendees" in d ? { attendees: str(d.attendees) } : {}),
    });
    return [
      {
        op: "set",
        col: OS_COLS.meetings,
        id,
        data: {
          ...base,
          ...(str(d.title) ? { title: str(d.title) } : {}),
          ...(d.status === "closed"
            ? bad("Create it open; close it with os_update.")
            : {}),
          ...stampOf(x),
        },
      },
    ];
  },
  async update(x, w, cur) {
    const p: Data = { ...w.data };
    if ("date" in p && str(p.date) !== str(cur.d.date)) {
      p.order = M.order(p.date);
      if (!("title" in p) && str(cur.d.title) === M.title(cur.d.date))
        p.title = M.title(p.date);
    }
    if (p.status === "closed" && cur.d.status !== "closed") {
      delete p.status;
      const ms = (await allMeetings(x)).filter(
        (m) => str(m.d.clientId) === str(cur.d.clientId),
      );
      const ns = (await allNotes(x)).filter((n) => n.d.meetingId === cur.id);
      const v = new Map([...ms, ...ns].map((d) => [d.id, d.v]));
      const plan = M.closePlan(
        { ...flat(cur), ...p },
        ns.map(flat),
        ms.map(flat),
        { now: Date.now(), me: x.me.slug, newId },
      );
      const who = by(x.me);
      type P = { op: string; col: string; id: string; data: Data };
      return (plan.ops as P[]).map((o, i) => ({
        ...o,
        data: {
          ...(i === 0 ? p : {}),
          ...o.data,
          ...("updatedBy" in o.data ? { updatedBy: who } : {}),
        },
        ...(o.op === "patch" && v.has(o.id) ? { expect_v: v.get(o.id) } : {}),
      })) as Op[];
    }
    if (p.status === "open" && cur.d.status === "closed")
      Object.assign(p, { closedAt: null, closedBy: null });
    return [
      {
        op: "patch",
        col: OS_COLS.meetings,
        id: cur.id,
        data: { ...p, ...stampOf(x) },
      },
    ];
  },
};

async function authorName(x: Ctx, a: unknown) {
  const s = str(a);
  if (!s) return "";
  if (s === M.KARTER) return "Karter";
  return (await x.personName(s)) || s;
}

const E_MEETING_NOTE: Entity = {
  name: "meeting_note",
  col: OS_COLS.meetingNotes,
  title: "text",
  scope: "client",
  list: ["id", "author", "text", "conclusion", "status"],
  ops: "cud",
  desc: "note for a meeting: added during the week, concluded at the meeting (no Telegram)",
  cv: "never",
  sort: (a, b) =>
    num(a.d.order) - num(b.d.order) || num(a.d.createdAt) - num(b.d.createdAt),
  fields: [
    {
      k: "meeting",
      t: "ref",
      ref: "meeting",
      db: "meetingId",
      w: "c",
      note: 'id, date ("2026-12-22") or "next" (the client\'s next open meeting; default)',
      get: async (d, x) => meetingLabel(await meetingById(x, d.meetingId)),
      set: async (v, x, w) => ({
        meetingId: await refId(
          x,
          "meeting",
          v,
          w.clientId ? { clientId: w.clientId } : undefined,
        ),
      }),
    },
    { ...fClient("c", false), note: "default from the meeting" },
    {
      k: "author",
      t: "str",
      w: "c",
      note: '"karter" (you, the Claude agent), a team member or me (default)',
      get: (d, x) => authorName(x, d.author),
      set: async (v, x) => {
        const a = str(v).trim();
        if (!a) return {};
        if (["karter", "claude"].includes(fold(a))) return { author: M.KARTER };
        return { author: await x.person(a) };
      },
    },
    { k: "text", t: "md", w: 1, req: 1, edit: "md" },
    {
      k: "conclusion",
      t: "md",
      w: 1,
      edit: "md",
      note: 'written at the meeting; "" clears it',
    },
    {
      k: "status",
      t: "enum",
      vals: M.STATUSES,
      note: "read-only: concluded once it has a conclusion; carried = moved on to the next meeting",
      get: (d) => M.noteStatus(d),
    },
    {
      k: "carried_from",
      t: "ref",
      ref: "meeting_note",
      db: "carriedFrom",
      note: "the note on the previous meeting it was carried from",
    },
    { k: "order", t: "num", w: 1 },
    fCreated,
    fUpdated,
  ],
  async create(x, w, id) {
    const d = w.data;
    const ops: Op[] = [];
    let mt = d.meetingId ? await meetingById(x, d.meetingId) : null;
    if (!mt) {
      if (!w.clientId) bad("meeting_note: give meeting or client.");
      const ms = (await allMeetings(x)).filter(
        (m) => str(m.d.clientId) === w.clientId,
      );
      const n = M.nextOpen(ms.map(flat), w.clientId, M.today());
      if (n) mt = ms.find((m) => m.id === n.id) || null;
      else {
        // klijent još nema sledeći sastanak: nastaje za prvi utorak
        const mid = newId();
        const now = Date.now();
        const data = {
          ...M.fresh(ms.map(flat), w.clientId, M.upcomingTuesday(M.today()), {
            now,
            me: x.me.slug,
          }),
          ...stampOf(x),
        };
        ops.push({ op: "set", col: OS_COLS.meetings, id: mid, data });
        mt = { id: mid, v: 0, d: data };
        (await allMeetings(x)).push(mt);
      }
    }
    if (mt!.d.status === "closed")
      bad(
        `${meetingLabel(mt)} is closed. Add the note to the next meeting (meeting "next").`,
      );
    if (w.clientId && str(mt!.d.clientId) !== w.clientId)
      bad(`${meetingLabel(mt)} belongs to another client.`);
    const conclusion = str(d.conclusion);
    ops.push({
      op: "set",
      col: OS_COLS.meetingNotes,
      id,
      data: {
        meetingId: mt!.id,
        clientId: str(mt!.d.clientId),
        author: str(d.author) || x.me.slug,
        text: str(d.text),
        conclusion,
        status: M.noteStatus(null, conclusion),
        carriedFrom: null,
        ...created(x),
        ...(typeof d.order === "number" ? { order: d.order } : {}),
        ...stampOf(x),
      },
    });
    return ops;
  },
  async update(x, w, cur) {
    const p: Data = { ...w.data };
    if ("conclusion" in p) p.status = M.noteStatus(cur.d, p.conclusion);
    return [
      {
        op: "patch",
        col: OS_COLS.meetingNotes,
        id: cur.id,
        data: { ...p, ...stampOf(x) },
      },
    ];
  },
};

/* ---------------- Daily/Weekly Organisation (org.js): lični taskovi ----------------
   Jedan dokument = jedan task vlasnika: scope day (date = taj dan) ili week (date = ponedeljak).
   Vidi ih samo vlasnik tokena (docs_read + os.org_guard), i samo kad mu je modul uključen:
   calCfg/{slug}.features.organisation. Ista pravila kao u OS-u: prebacivanje na drugi datum
   upisuje movedFrom i vraća status u open. */
const ORG = {
  on: new WeakMap<Ctx, Promise<boolean>>(),
  all: new WeakMap<Ctx, Promise<Doc[]>>(),
  next: new WeakMap<Ctx, Map<string, number>>(),
};
const addDaysStr = (d: string, n: number) =>
  new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const isoMonday = (d: string) =>
  addDaysStr(d, -((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7));
function orgOn(x: Ctx): Promise<boolean> {
  let p = ORG.on.get(x);
  if (!p) {
    p = doc(x.sb, "calCfg", x.me.slug).then(
      (c) => {
        const f = (c?.d?.features || {}) as Data;
        return f.organisation === true;
      },
      () => false,
    );
    ORG.on.set(x, p);
  }
  return p;
}
export function orgTasksOf(x: Ctx): Promise<Doc[]> {
  let p = ORG.all.get(x);
  if (!p) {
    p = orgOn(x).then((on) =>
      on
        ? docs(x.sb, OS_COLS.orgTasks, (q) => q.eq("data->>owner", x.me.slug))
        : [],
    );
    ORG.all.set(x, p);
  }
  return p;
}
/* skor i streak kao u OS-u (org.js): zatvoren dan = imao je task i nijedan nije ostao otvoren */
export async function orgDayLine(x: Ctx): Promise<string> {
  const all = (await orgTasksOf(x)).filter((t) => t.d.scope !== "week");
  if (!all.length && !(await orgOn(x))) return "";
  const byDay = new Map<string, Data[]>();
  for (const t of all) {
    const k = str(t.d.date);
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k)!.push(t.d);
  }
  const closed = (d: string) => {
    const l = byDay.get(d) || [];
    return (
      l.length > 0 &&
      l.every((t) => t.status === "done" || t.status === "missed")
    );
  };
  const t = today();
  let n = closed(t) ? 1 : 0;
  for (
    let d = addDaysStr(t, -1), g = 0;
    g < 2000 && closed(d);
    g++, d = addDaysStr(d, -1)
  )
    n++;
  const l = byDay.get(t) || [];
  const c = (s: string) => l.filter((q) => (q.status || "open") === s).length;
  return `Moj dan: ${c("done")}/${l.length} urađeno, ${c("missed")} propušten, ${c("open")} otvoren; streak ${n}`;
}
const orgStatus = (v: unknown): Data => {
  const s = fold(v);
  const st = ["open", "done", "missed"].find((k) => k === s);
  if (!st) bad("status: open, done or missed.");
  return {
    status: st,
    doneAt: st === "done" ? Date.now() : null,
    missedAt: st === "missed" ? Date.now() : null,
  };
};
async function orgEndOrder(x: Ctx, scope: string, date: string) {
  let m = ORG.next.get(x);
  if (!m) ORG.next.set(x, (m = new Map()));
  const k = scope + ":" + date;
  if (!m.has(k)) {
    const l = (await orgTasksOf(x)).filter(
      (t) => str(t.d.scope || "day") === scope && str(t.d.date) === date,
    );
    m.set(
      k,
      l.reduce((a, t) => Math.max(a, num(t.d.order)), 0),
    );
  }
  const o = m.get(k)! + 1000;
  m.set(k, o);
  return o;
}
const E_ORG_TASK: Entity = {
  name: "org_task",
  col: OS_COLS.orgTasks,
  title: "title",
  list: ["id", "date", "scope", "title", "status", "note"],
  ops: "cud",
  desc: "my Daily/Weekly Organisation task (only the token owner's own; empty when the module is off for them). scope day = a task for that date; scope week = a weekly goal, date = Monday of that week",
  sort: (a, b) =>
    str(a.d.date).localeCompare(str(b.d.date)) ||
    (a.d.scope === "week" ? 0 : 1) - (b.d.scope === "week" ? 0 : 1) ||
    num(a.d.order) - num(b.d.order) ||
    num(a.d.createdAt) - num(b.d.createdAt),
  fields: [
    {
      k: "scope",
      t: "enum",
      vals: ["day", "week"],
      w: 1,
      note: "default day",
      get: (d) => str(d.scope) || "day",
    },
    {
      k: "date",
      t: "date",
      w: 1,
      req: 1,
      note: "the day; for scope week any date in the week (stored as its Monday). where also takes this_week, next_week, last_week",
    },
    { k: "title", t: "str", w: 1, req: 1 },
    {
      k: "status",
      t: "enum",
      vals: ["open", "done", "missed"],
      w: 1,
      note: "default open",
      get: (d) => str(d.status) || "open",
      set: (v) => orgStatus(v),
    },
    { k: "note", t: "str", w: 1, note: 'reason, shown as "(bolestan)"' },
    {
      k: "position",
      t: "num",
      w: 1,
      db: "order",
      note: "order in its list; new tasks go to the end",
    },
    {
      k: "person",
      t: "person",
      db: "owner",
      note: 'always the token owner; where {person: "me"}',
    },
    { k: "moved_from", t: "date", db: "movedFrom" },
    { k: "done_at", t: "stamp", db: "doneAt" },
    { k: "missed_at", t: "stamp", db: "missedAt" },
    fCreated,
    fUpdated,
  ],
  load: async (x, pre) => {
    const all = await orgTasksOf(x);
    return (pre.ids ? all.filter((d) => pre.ids!.includes(d.id)) : all).map(
      (d) => ({ ...d, d: { ...d.d, __col: OS_COLS.orgTasks } }),
    );
  },
  async create(x, w, id) {
    if (!(await orgOn(x)))
      bad("Daily/Weekly Organisation is not enabled for you.");
    const d = { ...w.data };
    const scope = str(d.scope) || "day";
    const date = scope === "week" ? isoMonday(str(d.date)) : str(d.date);
    const st = d.status ? d : orgStatus("open");
    return [
      {
        op: "set",
        col: OS_COLS.orgTasks,
        id,
        data: {
          owner: x.me.slug,
          privateTo: x.me.slug,
          scope,
          date,
          title: str(d.title),
          note: str(d.note),
          status: st.status,
          order:
            typeof d.order === "number"
              ? d.order
              : await orgEndOrder(x, scope, date),
          doneAt: st.doneAt ?? null,
          missedAt: st.missedAt ?? null,
          movedFrom: null,
          createdAt: Date.now(),
          ...stampOf(x),
        },
      },
    ];
  },
  async update(x, w, cur) {
    const p = { ...w.data };
    const scope = str(p.scope || cur.d.scope) || "day";
    if ("date" in p || "scope" in p) {
      const raw = str("date" in p ? p.date : cur.d.date);
      const date = scope === "week" ? isoMonday(raw) : raw;
      p.date = date;
      if (date !== str(cur.d.date)) {
        p.movedFrom = str(cur.d.date);
        if (!("status" in p)) Object.assign(p, orgStatus("open"));
        if (!("order" in p)) p.order = await orgEndOrder(x, scope, date);
      }
    }
    return [
      {
        op: "patch",
        col: OS_COLS.orgTasks,
        id: cur.id,
        data: { ...p, ...stampOf(x) },
      },
    ];
  },
};

const E_CLIENT_PAGE: Entity = {
  name: "client_page",
  col: OS_COLS.cpages,
  title: "title",
  text: "body",
  scope: "client",
  list: ["id", "title"],
  ops: "cud",
  desc: "page about a client in the OS (brand, socials, social proof); internal",
  sort: byOrder,
  fields: [
    fClient(),
    { k: "title", t: "str", w: 1, req: 1 },
    { k: "icon", t: "str", w: 1 },
    {
      k: "body",
      t: "html",
      w: 1,
      long: 1,
      edit: "html",
      get: (d) => htmlView(str(d.body)).text,
    },
    fUpdated,
  ],
};

const E_LEAD: Entity = {
  name: "lead",
  col: OS_COLS.leads,
  title: "name",
  list: ["id", "name", "stage", "nextDate"],
  ops: "cud",
  desc: "Skeylo sales lead (contact details stay in the OS)",
  defaults: { stage: ["new", "nego"] },
  sort: (a, b) =>
    (str(a.d.nextDate) || "9999").localeCompare(str(b.d.nextDate) || "9999"),
  fields: [
    { k: "name", t: "str", w: 1, req: 1 },
    {
      k: "stage",
      t: "enum",
      w: 1,
      vals: ["new", "nego", "closed", "rejected"],
      set: (v) => {
        const s = ["new", "nego", "closed", "rejected"].find(
          (k) => k === fold(v),
        );
        if (!s)
          bad(
            `stage '${str(v)}' not allowed. Allowed: new, nego, closed, rejected.`,
          );
        return {
          stage: s,
          stageAt: Date.now(),
          ...(s === "closed" ? { closedAt: Date.now() } : {}),
        };
      },
    },
    { k: "nextStep", t: "str", w: 1 },
    { k: "nextDate", t: "date", w: 1 },
    { k: "owner", t: "str", w: 1, note: "owner of the business" },
    { k: "companyWall", t: "str", w: 1 },
    { k: "notes", t: "text", w: 1, long: 1, edit: "plain" },
    {
      k: "log",
      t: "text",
      long: 1,
      get: (d) =>
        arr<Data>(d.log).map((l) => ({
          at: stamp(l.at),
          text: str(l.text) || str(l.note) || str(l.t),
        })),
    },
    { k: "stageAt", t: "stamp" },
    fCreated,
  ],
};

const E_MODEL: Entity = {
  name: "model",
  col: OS_COLS.models,
  title: "name",
  list: ["id", "name"],
  ops: "",
  desc: "model (name only)",
  load: async (x, pre) =>
    [...(await x.models())]
      .filter(([id]) => !pre.ids || pre.ids.includes(id))
      .map(([id, name]) => ({ id, v: 0, d: { name } })),
  sort: (a, b) => str(a.d.name).localeCompare(str(b.d.name)),
  fields: [{ k: "name", t: "str" }],
};

const E_TEAM: Entity = {
  name: "team",
  col: "people",
  title: "name",
  list: ["id", "name", "role"],
  ops: "",
  desc: "team member",
  load: async (x) =>
    (await x.team()).map((p) => ({
      id: p.slug,
      v: 0,
      d: { name: p.name, role: p.role },
    })),
  fields: [
    { k: "name", t: "str" },
    { k: "role", t: "str" },
  ],
};

const E_LOG: Entity = {
  name: "log",
  col: "mcp_log",
  title: "tool",
  list: ["id", "at", "who", "tool", "op", "entity"],
  ops: "",
  desc: "Claude's calls and writes (mcp_log)",
  load: async (x, pre) => {
    let q = x.sb
      .from("mcp_log")
      .select("id,at,slug,tool,op,col,doc_id,undo_token,ms,chars")
      .order("id", { ascending: false })
      .limit(500);
    if (pre.ids)
      q = q.in(
        "id",
        pre.ids.map(Number).filter((n) => n > 0),
      );
    let { data, error } = await q;
    if (error && /ms|chars/.test(error.message)) {
      // pre migracije mcp_v2 kolone ms i chars ne postoje
      ({ data, error } = (await x.sb
        .from("mcp_log")
        .select("id,at,slug,tool,op,col,doc_id,undo_token")
        .order("id", { ascending: false })
        .limit(500)) as never);
    }
    if (error) throw error;
    return ((data || []) as Data[]).map((r) => ({
      id: String(r.id),
      v: 0,
      d: {
        at: Date.parse(str(r.at)),
        who: r.slug,
        tool: r.tool,
        op: r.op,
        entity: r.col,
        doc: r.doc_id,
        undo: r.undo_token,
        ms: r.ms,
        chars: r.chars,
      },
    }));
  },
  fields: [
    { k: "at", t: "stamp" },
    { k: "who", t: "person" },
    { k: "tool", t: "str" },
    { k: "op", t: "str" },
    { k: "entity", t: "str", note: "collection" },
    { k: "doc", t: "str" },
    { k: "ms", t: "num" },
    { k: "chars", t: "num" },
  ],
};

export const ENTITIES: Entity[] = [
  E_CLIENT,
  E_PERIOD,
  E_SCRIPT,
  E_COMMENT,
  E_CREATIVE,
  E_CREATIVE_NOTE,
  E_SHOOT,
  E_SHOOT_ITEM,
  E_SHOOT_DAY,
  E_SCHEDULE,
  E_REPORT,
  E_TASK,
  E_PAGE,
  E_PAGE_FOLDER,
  E_FILE,
  E_FINANCE,
  E_ANGLE,
  E_GOAL,
  E_MEETING,
  E_MEETING_NOTE,
  E_ORG_TASK,
  E_CLIENT_PAGE,
  E_LEAD,
  E_MODEL,
  E_TEAM,
  E_LOG,
];
export const ENTITY: Record<string, Entity> = Object.fromEntries(
  ENTITIES.map((e) => [e.name, e]),
);

/* kolekcije u koje v2 sme da piše (isto što i lista u os.mcp_write, docs/os/mcp-v2.sql) */
export const WRITABLE_COLS = [
  "clients",
  "items",
  "scripts",
  "comments",
  "creativeComments",
  "creatives",
  "creativeNotes",
  "entities",
  "dayItems",
  "days",
  "schedules",
  "reports",
  "reportChunks",
  "tasks",
  "notes",
  "noteFolders",
  "files",
  "ledger",
  "angles",
  "goals",
  "cpages",
  "leads",
  "meetings",
  "meetingNotes",
  "orgTasks",
] as const;

export function entityOf(name: unknown): Entity {
  const E = ENTITY[str(name)];
  if (!E)
    bad(
      `Unknown entity '${str(name)}'. Entities: ${ENTITIES.map((e) => e.name).join(", ")}.`,
    );
  return E!;
}
