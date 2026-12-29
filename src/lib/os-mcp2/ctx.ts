// Kontekst jednog MCP v2 zahteva: ko je prijavljen, mape ime → id (klijenti, periodi, tim,
// modeli) i prepoznavanje imena umesto id-jeva. Mape se drže u memoriji servera 60 sekundi
// (po osobi) i brišu posle upisa u te kolekcije.
import { OS_COLS, OS_SCHEMA } from "@/lib/os-schema";
import { docs, type Data, type Doc, type Me } from "@/lib/os-mcp/os";
import Q from "../../../public/os-app/quarters.js";
import { arr, bad, fold, MONTHS, num, str, today } from "./util";

/* period kao ravan objekat za quarters.js */
export const flat = (p: Doc) => ({ ...p.d, id: p.id }) as Data & { id: string };

type Person = { slug: string; name: string; role: string };

const TTL = 60_000;
const CACHE = new Map<string, { at: number; v: Promise<unknown> }>();
const CACHED_COLS: Record<string, string> = {
  clients: "clients",
  items: "items",
  models: "models",
  people: "team",
};

function cached<T>(me: Me, key: string, f: () => Promise<T>): Promise<T> {
  const k = me.slug + ":" + key;
  const hit = CACHE.get(k);
  if (hit && Date.now() - hit.at < TTL) return hit.v as Promise<T>;
  const v = f();
  CACHE.set(k, { at: Date.now(), v });
  v.catch(() => CACHE.delete(k));
  return v;
}

/* posle upisa: mape tih kolekcija se pune ponovo (za sve osobe, jer ih vidi ceo tim) */
export function invalidate(cols: Iterable<string>) {
  const keys = new Set([...cols].map((c) => CACHED_COLS[c]).filter(Boolean));
  if (!keys.size) return;
  for (const k of [...CACHE.keys()])
    if (keys.has(k.slice(k.indexOf(":") + 1))) CACHE.delete(k);
}

export class Ctx {
  constructor(public me: Me) {}
  get sb() {
    return this.me.sb;
  }

  clients(): Promise<Doc[]> {
    return cached(this.me, "clients", async () =>
      (await docs(this.sb, OS_COLS.clients)).sort(
        (a, b) => num(a.d.order) - num(b.d.order),
      ),
    );
  }
  periods(): Promise<Doc[]> {
    return cached(this.me, "items", () => docs(this.sb, OS_COLS.items));
  }
  team(): Promise<Person[]> {
    return cached(this.me, "team", async () => {
      const { data, error } = await this.sb
        .from("people")
        .select("slug,name,role")
        .order("slug");
      if (error) throw error;
      return (data || []) as Person[];
    });
  }
  /* modeli: iz baze se čita samo ime */
  models(): Promise<Map<string, string>> {
    return cached(this.me, "models", async () => {
      const m = new Map<string, string>();
      const { data, error } = await this.sb
        .from("docs")
        .select("id,name:data->>name")
        .eq("col", OS_COLS.models)
        .order("id")
        .range(0, 4999);
      if (error) throw error;
      for (const r of (data || []) as { id: string; name: string | null }[])
        if (r.name) m.set(r.id, r.name);
      return m;
    });
  }

  /* ---------------- klijent ---------------- */
  async client(arg: unknown): Promise<Doc> {
    const a = str(arg) || String(arg ?? "");
    const all = await this.clients();
    const f = fold(a);
    const hit =
      all.find((c) => c.id === a) ||
      all.find((c) => fold(c.d.name) === f) ||
      all.find((c) => c.id.toLowerCase() === f) ||
      all.find((c) => fold(alias(c)) === f && !!alias(c));
    if (hit) return hit;
    const part = all.filter(
      (c) =>
        f.length > 1 &&
        (fold(c.d.name).startsWith(f) ||
          fold(c.d.name)
            .split(" ")
            .some((w) => w === f) ||
          (f.length > 2 && f.includes(fold(c.d.name)))),
    );
    if (part.length === 1) return part[0];
    return bad(
      `Client '${a}' ${part.length ? "is ambiguous" : "not found"}. Clients: ${all
        .map((c) => str(c.d.name) + (alias(c) ? ` (${alias(c)})` : ""))
        .join(", ")}.`,
    );
  }
  async clientName(id: unknown): Promise<string> {
    const c = (await this.clients()).find((x) => x.id === id);
    return c ? str(c.d.name) : str(id);
  }

