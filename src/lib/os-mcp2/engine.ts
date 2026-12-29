// Mehanizam MCP v2 nad registrom: filtriranje (where sa imenima), čitanje, upis više zapisa
// odjednom u jednoj transakciji (os.mcp_write), izmena dela teksta i undo.
import { OS_SCHEMA } from "@/lib/os-schema";
import { mdToHtml, sig } from "@/lib/os-mcp/markdown";
import { newId, type Data, type Doc, type Op } from "@/lib/os-mcp/os";
import { flat, invalidate, type Ctx } from "./ctx";
import {
  ENTITY,
  fieldDb,
  loadEntity,
  refId,
  scriptHasMd,
  scriptMarkdown,
  type Entity,
  type Field,
  type Pre,
  type QSet,
  type WCtx,
} from "./registry";
import {
  applyEdit,
  htmlView,
  mdView,
  plainView,
  stripColors,
  type EditMode,
  type View,
} from "./text";
import { longValue, MAX_DEFAULT, MAX_MIN } from "./parts";
import {
  addDays,
  arr,
  bad,
  DATE,
  fold,
  num,
  sid,
  stamp,
  str,
  TIME,
  today,
} from "./util";

export const MAX_BATCH = 50;

/* polje po imenu; "assignee" i "model" važe i za assignees i models */
export const field = (E: Entity, k: string) =>
  E.fields.find((f) => f.k === k) ||
  E.fields.find((f) => f.k === k + "s" || f.k + "s" === k);
const hiddenRead = (f: Field) => !!f.db && f.db.startsWith("__") && !f.show;
export const readable = (E: Entity) => E.fields.filter((f) => !hiddenRead(f));
const writableKeys = (E: Entity, create: boolean) =>
  E.fields.filter((f) => f.w === 1 || (create && f.w === "c")).map((f) => f.k);

/* ---------------- prikaz vrednosti ---------------- */

export async function val(
  E: Entity,
  f: Field,
  doc: Doc,
  x: Ctx,
  colors = false,
): Promise<unknown> {
  const d = doc.d;
  if (f.edit === "script") return scriptMarkdown(d, colors);
  if (f.get) return f.get(d, x, doc);
  const raw = d[f.db || f.k];
  switch (f.t) {
    case "client":
      return raw ? x.clientName(raw) : "";
    case "period":
      return raw ? x.periodLabel(await x.periodById(raw)) || str(raw) : "";
    case "person":
      return raw ? x.personName(raw) : "";
    case "persons":
      return Promise.all(arr<string>(raw).map((s) => x.personName(s)));
    case "models":
      return x.modelNames(raw, d.modelNames);
    case "ref":
      return raw ? sid(str(raw)) : "";
    case "stamp":
      return stamp(raw);
    case "datetime":
      return str(raw).replace("T", " ");
    case "md":
      return colors ? str(raw) : stripColors(str(raw));
    default:
      return raw ?? "";
  }
}

const cell = (v: unknown) =>
  Array.isArray(v)
    ? v.every((x) => typeof x !== "object")
      ? v.join(", ")
      : v
    : v === null || v === undefined
      ? ""
      : v;

/* ---------------- where ---------------- */

type Pred = (doc: Doc) => boolean | Promise<boolean>;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [v]);
const isRange = (v: unknown): v is { from?: unknown; to?: unknown } =>
  !!v &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  ("from" in (v as Data) || "to" in (v as Data));
const truthy = (v: unknown) =>
  v === true || v === 1 || ["true", "1", "yes", "da"].includes(fold(v));

function dateToken(a: unknown): { from: string; to: string } | string {
  const t = today();
  const s = fold(a);
  if (s === "today" || s === "danas") return t;
  if (s === "tomorrow" || s === "sutra") return addDays(t, 1);
  if (s === "yesterday" || s === "juce") return addDays(t, -1);
  if (s === "overdue") return { from: "0000-00-00", to: addDays(t, -1) };
  if (s === "week") return { from: t, to: addDays(t, 7) };
  /* kalendarska nedelja od ponedeljka (Europe/Belgrade) */
  const wk = /^(this|next|last)_?week$|^(ova|sledeca|prosla)_?nedelja$/.exec(s);
  if (wk) {
    const k = wk[1] || wk[2];
    const mon = addDays(t, -((new Date(t + "T12:00:00Z").getUTCDay() + 6) % 7));
    const m =
      k === "next" || k === "sledeca"
        ? addDays(mon, 7)
        : k === "last" || k === "prosla"
          ? addDays(mon, -7)
          : mon;
    return { from: m, to: addDays(m, 6) };
  }
  if (s === "") return "";
  if (/^\d{4}-\d{2}$/.test(s)) return { from: s + "-01", to: s + "-31" };
  if (!DATE.test(s))
    bad(
      `Date '${str(a)}': use YYYY-MM-DD, YYYY-MM, today, tomorrow, yesterday, this_week, next_week, last_week, week or overdue.`,
    );
  return s;
}

export type WhereOut = {
  pre: Pre;
  preds: Pred[];
  fixed: Set<string>;
  periodTop?: string;
};

