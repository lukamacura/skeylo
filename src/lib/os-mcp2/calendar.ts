// Kalendar u Skeylo OS MCP v2: 11 alata calendar_* (docs/kalendar). Pravila zauzetosti,
// ponavljanja, konflikata i predloga termina su u public/os-app/calcore.js, istom fajlu koji
// koristi OS, pa MCP i OS uvek računaju isto. Lične obaveze su kolekcija cal (vidi ih samo
// vlasnik, RLS), tim vidi calBusy (bez detalja za "Zauzet"), konflikte pravi baza (okidač).
// Upisi idu kroz os.mcp_write2 (undo 24 h, os.mcp_log), kao svi ostali upisi MCP-a.
import C from "../../../public/os-app/calcore.js";
import { newId, type Data } from "@/lib/os-mcp/os";
import type { Ctx } from "./ctx";
import { commit, withRetry } from "./engine";
import { arr, bad, compact, fold, num, sid, str, today } from "./util";

/* ---------------- domenski sloj (calcore.js) ---------------- */

type Ms = number;
type Ev = Data & {
  id: string;
  kind: "personal" | "meeting";
  owner: string;
  title: string | null;
  description?: string | null;
  location?: string | null;
  allDay: boolean;
  start: string;
  end: string;
  date?: string;
  endDate?: string;
  tz: string;
  visibility: string;
  showAs: string;
  rrule: string;
  exdate: string[];
  recurringEventId?: string;
  originalDate?: string;
  status: string;
  masked?: boolean;
  attendees?: string[];
  rsvp?: Record<string, Data | string>;
  clientId?: string;
  v?: number;
  raw: Data;
};
type Inst = {
  inst: string;
  s: Ms;
  e: Ms;
  allDay: boolean;
  date?: string;
  endDate?: string;
};
type Shoot = {
  date: string;
  s: Ms;
  e: Ms;
  approx: boolean;
  crew: string[];
  clients: string[];
  done: boolean;
  scenes: number;
};
type Busy = {
  s: Ms;
  e: Ms;
  type: "busy" | "tentative" | "shoot" | "buffer";
  ev?: Ev;
  shoot?: Shoot;
  label?: string;
};
type Conf = {
  id: string;
  person: string;
  date: string;
  eventId: string;
  inst: string;
  severity: string;
  os: Ms;
  oe: Ms;
  shootStart: Ms;
  shootEnd: Ms;
  clients: string[];
};
type Sug = {
  start: Ms;
  end: Ms;
  score: number;
  conflicts: {
    who: string;
    required: boolean;
    severity: string;
    type: string;
    start: Ms;
    end: Ms;
    label: string;
  }[];
  note: string;
};
type Src = {
  team: Data | null;
  pcfg: Record<string, Data>;
  entities: Data[];
  dayItems: Data[];
  days: Data[];
  clients: Data[];
  personal: Ev[];
  meetings: Ev[];
  people: { slug: string; name: string }[];
};
type Ops = {
  set: { id: string; data: Data }[];
  patch: { id: string; data: Data }[];
  del: string[];
};
type TeamCfg = {
  defaultCrew: string[];
  bufferMin: number;
  dayFrom: string;
  dayTo: string;
};
type PersonCfg = {
  tz: string;
  workFrom: string;
  workTo: string;
  workDays: number[];
  defaultVisibility: string;
  mcpWrite: boolean;
};
interface Core {
  TZ: string;
  DAY: number;
  MIN: number;
  dn(d: string): number;
  dow(n: number): number;
  addDays(d: string, n: number): string;
  isDate(s: unknown): boolean;
  isLocal(s: unknown): boolean;
  validTz(tz: unknown): boolean;
  localToMs(l: string, tz: string): Ms;
  msToLocal(ms: Ms, tz: string): string;
  msToDate(ms: Ms, tz: string): string;
  msToHm(ms: Ms, tz: string): string;
  iso(ms: Ms, tz: string): string;
  dayStart(d: string, tz: string): Ms;
  parseWhen(
    s: unknown,
    tz: string,
  ): { date?: string; local?: string; ms: Ms; allDay?: boolean } | null;
  ruleFrom(x: unknown): string;
  occurDates(ev: Data, d0: string, d1: string): string[];
  instances(ev: Data, w0: Ms, w1: Ms): Inst[];
  normPersonal(d: Data): Ev;
  normMeeting(t: Data): Ev;
  isMeeting(t: Data): boolean;
  meetingPeople(m: Ev): string[];
  teamCfg(c: unknown): TeamCfg;
  personCfg(c: unknown): PersonCfg;
  shoots(src: Src, d0: string, d1: string, opt?: Data): Shoot[];
  shootOf(d: string, src: Src): Shoot | null;
  shootLabel(src: Src, sh: Shoot): string;
  personEvents(
    p: string,
    w0: Ms,
    w1: Ms,
    src: Src,
    opt?: Data,
  ): (Inst & { ev: Ev })[];
  busyOf(p: string, w0: Ms, w1: Ms, src: Src, opt?: Data): Busy[];
  merge(list: { s: Ms; e: Ms }[]): [Ms, Ms][];
  minus(win: [Ms, Ms], busy: [Ms, Ms][]): [Ms, Ms][];
  dayStatus(p: string, date: string, src: Src): { status: string };
  conflicts(src: Src, d0: string, d1: string, opt?: Data): Conf[];
  conflictsOfEvent(ev: Ev, src: Src): Conf[];
  suggest(q: Data, src: Src): Sug[];
  validate(d: Data, tz?: string): Data;
  seriesOps(
    master: Data,
    inst: string,
    patch: Data | null,
    scope: string,
    exc: Data[],
    newId: () => string,
  ): Ops;
}
const K = C as unknown as Core;
const TZ = K.TZ;
const MIN = K.MIN;

/* greške domenskog sloja (invalid_input) postaju greške alata */
function core<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    const c = (e as { code?: string }).code;
    if (c && e instanceof Error) bad(`${c}: ${e.message}`);
    throw e;
  }
}

/* ---------------- čitanje iz baze ---------------- */

type Row = { id: string; v: number; data: Data };
type Res = { data: unknown; error: unknown };
async function rows<T = Row>(p: PromiseLike<Res>): Promise<T[]> {
  const { data, error } = await p;
  if (error) throw error;
  return (data || []) as T[];
}

type Loaded = Src & {
  live: boolean;
  me: string;
  mine: Map<string, Row>;
  tasks: Row[];
  clientNames: Map<string, string>;
};

/* sve što calcore treba za dane [d0, d1] (± dan zbog zona). mine = moje cal zapisi. */
async function load(
  x: Ctx,
  d0: string,
  d1: string,
  opt: { tasks?: boolean } = {},
): Promise<Loaded> {
  const sb = x.sb;
  const me = x.me.slug;
  const a = K.addDays(d0, -1),
    b = K.addDays(d1, 1);
  const q = (col: string, sel = "id,v,data") =>
    sb.from("docs").select(sel).eq("col", col);
  const [cal, busy, cfg, meet, ents, items, days, clients, team, tasks] =
    await Promise.all([
      rows(q("cal").range(0, 4999)),
      rows(q("calBusy").range(0, 4999)),
      rows(q("calCfg")),
      rows(
        q("tasks")
          .eq("data->>kind", "event")
          .gte("data->>start", a)
          .lt("data->>start", K.addDays(b, 1))
          .range(0, 1999),
      ),
      rows<Data>(
        q(
          "entities",
          "id,date:data->>date,start:data->>start,duration:data->>duration,clientId:data->>clientId",
        )
          .gte("data->>date", a)
          .lte("data->>date", b)
          .range(0, 4999),
      ),
      rows<Data>(
        q(
          "dayItems",
          "id,date:data->>date,start:data->>start,duration:data->>duration",
        )
          .gte("data->>date", a)
          .lte("data->>date", b)
          .range(0, 4999),
      ),
      rows<Data>(
        q("days", "id,crew:data->crew,start:data->>start,orgDone:data->orgDone")
          .gte("id", a)
          .lte("id", b),
      ),
      x.clients(),
      x.team(),
      opt.tasks
        ? rows(
            q("tasks")
              .gte("data->>due", d0)
              .lte("data->>due", d1)
              .range(0, 1999),
          )
        : Promise.resolve([] as Row[]),
    ]);
  const mineRows = cal.filter((r) => str(r.data.owner) === me);
  const pcfg: Record<string, Data> = {};
  let teamDoc: Data | null = null;
  for (const c of cfg)
    if (c.id === "team") teamDoc = c.data;
    else pcfg[c.id] = c.data;
  const norm = (r: Row) => K.normPersonal({ ...r.data, id: r.id, v: r.v });
  return {
    live: !!teamDoc,
    me,
    mine: new Map(mineRows.map((r) => [r.id, r])),
    tasks: tasks.filter((t) => t.data.kind !== "event"),
    clientNames: new Map(clients.map((c) => [c.id, str(c.d.name) || c.id])),
    team: teamDoc,
    pcfg,
    entities: ents,
    dayItems: items,
    days: days.map((d) => ({ ...d, orgDone: d.orgDone === true })),
    // pun naziv klijenta (ne skraćenica) i u tekstu iz calcore-a ("Snimanje: Infinity Laser")
    clients: clients.map((c) => ({ id: c.id, name: str(c.d.name) || c.id })),
    personal: [
      ...mineRows.map(norm),
      ...busy.filter((r) => str(r.data.owner) !== me).map(norm),
    ],
    meetings: meet
      .map((r) => ({ ...r.data, id: r.id, v: r.v }))
      .filter((t) => K.isMeeting(t))
      .map((t) => K.normMeeting(t)),
    people: team.map((p) => ({ slug: p.slug, name: p.name })),
  };
}