  /* ---------------- period ---------------- */
  periodLabel(p: Doc | undefined | null): string {
    if (!p) return "";
    const t = str(p.d.title);
    return p.d.type === "month" && p.d.year && !/\d{4}/.test(t)
      ? `${t} ${p.d.year}`
      : t;
  }
  async periodsOf(clientId: string): Promise<Doc[]> {
    const ix = (t: unknown) => {
      const i = (OS_SCHEMA.periodTypes as readonly string[]).indexOf(str(t));
      return i < 0 ? 99 : i;
    };
    return (await this.periods())
      .filter((p) => p.d.clientId === clientId)
      .sort(
        (a, b) =>
          ix(a.d.type) - ix(b.d.type) ||
          num(a.d.year) * 12 +
            num(a.d.month) -
            (num(b.d.year) * 12 + num(b.d.month)) ||
          num(a.d.order) - num(b.d.order),
      );
  }
  /* aktuelni period klijenta: tekući mesec, inače poslednji mesec pre njega */
  currentOf(periods: Doc[], date = today()): Doc | null {
    const ym = +date.slice(0, 4) * 12 + +date.slice(5, 7) - 1;
    const ms = periods
      .filter((p) => p.d.type === "month" && p.d.year && p.d.month)
      .map((p) => ({ p, k: num(p.d.year) * 12 + num(p.d.month) - 1 }));
    return (
      ms.find((m) => m.k === ym)?.p ||
      ms.filter((m) => m.k < ym).sort((a, b) => b.k - a.k)[0]?.p ||
      null
    );
  }
  async current(clientId: string): Promise<Doc | null> {
    return this.currentOf(await this.periodsOf(clientId));
  }
  async periodById(id: unknown): Promise<Doc | undefined> {
    return (await this.periods()).find((p) => p.id === id);
  }
  async period(clientId: string, arg: unknown): Promise<Doc> {
    const a = str(arg) || String(arg ?? "");
    const ps = await this.periodsOf(clientId);
    const byId = ps.find(
      (p) => p.id === a || (a.length >= 4 && p.id.startsWith(a)),
    );
    if (byId) return byId;
    const f = fold(a);
    let hits: Doc[] = [];
    let m: RegExpExecArray | null;
    if (f === "current" || f === "tekuci" || f === "aktuelni") {
      const c = this.currentOf(ps);
      if (c) return c;
      return bad(
        `This client has no current month. Periods: ${this.list(ps)}.`,
      );
    }
    const qp = Q.parse(a);
    if (qp) {
      hits = ps.filter(
        (p) =>
          p.d.type === "quarter" &&
          Q.nOf(p.d) === qp.q &&
          (!qp.year || num(p.d.year) === qp.year),
      );
      if (hits.length > 1 && !qp.year) {
        // bez godine: kvartal najbliži današnjem danu
        const t = today();
        const now = +t.slice(0, 4) * 12 + +t.slice(5, 7) - 1;
        const d = (p: Doc) => Math.abs(Q.ym(p.d) + 1 - now);
        const best = Math.min(...hits.map(d));
        const near = hits.filter((p) => d(p) === best);
        if (near.length === 1) hits = near;
      }
    } else if ((m = /^(\d{4})-(\d{1,2})$/.exec(f)))
      hits = ps.filter(
        (p) =>
          p.d.type === "month" &&
          num(p.d.year) === +m![1] &&
          num(p.d.month) === +m![2],
      );
    else {
      const year = /\b(\d{4})\b/.exec(f)?.[1];
      const word = f.replace(/\b\d{4}\b/, "").trim();
      const mi = MONTHS.findIndex(
        (x) => word.length >= 3 && fold(x).startsWith(word),
      );
      if (mi >= 0) {
        hits = ps.filter(
          (p) =>
            p.d.type === "month" &&
            num(p.d.month) === mi + 1 &&
            (!year || num(p.d.year) === +year),
        );
        if (hits.length > 1 && !year) {
          // bez godine: najbliži aktuelnom mesecu
          const t = today();
          const now = +t.slice(0, 4) * 12 + +t.slice(5, 7);
          const d = (p: Doc) =>
            Math.abs(num(p.d.year) * 12 + num(p.d.month) - now);
          const best = Math.min(...hits.map(d));
          const near = hits.filter((p) => d(p) === best);
          if (near.length === 1) hits = near;
        }
      }
      if (!hits.length)
        hits = ps.filter(
          (p) => fold(this.periodLabel(p)) === f || fold(p.d.title) === f,
        );
      if (!hits.length)
        hits = ps.filter((p) => fold(this.periodLabel(p)).includes(f));
    }
    if (hits.length === 1) return hits[0];
    if (hits.length > 1)
      return bad(
        `Period '${a}' matches ${hits.length}: ${hits.map((p) => this.periodLabel(p)).join(", ")}.${
          hits.every((p) => p.d.type === "month")
            ? ` Use ${hits.map((p) => `${p.d.year}-${String(p.d.month).padStart(2, "0")}`).join(" or ")}.`
            : ""
        }`,
      );
    return bad(
      `Period '${a}' not found for this client. Periods: ${this.list(ps)}.`,
    );
  }
  private list(ps: Doc[]) {
    return ps.map((p) => this.periodLabel(p)).join(", ") || "none";
  }