export async function buildWhere(
  E: Entity,
  where: Data,
  x: Ctx,
): Promise<WhereOut> {
  const out: WhereOut = { pre: {}, preds: [], fixed: new Set() };
  const w: Data = { ...where };
  for (const [k, v] of Object.entries(E.defaults || {}))
    if (!(k in w)) w[k] = v;
  const keys = Object.keys(w).sort((a, b) =>
    a === "client"
      ? -1
      : b === "client"
        ? 1
        : a === "period"
          ? -1
          : b === "period"
            ? 1
            : 0,
  );
  for (const k of keys) {
    const v = w[k];
    if (v === undefined) continue;
    const single = !Array.isArray(v) && !isRange(v);
    if (single && k in where) out.fixed.add(k);
    if (k === "id") {
      const ids = list(v).map(str);
      out.preds.push((d) =>
        ids.some((i) => d.id === i || (i.length >= 4 && d.id.startsWith(i))),
      );
      continue;
    }
    const f = field(E, k);
    if (!f || hiddenRead(f))
      bad(
        `Can't filter ${E.name} by '${k}'. Fields: ${readable(E)
          .filter((g) => !g.long)
          .map((g) => g.k)
          .join(", ")}.`,
      );
    out.preds.push(await predicate(E, f!, v, x, out));
  }
  return out;
}

/* period polja: kvartal samo gde se traži (cilj), a skripte, kreative, izveštaji i
   finansije su u mesecima: kvartal tu vraća uputstvo umesto praznog rezultata */
function checkPeriodKind(
  E: Entity,
  f: Field,
  p: Doc | undefined,
  x: Ctx,
  write = false,
) {
  if (!p) return;
  const isQ = p.d.type === "quarter";
  const lbl = x.periodLabel(p);
  if (f.pt === "quarter" && !isQ)
    bad(`${E.name}.${f.k} must be a quarter; '${lbl}' is a ${str(p.d.type)}.`);
  if (f.pt !== "quarter" && isQ)
    bad(
      write
        ? `${E.name} goes into a month, not a quarter ('${lbl}').`
        : `'${lbl}' is a quarter; ${E.name} records are in months. Use where {quarter: "${lbl}"}.`,
    );
}

async function predicate(
  E: Entity,
  f: Field,
  v: unknown,
  x: Ctx,
  out: WhereOut,
): Promise<Pred> {
  if (f.match) return f.match(v, x);
  const db = f.db || f.k;
  const raw = (d: Doc) => d.d[db];
  if (
    f.get &&
    ![
      "client",
      "period",
      "person",
      "persons",
      "models",
      "ref",
      "quarter",
    ].includes(f.t)
  ) {
    // izvedeno polje: poređenje sa prikazanom vrednošću
    if (f.t === "date" || f.t === "datetime")
      return datePred(f.t, v, async (d) => str(await val(E, f, d, x)));
    if (f.t === "bool")
      return async (d) => !!(await val(E, f, d, x)) === truthy(v);
    if (f.t === "num")
      return numPred(v, async (d) => num(await val(E, f, d, x)));
    const want = list(v).map((a) =>
      f.t === "enum" ? enumOf(f, a, x) : fold(a),
    );
    return async (d) =>
      want.includes(
        f.t === "enum"
          ? str(await val(E, f, d, x))
          : fold(await val(E, f, d, x)),
      );
  }
  switch (f.t) {
    case "client": {
      const ids = (await Promise.all(list(v).map((a) => x.client(a)))).map(
        (c) => c.id,
      );
      out.pre.clientIds = ids;
      return (d) => ids.includes(str(d.d.clientId));
    }
    case "period": {
      const ids: string[] = [];
      const cids = out.pre.clientIds;
      for (const a of list(v)) {
        if (["current", "tekuci", "aktuelni"].includes(fold(a))) {
          const cs = cids || (await x.clients()).map((c) => c.id);
          for (const c of cs) {
            const p = await x.current(c);
            if (p) ids.push(p.id);
          }
          continue;
        }
        if (cids) {
          for (const c of cids) ids.push((await x.period(c, a)).id);
          continue;
        }
        const s = str(a);
        const p = (await x.periods()).find(
          (q) => q.id === s || (s.length >= 4 && q.id.startsWith(s)),
        );
        if (!p)
          bad(`period '${s}': add client to the filter, or use the period id.`);
        ids.push(p!.id);
      }
      for (const id of ids) checkPeriodKind(E, f, await x.periodById(id), x);
      out.pre.periodIds = ids;
      if (ids.length === 1 && !isRange(v) && !Array.isArray(v))
        out.periodTop = x.periodLabel(await x.periodById(ids[0]));
      return (d) => ids.includes(str(d.d[db]));
    }
    case "quarter": {
      const qs: Doc[] = [];
      for (const a of list(v))
        qs.push(...(await x.quarters(out.pre.clientIds, a)));
      const q: QSet = {
        ids: new Set(qs.map((p) => p.id)),
        months: new Set(),
        qs: qs.map(flat),
      };
      for (const p of qs)
        for (const m of await x.monthsOf(p)) q.months.add(m.id);
      if (E.scope === "period" && db === "monthId")
        out.pre.periodIds = out.pre.periodIds
          ? out.pre.periodIds.filter((id) => q.months.has(id))
          : [...q.months];
      const qm = f.qm || ((dd: Data) => q.months.has(str(dd[db])));
      return (d) => qm(d.d, q);
    }
    case "person": {
      const s = await Promise.all(list(v).map((a) => x.person(a)));
      return (d) => s.includes(str(raw(d)));
    }
    case "persons": {
      const s = await Promise.all(list(v).map((a) => x.person(a)));
      return (d) => arr<string>(raw(d)).some((p) => s.includes(p));
    }
    case "models": {
      const s = await x.modelIds(list(v));
      return (d) => arr<string>(raw(d)).some((p) => s.includes(p));
    }
    case "ref": {
      // period po imenu ("Kvartal 1 2027", "2027-01") u okviru klijenta iz filtera
      const cid =
        f.ref === "period" && out.pre.clientIds?.length === 1
          ? out.pre.clientIds[0]
          : "";
      const one =
        out.pre.clientIds?.length === 1 ? out.pre.clientIds[0] : undefined;
      const s = await Promise.all(
        list(v).map(async (a) =>
          cid
            ? (await x.period(cid, a)).id
            : refId(
                x,
                f.ref!,
                a,
                f.ref === "meeting" && one ? { clientId: one } : undefined,
              ),
        ),
      );
      return (d) => s.includes(str(raw(d)));
    }
    case "enum": {
      const want = list(v).map((a) => enumOf(f, a, x));
      return (d) =>
        want.includes(
          str(raw(d)) ||
            (E.name === "script" && f.k === "status" ? "write" : ""),
        );
    }
    case "bool":
      return (d) => !!raw(d) === truthy(v);
    case "num":
      return numPred(v, (d) => num(raw(d)));
    case "date":
    case "datetime":
      return datePred(f.t, v, (d) => str(raw(d)));
    case "stamp":
      return datePred("date", v, (d) => stamp(raw(d)).slice(0, 10));
    default: {
      const want = list(v).map(fold);
      return (d) => want.includes(fold(raw(d)));
    }
  }
}