/* nerešeni konflikti (iz baze) za dane [d0, d1] */
const UNRESOLVED = ["open", "acknowledged", "dismissed"];
async function conflictDocs(
  x: Ctx,
  d0: string,
  d1: string,
  all = false,
): Promise<Data[]> {
  const r = await rows(
    x.sb
      .from("docs")
      .select("id,v,data")
      .eq("col", "calConflicts")
      .gte("data->>date", d0)
      .lte("data->>date", d1)
      .range(0, 4999),
  );
  return r
    .map((c): Data => ({ ...c.data, id: c.id }))
    .filter((c) => all || UNRESOLVED.includes(str(c.status)));
}

/* ---------------- ulaz ---------------- */

const tzOf = (s: Loaded, arg: unknown) => {
  const t = str(arg);
  if (t && !K.validTz(t)) bad(`invalid_input: unknown timezone ${t}.`);
  return t || K.personCfg(s.pcfg[s.me]).tz;
};

/* datum ili datum-vreme → [w0, w1), dani [d0, d1]; to (datum) je uključen */
function span(
  a: Data,
  tz: string,
  defDays: number,
  maxDays: number,
): { w0: Ms; w1: Ms; d0: string; d1: string } {
  const f = K.parseWhen(str(a.from) || today(), tz);
  if (!f) bad("invalid_input: from is YYYY-MM-DD or YYYY-MM-DDTHH:MM.");
  const d0 = f.date || K.msToDate(f.ms, tz);
  let w1: Ms, d1: string;
  if (a.to) {
    const t = K.parseWhen(a.to, tz);
    if (!t) bad("invalid_input: to is YYYY-MM-DD or YYYY-MM-DDTHH:MM.");
    if (t.date) {
      d1 = t.date;
      w1 = K.dayStart(K.addDays(d1, 1), tz);
    } else {
      w1 = t.ms;
      d1 = K.msToDate(t.ms - 1, tz);
    }
  } else {
    d1 = K.addDays(d0, defDays - 1);
    w1 = K.dayStart(K.addDays(d1, 1), tz);
  }
  if (w1 <= f.ms) bad("invalid_input: to must be after from.");
  if (K.dn(d1) - K.dn(d0) + 1 > maxDays)
    bad(`invalid_input: the range is at most ${maxDays} days.`);
  return { w0: f.ms, w1, d0, d1 };
}

/* osobe: "me", ime ili slug, "team" = svi */
async function whoList(x: Ctx, v: unknown, def: string[]): Promise<string[]> {
  const list = (Array.isArray(v) ? v : v == null || v === "" ? def : [v]).map(
    String,
  );
  if (list.some((p) => fold(p) === "team" || fold(p) === "tim"))
    return (await x.team()).map((p) => p.slug);
  const out: string[] = [];
  for (const p of list) out.push(await x.person(p));
  return [...new Set(out)];
}

/* "YYYY-MM-DD" ili "YYYY-MM-DDTHH:MM" → originalni datum instance */
function instArg(v: unknown): string {
  const s = str(v).slice(0, 10);
  if (v != null && v !== "" && !K.isDate(s))
    bad("invalid_input: instanceStart is YYYY-MM-DD or YYYY-MM-DDTHH:MM.");
  return s;
}

/* ---------------- izlaz ---------------- */

const hm = (ms: Ms, tz: string) => K.msToHm(ms, tz);
const range = (s: Ms, e: Ms, tz: string) => `${hm(s, tz)}–${hm(e, tz)}`;
const when = (i: Inst, tz: string): Data =>
  i.allDay
    ? { allDay: true, date: i.date, endDate: i.endDate }
    : { start: K.iso(i.s, tz), end: K.iso(i.e, tz) };
const isMasked = (ev: Ev, me: string) =>
  ev.kind === "personal" &&
  ev.owner !== me &&
  (!!ev.masked || ev.title == null);
const clientsOf = (s: Loaded, ids: string[]) =>
  ids.map((c) => s.clientNames.get(c) || c).join(", ") || "Skeylo";
const shootId = (d: string) => "shoot_" + d;
const shootLabel = (s: Loaded, sh: Shoot) =>
  "Snimanje: " + clientsOf(s, sh.clients);

function confOut(c: Data, s: Loaded, tz: string): Data {
  return {
    id: c.id,
    with: "shoot",
    shoot: shootId(str(c.date)),
    client: clientsOf(s, arr<string>(c.clients)),
    severity: c.severity,
    status: c.status || "open",
    overlap: range(num(c.os), num(c.oe), tz),
  };
}

function rsvpOf(m: Ev, p: string): string {
  const r = (m.rsvp || {})[p];
  const v = r && typeof r === "object" ? str((r as Data).r) : str(r);
  return v || (p === m.owner ? "accepted" : "needs_action");
}

function eventOut(
  ev: Ev,
  i: Inst | null,
  s: Loaded,
  tz: string,
  cf: Data[],
  full = false,
): Data {
  const me = s.me;
  const t = i ? when(i, tz) : {};
  const base: Data = {
    id: full ? ev.id : sid(ev.id),
    kind: ev.kind,
    owner: ev.owner,
  };
  if (isMasked(ev, me))
    return {
      ...base,
      title: "Zauzet",
      busy: true,
      ...t,
      ...(ev.showAs === "tentative" ? { showAs: "tentative" } : {}),
    };
  const own = ev.owner === me;
  const out: Data = { ...base, title: ev.title, ...t };
  if (ev.kind === "meeting") {
    out.organizer = ev.owner;
    out.attendees = Object.fromEntries(
      arr<string>(ev.attendees).map((p) => [p, rsvpOf(ev, p)]),
    );
    if (ev.raw.location) out.location = ev.raw.location;
    if (full && ev.raw.description) out.description = ev.raw.description;
    if (ev.clientId && ev.clientId !== "skeylo")
      out.client = s.clientNames.get(ev.clientId) || ev.clientId;
  } else {
    if (own) out.visibility = ev.visibility;
    if (ev.showAs !== "busy") out.showAs = ev.showAs;
    if (ev.location) out.location = ev.location;
    if (full && ev.description) out.description = ev.description;
    if (ev.rrule) {
      out.recurring = true;
      if (i) out.instance = i.inst;
    }
    if (ev.recurringEventId) {
      out.seriesId = sid(ev.recurringEventId);
      out.instance = ev.originalDate;
    }
  }
  if (cf.length) out.conflicts = cf.map((c) => confOut(c, s, tz));
  return out;
}

