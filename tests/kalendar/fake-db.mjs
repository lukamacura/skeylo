// Lažna OS baza u memoriji za MCP testove kalendara (bez produkcije, bez mreže).
// Okidači kalendara su prepisani iz docs/kalendar/kalendar.sql preko calcore.js: čuvar cal
// (vlasnik, privateTo), projekcija u calBusy, konflikti (cal_sync), cal_ack, i os.mcp_write2 /
// os.mcp_undo (sve ili ništa, expect_v, undo odbija ako je zapis posle menjan).
// fakeSb(db, slug) je dovoljan deo supabase-js za src/lib/os-mcp2.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const C = require("../../public/os-app/calcore.js");
const TZ = "Europe/Belgrade";

export const TEAM = [
  { slug: "filip", name: "Filip", role: "Skripte i Meta" },
  { slug: "luka", name: "Luka", role: "Sajtovi i Google Ads" },
  { slug: "mihajlo", name: "Mihajlo", role: "Snimanje i montaža" },
  { slug: "nina", name: "Nina", role: "Organizacija" },
];

class PgErr extends Error {
  constructor(code, msg) {
    super(msg);
    this.code = code;
  }
}

/* opt.cols: kolekcije u koje mcp_write2 sme da piše; opt.seed(S, D): dodatni zapisi (tests/kvartali) */
export function createDb(opt = {}) {
  let V = 1000;
  let docs = new Map();
  const K = (c, i) => c + "/" + i;
  const undo = new Map();
  const mcpLog = [];
  let depth = 0;
  const today = () => C.msToDate(Date.now(), TZ);
  const all = (col) => [...docs.values()].filter((d) => d.col === col).map((d) => ({ id: d.id, ...d.data }));
  const visible = (me, d) => !(["notes", "noteFolders", "files", "cal", "orgTasks"].includes(d.col) && d.data.privateTo && d.data.privateTo !== me);

  function guard(me, op, col, id, data, old) {
    // os.org_guard (docs/organisation/organisation.sql): isto pravilo vlasnika kao kalendar
    if (col === "orgTasks" && depth === 0 && me) {
      if (old && old.data.owner !== me) throw new PgErr("42501", "not_granted");
      if (op === "delete") return data;
      data = { ...data };
      if (!data.owner) data.owner = me;
      if (data.owner !== me) throw new PgErr("42501", "not_granted");
      data.privateTo = me;
      return data;
    }
    if (!["cal", "calBusy", "calConflicts", "calCfg"].includes(col) || depth > 0 || !me) return data;
    if (col === "calBusy" || col === "calConflicts") throw new PgErr("42501", "not_granted");
    if (col === "calCfg") {
      if (id !== "team" && id !== me) throw new PgErr("42501", "not_granted");
      return data;
    }
    if (old && old.data.owner !== me) throw new PgErr("42501", "not_granted");
    if (op === "delete") return data;
    data = { ...data };
    if (!data.owner) data.owner = me;
    if (data.owner !== me) throw new PgErr("42501", "not_granted");
    data.privateTo = me;
    return data;
  }
  function put(me, col, id, data, op = "set") {
    const old = docs.get(K(col, id));
    data = guard(me, op, col, id, data, old);
    const d = { col, id, data, v: ++V };
    docs.set(K(col, id), d);
    after(col, id, data, old && old.data);
    return d.v;
  }
  function remove(me, col, id) {
    const old = docs.get(K(col, id));
    if (!old) return ++V;
    guard(me, "delete", col, id, null, old);
    docs.delete(K(col, id));
    after(col, id, null, old.data);
    return ++V;
  }
  const sys = (f) => {
    depth++;
    try {
      return f();
    } finally {
      depth--;
    }
  };
  const src = () => ({
    team: all("calCfg").find((x) => x.id === "team"),
    entities: all("entities"),
    dayItems: all("dayItems"),
    days: all("days"),
    clients: all("clients"),
    personal: all("cal").map(C.normPersonal),
    meetings: all("tasks").filter(C.isMeeting).map(C.normMeeting),
  });
  const OPEN = ["open", "acknowledged", "dismissed"];
  function sync(date, person, cause) {
    const want = C.conflicts(src(), date, date).filter((c) => !person || c.person === person);
    const now = Date.now();
    const ids = new Set();
    sys(() => {
      for (const w of want) {
        ids.add(w.id);
        const cur = docs.get(K("calConflicts", w.id));
        const f = { person: w.person, date: w.date, eventId: w.eventId, eventKind: w.eventKind, inst: w.inst, severity: w.severity, os: w.os, oe: w.oe, shootStart: w.shootStart, shootEnd: w.shootEnd, clients: w.clients };
        if (!cur) put(null, "calConflicts", w.id, { ...f, status: "open", firstAt: now, changedAt: now, after: cause === "event", order: 0 });
        else {
          const d = { ...cur.data };
          let st = d.status;
          if (st.startsWith("resolved")) {
            st = "open";
            for (const k of ["notifiedAt", "notifiedVia", "resolvedAt", "ackAt", "ackBy"]) delete d[k];
          } else if ((st === "acknowledged" || st === "dismissed") && d.severity === "soft" && w.severity === "hard") st = "open";
          if (st !== cur.data.status || ["severity", "os", "oe", "shootStart", "shootEnd"].some((k) => d[k] !== f[k]))
            put(null, "calConflicts", w.id, { ...d, ...f, status: st, changedAt: now });
        }
      }
      for (const c of all("calConflicts")) {
        if (c.date !== date || ids.has(c.id) || !OPEN.includes(c.status) || (person && c.person !== person)) continue;
        let st = "resolved_shoot_changed";
        if (cause === "event") {
          const ev = docs.get(K(c.eventKind === "meeting" ? "tasks" : "cal", c.eventId));
          st = !ev || ev.data.status === "cancelled" || ev.data.done ? "resolved_cancelled" : "resolved_moved";
        }
        const { id, ...rest } = c;
        put(null, "calConflicts", id, { ...rest, status: st, resolvedAt: now, changedAt: now });
      }
    });
  }
  const shootDates = () =>
    [...new Set(all("entities").map((e) => e.date))].filter((d) => d && d >= C.addDays(today(), -1) && (all("days").find((x) => x.id === d) || {}).orgDone);
  function after(col, id, nd, od) {
    if (depth > 0) return;
    const t = C.addDays(today(), -1);
    if (col === "cal") {
      const pj = nd ? C.projection(nd) : null;
      sys(() => (pj ? put(null, "calBusy", id, { ...pj, order: 0 }) : docs.has(K("calBusy", id)) && remove(null, "calBusy", id)));
      const p = (nd || od).owner;
      const ds = new Set(shootDates());
      for (const c of all("calConflicts")) if (c.person === p && c.date >= t && OPEN.includes(c.status)) ds.add(c.date);
      for (const d of ds) sync(d, p, "event");
    } else if (col === "entities" || col === "dayItems") {
      for (const d of new Set([nd && nd.date, od && od.date])) if (d && d >= t) sync(d, null, "shoot");
    } else if (col === "days") {
      if (id >= t) sync(id, null, "shoot");
    } else if (col === "tasks" && ((nd && nd.kind === "event") || (od && od.kind === "event"))) {
      const ds = new Set(shootDates());
      for (const c of all("calConflicts")) if (c.eventId === id) ds.add(c.date);
      for (const d of ds) sync(d, null, "event");
    }
  }

  function rpc(me, name, p) {
    switch (name) {
      case "doc_set":
        return put(me, p.p_col, p.p_id, p.p_data || {});
      case "cal_ack": {
        const cur = docs.get(K("calConflicts", p.p_id));
        if (!cur) throw new PgErr("P0002", "not_found");
        if (cur.data.person !== me) throw new PgErr("42501", "not_granted");
        if (cur.data.status.startsWith("resolved")) return cur.data;
        const d = { ...cur.data, status: p.p_action === "dismiss" ? "dismissed" : "acknowledged", ackAt: Date.now(), ackBy: me, ackVia: p.p_via || "web" };
        sys(() => put(null, "calConflicts", p.p_id, d));
        return d;
      }
      case "mcp_write2": {
        const backup = new Map(docs);
        const snaps = [];
        const tok = "u" + Math.random().toString(36).slice(2, 12);
        try {
          for (const o of p.p_ops) {
            if (!(opt.cols || ["tasks", "cal", "days", "entities", "dayItems"]).includes(o.col)) throw new PgErr("42501", "not_granted");
            const cur = docs.get(K(o.col, o.id));
            if (typeof o.expect_v === "number" && (!cur || cur.v !== o.expect_v)) throw new PgErr("P0001", `conflict:${o.col}/${o.id}`);
            let nv = null;
            if (o.op === "set") nv = put(me, o.col, o.id, o.data);
            else if (o.op === "patch") {
              if (!cur) throw new PgErr("P0002", `not_found:${o.col}/${o.id}`);
              nv = put(me, o.col, o.id, { ...cur.data, ...o.data }, "update");
            } else if (o.op === "delete") {
              if (!cur) throw new PgErr("P0002", `not_found:${o.col}/${o.id}`);
              remove(me, o.col, o.id);
            } else throw new PgErr("22023", "bad_ops");
            snaps.push({ col: o.col, id: o.id, before: cur ? cur.data : null, v: nv });
            mcpLog.push({ me, tool: p.p_tool, op: o.op, col: o.col, id: o.id, tok });
          }
        } catch (e) {
          docs = backup;
          throw e;
        }
        undo.set(tok, { me, snaps, used: false });
        return { undo_token: tok, v: V };
      }
      case "mcp_undo": {
        const u = undo.get(p.p_token);
        if (!u || u.me !== me) throw new PgErr("P0001", "undo_unknown");
        if (u.used) throw new PgErr("P0001", "undo_used");
        for (const sn of u.snaps) {
          const cur = docs.get(K(sn.col, sn.id));
          if ((cur ? cur.v : null) !== sn.v) throw new PgErr("P0001", `undo_changed:${sn.col}/${sn.id}`);
        }
        for (const sn of [...u.snaps].reverse()) {
          if (sn.before) put(me, sn.col, sn.id, sn.before);
          else remove(me, sn.col, sn.id);
        }
        u.used = true;
        return { restored: u.snaps.length, docs: u.snaps.map((x) => ({ col: x.col, id: x.id })) };
      }
      case "mcp_log_call":
        return null;
      default:
        throw new PgErr("42883", `function ${name} does not exist`);
    }
  }

  /* demo podaci (AC25): četvoro ljudi sa realnim obavezama, dva završena snimajuća dana u
     konfliktu (D+6: Mihajlov zubar i Ninin frizer; D+10: Filipov odmor) i dan u pripremi (D+8) */
  function seed() {
    docs = new Map();
    const D = (k) => C.addDays(today(), k);
    const S = (col, id, data) => docs.set(K(col, id), { col, id, data, v: ++V });
    S("calCfg", "team", { defaultCrew: ["mihajlo", "nina"], bufferMin: 30, dayFrom: "08:00", dayTo: "20:00", shootDays: [1, 2, 3, 4, 5, 6], organizer: "nina", order: 0 });
    S("clients", "skeylo", { kind: "internal", name: "Skeylo", order: 0 });
    S("clients", "ils", { kind: "client", name: "Infinity Laser", short: "ILS", order: 1 });
    S("clients", "neto", { kind: "client", name: "Neto Diskont", order: 3 });
    const ent = (id, date, start, dur, cid) => S("entities", id, { date, start, duration: dur, clientId: cid, order: ++V });
    ent("e1", D(6), "10:00", 180, "ils");
    ent("e2", D(6), "13:00", 180, "ils");
    S("dayItems", "di1", { date: D(6), kind: "travel", start: "09:30", duration: 30, order: 1 });
    S("days", D(6), { order: 0, orgDone: true, orgDoneBy: "nina" });
    ent("e3", D(8), "11:00", 240, "neto");
    // drugi završen dan: Neto sa Filipom u ekipi, Filip je tada na odmoru (ceo dan)
    ent("e5", D(10), "09:00", 300, "neto");
    S("days", D(10), { order: 0, orgDone: true, orgDoneBy: "nina", crew: ["mihajlo", "filip"] });
    S("tasks", "t1", { kind: "event", title: "Planiranje januara", start: `${D(1)}T11:00`, end: `${D(1)}T12:00`, assignees: ["filip", "mihajlo", "nina", "luka"], createdBy: "filip", clientId: "skeylo", done: false, order: 1, due: "" });
    S("tasks", "t2", { kind: "task", title: "Montaža ILS", due: D(2), assignees: ["mihajlo"], createdBy: "nina", clientId: "ils", done: false, order: 2 });
    const cal = (id, o) => {
      const d = { tz: TZ, visibility: "busy_only", showAs: "busy", status: "confirmed", ...o, privateTo: o.owner };
      S("cal", id, d);
      const pj = C.projection(d);
      if (pj) S("calBusy", id, { ...pj, order: 0 });
    };
    cal("p1", { owner: "mihajlo", title: "Zubar", start: `${D(6)}T14:00`, end: `${D(6)}T15:00` });
    cal("p2", { owner: "mihajlo", title: "Teretana", start: `${D(-3)}T19:00`, end: `${D(-3)}T20:30`, rrule: "FREQ=WEEKLY;BYDAY=TU,TH", visibility: "team", location: "Fitpass" });
    cal("p3", { owner: "mihajlo", title: "Platiti račun", start: `${D(2)}T10:00`, end: `${D(2)}T10:15`, visibility: "private_hidden" });
    cal("p4", { owner: "nina", title: "Frizer", start: `${D(6)}T08:00`, end: `${D(6)}T09:45` });
    cal("p5", { owner: "filip", title: "Odmor", allDay: true, date: D(9), endDate: D(12), visibility: "team" });
    cal("p6", { owner: "luka", title: "Fakultet", start: `${D(0)}T08:00`, end: `${D(0)}T12:00`, rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR" });
    cal("p7", { owner: "mihajlo", title: "Možda kod roditelja", showAs: "tentative", start: `${D(8)}T16:00`, end: `${D(8)}T21:00` });
    if (opt.seed) opt.seed(S, D);
    for (const d of shootDates()) sync(d, null, "shoot");
  }
  seed();

  function select(me, colFilters) {
    let rows = [...docs.values()].filter((d) => visible(me, d));
    for (const [op, , v] of colFilters) rows = rows.filter((d) => (op === "eq" ? d.col === v : v.includes(d.col)));
    return rows.map((d) => ({ col: d.col, id: d.id, v: d.v, data: d.data }));
  }
  const call = (me, name, params) => {
    try {
      return { data: rpc(me, name, params || {}), error: null };
    } catch (e) {
      return { data: null, error: { code: e.code || "XX000", message: e.message } };
    }
  };
  return { seed, all, select, call, mcpLog, D: (k) => C.addDays(today(), k), C };
}

/* ---------------- supabase-js (deo koji koristi src/lib/os-mcp2) ---------------- */

const txt = (x) => (x == null ? null : typeof x === "object" ? JSON.stringify(x) : String(x));
const val = (d, k) =>
  k === "client_id" ? (d.data.clientId || null) : k === "col" || k === "id" || k === "v" ? d[k] : k.startsWith("data->>") ? txt(d.data[k.slice(7)]) : k.startsWith("data->") ? (d.data[k.slice(6)] ?? null) : d[k];
const cmp = (a, b) => (typeof a === "number" && typeof b === "number" ? a - b : String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);
const like = (p) => new RegExp("^" + String(p).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".") + "$");

class Query {
  constructor(db, me, table) {
    Object.assign(this, { db, me, table, f: [], sel: "*", ord: null, rng: null, lim: null });
  }
  select(s) {
    this.sel = s;
    return this;
  }
  order(k, o) {
    this.ord = [k, !o || o.ascending !== false];
    return this;
  }
  range(a, b) {
    this.rng = [a, b];
    return this;
  }
  limit(n) {
    this.lim = n;
    return this;
  }
  maybeSingle() {
    this.one = true;
    return this;
  }
  then(res, rej) {
    return Promise.resolve().then(() => this.run()).then(res, rej);
  }
  run() {
    let rows;
    if (this.table === "people") rows = TEAM.map((p) => ({ ...p }));
    else {
      rows = this.db.select(this.me, this.f.filter(([op, k]) => k === "col" && (op === "eq" || op === "in")));
      for (const [op, k, v] of this.f)
        rows = rows.filter((d) => {
          const x = val(d, k);
          if (op === "eq") return x != null && String(x) === String(v);
          if (op === "in") return x != null && v.map(String).includes(String(x));
          if (x == null) return false;
          if (op === "gt") return cmp(x, v) > 0;
          if (op === "gte") return cmp(x, v) >= 0;
          if (op === "lt") return cmp(x, v) < 0;
          if (op === "lte") return cmp(x, v) <= 0;
          if (op === "like") return like(v).test(String(x));
          return true;
        });
    }
    if (this.ord) rows.sort((a, b) => cmp(val(a, this.ord[0]), val(b, this.ord[0])) * (this.ord[1] ? 1 : -1));
    if (this.rng) rows = rows.slice(this.rng[0], this.rng[1] + 1);
    if (this.lim != null) rows = rows.slice(0, this.lim);
    if (this.sel !== "*" && this.table === "docs") {
      const parts = this.sel.split(",").map((s) => s.trim());
      rows = rows.map((d) => {
        const o = {};
        for (const p of parts) {
          const [a, e] = p.includes(":") ? p.split(":") : [p.replace(/^data->>?/, ""), p];
          o[a] = e === "data" ? d.data : val(d, e);
        }
        return o;
      });
    }
    return { data: this.one ? (rows[0] ?? null) : rows, error: null };
  }
}
for (const op of ["eq", "in", "gt", "gte", "lt", "lte", "like"])
  Query.prototype[op] = function (k, v) {
    this.f.push([op, k, v]);
    return this;
  };

export function fakeSb(db, me) {
  return {
    from: (t) => new Query(db, me, t),
    rpc: async (name, params) => db.call(me, name, params),
  };
}