function numPred(v: unknown, get: (d: Doc) => number | Promise<number>): Pred {
  if (isRange(v)) {
    const a = v.from == null ? -Infinity : num(v.from),
      b = v.to == null ? Infinity : num(v.to);
    return async (d) => {
      const n = await get(d);
      return n >= a && n <= b;
    };
  }
  const want = list(v).map(num);
  return async (d) => want.includes(await get(d));
}

function datePred(
  t: string,
  v: unknown,
  get: (d: Doc) => string | Promise<string>,
): Pred {
  const ranges = (isRange(v) ? [v] : list(v)).map((a) => {
    if (isRange(a)) {
      const f = a.from == null ? "0000-00-00" : dateToken(a.from),
        to = a.to == null ? "9999-12-31" : dateToken(a.to);
      return {
        from: typeof f === "string" ? f : f.from,
        to: typeof to === "string" ? to : to.to,
      };
    }
    const r = dateToken(a);
    return typeof r === "string" ? { from: r, to: r } : r;
  });
  return async (d) => {
    const s = (await get(d)).slice(0, 10);
    return ranges.some((r) =>
      r.from === "" ? s === "" : s !== "" && s >= r.from && s <= r.to,
    );
  };
}

function enumOf(f: Field, a: unknown, x: Ctx): string {
  if (f.k === "status" && f.vals?.includes("write")) return x.status(a);
  if (f.k === "format") return x.format(a);
  const vals = f.vals || [];
  const hit = vals.find((v) => fold(v) === fold(a));
  if (hit === undefined)
    bad(`${f.k} '${str(a)}' not allowed. Allowed: ${vals.join(", ")}.`);
  return hit!;
}

/* ---------------- find ---------------- */

export type FindArgs = {
  where?: Data;
  q?: string;
  in_text?: boolean;
  fields?: string[];
  group_by?: string[];
  sum?: string;
  sort?: string;
  limit?: number;
  cursor?: string;
};