function shootOut(sh: Shoot, s: Loaded, tz: string): Data {
  return {
    id: shootId(sh.date),
    kind: "shoot",
    title: shootLabel(s, sh),
    client: clientsOf(s, sh.clients),
    start: K.iso(sh.s, tz),
    end: K.iso(sh.e, tz),
    crew: sh.crew,
    ...(sh.done ? {} : { draft: true }),
    ...(sh.approx ? { approxTime: true } : {}),
  };
}

/* prva instanca od trenutka from (serija: do 400 dana unapred) */
function firstInst(ev: Ev, from?: Ms): Inst | null {
  const sd = ev.allDay ? str(ev.date) : ev.start.slice(0, 10);
  if (!K.isDate(sd)) return null;
  const w0 = Math.max(K.dayStart(sd, ev.tz) - K.DAY, from ?? 0);
  return K.instances(ev, w0, w0 + 400 * K.DAY)[0] || null;
}

const NOTE = "Snimanje ima prednost.";
function predOut(list: Conf[], s: Loaded, tz: string): Data[] {
  return list.map((c) => ({
    id: c.id,
    who: c.person,
    with: "shoot",
    shoot: shootId(c.date),
    client: clientsOf(s, c.clients),
    severity: c.severity,
    overlap: range(c.os, c.oe, tz),
    shootTime: range(c.shootStart, c.shootEnd, tz),
    note: NOTE,
  }));
}

/* ---------------- dozvole ---------------- */

function writeGate(x: Ctx, s: Loaded) {
  if (!s.live)
    bad(
      "The calendar needs the os_kalendar database migration (docs/kalendar/kalendar.sql). Reads work.",
    );
  if (!K.personCfg(s.pcfg[s.me]).mcpWrite)
    bad(
      `forbidden: ${x.me.name} has not allowed AI writes to the calendar. They can turn on "AI agent sme da upisuje i menja moj kalendar" in OS > Kalendar > Podešavanja.`,
    );
}

/* ---------------- pronalaženje događaja ---------------- */

type Found =
  | { k: "mine"; row: Row; ev: Ev }
  | { k: "other"; ev: Ev }
  | { k: "meeting"; row: Row; ev: Ev }
  | { k: "task"; row: Row }
  | { k: "shoot"; date: string };

async function findEvent(x: Ctx, idArg: unknown): Promise<Found> {
  const raw = str(idArg).trim();
  if (!raw) bad("invalid_input: eventId is required.");
  const sm = /^shoot_(\d{4}-\d{2}-\d{2})$/.exec(raw);
  if (sm) return { k: "shoot", date: sm[1] };
  const r = await rows<Row & { col: string }>(
    x.sb
      .from("docs")
      .select("col,id,v,data")
      .in("col", ["cal", "calBusy", "tasks"])
      .like("id", raw + "%")
      .limit(30),
  );
  const me = x.me.slug;
  const hits = r.filter(
    (d) =>
      d.id.startsWith(raw) &&
      (d.col !== "cal" || str(d.data.owner) === me) &&
      (d.col !== "calBusy" || str(d.data.owner) !== me),
  );
  const ids = [...new Set(hits.map((d) => d.id))];
  if (!ids.length) bad(`not_found: no event '${raw}' (or it is private).`);
  if (ids.length > 1)
    bad(
      `invalid_input: '${raw}' matches ${ids.length} events; give more characters.`,
    );
  const pick = (c: string) => hits.find((d) => d.col === c);
  const own = pick("cal");
  if (own)
    return {
      k: "mine",
      row: own,
      ev: K.normPersonal({ ...own.data, id: own.id, v: own.v }),
    };
  const other = pick("calBusy");
  if (other)
    return {
      k: "other",
      ev: K.normPersonal({ ...other.data, id: other.id, v: other.v }),
    };
  const t = pick("tasks")!;
  const td = { ...t.data, id: t.id, v: t.v };
  if (K.isMeeting(td)) return { k: "meeting", row: t, ev: K.normMeeting(td) };
  return { k: "task", row: t };
}

/* ---------------- calendar_list_events ---------------- */

const KINDS = ["personal", "meeting", "shoot", "task_event"];

async function listEvents(x: Ctx, a: Data): Promise<Data> {
  const kinds = new Set(
    (arr<string>(a.kinds).length ? arr<string>(a.kinds) : KINDS).map(String),
  );
  for (const k of kinds)
    if (!KINDS.includes(k))
      bad(`invalid_input: kinds are ${KINDS.join(", ")}.`);
  const pre = span(a, TZ, 7, 92);
  const s = await load(x, pre.d0, pre.d1, { tasks: kinds.has("task_event") });
  const tz = tzOf(s, a.timezone);
  const { w0, w1, d0, d1 } = span(a, tz, 7, 92);
  const people = await whoList(x, a.who, ["me"]);
  const expand = a.expandRecurring !== false;
  const q = fold(a.query);
  const cfs = await conflictDocs(x, K.addDays(d0, -1), K.addDays(d1, 1));
  const cfIx = new Map<string, Data[]>();
  for (const c of cfs) {
    const k = c.eventId + "|" + c.inst;
    cfIx.set(k, [...(cfIx.get(k) || []), c]);
  }
  const items: { at: number; out: Data }[] = [];
  const seen = new Set<string>();
  const match = (o: Data) =>
    !q ||
    fold([o.title, o.description, o.location].map(str).join(" ")).includes(q);
  for (const p of people) {
    for (const i of K.personEvents(p, w0, w1, s, { all: true })) {
      const ev = i.ev;
      if (!kinds.has(ev.kind)) continue;
      if (isMasked(ev, s.me) && ev.showAs === "free") continue;
      const key = ev.id + (expand || !ev.rrule ? "|" + i.inst : "");
      if (seen.has(key)) continue;
      seen.add(key);
      const cf = isMasked(ev, s.me)
        ? []
        : (cfIx.get(ev.id + "|" + i.inst) || []).filter(
            (c) => ev.kind === "meeting" || c.person === ev.owner,
          );
      const out = eventOut(ev, i, s, tz, cf);
      if (!expand && ev.rrule) out.recurrence = ev.rrule;
      if (
        !match(
          isMasked(ev, s.me)
            ? { title: "Zauzet" }
            : { ...out, description: ev.description },
        )
      )
        continue;
      items.push({ at: i.s, out });
    }
  }
  if (kinds.has("shoot"))
    for (const sh of K.shoots(s, K.addDays(d0, -1), d1)) {
      if (!(sh.s < w1 && sh.e > w0)) continue;
      if (!sh.crew.some((p) => people.includes(p))) continue;
      const out = shootOut(sh, s, tz);
      if (match(out)) items.push({ at: sh.s, out });
    }
  if (kinds.has("task_event"))
    for (const t of s.tasks) {
      const due = str(t.data.due);
      if (t.data.done || !due || due < d0 || due > d1) continue;
      if (!arr<string>(t.data.assignees).some((p) => people.includes(p)))
        continue;
      const out: Data = {
        id: sid(t.id),
        kind: "task_event",
        title: str(t.data.title),
        allDay: true,
        date: due,
        assignees: arr<string>(t.data.assignees),
        client:
          t.data.clientId && t.data.clientId !== "skeylo"
            ? s.clientNames.get(str(t.data.clientId))
            : undefined,
      };
      if (match(out)) items.push({ at: K.dayStart(due, tz), out });
    }
  items.sort((p, q2) => p.at - q2.at);
  const limit = Math.max(1, Math.min(500, num(a.limit) || 50));
  const from = Math.max(0, num(a.cursor));
  const page = items.slice(from, from + limit).map((x2) => x2.out);
  return {
    timezone: tz,
    events: page,
    ...(from + limit < items.length
      ? { nextCursor: String(from + limit) }
      : {}),
  };
}

/* ---------------- calendar_get_event ---------------- */