  /* ---------------- kvartal ---------------- */
  /* važeći kvartal meseca (public/os-app/quarters.js), ili null */
  async parentQuarter(p: Doc | undefined | null): Promise<Doc | null> {
    if (!p || !p.d.parentId) return null;
    const q = await this.periodById(p.d.parentId);
    return q && Q.parentOf([flat(q)], flat(p)) ? q : null;
  }
  /* kvartal klijenta za mesec (year, month), ili null */
  async quarterFor(
    clientId: string,
    year: unknown,
    month: unknown,
  ): Promise<Doc | null> {
    const ps = await this.periodsOf(clientId);
    const q = Q.quarterFor(ps.map(flat), clientId, num(year), num(month));
    return q ? ps.find((p) => p.id === q.id) || null : null;
  }
  async monthsOf(q: Doc): Promise<Doc[]> {
    const ps = await this.periodsOf(str(q.d.clientId));
    const ids = new Set(
      Q.monthsOf(ps.map(flat), flat(q)).map((m: { id: string }) => m.id),
    );
    return ps.filter((p) => ids.has(p.id));
  }
  /* kvartali iz imena: sa klijentom kroz period(), bez njega po id-ju ili nazivu svih klijenata */
  async quarters(
    clientIds: string[] | undefined,
    arg: unknown,
  ): Promise<Doc[]> {
    const a = str(arg) || String(arg ?? "");
    const notQ = (p: Doc) =>
      bad(
        `'${this.periodLabel(p)}' is a ${str(p.d.type)}, not a quarter.`,
      ) as never;
    if (clientIds?.length) {
      const out: Doc[] = [];
      for (const c of clientIds) {
        const p = await this.period(c, a);
        if (p.d.type !== "quarter") notQ(p);
        out.push(p);
      }
      return out;
    }
    const all = (await this.periods()).filter((p) => p.d.type === "quarter");
    const f = fold(a);
    const qp = Q.parse(a);
    let hits = all.filter(
      (p) => p.id === a || (a.length >= 4 && p.id.startsWith(a)),
    );
    if (!hits.length) hits = all.filter((p) => fold(this.periodLabel(p)) === f);
    if (!hits.length && qp)
      hits = all.filter(
        (p) => Q.nOf(p.d) === qp.q && (!qp.year || num(p.d.year) === qp.year),
      );
    if (hits.length === 1) return hits;
    if (!hits.length) {
      const other = (await this.periods()).find(
        (p) => p.id === a || fold(this.periodLabel(p)) === f,
      );
      if (other) notQ(other);
      return bad(
        `Quarter '${a}' not found. Quarters: ${
          all
            .map((p) => `${this.periodLabel(p)} (${str(p.d.clientId)})`)
            .join(", ") || "none"
        }.`,
      );
    }
    const cs = new Set(hits.map((p) => str(p.d.clientId)));
    if (cs.size > 1)
      return bad(
        `Quarter '${a}' exists for ${cs.size} clients; add client to the filter.`,
      );
    return bad(
      `Quarter '${a}' matches ${hits.length}: ${hits.map((p) => this.periodLabel(p)).join(", ")}.`,
    );
  }