export async function find(E: Entity, a: FindArgs, x: Ctx): Promise<Data> {
  const where = (a.where && typeof a.where === "object" ? a.where : {}) as Data;
  const W = await buildWhere(E, where, x);
  // bez dugog teksta (pretraga teksta, polja ili filter po njemu) dovoljni su kratki ključevi
  const needLong =
    !!a.in_text ||
    (a.fields || []).some((k) => field(E, k)?.long) ||
    Object.keys(where).some((k) => field(E, k)?.long) ||
    (!!a.sort && !!field(E, a.sort.replace(/^-/, ""))?.long);
  let ds = await loadEntity(x, E, W.pre, !needLong);
  const keep: Doc[] = [];
  for (const d of ds) {
    let ok = true;
    for (const p of W.preds)
      if (!(await p(d))) {
        ok = false;
        break;
      }
    if (ok) keep.push(d);
  }
  ds = keep;
  const snippets = new Map<string, string>();
  if (a.q) {
    const f = fold(a.q);
    const tf = field(E, E.title);
    const longs = a.in_text
      ? readable(E).filter((g) => g.long && !g.heavy)
      : [];
    const hit: Doc[] = [];
    for (const d of ds) {
      if (tf && fold(await val(E, tf, d, x)).includes(f)) {
        hit.push(d);
        continue;
      }
      for (const g of longs) {
        const t = String(await val(E, g, d, x));
        const i = fold(t).indexOf(f);
        if (i >= 0) {
          const s = Math.max(0, i - 50);
          snippets.set(
            d.id,
            (s ? "…" : "") +
              t
                .slice(s, i + f.length + 70)
                .replace(/\s+/g, " ")
                .trim() +
              "…",
          );
          hit.push(d);
          break;
        }
      }
    }
    ds = hit;
  }
  // zapisi koji se bez izričitog filtera ne prikazuju (otkazane skripte), uz broj izostavljenih
  let left: Data | null = null;
  if (E.omit && !(E.omitBy! in where) && !("id" in where)) {
    const all = ds.length;
    ds = ds.filter((d) => !E.omit!(d));
    if (all > ds.length)
      left = { omitted: all - ds.length, omitted_note: E.omitNote };
  }
  const n = ds.length;

  if (a.group_by?.length || a.sum) {
    const gs = (a.group_by || []).map((k) => {
      const f = field(E, k);
      if (!f || f.long || hiddenRead(f))
        bad(
          `Can't group ${E.name} by '${k}'. Fields: ${readable(E)
            .filter((g) => !g.long)
            .map((g) => g.k)
            .join(", ")}.`,
        );
      return f!;
    });
    const sf = a.sum ? field(E, a.sum) : null;
    if (a.sum && (!sf || sf.t !== "num"))
      bad(
        `sum needs a number field of ${E.name}: ${E.fields
          .filter((f) => f.t === "num")
          .map((f) => f.k)
          .join(", ")}.`,
      );
    const root: Data = {};
    let total = 0;
    for (const d of ds) {
      const add = sf ? num(await val(E, sf, d, x)) : 1;
      total += add;
      if (!gs.length) continue;
      let node = root;
      for (let i = 0; i < gs.length; i++) {
        const key = String(cell(await val(E, gs[i], d, x))) || "-";
        if (i === gs.length - 1) node[key] = num(node[key]) + add;
        else node = (node[key] = (node[key] as Data) || {}) as Data;
      }
    }
    const top: Data = { n };
    if (W.periodTop) top.period = W.periodTop;
    if (gs.length) top[sf ? "sums" : "counts"] = root;
    if (sf) top.sum = Math.round(total * 100) / 100;
    Object.assign(top, left);
    return top;
  }

  // redosled
  if (a.sort) {
    const desc = a.sort.startsWith("-");
    const f = field(E, a.sort.replace(/^-/, ""));
    if (!f) bad(`Can't sort ${E.name} by '${a.sort}'.`);
    const vs = new Map<string, unknown>();
    for (const d of ds) vs.set(d.id, await val(E, f!, d, x));
    ds.sort((p, q) => {
      const u = vs.get(p.id),
        w = vs.get(q.id);
      const c =
        typeof u === "number" && typeof w === "number"
          ? u - w
          : String(u ?? "").localeCompare(String(w ?? ""));
      return desc ? -c : c;
    });
  } else if (E.sort) ds.sort(E.sort);

  const limit = Math.min(100, Math.max(1, Math.floor(num(a.limit)) || 25));
  const from = Math.max(0, Math.floor(num(a.cursor)) || 0);
  const page = ds.slice(from, from + limit);

  let cols = a.fields?.length
    ? ["id", ...a.fields.filter((k) => k !== "id")]
    : [...E.list];
  for (const k of cols) {
    if (k === "id") continue;
    const f = field(E, k);
    if (!f || hiddenRead(f))
      bad(
        `${E.name} has no field '${k}'. Fields: ${readable(E)
          .filter((g) => !g.long)
          .map((g) => g.k)
          .join(", ")}.`,
      );
    if (f!.long && !a.fields?.includes(k))
      bad(`'${k}' is long text; read it with os_get.`);
  }
  if (!a.fields?.length) {
    if (
      field(E, "client") &&
      !W.fixed.has("client") &&
      E.scope &&
      !hiddenRead(field(E, "client")!)
    )
      cols.push("client");
    if (E.scope === "period" && !where.period && field(E, "period"))
      cols.push("period");
  }
  cols = cols.filter((k) => !(W.fixed.has(k) && k !== "id"));
  const rows: unknown[][] = [];
  for (const d of page) {
    const r: unknown[] = [];
    for (const k of cols)
      r.push(k === "id" ? sid(d.id) : cell(await val(E, field(E, k)!, d, x)));
    if (snippets.size) r.push(snippets.get(d.id) || "");
    rows.push(r);
  }
  const outCols = snippets.size ? [...cols, "snippet"] : cols;
  const res: Data = {};
  if (W.periodTop) res.period = W.periodTop;
  res.n = n;
  Object.assign(res, left);
  res.cols = outCols;
  res.rows = rows;
  if (from + limit < n) res.more = String(from + limit);
  return res;
}

/* ---------------- id-jevi ---------------- */

export async function resolveIds(
  E: Entity,
  ids: unknown,
  x: Ctx,
): Promise<Doc[]> {
  const want = list(ids)
    .map((i) => str(i).trim())
    .filter(Boolean);
  if (!want.length) bad("ids: give 1 or more ids.");
  const all: Doc[] = [];
  const pool = E.load ? await loadEntity(x, E) : null;
  for (const a of want) {
    let hits: Doc[];
    if (pool) {
      hits = pool.filter((d) => d.id === a);
      if (!hits.length && a.length >= 4)
        hits = pool.filter((d) => d.id.startsWith(a));
    } else {
      const cols = E.cols || [E.col];
      const found = await Promise.all(
        cols.map(async (c) => {
          const { data, error } = await x.sb
            .from("docs")
            .select("id,data,v")
            .eq("col", c)
            .like(
              "id",
              a.replace(/[%_\\]/g, "\\$&") + (a.length >= 20 ? "" : "%"),
            )
            .limit(5);
          if (error) throw error;
          return ((data || []) as { id: string; data: Data; v: number }[]).map(
            (r) => ({ id: r.id, v: r.v, d: { ...(r.data || {}), __col: c } }),
          );
        }),
      );
      hits = found.flat();
      const exact = hits.filter((h) => h.id === a);
      if (exact.length) hits = exact;
      else if (a.length < 4) hits = [];
    }
    if (hits.length > 1)
      bad(
        `id '${a}' matches ${hits.length} ${E.name} records; use more characters.`,
      );
    if (!hits.length) {
      if (E.idName === "date" && DATE.test(a)) {
        all.push({ id: a, v: -1, d: {} });
        continue;
      }
      bad(`${E.name} '${a}' not found.`);
    }
    all.push(hits[0]);
  }
  return all;
}