async function getEvent(x: Ctx, a: Data): Promise<Data> {
  const f = await findEvent(x, a.eventId);
  const inst = instArg(a.instanceStart);
  const t0 = today();
  if (f.k === "shoot") {
    const s = await load(x, f.date, f.date);
    const tz = tzOf(s, a.timezone);
    const sh = K.shootOf(f.date, s);
    if (!sh) bad(`not_found: no shoot on ${f.date}.`);
    const cfs = await conflictDocs(x, f.date, f.date);
    return {
      timezone: tz,
      ...shootOut(sh, s, tz),
      scenes: sh.scenes,
      conflicts: cfs.map((c) => ({
        ...confOut(c, s, tz),
        who: c.person,
        event: evTitle(s, str(c.eventId)),
      })),
    };
  }
  if (f.k === "task") {
    return {
      id: f.row.id,
      kind: "task_event",
      title: str(f.row.data.title),
      date: str(f.row.data.due),
      assignees: arr<string>(f.row.data.assignees),
      done: !!f.row.data.done,
    };
  }
  const ev = f.ev;
  const s = await load(x, inst && inst < t0 ? inst : t0, K.addDays(t0, 31));
  const tz = tzOf(s, a.timezone);
  let i: Inst | null = null;
  if (inst) {
    const w0 = K.dayStart(K.addDays(inst, -1), ev.tz),
      w1 = K.dayStart(K.addDays(inst, 2), ev.tz);
    i = K.instances(ev, w0, w1).find((y) => y.inst === inst) || null;
    if (!i) bad(`not_found: the event has no instance on ${inst}.`);
  } else i = (ev.rrule && firstInst(ev, Date.now() - K.DAY)) || firstInst(ev);
  const masked = isMasked(ev, s.me);
  const cfAll = masked
    ? []
    : (await conflictDocs(x, K.addDays(t0, -1), K.addDays(t0, 400))).filter(
        (c) =>
          c.eventId === ev.id &&
          (!inst || c.inst === inst) &&
          (ev.kind === "meeting" || c.person === ev.owner),
      );
  const out = eventOut(ev, i, s, tz, cfAll, true);
  if (masked) return { timezone: tz, ...out };
  out.timezone = tz;
  if (ev.kind === "personal") {
    if (ev.tz !== tz) out.eventTimezone = ev.tz;
    if (ev.rrule) out.recurrence = ev.rrule;
    if (ev.exdate.length && f.k === "mine") out.exdate = ev.exdate;
    if (f.k === "mine") {
      out.version = f.row.v;
      if (arr(ev.raw.reminders).length) out.reminders = ev.raw.reminders;
      out.source = str(ev.raw.source) || "skeylo";
      if (ev.raw.via) out.via = ev.raw.via;
      const exc = [...s.mine.values()].filter(
        (r) => r.data.recurringEventId === ev.id,
      );
      if (exc.length)
        out.exceptions = exc.map((r) => ({
          id: sid(r.id),
          instance: r.data.originalDate,
        }));
    }
  } else if (f.k === "meeting") {
    out.version = f.row.v;
    out.attendees = arr<string>(ev.attendees).map((p) => {
      const r = (ev.rsvp || {})[p];
      return compact({
        who: p,
        response: rsvpOf(ev, p),
        comment: r && typeof r === "object" ? str((r as Data).comment) : "",
      });
    });
  }
  return out;
}

function evTitle(s: Loaded, id: string): string {
  const ev =
    s.personal.find((e) => e.id === id) || s.meetings.find((e) => e.id === id);
  if (!ev) return "Zauzet";
  return isMasked(ev, s.me) ? "Zauzet" : str(ev.title);
}

/* ---------------- upis: zajedničko ---------------- */

/* polja obaveze iz argumenata (create ili patch); vremena u zoni tz, ili sa offsetom */
function fields(a: Data, tz: string, cur?: Data): Data {
  const o: Data = {};
  const has = (k: string) => a[k] !== undefined;
  for (const k of ["title", "description", "location", "visibility", "showAs"])
    if (has(k)) o[k] = a[k] === null ? "" : a[k];
  if (has("allDay")) o.allDay = !!a.allDay;
  if (has("timezone")) o.tz = str(a.timezone);
  if (has("recurrence")) o.rrule = core(() => K.ruleFrom(a.recurrence));
  if (has("reminders")) o.reminders = a.reminders;
  const etz = str(o.tz) || str(cur?.tz) || tz;
  const allDay = o.allDay ?? !!cur?.allDay;
  if (allDay) {
    const d = str(a.date) || (K.isDate(a.start) ? str(a.start) : "");
    if (d) o.date = d;
    const e = str(a.endDate) || (K.isDate(a.end) ? str(a.end) : "");
    if (e) o.endDate = e;
    else if (d && cur?.allDay && cur.date && cur.endDate)
      o.endDate = K.addDays(d, K.dn(str(cur.endDate)) - K.dn(str(cur.date)));
    return o;
  }
  const loc = (v: unknown, k: string) => {
    const p = K.parseWhen(v, etz);
    if (!p || p.date)
      bad(
        `invalid_input: ${k} is YYYY-MM-DDTHH:MM (use allDay with date for all-day).`,
      );
    return p.local!;
  };
  if (has("start")) o.start = loc(a.start, "start");
  if (has("end")) o.end = loc(a.end, "end");
  // samo početak: trajanje ostaje isto
  if (o.start && !o.end && cur && K.isLocal(cur.start) && K.isLocal(cur.end)) {
    const dur =
      K.localToMs(str(cur.end), "UTC") - K.localToMs(str(cur.start), "UTC");
    o.end = K.msToLocal(K.localToMs(str(o.start), "UTC") + dur, "UTC");
  }
  return o;
}

function stampCal(d: Data, me: string): Data {
  return {
    ...d,
    owner: me,
    via: "mcp",
    agent: "Claude",
    updatedAt: Date.now(),
  };
}

/* moje obaveze posle ops (za konflikte posle upisa) */
function afterOps(s: Loaded, ops: Ops): Src {
  const me = s.me;
  let mine = s.personal.filter((e) => e.owner === me);
  const others = s.personal.filter((e) => e.owner !== me);
  for (const id of ops.del) mine = mine.filter((e) => e.id !== id);
  for (const p of ops.patch)
    mine = mine.map((e) =>
      e.id === p.id ? K.normPersonal({ ...e.raw, ...p.data, id: e.id }) : e,
    );
  for (const x of ops.set)
    mine = [
      ...mine.filter((e) => e.id !== x.id),
      K.normPersonal({ ...x.data, id: x.id, owner: me }),
    ];
  return { ...s, personal: [...mine, ...others] };
}

/* konflikti koje bi baza imala za moje dotaknute obaveze (isto pravilo kao os.cal_sync) */
function predicted(src: Src, me: string, ids: Set<string>): Conf[] {
  const t = today();
  return K.conflicts(src, K.addDays(t, -1), K.addDays(t, 400), {
    person: me,
  }).filter((c) => ids.has(c.eventId));
}

async function ackAll(x: Ctx, ids: string[]) {
  for (const id of ids)
    try {
      await x.sb.rpc("cal_ack", {
        p_id: id,
        p_action: "acknowledge",
        p_via: "mcp",
      });
    } catch {
      // konflikt koji baza nije napravila se preskače
    }
}

function toDb(ops: Ops, me: string, expect?: Map<string, number>) {
  const ev = (id: string) =>
    expect?.has(id) ? { expect_v: expect.get(id)! } : {};
  return [
    ...ops.set.map((o) => ({
      op: "set" as const,
      col: "cal",
      id: o.id,
      data: stampCal(o.data, me),
      ...ev(o.id),
    })),
    ...ops.patch.map((o) => ({
      op: "patch" as const,
      col: "cal",
      id: o.id,
      data: { ...o.data, via: "mcp", agent: "Claude", updatedAt: Date.now() },
      ...ev(o.id),
    })),
    ...ops.del.map((id) => ({
      op: "delete" as const,
      col: "cal",
      id,
      ...ev(id),
    })),
  ];
}

function versionCheck(a: Data, v: number) {
  if (a.version != null && a.version !== "" && num(a.version) !== v)
    bad(
      `conflict_version: the event changed after version ${a.version}; the current version is ${v}. Read it again.`,
    );
}

/* ---------------- calendar_create_event ---------------- */