  /* ---------------- faza, format, osoba, modeli ---------------- */
  status(arg: unknown): string {
    const f = fold(arg);
    const s = OS_SCHEMA.statuses.find(
      (x) => x.id === f || fold(x.name) === f || fold(x.client) === f,
    );
    if (s) return s.id;
    const cx = OS_SCHEMA.canceled;
    if ([cx.id, "cancelled", fold(cx.name), "otkazana"].includes(f))
      return cx.id;
    return bad(
      `Status '${str(arg)}' not found. Allowed: ${[...OS_SCHEMA.statuses, cx].map((x) => `${x.id} (${x.name})`).join(", ")}.`,
    );
  }
  format(arg: unknown): string {
    if (!str(arg).trim()) return "";
    const f = fold(arg);
    const x = OS_SCHEMA.formats.find((v) => fold(v.name) === f);
    if (x) return x.name;
    return bad(
      `Format '${str(arg)}' not found. Allowed: ${OS_SCHEMA.formats.map((v) => v.name).join(", ")}.`,
    );
  }
  async person(arg: unknown): Promise<string> {
    const f = fold(arg);
    if (["me", "ja", "mene", "meni", "i"].includes(f)) return this.me.slug;
    const team = await this.team();
    const p = team.find(
      (t) =>
        t.slug === f || fold(t.name) === f || fold(t.name).split(" ")[0] === f,
    );
    if (p) return p.slug;
    return bad(
      `Person '${str(arg)}' is not on the team. Team: ${team.map((t) => t.name).join(", ")}, or me.`,
    );
  }
  async personName(slug: unknown): Promise<string> {
    const s = str(slug);
    return (await this.team()).find((t) => t.slug === s)?.name || s;
  }
  async modelIds(v: unknown): Promise<string[]> {
    const names = await this.models();
    const out: string[] = [];
    for (const raw of Array.isArray(v) ? v : str(v).split(",")) {
      const a = String(raw ?? "").trim();
      if (!a) continue;
      if (names.has(a)) {
        out.push(a);
        continue;
      }
      const f = fold(a);
      const hits = [...names].filter(([, n]) => fold(n) === f);
      const part = hits.length
        ? hits
        : [...names].filter(([, n]) => fold(n).includes(f));
      if (part.length !== 1)
        bad(
          `Model '${a}' ${part.length ? `matches ${part.length}: ${part.map(([, n]) => n).join(", ")}` : "not found"}. Models are added in the OS.`,
        );
      out.push(part[0][0]);
    }
    return [...new Set(out)];
  }
  async modelNames(ids: unknown, fallback?: unknown): Promise<string[]> {
    const names = await this.models();
    const out = arr<string>(ids)
      .map((id) => names.get(id))
      .filter(Boolean) as string[];
    return out.length
      ? out
      : arr<string>(fallback).filter((x) => typeof x === "string");
  }
}

/* kratko ime klijenta: id kad je kratka reč (ils → ILS) */
export function alias(c: Doc): string {
  return /^[a-z]{2,6}$/.test(c.id) && fold(c.d.name) !== c.id
    ? c.id.toUpperCase()
    : "";
}

export type { Data, Doc };