/* ---------------- get ---------------- */

export type GetArgs = {
  fields?: string[];
  include?: string[];
  section?: string;
  colors?: boolean;
  part?: number;
  max?: number;
  outline?: boolean;
};

/* više zapisa sa dugim tekstom: zajedno najviše ~60.000 znakova, svako polje dobija svoj deo */
const MULTI_BUDGET = 60000;

export async function get(
  E: Entity,
  ds: Doc[],
  a: GetArgs,
  x: Ctx,
): Promise<Data[]> {
  const fs = a.fields?.length
    ? a.fields.map((k) => {
        const f = field(E, k);
        if (!f || hiddenRead(f))
          bad(
            `${E.name} has no field '${k}'. Fields: ${readable(E)
              .map((g) => g.k)
              .join(", ")}.`,
          );
        return f!;
      })
    : readable(E).filter((f) => !f.heavy);
  const inc = (a.include || []).map((k) => {
    const f = E.include?.[k];
    if (!f)
      bad(
        `${E.name} include: ${Object.keys(E.include || {}).join(", ") || "none"}.`,
      );
    return [k, f!] as const;
  });
  const incs = await Promise.all(
    inc.map(async ([k, f]) => [k, await f(x, ds)] as const),
  );
  const out: Data[] = [];
  const longs: { r: Data; k: string; v: string }[] = [];
  for (const d of ds) {
    const r: Data = { id: sid(d.id) };
    for (const f of fs) {
      const v = await val(E, f, d, x, !!a.colors);
      if (f.long && typeof v === "string") longs.push({ r, k: f.k, v });
      r[f.k] = v;
    }
    for (const [k, m] of incs) r[k] = m.get(d.id) || [];
    out.push(r);
  }
  // dug tekst: deo (part) sa footerom, outline ili sekcija; nikad tiho sečenje
  let max = a.max || MAX_DEFAULT;
  if (ds.length > 1 && !a.outline) {
    const sum = longs.reduce((s, l) => s + Math.min(l.v.length, max), 0);
    if (sum > MULTI_BUDGET)
      max = Math.min(
        max,
        Math.max(MAX_MIN, Math.floor(MULTI_BUDGET / longs.length)),
      );
  }
  for (const l of longs) {
    const lv = longValue(l.v, {
      part: a.part || 1,
      max,
      outline: !!a.outline,
      section: a.section,
      label: `${E.name}.${l.k}`,
      single: ds.length === 1,
      call: {
        entity: E.name,
        id: String(l.r.id),
        fields: a.fields,
        section: a.section,
        max,
        colors: a.colors,
      },
    });
    if (lv.note !== undefined) {
      l.r.section = lv.note;
      delete l.r[l.k];
    } else l.r[l.k] = lv.v;
  }
  return out;
}

/* ---------------- upis: polja ---------------- */

async function setField(
  E: Entity,
  f: Field,
  v: unknown,
  x: Ctx,
  w: WCtx,
): Promise<Data> {
  if (f.set) return f.set(f.t === "bool" ? truthy(v) : v, x, w); // "false" kao tekst nije true
  const db = f.db || f.k;
  const s = typeof v === "number" ? String(v) : str(v);
  switch (f.t) {
    case "str":
      return { [db]: s.trim() };
    case "text":
    case "html":
      return { [db]: s };
    case "md":
      return { [db]: s.replace(/\r\n?/g, "\n") };
    case "num": {
      if (v === null || v === "") return { [db]: null };
      const n = Number(v);
      if (!Number.isFinite(n)) bad(`${f.k}: a number.`);
      return { [db]: n };
    }
    case "bool":
      return { [db]: truthy(v) };
    case "date": {
      const t = dateToken(v);
      if (typeof t !== "string")
        bad(`${f.k}: one date (YYYY-MM-DD, today or tomorrow).`);
      return { [db]: t };
    }
    case "datetime": {
      if (!s) return { [db]: "" };
      const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})$/.exec(s.trim());
      if (!m) bad(`${f.k}: YYYY-MM-DD HH:MM.`);
      return { [db]: `${m![1]}T${m![2].padStart(2, "0")}:${m![3]}` };
    }
    case "time": {
      if (!s) return { [db]: "" };
      if (!TIME.test(s.trim())) bad(`${f.k}: HH:MM.`);
      const [h, mm] = s.trim().split(":");
      return { [db]: `${h.padStart(2, "0")}:${mm}` };
    }
    case "enum":
      return { [db]: enumOf(f, v, x) };
    case "period":
      if (!w.clientId) bad(`${f.k}: give client too.`);
      return { [db]: (await x.period(w.clientId, v)).id };
    case "person":
      return { [db]: s ? await x.person(v) : null };
    case "persons":
      return {
        [db]: [
          ...new Set(
            await Promise.all(
              list(Array.isArray(v) ? v : s.split(","))
                .filter((p) => str(p).trim())
                .map((p) => x.person(str(p).trim())),
            ),
          ),
        ],
      };
    case "models":
      return { [db]: await x.modelIds(v) };
    case "ref": {
      if (!s) return { [db]: f.ref === "period" ? "" : null };
      if (f.ref === "period") {
        if (w.clientId) return { [db]: (await x.period(w.clientId, v)).id };
        return { [db]: await refId(x, "period", v) };
      }
      const scope =
        f.ref === "script" && w.clientId ? { clientId: w.clientId } : undefined;
      return { [db]: await refId(x, f.ref!, v, scope) };
    }
    default:
      return bad(`${f.k} is read-only.`);
  }
}