async function createEvent(x: Ctx, a: Data): Promise<Data> {
  const me = x.me.slug;
  const t0 = today();
  const guess = str(a.date) || str(a.start).slice(0, 10) || t0;
  const s = await load(
    x,
    guess < t0 ? guess : K.addDays(t0, -1),
    K.addDays(guess > t0 ? guess : t0, 400),
  );
  writeGate(x, s);
  const pc = K.personCfg(s.pcfg[me]);
  const tz = tzOf(s, a.timezone);
  const id = newId();
  const dry = !!a.dryRun;
  const guests = arr<string>(a.attendees).length
    ? (await whoList(x, a.attendees, [])).filter((p) => p !== me)
    : [];

  if (guests.length) {
    const f = fields({ ...a, timezone: undefined }, tz);
    if (f.allDay || f.rrule)
      bad(
        "invalid_input: a meeting with attendees has start and end and does not repeat.",
      );
    const toBg = (l: unknown) =>
      tz === TZ ? str(l) : K.msToLocal(K.localToMs(str(l), tz), TZ);
    const v = core(() =>
      K.validate({ title: f.title, start: f.start, end: f.end, tz }, tz),
    );
    const now = Date.now();
    const data: Data = {
      title: v.title,
      assignees: [me, ...guests],
      clientId: a.clientId ? (await x.client(a.clientId)).id : "skeylo",
      projectId: "",
      kind: "event",
      due: "",
      start: toBg(v.start),
      end: toBg(v.end),
      done: false,
      doneAt: null,
      createdBy: me,
      createdAt: now,
      order: now,
      rsvp: { [me]: { r: "accepted", at: now, via: "mcp" } },
      ...(f.location ? { location: f.location } : {}),
      ...(f.description ? { description: f.description } : {}),
    };
    const m = K.normMeeting({ ...data, id });
    const cf = core(() => K.conflictsOfEvent(m, s));
    const out: Data = {
      event: {
        ...eventOut(m, firstInst(m), s, tz, []),
        id: sid(id),
      },
      invites: guests,
      conflicts: predOut(cf, s, tz),
      ...(cf.length ? { warning: "Preklapa se sa snimanjem. " + NOTE } : {}),
      notify: [...new Set(cf.map((c) => c.person))],
    };
    if (dry) return { dryRun: true, ...out };
    const undo = await commit(x, "calendar_create_event", [
      { op: "set", col: "tasks", id, data },
    ]);
    return { ...out, undo_token: undo };
  }

  const raw = fields(a, tz);
  const data = core(() =>
    K.validate(
      {
        visibility: pc.defaultVisibility,
        showAs: "busy",
        ...raw,
        tz: str(raw.tz) || tz,
        status: "confirmed",
        source: "skeylo",
        createdAt: Date.now(),
      },
      tz,
    ),
  );
  const ops: Ops = { set: [{ id, data }], patch: [], del: [] };
  const cf = predicted(afterOps(s, ops), me, new Set([id]));
  const ev = K.normPersonal({ ...data, id, owner: me });
  const out: Data = {
    event: {
      ...eventOut(ev, firstInst(ev), s, tz, []),
      id: sid(id),
      ...(data.rrule ? { recurrence: data.rrule } : {}),
    },
    conflicts: predOut(cf, s, tz),
    ...(cf.length ? { warning: "Preklapa se sa snimanjem. " + NOTE } : {}),
  };
  if (dry) return { dryRun: true, ...out };
  const undo = await commit(x, "calendar_create_event", toDb(ops, me));
  if (cf.length)
    await ackAll(
      x,
      cf.map((c) => c.id),
    );
  return { ...out, undo_token: undo };
}

/* ---------------- calendar_update_event / calendar_delete_event ---------------- */

/* operacije nad mojom obavezom (patch = null za brisanje) */
function personalOps(
  s: Loaded,
  row: Row,
  a: Data,
  patch: Data | null,
  tz: string,
): { ops: Ops; ids: Set<string> } {
  const me = s.me;
  const master: Data = { ...row.data, id: row.id, v: row.v };
  const inst = instArg(a.instanceStart);
  const scope = str(a.scope) || (inst ? "this" : "all");
  if (!["this", "this_and_following", "all"].includes(scope))
    bad("invalid_input: scope is this, this_and_following or all.");
  const series = !!str(master.rrule);
  const exc = [...s.mine.values()]
    .filter((r) => r.data.recurringEventId === row.id)
    .map((r) => ({ ...r.data, id: r.id, v: r.v }));
  const ids = new Set<string>([row.id, ...exc.map((e) => str(e.id))]);
  const full = (d: Data) =>
    core(() => K.validate({ ...d, owner: me }, str(d.tz) || tz));

  if (series && scope !== "all" && !inst)
    bad(
      "invalid_input: instanceStart is required for scope this or this_and_following.",
    );
  if (!series || scope === "all") {
    if (patch === null)
      return {
        ops: {
          set: [],
          patch: [],
          del: [row.id, ...(series ? exc.map((e) => str(e.id)) : [])],
        },
        ids,
      };
    let p = patch;
    // cela serija preko jedne instance: datum početka serije ostaje, menja se vreme i trajanje
    if (series && inst && !master.allDay && (p.start || p.end)) {
      const d0 = str(master.start).slice(0, 10);
      const st = str(p.start || master.start),
        en = str(p.end || master.end);
      const dur = K.localToMs(en, "UTC") - K.localToMs(st, "UTC");
      const ns = d0 + st.slice(10);
      p = {
        ...p,
        start: ns,
        end: K.msToLocal(K.localToMs(ns, "UTC") + dur, "UTC"),
      };
    }
    const data = { ...row.data };
    delete data.privateTo;
    return {
      ops: {
        set: [{ id: row.id, data: full({ ...data, ...p }) }],
        patch: [],
        del: [],
      },
      ids,
    };
  }

  if (
    !core(() => K.occurDates({ ...master, exdate: [] }, inst, inst)).includes(
      inst,
    )
  )
    bad(`not_found: the series has no instance on ${inst}.`);
  const ops = core(() => K.seriesOps(master, inst, patch, scope, exc, newId));
  const clean = (d: Data) => {
    const o = { ...d };
    delete o.privateTo;
    delete o.v;
    return o;
  };
  ops.set = ops.set.map((o) => ({ id: o.id, data: full(clean(o.data)) }));
  // izmena serije ili izuzetka (ne samo exdate/rrule/veza): ceo zapis se proverava i upisuje
  const BOOK = ["exdate", "rrule", "recurringEventId"];
  const keep: Ops["patch"] = [];
  for (const o of ops.patch) {
    const cur = o.id === row.id ? master : exc.find((y) => y.id === o.id);
    if (patch && cur && Object.keys(o.data).some((k) => !BOOK.includes(k)))
      ops.set.push({ id: o.id, data: full(clean({ ...cur, ...o.data })) });
    else keep.push(o);
  }
  ops.patch = keep;
  for (const o of ops.set) ids.add(o.id);
  return { ops, ids };
}

