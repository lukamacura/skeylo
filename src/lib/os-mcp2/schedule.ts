// Raspored snimanja za CRM (schedules), isto kao schPayload/schSyncOne u public/os-app/app.js:
// OS ga pravi u browseru iz scena (entities) i pauza (dayItems) tog dana. Kad Claude menja
// scene ili pauze, isti proračun ide ovde, u istom upisu, da klijent ne bi video stari
// raspored dok neko ne otvori OS. U raspored idu samo imena modela.
import { OS_COLS } from "@/lib/os-schema";
import { docs, newId, type Data, type Doc, type Op } from "@/lib/os-mcp/os";
import type { Ctx } from "./ctx";
import { arr, num, str } from "./util";

const toMin = (s: unknown) => {
  const [h, m] = (str(s) || "09:00").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};
const hm = (m: number) => {
  m = ((m % 1440) + 1440) % 1440;
  return (
    String(Math.floor(m / 60)).padStart(2, "0") +
    ":" +
    String(m % 60).padStart(2, "0")
  );
};
const stOf = (r: Data) => (r && r.start ? toMin(r.start) : null);
type Row = { t: string; o: number; s: number | null; dur: number; ref: Data };
const bySt = (a: Row, b: Row) => {
  const x = a.s,
    y = b.s;
  if (x != null && y != null && x !== y) return x - y;
  if (x == null && y != null) return 1;
  if (y == null && x != null) return -1;
  return a.o - b.o;
};
const canon = (v: unknown) =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.keys(x)
          .sort()
          .reduce((o: Data, q) => ((o[q] = (x as Data)[q]), o), {})
      : x,
  );
const sigOf = (p: Data) =>
  canon([
    p.start || null,
    p.end || null,
    p.items || [],
    p.models || [],
    p.locations || [],
  ]);

/* Ops koji dovode schedules u sklad sa scenama i pauzama posle izmena (ents/items = stanje
   posle upisa za pogođene datume). pairs = [clientId, date] koje treba proveriti. */
export async function scheduleOps(
  x: Ctx,
  pairs: [string, string][],
  ents: Doc[],
  items: Doc[],
): Promise<Op[]> {
  const want = new Map<string, [string, string]>();
  for (const [c, d] of pairs) if (c && d) want.set(c + "|" + d, [c, d]);
  if (!want.size) return [];
  const dates = [...new Set([...want.values()].map(([, d]) => d))];
  const [scheds, models] = await Promise.all([
    docs(x.sb, OS_COLS.schedules, (q) => q.in("data->>date", dates)),
    x.models(),
  ]);
  const scriptIds = [
    ...new Set(ents.map((e) => str(e.d.scriptId)).filter(Boolean)),
  ];
  const scripts = scriptIds.length
    ? await docs(x.sb, OS_COLS.scripts, (q) => q.in("id", scriptIds))
    : [];
  const title = new Map(scripts.map((s) => [s.id, str(s.d.title)]));
  const ops: Op[] = [];
  const now = Date.now();
  for (const [c, d] of want.values()) {
    const p = payload(c, d, ents, items, title, models);
    const ex = scheds
      .filter((s) => s.d.clientId === c && s.d.date === d)
      .sort((a, b) => num(a.d.createdAt) - num(b.d.createdAt));
    if (!p) {
      for (const s of ex)
        ops.push({ op: "delete", col: OS_COLS.schedules, id: s.id });
      continue;
    }
    const top = ex[0];
    if (!top)
      ops.push({
        op: "set",
        col: OS_COLS.schedules,
        id: newId(),
        data: {
          ...p,
          order: Number(d.replace(/-/g, "")) || 0,
          createdAt: now,
          updatedAt: now,
        },
      });
    else if (sigOf(top.d) !== sigOf(p))
      ops.push({
        op: "patch",
        col: OS_COLS.schedules,
        id: top.id,
        data: { ...p, updatedAt: now },
      });
    for (const s of ex.slice(1))
      ops.push({ op: "delete", col: OS_COLS.schedules, id: s.id });
  }
  return ops;
}

function payload(
  cid: string,
  d: string,
  allEnts: Doc[],
  allItems: Doc[],
  title: Map<string, string>,
  models: Map<string, string>,
): Data | null {
  const ents = allEnts.filter((e) => e.d.date === d && e.d.clientId === cid);
  if (!ents.length) return null;
  const timed = ents.filter((e) => e.d.start);
  const a = timed.length
    ? Math.min(...timed.map((e) => toMin(e.d.start)))
    : null;
  const b = timed.length
    ? Math.max(...timed.map((e) => toMin(e.d.start) + (num(e.d.duration) || 0)))
    : null;
  const day: Row[] = [
    ...allEnts
      .filter((e) => e.d.date === d)
      .map((e) => ({
        t: "e",
        o: num(e.d.dayOrder),
        s: stOf(e.d),
        dur: num(e.d.duration),
        ref: e.d,
      })),
    ...allItems
      .filter((i) => i.d.date === d)
      .map((i) => ({
        t: str(i.d.kind),
        o: num(i.d.dayOrder),
        s: stOf(i.d),
        dur: num(i.d.duration),
        ref: i.d,
      })),
  ].sort(bySt);
  const items: Data[] = [];
  for (const r of day) {
    if (r.t === "e") {
      const e = r.ref;
      if (e.clientId !== cid) continue;
      const st = e.start ? toMin(e.start) : null;
      items.push({
        k: "scene",
        start: e.start || null,
        end: st != null ? hm(st + (num(e.duration) || 0)) : null,
        dur: num(e.duration) || 0,
        title: title.get(str(e.scriptId)) || "Scena",
        models: arr<string>(e.models)
          .map((v) => models.get(v) || v)
          .filter(Boolean),
        location: str(e.location),
        props: str(e.props),
        lines: arr<unknown>(e.blockTexts)
          .map((t) => String(t || "").trim())
          .filter(Boolean)
          .slice(0, 40)
          .map((t) => t.slice(0, 600)),
      });
      continue;
    }
    if (
      (r.t === "pause" || r.t === "travel") &&
      a != null &&
      b != null &&
      r.s != null &&
      r.s >= a &&
      r.s < b
    )
      items.push({
        k: r.t,
        start: hm(r.s),
        end: hm(r.s + r.dur),
        dur: r.dur || 0,
      });
  }
  const sc = items.filter((i) => i.k === "scene");
  return {
    clientId: cid,
    date: d,
    start: a != null ? hm(a) : null,
    end: b != null ? hm(b) : null,
    items,
    models: [...new Set(sc.flatMap((i) => arr<string>(i.models)))],
    locations: [...new Set(sc.map((i) => str(i.location)).filter(Boolean))],
  };
}