export async function buildData(
  E: Entity,
  input: Data,
  x: Ctx,
  cur: Doc | null,
): Promise<WCtx> {
  if (!input || typeof input !== "object" || Array.isArray(input))
    bad(`Each ${E.name} must be an object of fields.`);
  const w: WCtx = {
    cur,
    input,
    clientId: cur ? str(cur.d.clientId) : "",
    periodId: cur ? str(cur.d.monthId) : "",
    data: {},
  };
  const create = !cur;
  for (const k of Object.keys(input)) {
    const f = field(E, k);
    if (!f)
      bad(
        `Unknown field '${k}' for ${E.name}. Writable: ${writableKeys(E, create).join(", ") || "none"}.`,
      );
    if (!(f!.w === 1 || (create && f!.w === "c")))
      bad(
        `${E.name}.${k} is ${f!.w === "c" ? "set only on create" : "read-only"}. Writable: ${writableKeys(E, create).join(", ")}.`,
      );
  }
  const cf = field(E, "client");
  if (
    cf &&
    "client" in input &&
    input.client !== undefined &&
    input.client !== ""
  ) {
    const c = await x.client(input.client);
    w.clientId = c.id;
    w.data[cf.db || "clientId"] = c.id;
  }
  const pf = field(E, "period");
  if (pf && pf.t === "period") {
    if ("period" in input && pf.pt === "quarter" && !str(input.period).trim()) {
      w.data[pf.db || "monthId"] = null; // cilj bez kvartala
    } else if ("period" in input) {
      const pv = input.period;
      if (!w.clientId) {
        const s = str(pv);
        const p = (await x.periods()).find(
          (q) => q.id === s || (s.length >= 4 && q.id.startsWith(s)),
        );
        if (!p)
          bad(
            `${E.name}: client is required${create ? "" : " to change period"}.`,
          );
        w.clientId = str(p!.d.clientId);
        if (cf) w.data[cf.db || "clientId"] = w.clientId;
      }
      const p = await x.period(w.clientId, pv);
      checkPeriodKind(E, pf, p, x, true);
      w.periodId = p.id;
      w.data[pf.db || "monthId"] = p.id;
    } else if (create && E.scope === "period" && w.clientId) {
      const p = await x.period(w.clientId, "current");
      w.periodId = p.id;
      w.data[pf.db || "monthId"] = p.id;
    }
  }
  for (const [k, v] of Object.entries(input)) {
    if (k === "client" || (k === "period" && pf?.t === "period")) continue;
    Object.assign(w.data, await setField(E, field(E, k)!, v, x, w));
  }
  if (create)
    for (const f of E.fields)
      if (f.req && !(f.k in input) && !(f.k === "client" && w.clientId))
        bad(
          `${E.name}: '${f.k}' is required. Fields: ${writableKeys(E, true).join(", ")}.`,
        );
  return w;
}

/* ---------------- upis: deo teksta ---------------- */

type Edit = { field?: unknown; find?: unknown; replace?: unknown };

async function editText(
  E: Entity,
  cur: Doc,
  x: Ctx,
  edits: Edit[],
  append: { field?: unknown; text?: unknown } | undefined,
): Promise<Data> {
  const patch: Data = {};
  const byField = new Map<string, { edits: Edit[]; append?: string }>();
  for (const e of edits) {
    const k = str(e.field) || E.text || "";
    byField.set(k, { ...(byField.get(k) || { edits: [] }) });
    byField.get(k)!.edits.push(e);
  }
  if (append) {
    const k = str(append.field) || E.text || "";
    const g = byField.get(k) || { edits: [] };
    g.append = str(append.text);
    byField.set(k, g);
  }
  for (const [k, g] of byField) {
    const f = field(E, k);
    if (!f || !f.edit || f.w !== 1)
      bad(
        `text_edits/append work on long text fields of ${E.name}: ${
          E.fields
            .filter((h) => h.edit && h.w === 1)
            .map((h) => h.k)
            .join(", ") || "none"
        }.`,
      );
    const run = (stored: string, mode: EditMode) => {
      let s = stored;
      g.edits.forEach((e, i) => {
        if (typeof e.find !== "string" || typeof e.replace !== "string")
          bad(`text_edits[${i}]: find and replace are strings.`);
        let r: string | null = null;
        for (const v of views(s, mode)) {
          r = applyEdit(
            s,
            v.view,
            e.find as string,
            e.replace as string,
            v.mode,
          );
          if (r !== null) break;
        }
        if (r === null)
          bad(
            `text_edits[${i}]: find not found in ${k}. It must match the text exactly as os_get returns it.`,
          );
        s = r!;
      });
      return s;
    };
    const d = cur.d;
    if (f.edit === "script") {
      if (scriptHasMd(d)) {
        let md = run(str(d.md), "md");
        let body: string | null = str(d.body);
        // isti deo i u body-ju (HTML za CRM), da ostatak ostane bajt po bajt isti
        for (const e of g.edits) {
          if (body === null) break;
          try {
            body = applyEdit(
              body,
              htmlView(body),
              e.find as string,
              e.replace as string,
              "html",
            );
          } catch {
            body = null;
          }
        }
        if (g.append !== undefined) {
          md =
            md.replace(/\s+$/, "") +
            (md.trim() ? "\n\n" : "") +
            g.append.trim() +
            "\n";
          body = body === null ? null : body + mdToHtml(g.append);
        }
        if (body === null) body = mdToHtml(md);
        Object.assign(patch, { md, body, mdSig: sig(body) });
      } else {
        let body = run(str(d.body), "html");
        if (g.append !== undefined) body += mdToHtml(g.append);
        patch.body = body;
      }
    } else if (f.edit === "md") {
      let md = run(str(d[f.db || f.k]), "md");
      if (g.append !== undefined)
        md =
          md.replace(/\s+$/, "") +
          (md.trim() ? "\n\n" : "") +
          g.append.trim() +
          "\n";
      patch[f.db || f.k] = md;
    } else if (f.edit === "html") {
      let h = run(str(d[f.db || f.k]), "html");
      if (g.append !== undefined) h += mdToHtml(g.append);
      patch[f.db || f.k] = h;
    } else {
      const curText = String(await val(E, f, cur, x));
      let t = run(curText, "plain");
      if (g.append !== undefined)
        t = t.replace(/\s+$/, "") + (t.trim() ? "\n\n" : "") + g.append;
      Object.assign(
        patch,
        await setField(E, f, t, x, {
          cur,
          input: {},
          clientId: str(d.clientId),
          periodId: str(d.monthId),
          data: {},
        }),
      );
    }
  }
  return patch;
}