async function changeEvent(x: Ctx, a: Data, del: boolean): Promise<Data> {
  const me = x.me.slug;
  const tool = del ? "calendar_delete_event" : "calendar_update_event";
  const patchArg = (
    a.patch && typeof a.patch === "object" ? a.patch : null
  ) as Data | null;
  if (!del && !patchArg) bad("invalid_input: patch is required.");
  const run = async () => {
    const f = await findEvent(x, a.eventId);
    if (f.k === "shoot")
      bad(
        "forbidden: Snimanje se menja u rasporedu (os_update on the shoot day), not here.",
      );
    if (f.k === "other")
      bad("forbidden: only the owner can change or delete this event.");
    if (f.k === "task")
      bad(
        "forbidden: this is a task, not a calendar event; use os_update on the task.",
      );
    const t0 = today();
    const s = await load(x, K.addDays(t0, -1), K.addDays(t0, 400));
    writeGate(x, s);
    const tz = tzOf(s, a.timezone);
    const dry = !!a.dryRun;

    if (f.k === "meeting") {
      if (f.ev.owner !== me)
        bad(
          "forbidden: only the organizer changes a meeting; answer with calendar_respond_to_event.",
        );
      versionCheck(a, f.row.v);
      if (del) {
        const out = { deleted: [sid(f.row.id)], attendees: f.ev.attendees };
        if (dry) return { dryRun: true, ...out };
        const undo = await commit(x, tool, [
          { op: "delete", col: "tasks", id: f.row.id, expect_v: f.row.v },
        ]);
        return { ...out, undo_token: undo };
      }
      const p = fields(patchArg!, tz, { start: f.ev.start, end: f.ev.end });
      if (p.allDay || p.rrule)
        bad("invalid_input: a meeting has start and end and does not repeat.");
      const nd: Data = {};
      for (const k of ["title", "location", "description"])
        if (k in p) nd[k] = p[k];
      const ptz = str(p.tz) || tz;
      const toBg = (l: unknown) =>
        ptz === TZ ? str(l) : K.msToLocal(K.localToMs(str(l), ptz), TZ);
      if (p.start) nd.start = toBg(p.start);
      if (p.end) nd.end = toBg(p.end);
      if (patchArg!.attendees !== undefined) {
        const g = (await whoList(x, patchArg!.attendees, [])).filter(
          (y) => y !== me,
        );
        nd.assignees = [me, ...g];
      }
      core(() =>
        K.validate(
          {
            title: nd.title ?? f.ev.title,
            start: nd.start ?? f.ev.start,
            end: nd.end ?? f.ev.end,
          },
          TZ,
        ),
      );
      const m = K.normMeeting({ ...f.row.data, ...nd, id: f.row.id });
      const before = (
        await conflictDocs(x, K.addDays(t0, -1), K.addDays(t0, 400))
      )
        .filter((c) => c.eventId === f.row.id)
        .map((c) => str(c.id));
      const cf = core(() => K.conflictsOfEvent(m, s));
      const out = {
        event: eventOut(m, firstInst(m), s, tz, []),
        conflicts: predOut(cf, s, tz),
        resolvedConflicts: before.filter((id) => !cf.some((c) => c.id === id)),
        notify: [...new Set(cf.map((c) => c.person))],
      };
      if (dry) return { dryRun: true, ...out };
      const undo = await commit(x, tool, [
        {
          op: "patch",
          col: "tasks",
          id: f.row.id,
          data: nd,
          expect_v: f.row.v,
        },
      ]);
      return { ...out, undo_token: undo };
    }

    // moja lična obaveza
    const row = s.mine.get(f.row.id) || f.row;
    versionCheck(a, row.v);
    const patch = del ? null : fields(patchArg!, tz, row.data);
    const { ops, ids } = personalOps(s, row, a, patch, tz);
    const before = (
      await conflictDocs(x, K.addDays(t0, -1), K.addDays(t0, 400))
    )
      .filter((c) => c.person === me && ids.has(str(c.eventId)))
      .map((c) => str(c.id));
    const cf = predicted(afterOps(s, ops), me, ids);
    const fresh = cf.filter((c) => !before.includes(c.id));
    const out: Data = {
      ...(del
        ? {
            deleted: ops.del.map(sid),
            ...(ops.patch.length || ops.set.length
              ? { changed: [...ops.patch, ...ops.set].map((o) => sid(o.id)) }
              : {}),
          }
        : {
            changed: [
              ...new Set([...ops.patch, ...ops.set].map((o) => sid(o.id))),
            ],
            ...(ops.set.some((o) => o.id !== row.id)
              ? {
                  created: ops.set
                    .filter((o) => o.id !== row.id)
                    .map((o) => sid(o.id)),
                }
              : {}),
          }),
      conflicts: predOut(cf, s, tz),
      ...(fresh.length ? { warning: "Preklapa se sa snimanjem. " + NOTE } : {}),
      resolvedConflicts: before.filter((id) => !cf.some((c) => c.id === id)),
    };
    if (dry) return { dryRun: true, ...out };
    const undo = await commit(
      x,
      tool,
      toDb(ops, me, new Map([[row.id, row.v]])),
    );
    if (fresh.length)
      await ackAll(
        x,
        fresh.map((c) => c.id),
      );
    return { ...out, undo_token: undo };
  };
  return a.version != null ? run() : withRetry(run);
}

/* ---------------- calendar_freebusy ---------------- */

function dates(d0: string, d1: string): string[] {
  const out: string[] = [];
  for (let d = d0; d <= d1; d = K.addDays(d, 1)) out.push(d);
  return out;
}

async function freebusy(x: Ctx, a: Data): Promise<Data> {
  if (a.who == null || (Array.isArray(a.who) && !a.who.length))
    bad('invalid_input: who is required (names, "me" or "team").');
  const pre = span(a, TZ, 1, 31);
  const s = await load(x, pre.d0, pre.d1);
  const tz = tzOf(s, a.timezone);
  const { w0, w1, d0, d1 } = span(a, tz, 1, 31);
  const who = await whoList(x, a.who, []);
  const days = dates(d0, d1);
  const people: Data = {};
  const allBusy: { s: Ms; e: Ms }[] = [];
  const clip = (b: { s: Ms; e: Ms }) => ({
    start: K.iso(Math.max(b.s, w0), tz),
    end: K.iso(Math.min(b.e, w1), tz),
  });
  for (const p of who) {
    const pc = K.personCfg(s.pcfg[p]);
    const busy = K.busyOf(p, w0, w1, s, {
      includeTentative: a.includeTentative !== false,
      includeBuffers: a.includeBuffers !== false,
    });
    allBusy.push(...busy);
    const st = days.map((d) => K.dayStatus(p, d, s).status);
    people[p] = {
      workingHours: { start: pc.workFrom, end: pc.workTo, days: pc.workDays },
      busy: busy
        .filter((b) => b.type !== "tentative")
        .map((b) => ({
          ...clip(b),
          type: b.type,
          ...(b.type === "shoot" ? { label: b.label } : {}),
        })),
      tentative: busy.filter((b) => b.type === "tentative").map(clip),
      ...(days.length === 1
        ? { summary: st[0] }
        : { days: Object.fromEntries(days.map((d, i) => [d, st[i]])) }),
    };
  }
  const merged = K.merge(allBusy);
  const allFree: Data[] = [];
  for (const d of days) {
    const wd = K.dow(K.dn(d));
    const cs = who.map((p) => K.personCfg(s.pcfg[p]));
    if (cs.some((c) => !c.workDays.includes(wd))) continue;
    const from = Math.max(
      w0,
      ...cs.map((c) => K.localToMs(d + "T" + c.workFrom, tz)),
    );
    const to = Math.min(
      w1,
      ...cs.map((c) => K.localToMs(d + "T" + c.workTo, tz)),
    );
    if (to <= from) continue;
    for (const [fs, fe] of K.minus([from, to], merged))
      if (fe - fs >= 15 * MIN)
        allFree.push({ start: K.iso(fs, tz), end: K.iso(fe, tz) });
  }
  return { timezone: tz, people, allFree };
}

/* ---------------- calendar_suggest_time ---------------- */

async function suggestTime(x: Ctx, a: Data): Promise<Data> {
  const dur = num(a.durationMinutes);
  if (!(dur >= 5 && dur <= 24 * 60))
    bad("invalid_input: durationMinutes is 5–1440.");
  if (a.who == null || (Array.isArray(a.who) && !a.who.length))
    bad("invalid_input: who is required.");
  const purpose = a.purpose === "shoot" ? "shoot" : "meeting";
  const from = str(a.from).slice(0, 10) || today();
  const to =
    str(a.to).slice(0, 10) || K.addDays(from, purpose === "shoot" ? 13 : 6);
  if (!K.isDate(from) || !K.isDate(to) || to < from)
    bad("invalid_input: from and to are dates, to not before from.");
  if (K.dn(to) - K.dn(from) + 1 > 31)
    bad("invalid_input: the range is at most 31 days.");
  if (
    a.preferredTimes != null &&
    !["morning", "afternoon", "evening"].includes(str(a.preferredTimes))
  )
    bad("invalid_input: preferredTimes is morning, afternoon or evening.");
  const s = await load(x, from, to);
  const tz = tzOf(s, a.timezone);
  const who = await whoList(x, a.who, []);
  const optional = a.optional ? await whoList(x, a.optional, []) : [];
  const list = K.suggest(
    {
      who,
      optional,
      durationMinutes: dur,
      from,
      to,
      purpose,
      withinWorkingHours: a.withinWorkingHours !== false,
      preferredTimes: a.preferredTimes,
      allowSoftConflicts: a.allowSoftConflicts !== false,
      maxResults: Math.max(1, Math.min(20, num(a.maxResults) || 5)),
    },
    s,
  );
  return {
    timezone: tz,
    suggestions: list.map((c) => ({
      start: K.iso(c.start, tz),
      end: K.iso(c.end, tz),
      score: c.score,
      conflicts: c.conflicts.map((y) => ({
        who: y.who,
        severity: y.severity,
        label: y.label,
        time: range(y.start, y.end, tz),
        ...(y.required ? {} : { optional: true }),
      })),
      note: c.note,
    })),
  };
}

/* ---------------- calendar_respond_to_event ---------------- */

async function respond(x: Ctx, a: Data): Promise<Data> {
  const me = x.me.slug;
  const r = str(a.response);
  if (!["accepted", "declined", "tentative"].includes(r))
    bad("invalid_input: response is accepted, declined or tentative.");
  const run = async () => {
    const f = await findEvent(x, a.eventId);
    if (f.k !== "meeting")
      bad("invalid_input: only meeting invites take a response.");
    const t0 = today();
    const s = await load(x, t0, t0);
    writeGate(x, s);
    if (!arr<string>(f.ev.attendees).includes(me))
      bad("forbidden: you are not invited to this meeting.");
    const rsvp = { ...(f.ev.rsvp || {}) };
    rsvp[me] = compact({
      r,
      at: Date.now(),
      via: "mcp",
      comment: str(a.comment).slice(0, 500),
    });
    const out = {
      event: sid(f.row.id),
      response: r,
      organizer: f.ev.owner,
    };
    const undo = await commit(x, "calendar_respond_to_event", [
      {
        op: "patch",
        col: "tasks",
        id: f.row.id,
        data: { rsvp },
        expect_v: f.row.v,
      },
    ]);
    return { ...out, undo_token: undo };
  };
  return withRetry(run);
}

/* ---------------- calendar_list_conflicts ---------------- */

async function listConflicts(x: Ctx, a: Data): Promise<Data> {
  const d0 = str(a.from).slice(0, 10) || today();
  const d1 = str(a.to).slice(0, 10) || K.addDays(d0, 30);
  if (!K.isDate(d0) || !K.isDate(d1) || d1 < d0)
    bad("invalid_input: from and to are dates, to not before from.");
  if (K.dn(d1) - K.dn(d0) > 400)
    bad("invalid_input: the range is at most 400 days.");
  const st = str(a.status) || "open";
  if (!["open", "all"].includes(st))
    bad("invalid_input: status is open or all.");
  const [s, who] = await Promise.all([
    load(x, d0, d1),
    whoList(x, a.who, ["me"]),
  ]);
  const tz = tzOf(s, a.timezone);
  const list = (await conflictDocs(x, d0, d1, st === "all"))
    .filter((c) => who.includes(str(c.person)))
    .sort((p, q) => num(p.os) - num(q.os));
  return {
    timezone: tz,
    conflicts: list.map((c) => ({
      ...confOut(c, s, tz),
      who: c.person,
      date: c.date,
      shootTime: range(num(c.shootStart), num(c.shootEnd), tz),
      event: {
        id: sid(str(c.eventId)),
        title: evTitle(s, str(c.eventId)),
        kind: c.eventKind,
      },
      ...(c.inst && c.inst !== c.date ? { instance: c.inst } : {}),
      ...(c.after ? { addedAfterShoot: true } : {}),
      ...(c.notifiedVia ? { notified: c.notifiedVia } : {}),
    })),
  };
}

/* ---------------- calendar_acknowledge_conflict ---------------- */

async function ackConflict(x: Ctx, a: Data): Promise<Data> {
  const id = str(a.conflictId).trim();
  if (!id) bad("invalid_input: conflictId is required.");
  const act = str(a.action) || "acknowledge";
  if (!["acknowledge", "dismiss"].includes(act))
    bad("invalid_input: action is acknowledge or dismiss.");
  const t0 = today();
  const s = await load(x, t0, t0);
  writeGate(x, s);
  const { data, error } = await x.sb.rpc("cal_ack", {
    p_id: id,
    p_action: act,
    p_via: "mcp",
  });
  if (error) {
    const m = str((error as { message?: string }).message);
    if (/not_found/.test(m)) bad(`not_found: no conflict ${id}.`);
    if (/not_granted/.test(m))
      bad("forbidden: only the person in the conflict can acknowledge it.");
    bad("Write failed: " + m);
  }
  return { ok: 1, id, status: (data as Data)?.status };
}

/* ---------------- calendar_day_overview ---------------- */

async function dayOverview(x: Ctx, a: Data): Promise<Data> {
  const d0 = str(a.date).slice(0, 10);
  if (!K.isDate(d0)) bad("invalid_input: date is YYYY-MM-DD.");
  const n = Math.max(1, Math.min(14, num(a.days) || 1));
  const d1 = K.addDays(d0, n - 1);
  const s = await load(x, d0, d1);
  const tz = tzOf(s, a.timezone);
  const tc = K.teamCfg(s.team);
  const who = a.who ? await whoList(x, a.who, []) : tc.defaultCrew;
  const cfs = await conflictDocs(x, d0, d1);
  const days: Data[] = [];
  for (const d of dates(d0, d1)) {
    const A = K.localToMs(d + "T" + tc.dayFrom, tz),
      Z = K.localToMs(d + "T" + tc.dayTo, tz);
    const w0 = K.dayStart(d, tz),
      w1 = K.dayStart(K.addDays(d, 1), tz);
    const all: { s: Ms; e: Ms }[] = [];
    const people: Data = {};
    for (const p of who) {
      const busy = K.busyOf(p, w0, w1, s, { includeBuffers: true });
      all.push(...busy);
      people[p] = {
        status: K.dayStatus(p, d, s).status,
        busy: busy
          .filter((b) => b.type !== "buffer")
          .map(
            (b) =>
              `${range(Math.max(b.s, w0), Math.min(b.e, w1), tz)} ${busyLabel(b, s)}`,
          ),
        openConflicts: cfs.filter(
          (c) => c.person === p && c.date === d && c.status === "open",
        ).length,
      };
    }
    const sh = K.shootOf(d, s);
    const best = K.minus([A, Z], K.merge(all))
      .filter(([p, q]) => q - p >= 60 * MIN)
      .sort((p, q) => q[1] - q[0] - (p[1] - p[0]))
      .slice(0, 3)
      .map(([p, q]) => range(p, q, tz));
    days.push({
      date: d,
      ...(sh
        ? {
            shoot: {
              id: shootId(d),
              client: clientsOf(s, sh.clients),
              time: range(sh.s, sh.e, tz),
              crew: sh.crew,
              ...(sh.done ? {} : { draft: true }),
            },
          }
        : {}),
      people,
      bestWindows: best,
    });
  }
  return { timezone: tz, shootDay: `${tc.dayFrom}–${tc.dayTo}`, days };
}

function busyLabel(b: Busy, s: Loaded): string {
  if (b.type === "shoot") return shootLabel(s, b.shoot!);
  const ev = b.ev!;
  const t =
    ev.kind === "meeting"
      ? str(ev.title)
      : isMasked(ev, s.me)
        ? "Zauzet"
        : str(ev.title);
  return b.type === "tentative" ? `${t} (možda)` : t;
}

/* ---------------- definicije alata ---------------- */

const S = (description?: string, extra: Data = {}) => ({
  type: "string",
  ...(description ? { description } : {}),
  ...extra,
});
const E = (vals: string[]) => ({ type: "string", enum: vals });
const B = { type: "boolean" };
const I = (description?: string) => ({
  type: "integer",
  ...(description ? { description } : {}),
});
const ARR = (description?: string) => ({
  type: "array",
  items: { type: "string" },
  ...(description ? { description } : {}),
});
const OBJ = (properties: Data, required?: string[]) => ({
  type: "object",
  properties,
  ...(required ? { required } : {}),
});
const WHEN = S();
const SCOPE = E(["this", "this_and_following", "all"]);