function views(s: string, mode: EditMode): { view: View; mode: EditMode }[] {
  if (mode === "md")
    return [
      { view: mdView(s), mode: "md" },
      { view: plainView(s), mode: "plain" },
    ];
  if (mode === "html") return [{ view: htmlView(s), mode: "html" }];
  return [{ view: plainView(s), mode: "plain" }];
}

/* ---------------- upis: create / update / delete ---------------- */

const by = (x: Ctx) => `${x.me.name} (Claude)`;

export async function createOps(
  E: Entity,
  items: Data[],
  x: Ctx,
): Promise<{ ops: Op[]; ids: string[] }> {
  if (!E.ops.includes("c"))
    bad(
      `${E.name} can't be created here${E.name === "creative" || E.name === "file" ? " (upload happens in the OS)" : ""}.`,
    );
  const ops: Op[] = [];
  const ids: string[] = [];
  for (let i = 0; i < items.length; i++) {
    try {
      const w = await buildData(E, items[i], x, null);
      const id = newId();
      ids.push(id);
      ops.push(
        ...(E.create
          ? await E.create(x, w, id)
          : [
              {
                op: "set" as const,
                col: E.col,
                id,
                data: {
                  ...w.data,
                  createdAt: Date.now(),
                  createdBy: x.me.slug,
                  order: Date.now() + i,
                  ...(E.noStamp
                    ? { updatedBy: by(x) }
                    : { updatedAt: Date.now(), updatedBy: by(x) }),
                },
              },
            ]),
      );
    } catch (e) {
      throw rowError(e, i, items.length);
    }
  }
  if (E.after) ops.push(...(await E.after(x, ops, [])));
  return { ops, ids };
}

export type Change = {
  id?: unknown;
  ids?: unknown;
  set?: Data;
  text_edits?: Edit[];
  append?: { field?: unknown; text?: unknown };
};

export async function updateOps(
  E: Entity,
  changes: Change[],
  x: Ctx,
): Promise<{ ops: Op[]; ids: string[] }> {
  if (!E.ops.includes("u")) bad(`${E.name} is read-only.`);
  const ops: Op[] = [];
  const ids: string[] = [];
  const before: Doc[] = [];
  let count = 0;
  for (let i = 0; i < changes.length; i++) {
    const c = changes[i] || {};
    try {
      const want =
        c.ids !== undefined ? list(c.ids) : c.id !== undefined ? [c.id] : [];
      if (!want.length) bad("each change needs id or ids.");
      const ds = await resolveIds(E, want, x);
      count += ds.length;
      if (count > MAX_BATCH) bad(`At most ${MAX_BATCH} records per call.`);
      if (!c.set && !c.text_edits?.length && !c.append)
        bad("each change needs set, text_edits or append.");
      if (c.text_edits !== undefined && !Array.isArray(c.text_edits))
        bad("text_edits is a list of {field, find, replace}.");
      for (const cur of ds) {
        if (cur.d.__col === "old")
          bad(`${cur.id} is an old record and read-only.`);
        const w = await buildData(E, (c.set || {}) as Data, x, cur);
        if (c.text_edits?.length || c.append)
          Object.assign(
            w.data,
            await editText(E, cur, x, c.text_edits || [], c.append),
          );
        const col = str(cur.d.__col) || E.col;
        const mine = E.update
          ? await E.update(x, w, cur)
          : [
              {
                op: "patch" as const,
                col,
                id: cur.id,
                data: {
                  ...w.data,
                  ...(E.noStamp
                    ? { updatedBy: by(x) }
                    : { updatedAt: Date.now(), updatedBy: by(x) }),
                },
              },
            ];
        for (const o of mine)
          if (
            o.id === cur.id &&
            o.col === col &&
            o.expect_v === undefined &&
            cur.v >= 0
          )
            o.expect_v = cur.v;
        ops.push(...mine);
        ids.push(cur.id);
        before.push(cur);
      }
    } catch (e) {
      throw rowError(e, i, changes.length);
    }
  }
  if (E.after) ops.push(...(await E.after(x, ops, before)));
  return { ops, ids };
}