export const CAL_TOOLS = [
  {
    name: "calendar_list_events",
    title: "Calendar events",
    description:
      'Calendar events: personal events, meetings, shoots, dated tasks. Default: mine, today + 7 days (max 92). Others\' private events come back only as "Zauzet".',
    inputSchema: OBJ({
      who: ARR('names, "me" (default) or "team"'),
      from: WHEN,
      to: WHEN,
      kinds: { type: "array", items: E(KINDS) },
      query: S(),
      expandRecurring: B,
      timezone: S(),
      limit: I(),
      cursor: S(),
    }),
    annotations: { readOnlyHint: true },
  },
  {
    name: "calendar_get_event",
    title: "Calendar event",
    description:
      "One event: details, attendees with answers, recurrence, version, conflicts. Shoot ids look like shoot_2026-12-23.",
    inputSchema: OBJ(
      { eventId: S(), instanceStart: S("instance date of a series") },
      ["eventId"],
    ),
    annotations: { readOnlyHint: true },
  },
  {
    name: "calendar_create_event",
    title: "Create event",
    description:
      "Create a personal event for the signed-in person, or a meeting when attendees are given (they get an invite). A shoot never blocks it: overlaps come back in conflicts, and the shoot has priority.",
    inputSchema: OBJ(
      {
        title: S(),
        start: WHEN,
        end: WHEN,
        allDay: B,
        date: S(),
        endDate: S("exclusive"),
        timezone: S(),
        visibility: E(["busy_only", "team", "private_hidden"]),
        showAs: E(["busy", "free", "tentative"]),
        recurrence: {
          description:
            'RRULE "FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20270331" or {freq, byDay, until, count, interval}',
        },
        description: S(),
        location: S(),
        attendees: ARR(),
        reminders: {
          type: "array",
          description: '[{"method":"telegram","minutes":30}]',
        },
        clientId: S("client of a meeting"),
        dryRun: B,
      },
      ["title"],
    ),
    annotations: { destructiveHint: false },
  },
  {
    name: "calendar_update_event",
    title: "Update event",
    description:
      "Change your own event or meeting. Series: scope this (default with instanceStart), this_and_following or all. Pass version to avoid overwriting a newer change. Shoots change in the schedule, not here.",
    inputSchema: OBJ(
      {
        eventId: S(),
        scope: SCOPE,
        instanceStart: S(),
        version: I(),
        patch: { type: "object", description: "changed create fields only" },
        dryRun: B,
      },
      ["eventId", "patch"],
    ),
    annotations: { destructiveHint: true },
  },
  {
    name: "calendar_delete_event",
    title: "Delete event",
    description:
      "Delete your own event or meeting; series scope as in update. os_undo restores it.",
    inputSchema: OBJ(
      {
        eventId: S(),
        scope: SCOPE,
        instanceStart: S(),
        version: I(),
        dryRun: B,
      },
      ["eventId"],
    ),
    annotations: { destructiveHint: true },
  },
  {
    name: "calendar_freebusy",
    title: "Free/busy",
    description:
      "When people are busy (max 31 days), without details. summary: free, partially_busy, mostly_busy, has_shoot. allFree: windows in working hours when all are free.",
    inputSchema: OBJ(
      {
        who: ARR('names or "team"'),
        from: WHEN,
        to: WHEN,
        includeTentative: B,
        includeBuffers: B,
        timezone: S(),
      },
      ["who"],
    ),
    annotations: { readOnlyHint: true },
  },
  {
    name: "calendar_suggest_time",
    title: "Suggest time",
    description:
      "Free slots for people and a duration, best first (no hard conflicts, fewer soft, more optional people free, nearest date, mid-day). purpose shoot: team shoot day and buffer.",
    inputSchema: OBJ(
      {
        who: ARR(),
        optional: ARR(),
        durationMinutes: I(),
        from: S(),
        to: S(),
        purpose: E(["shoot", "meeting"]),
        withinWorkingHours: B,
        preferredTimes: E(["morning", "afternoon", "evening"]),
        allowSoftConflicts: B,
        maxResults: I(),
      },
      ["who", "durationMinutes"],
    ),
    annotations: { readOnlyHint: true },
  },
  {
    name: "calendar_respond_to_event",
    title: "Answer invite",
    description: "Answer a meeting invite.",
    inputSchema: OBJ(
      {
        eventId: S(),
        response: E(["accepted", "declined", "tentative"]),
        comment: S(),
      },
      ["eventId", "response"],
    ),
    annotations: { destructiveHint: false },
  },
  {
    name: "calendar_list_conflicts",
    title: "Shoot conflicts",
    description:
      'Personal events that overlap a shoot. Default: mine, unresolved, today + 30 days. who "team" for everyone.',
    inputSchema: OBJ({
      who: ARR(),
      from: S(),
      to: S(),
      status: E(["open", "all"]),
    }),
    annotations: { readOnlyHint: true },
  },
  {
    name: "calendar_acknowledge_conflict",
    title: "Acknowledge conflict",
    description:
      'Mark your conflict as seen (acknowledge) or "I know, I won\'t move it" (dismiss).',
    inputSchema: OBJ(
      { conflictId: S(), action: E(["acknowledge", "dismiss"]) },
      ["conflictId"],
    ),
    annotations: { destructiveHint: false },
  },
  {
    name: "calendar_day_overview",
    title: "Day overview",
    description:
      "Who of the crew is free on a day (up to 14 days): status, busy times, shoot, open conflicts, best common free windows. Default: the team's default crew.",
    inputSchema: OBJ({ date: S(), days: I(), who: ARR() }, ["date"]),
    annotations: { readOnlyHint: true },
  },
] as const;

export const CAL_WRITE = [
  "calendar_create_event",
  "calendar_update_event",
  "calendar_delete_event",
  "calendar_respond_to_event",
  "calendar_acknowledge_conflict",
];

export const CAL_RULES = `
CALENDAR (calendar_* tools)
- Dates are YYYY-MM-DD, times YYYY-MM-DDTHH:MM in the person's local time
  (Europe/Belgrade unless set). If a time is ambiguous ("u 2"), assume
  14:00 for work and say which time you used.
- A new personal event is "Zauzet" (visibility busy_only) unless the person
  says otherwise.
- Never reveal details of other people's events. If a tool returns
  "Zauzet", say exactly that.
- A shoot always has priority. When an event overlaps a shoot, say so and
  offer to move the event. Writes are never blocked by a conflict.
- Before deleting or changing more than one event or a whole series, call
  with dryRun and ask the person.
- Shoots are read-only here; they change in the schedule (os_update).
- Undo a calendar write with os_undo and its token.`;

export async function calTool(name: string, a: Data, x: Ctx): Promise<string> {
  let out: Data;
  switch (name) {
    case "calendar_list_events":
      out = await listEvents(x, a);
      break;
    case "calendar_get_event":
      out = await getEvent(x, a);
      break;
    case "calendar_create_event":
      out = await createEvent(x, a);
      break;
    case "calendar_update_event":
      out = await changeEvent(x, a, false);
      break;
    case "calendar_delete_event":
      out = await changeEvent(x, a, true);
      break;
    case "calendar_freebusy":
      out = await freebusy(x, a);
      break;
    case "calendar_suggest_time":
      out = await suggestTime(x, a);
      break;
    case "calendar_respond_to_event":
      out = await respond(x, a);
      break;
    case "calendar_list_conflicts":
      out = await listConflicts(x, a);
      break;
    case "calendar_acknowledge_conflict":
      out = await ackConflict(x, a);
      break;
    case "calendar_day_overview":
      out = await dayOverview(x, a);
      break;
    default:
      return bad(`Unknown tool ${name}.`);
  }
  // prazne liste na vrhu ostaju ("events": []), da odgovor ne izgleda kao greška
  const c = compact(out) as Data;
  for (const k of [
    "events",
    "suggestions",
    "conflicts",
    "allFree",
    "resolvedConflicts",
  ])
    if (Array.isArray(out[k]) && c[k] === undefined) c[k] = [];
  const txt = JSON.stringify(c);
  return txt.length > 20000
    ? JSON.stringify({
        error: "Response too long; narrow the range, who or limit.",
      })
    : txt;
}