export async function deleteOps(
  E: Entity,
  idArgs: unknown,
  x: Ctx,
): Promise<{ ops: Op[]; ids: string[] }> {
  if (!E.ops.includes("d")) bad(`${E.name} can't be deleted here.`);
  const ds = await resolveIds(E, idArgs, x);
  if (ds.length > MAX_BATCH) bad(`At most ${MAX_BATCH} records per call.`);
  const ops: Op[] = [];
  const seen = new Set<string>();
  for (const cur of ds) {
    if (cur.d.__col === "old") bad(`${cur.id} is an old record and read-only.`);
    const col = str(cur.d.__col) || E.col;
    const mine = E.remove
      ? await E.remove(x, cur)
      : [{ op: "delete" as const, col, id: cur.id }];
    for (const o of mine) {
      const k = o.col + "/" + o.id + "/" + o.op;
      if (seen.has(k)) continue;
      seen.add(k);
      if (o.id === cur.id && o.col === col && o.expect_v === undefined)
        o.expect_v = cur.v;
      ops.push(o);
    }
  }
  if (E.after) ops.push(...(await E.after(x, ops, ds)));
  return { ops, ids: ds.map((d) => d.id) };
}

function rowError(e: unknown, i: number, n: number) {
  if (n > 1 && e instanceof Error && !/^Row \d+:/.test(e.message))
    e.message = `Row ${i + 1}: ${e.message}`;
  return e;
}

/* ---------------- upis u bazu ---------------- */

const WRITE_ERR: [RegExp, (m: RegExpExecArray, x: Ctx) => string][] = [
  [
    /^schema_mismatch:(\d+)/,
    (m) =>
      `The database is on schema ${m[1]} and this server on ${OS_SCHEMA.version}; writes are locked until Luka updates it. Reads work.`,
  ],
  [
    /^conflict:/,
    () =>
      "Someone changed the same record in the OS just now. Read it again and retry.",
  ],
  [
    /^not_found:([^/]+)\/(.+)$/,
    (m) => `${m[2]} no longer exists (deleted in the OS?).`,
  ],
  [/^not_granted/, (_m, x) => `${x.me.name} can't write this record.`],
  [
    /^undo_unknown/,
    () => "Unknown undo token (or it belongs to someone else).",
  ],
  [/^undo_used/, () => "This change was already undone."],
  [
    /^undo_expired/,
    () =>
      "The undo token expired (24 h). The previous state is kept in the database; Luka can restore it.",
  ],
  [
    /^undo_changed:(.+)$/,
    (m) =>
      `Not undone: ${m[1]} was changed after that in the OS, and undo would erase that change.`,
  ],
  [/^bad_ops/, () => "Invalid write (bad_ops)."],
  [
    /mcp_write2/,
    () =>
      "Writes through MCP v2 need the os_mcp_v2 database migration (docs/os/mcp-v2.sql). Reads work.",
  ],
];

function writeError(e: { message?: string } | null, x: Ctx): never {
  const msg = (e && e.message) || "";
  for (const [re, f] of WRITE_ERR) {
    const m = re.exec(msg);
    if (m) bad(f(m, x));
  }
  bad("Write failed: " + (msg || "unknown error"));
}

const isConflict = (e: unknown) =>
  e instanceof Error && /changed the same record/.test(e.message);

/* više izmena istog zapisa u jednom pozivu postaje jedna (undo pamti verziju posle upisa,
   pa bi drugi upis istog zapisa kasnije izgledao kao tuđa izmena) */
export function mergeOps(ops: Op[]): Op[] {
  const out: Op[] = [];
  const at = new Map<string, number>();
  for (const o of ops) {
    const key = o.col + "/" + o.id;
    const i = at.get(key);
    if (i === undefined) {
      at.set(key, out.length);
      out.push({
        ...o,
        ...(o.op === "delete" ? {} : { data: { ...o.data } }),
      } as Op);
      continue;
    }
    const p = out[i];
    const ev = p.expect_v;
    if (o.op === "delete")
      out[i] = {
        op: "delete",
        col: o.col,
        id: o.id,
        ...(ev !== undefined ? { expect_v: ev } : {}),
      };
    else if (o.op === "set")
      out[i] = {
        ...o,
        data: { ...o.data },
        ...(ev !== undefined ? { expect_v: ev } : {}),
      } as Op;
    else if (p.op === "delete") out[i] = { ...o, data: { ...o.data } } as Op;
    else
      out[i] = {
        ...p,
        data: { ...(p as { data: Data }).data, ...o.data },
      } as Op;
  }
  return out;
}

export async function commit(x: Ctx, tool: string, all: Op[]): Promise<string> {
  const ops = mergeOps(all);
  if (!ops.length) return "";
  if (ops.length > 300) bad("Too many changes in one call; split it.");
  const { data, error } = await x.sb.rpc("mcp_write2", {
    p_tool: tool,
    p_ops: ops,
    p_version: OS_SCHEMA.version,
  });
  if (error) writeError(error, x);
  invalidate(ops.map((o) => o.col));
  return str((data as Data)?.undo_token);
}

/* upis sa ponavljanjem: ako je neko u međuvremenu menjao isti zapis, sve se računa ponovo */
export async function withRetry<T>(f: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await f();
    } catch (e) {
      if (i >= tries - 1 || !isConflict(e)) throw e;
    }
  }
}

export async function undoToken(x: Ctx, token: string) {
  const { data, error } = await x.sb.rpc("mcp_undo", {
    p_token: token,
    p_version: OS_SCHEMA.version,
  });
  if (error) writeError(error, x);
  const r = data as { restored: number; docs: { col: string; id: string }[] };
  invalidate((r.docs || []).map((d) => d.col));
  return r;
}

export { ENTITY, fieldDb };
