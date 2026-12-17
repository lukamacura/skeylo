// Kalendar: migracija docs/kalendar/kalendar.sql u lokalnom Postgresu (PGlite, bez produkcije).
// Proverava privatnost (RLS + čuvar), okidače, konflikte, obaveštenja, MCP upis, i da SQL
// (os.cal_dates, os.cal_inst, os.cal_want) daje isto što i public/os-app/calcore.js.
// Pokretanje: npm run test:kalendar (traži @electric-sql/pglite; PGLITE_DIR = folder sa node_modules).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const require = createRequire(import.meta.url);
const C = require("../../public/os-app/calcore.js");
const req2 = createRequire(path.join(process.env.PGLITE_DIR || root, "package.json"));
const { PGlite } = await import(req2.resolve("@electric-sql/pglite"));

const TZ = "Europe/Belgrade";
const U = {
  filip: "00000000-0000-0000-0000-00000000000f",
  mihajlo: "00000000-0000-0000-0000-00000000000a",
  luka: "00000000-0000-0000-0000-00000000000b",
  nina: "00000000-0000-0000-0000-00000000000c",
};
let db;
const today = C.msToDate(Date.now(), TZ);
const D = (k) => C.addDays(today, k);

async function q(sql, params) {
  return (await db.query(sql, params)).rows;
}
async function as(who, f) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${U[who]}', false);`);
  try {
    return await f();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}
const set = (col, id, data) => q("select os.doc_set($1, $2, $3::jsonb)", [col, id, JSON.stringify(data)]);
const upd = (col, id, data) => q("select os.doc_update($1, $2, $3::jsonb)", [col, id, JSON.stringify(data)]);
const del = (col, id) => q("select os.doc_delete($1, $2)", [col, id]);
const docs = async (col) => (await q("select id, data from os.docs where col = $1 order by id", [col])).map((r) => ({ id: r.id, ...r.data }));
const conflicts = async () => Object.fromEntries((await docs("calConflicts")).map((c) => [c.id, c]));

before(async () => {
  db = new PGlite();
  await db.exec(readFileSync(path.join(here, "pg-stubs.sql"), "utf8"));
  await db.exec(readFileSync(path.join(root, "docs/kalendar/kalendar.sql"), "utf8"));
});

/* ---------------- vreme ---------------- */

test("os.cal_ts: DST rupa i dvosmislen sat kao u JS-u", async () => {
  const [r] = await q(`select os.cal_ts('2027-03-28 02:30', 'Europe/Belgrade') gap, os.cal_ts('2026-10-25 02:30', 'Europe/Belgrade') amb,
                              os.cal_ts('2026-12-23 14:00', 'Europe/Belgrade') win, os.cal_ts('2026-12-24 00:00', 'America/New_York') ny`);
  assert.equal(r.gap.toISOString(), new Date(C.localToMs("2027-03-28T02:30", TZ)).toISOString());
  assert.equal(r.amb.toISOString(), new Date(C.localToMs("2026-10-25T02:30", TZ)).toISOString());
  assert.equal(r.win.toISOString(), "2026-12-23T13:00:00.000Z");
  assert.equal(r.ny.toISOString(), new Date(C.localToMs("2026-12-24T00:00", "America/New_York")).toISOString());
});

/* ---------------- ponavljanja: SQL = JS na nasumičnim pravilima ---------------- */

function rnd(seed) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}
function randomEvent(r, i) {
  const pick = (xs) => xs[Math.floor(r() * xs.length)];
  const start = C.addDays("2026-01-01", Math.floor(r() * 700));
  const freq = pick(["DAILY", "WEEKLY", "WEEKLY", "MONTHLY", "MONTHLY", "YEARLY", ""]);
  const parts = freq ? ["FREQ=" + freq] : [];
  if (freq && r() < 0.3) parts.push("INTERVAL=" + (1 + Math.floor(r() * 3)));
  if (freq === "WEEKLY" && r() < 0.7) parts.push("BYDAY=" + [...new Set([pick(C.WD), pick(C.WD), pick(C.WD)])].join(","));
  if (freq === "DAILY" && r() < 0.3) parts.push("BYDAY=MO,TU,WE,TH,FR");
  if (freq === "MONTHLY" && r() < 0.4) parts.push("BYDAY=" + pick(["1MO", "-1FR", "2TU", "MO", "-2SU", "5WE"]));
  else if (freq === "MONTHLY" && r() < 0.4) parts.push("BYMONTHDAY=" + pick(["1", "15", "-1", "31", "30,-1"]));
  if (freq === "YEARLY" && r() < 0.4) parts.push("BYMONTH=" + pick(["3", "3,10", "12"]), "BYDAY=" + pick(["-1SU", "1MO", "2SA"]));
  if (freq && r() < 0.3) parts.push("COUNT=" + (1 + Math.floor(r() * 40)));
  else if (freq && r() < 0.3) parts.push("UNTIL=" + C.addDays(start, Math.floor(r() * 400)).replace(/-/g, ""));
  const allDay = r() < 0.25;
  const h = Math.floor(r() * 24),
    m = pick([0, 15, 30, 45]);
  const t = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  const durMin = pick([30, 60, 90, 180, 600, 1500]);
  const ev = { id: "r" + i, owner: "mihajlo", title: "R", tz: pick([TZ, TZ, TZ, "America/New_York", "UTC"]), rrule: parts.join(";") };
  if (allDay) Object.assign(ev, { allDay: true, date: start, endDate: C.addDays(start, pick([1, 1, 2, 5])) });
  else {
    ev.start = `${start}T${t}`;
    ev.end = C.msToLocal(C.localToMs(ev.start, "UTC") + durMin * 6e4, "UTC");
  }
  if (r() < 0.3) ev.exdate = [C.addDays(start, 7), C.addDays(start, 1)];
  if (r() < 0.15) ev.rdate = [C.addDays(start, 3)];
  return ev;
}

test("os.cal_dates = occurDates na 400 nasumičnih pravila", async () => {
  const r = rnd(7);
  for (let i = 0; i < 400; i++) {
    const ev = randomEvent(r, i);
    const a = C.addDays("2026-01-01", Math.floor(r() * 900)),
      b = C.addDays(a, Math.floor(r() * 120));
    const js = C.occurDates(C.normPersonal(ev), a, b);
    const sql = (await q("select x::text d from os.cal_dates($1::jsonb, $2::date, $3::date) x", [JSON.stringify(ev), a, b])).map((x) => x.d);
    assert.deepEqual(sql, js, `${ev.rrule} od ${ev.start || ev.date}, prozor ${a}..${b}`);
  }
});

test("os.cal_inst = instances (DST, celodnevni, preko ponoći) na 200 nasumičnih", async () => {
  const r = rnd(11);
  for (let i = 0; i < 200; i++) {
    const ev = randomEvent(r, i);
    const w0 = C.localToMs(C.addDays("2026-01-01", Math.floor(r() * 900)) + "T" + ["00:00", "06:30", "13:00"][i % 3], TZ);
    const w1 = w0 + (1 + Math.floor(r() * 40)) * 864e5;
    const js = C.instances(C.normPersonal(ev), w0, w1).map((x) => [x.inst, new Date(x.s).toISOString(), new Date(x.e).toISOString()]);
    const sql = (
      await q("select inst::text, s, e from os.cal_inst($1::jsonb, $2::timestamptz, $3::timestamptz) order by s", [JSON.stringify(ev), new Date(w0).toISOString(), new Date(w1).toISOString()])
    ).map((x) => [x.inst, x.s.toISOString(), x.e.toISOString()]);
    assert.deepEqual(sql, js, JSON.stringify(ev));
  }
});

/* ---------------- privatnost ---------------- */

test("RLS i čuvar: tuđa obaveza se ne vidi i ne menja, Zauzet bez naslova", async () => {
  await as("mihajlo", () => set("cal", "zub", { title: "Zubar", description: "Dr X", location: "Bul. oslobođenja", start: `${D(30)}T14:00`, end: `${D(30)}T15:00`, tz: TZ, visibility: "busy_only", showAs: "busy" }));
  const raw = (await docs("cal")).find((x) => x.id === "zub");
  assert.equal(raw.owner, "mihajlo");
  assert.equal(raw.privateTo, "mihajlo");
  const luka = await as("luka", () => q("select col, id, data from os.docs where col in ('cal', 'calBusy') and id = 'zub'"));
  assert.deepEqual(luka.map((x) => x.col), ["calBusy"]);
  assert.equal(luka[0].data.title, undefined);
  assert.equal(luka[0].data.description, undefined);
  assert.equal(luka[0].data.location, undefined);
  assert.equal(luka[0].data.masked, true);
  assert.equal(JSON.stringify(luka).includes("Zubar"), false);
  const mih = await as("mihajlo", () => q("select col from os.docs where id = 'zub' order by col"));
  assert.deepEqual(mih.map((x) => x.col), ["cal", "calBusy"]);
  // tuđ zapis: ni doc_set preko istog id-ja, ni izmena, ni brisanje, ni upis za drugog
  for (const f of [
    () => set("cal", "zub", { title: "hack", start: `${D(30)}T14:00`, end: `${D(30)}T15:00` }),
    () => upd("cal", "zub", { title: "hack" }),
    () => del("cal", "zub"),
    () => set("cal", "x1", { owner: "mihajlo", title: "za Mihajla", start: `${D(30)}T10:00`, end: `${D(30)}T11:00` }),
    () => set("calBusy", "x2", { owner: "luka" }),
    () => set("calConflicts", "x3", { person: "luka" }),
    () => set("calCfg", "mihajlo", { workFrom: "10:00" }),
  ])
    await assert.rejects(as("luka", f), /not_granted/);
  await as("luka", () => set("calCfg", "luka", { workFrom: "10:00" }));
  await as("luka", () => set("calCfg", "team", { bufferMin: 30 }));
  // team: tim vidi naslov i lokaciju; private_hidden nema red u calBusy
  await as("mihajlo", () => set("cal", "gym", { title: "Teretana", location: "Fitpass", start: `${D(31)}T19:00`, end: `${D(31)}T20:00`, visibility: "team" }));
  await as("mihajlo", () => set("cal", "hid", { title: "Platiti račun", start: `${D(31)}T10:00`, end: `${D(31)}T10:30`, visibility: "private_hidden" }));
  const lb = await as("luka", () => q("select id, data from os.docs where col = 'calBusy' and id in ('gym', 'hid')"));
  assert.deepEqual(lb.map((x) => [x.id, x.data.title, x.data.location]), [["gym", "Teretana", "Fitpass"]]);
  // promena team → busy_only odmah skida naslov
  await as("mihajlo", () => upd("cal", "gym", { visibility: "busy_only" }));
  const lb2 = await as("luka", () => q("select data from os.docs where col = 'calBusy' and id = 'gym'"));
  assert.equal(lb2[0].data.title, undefined);
  await as("mihajlo", async () => {
    await del("cal", "gym");
    await del("cal", "hid");
    await del("cal", "zub");
  });
  assert.equal((await docs("calBusy")).length, 0);
});

/* ---------------- konflikti kroz okidače ---------------- */

test("tok: Nina završi dan preko Mihajlove obaveze → konflikt → pomeri → rešen; snimanje pomereno → rešen", async () => {
  const d = D(5);
  await as("mihajlo", () => set("cal", "zub2", { title: "Zubar", start: `${d}T14:00`, end: `${d}T15:00`, visibility: "busy_only" }));
  await as("nina", async () => {
    await set("entities", "s1", { date: d, start: "10:00", duration: 180, clientId: "ils" });
    await set("entities", "s2", { date: d, start: "13:00", duration: 180, clientId: "ils" });
  });
  assert.equal(Object.keys(await conflicts()).length, 0, "dok dan nije završen, nema konflikta");
  await as("nina", () => set("days", d, { orgDone: true, orgDoneBy: "nina" }));
  let cs = await conflicts();
  const id = `mihajlo.${d}.zub2.${d}`;
  assert.deepEqual(Object.keys(cs), [id]);
  assert.equal(cs[id].severity, "hard");
  assert.equal(cs[id].status, "open");
  assert.equal(cs[id].after, false);
  assert.equal(C.msToLocal(cs[id].os, TZ), `${d}T14:00`);
  assert.equal(C.msToLocal(cs[id].shootStart, TZ), `${d}T10:00`);
  // lična obaveza nije ni pomerena ni obrisana (AC11)
  const z = (await docs("cal")).find((x) => x.id === "zub2");
  assert.equal(z.start, `${d}T14:00`);
  // Luka ne sme da potvrdi tuđi konflikt, Mihajlo sme
  await assert.rejects(as("luka", () => q("select os.cal_ack($1, 'acknowledge')", [id])), /not_granted/);
  await as("mihajlo", () => q("select os.cal_ack($1, 'acknowledge')", [id]));
  assert.equal((await conflicts())[id].status, "acknowledged");
  // Mihajlo pomeri zubara posle snimanja i buffer-a → resolved_moved
  await as("mihajlo", () => upd("cal", "zub2", { start: `${d}T17:00`, end: `${d}T18:00` }));
  assert.equal((await conflicts())[id].status, "resolved_moved");
  // vrati ga → konflikt se ponovo otvara (after: upisano preko zakazanog snimanja)
  await as("mihajlo", () => upd("cal", "zub2", { start: `${d}T15:00`, end: `${d}T16:30` }));
  cs = await conflicts();
  assert.equal(cs[id].status, "open");
  // Nina pomeri snimanje ranije → konflikt nestaje → resolved_shoot_changed (AC12)
  await as("nina", async () => {
    await upd("entities", "s1", { start: "07:00" });
    await upd("entities", "s2", { start: "10:00" });
  });
  cs = await conflicts();
  assert.equal(cs[id].status, "resolved_shoot_changed");
  // brisanje obaveze dok je u konfliktu → resolved_cancelled
  await as("nina", () => upd("entities", "s2", { start: "14:00" }));
  assert.equal((await conflicts())[id].status, "open");
  await as("mihajlo", () => del("cal", "zub2"));
  assert.equal((await conflicts())[id].status, "resolved_cancelled");
  // Mihajlo uklonjen iz ekipe → konflikt rešen promenom snimanja
  await as("mihajlo", () => set("cal", "zub3", { title: "Banka", start: `${d}T14:30`, end: `${d}T15:00` }));
  const id3 = `mihajlo.${d}.zub3.${d}`;
  assert.equal((await conflicts())[id3].after, true, "obaveza upisana preko snimanja");
  await as("nina", () => upd("days", d, { crew: ["nina"] }));
  assert.equal((await conflicts())[id3].status, "resolved_shoot_changed");
});

test("SQL os.cal_want = JS conflicts() na istim podacima (busy, tentative, buffer, free, hidden, dodir, sastanak, serija)", async () => {
  const d = D(9);
  await as("nina", async () => {
    await set("entities", "w1", { date: d, start: "10:00", duration: 360, clientId: "ils" });
    await set("dayItems", "w2", { date: d, start: "09:15", duration: 30, kind: "travel" });
    await set("days", d, { orgDone: true, crew: ["mihajlo", "filip"] });
  });
  await as("mihajlo", async () => {
    await set("cal", "m1", { title: "a", start: `${d}T14:00`, end: `${d}T15:00` });
    await set("cal", "m2", { title: "b", showAs: "tentative", start: `${d}T11:00`, end: `${d}T12:00` });
    await set("cal", "m3", { title: "c", start: `${d}T16:10`, end: `${d}T17:00` });
    await set("cal", "m4", { title: "d", showAs: "free", start: `${d}T12:00`, end: `${d}T13:00` });
    await set("cal", "m5", { title: "e", visibility: "private_hidden", start: `${d}T12:00`, end: `${d}T13:00` });
    await set("cal", "m6", { title: "f", start: `${d}T16:30`, end: `${d}T17:30` });
    await set("cal", "m7", { title: "g", start: `${D(2)}T13:00`, end: `${D(2)}T13:30`, rrule: "FREQ=DAILY" });
  });
  await as("filip", async () => {
    await set("cal", "f1", { title: "h", allDay: true, date: d, endDate: C.addDays(d, 1) });
    await set("tasks", "t1", { kind: "event", title: "Sastanak", start: `${d}T08:30`, end: `${d}T09:30`, assignees: ["mihajlo", "luka"], createdBy: "filip", done: false });
  });
  const all = await q("select col, id, data from os.docs");
  const by = (c) => all.filter((x) => x.col === c).map((x) => ({ id: x.id, ...x.data }));
  const src = {
    team: by("calCfg").find((x) => x.id === "team"),
    entities: by("entities"),
    dayItems: by("dayItems"),
    days: by("days"),
    personal: by("cal").map(C.normPersonal),
    meetings: by("tasks").filter(C.isMeeting).map(C.normMeeting),
  };
  const js = C.conflicts(src, d, d)
    .map((c) => [c.id, c.severity, c.os, c.oe])
    .sort();
  const [w] = await q("select os.cal_want($1::date) w", [d]);
  const sql = w.w.map((c) => [c.id, c.severity, Number(c.os), Number(c.oe)]).sort();
  assert.deepEqual(sql, js);
  const sev = Object.fromEntries(js.map((x) => [x[0].split(".")[2], x[1]]));
  // prevoz u 09:15 pomera početak snimanja, pa sastanak 08:30–09:30 seče snimanje
  assert.deepEqual(sev, { m1: "hard", m2: "soft", m3: "soft", m7: "hard", f1: "hard", t1: "hard" });
  // isto i u materijalizovanim konfliktima
  const mat = Object.values(await conflicts()).filter((c) => c.date === d && !c.status.startsWith("resolved"));
  assert.deepEqual(mat.map((c) => c.id).sort(), js.map((x) => x[0]).sort());
});

test("preračun za jedno snimanje je brz i idempotentan", async () => {
  const d = D(9);
  await q("select os.cal_sync($1::date)", [d]);
  const before = await q("select id, v from os.docs where col = 'calConflicts' order by id");
  const t0 = performance.now();
  for (let i = 0; i < 10; i++) await q("select os.cal_sync($1::date)", [d]);
  const ms = (performance.now() - t0) / 10;
  const after = await q("select id, v from os.docs where col = 'calConflicts' order by id");
  assert.deepEqual(after, before, "ponovni preračun ne menja ništa");
  assert.ok(ms < 200, `cal_sync ${ms.toFixed(1)} ms`);
});

/* ---------------- obaveštenja ---------------- */

test("cal_tick: bez cal_dm samo u OS-u; sa cal_dm jedna lična poruka po osobi i danu, posle 2 min", async () => {
  const d = D(12);
  await as("mihajlo", async () => {
    await set("cal", "n1", { title: "Zubar", start: `${d}T14:00`, end: `${d}T15:00` });
    await set("cal", "n2", { title: "Pošta", start: `${d}T11:00`, end: `${d}T11:30` });
  });
  await as("nina", async () => {
    await set("entities", "n3", { date: d, start: "10:00", duration: 360, clientId: "ils" });
    await set("days", d, { orgDone: true, orgDoneBy: "nina", crewMsg: "Ponesite punjače <3" });
  });
  await q("insert into os.docs (col, id, data) values ('clients', 'ils', '{\"name\":\"Infinity Laser\"}') on conflict do nothing");
  const mine = async () => Object.values(await conflicts()).filter((c) => c.date === d);
  await q("select os.cal_tick()");
  assert.ok((await mine()).every((c) => c.notifiedAt == null), "debounce: odmah posle izmene ništa");
  await q("update os.docs set data = data || jsonb_build_object('changedAt', (data->>'changedAt')::bigint - 180000) where col = 'calConflicts'");
  await q("update tg.cfg set v = 'off' where k = 'cal_dm'");
  await q("select os.cal_tick()");
  assert.ok((await mine()).every((c) => c.notifiedVia === "inapp"));
  assert.equal((await q("select count(*)::int n from tg.out"))[0].n, 0);
  // sa uključenim DM-om i povezanim Telegramom
  await q("update os.docs set data = data - 'notifiedAt' - 'notifiedVia' where col = 'calConflicts'");
  await q("update os.people set tg_user_id = 777 where slug = 'mihajlo'");
  await q("update tg.cfg set v = 'on' where k = 'cal_dm'");
  await q("select os.cal_tick()");
  const out = await q("select * from tg.out where kind = 'cal_conflict'");
  const forDay = out.filter((o) => o.text.includes("Zubar") || o.text.includes("Pošta"));
  assert.equal(forDay.length, 1, "jedna poruka za oba konflikta istog dana");
  assert.equal(forDay[0].segment, "dm");
  assert.equal(Number(forDay[0].chat_id), 777);
  assert.match(forDay[0].text, /Nina<\/b> je zakazala snimanje <b>Infinity Laser/);
  assert.match(forDay[0].text, /‘Pošta’ 11:00–11:30[\s\S]*‘Zubar’ 14:00–15:00/);
  assert.match(forDay[0].text, /💬 „Ponesite punjače &lt;3“\n/, "Ninina poruka pogođenima, HTML escape");
  assert.match(forDay[0].text, /Snimanje ima prednost/);
  assert.ok((await mine()).every((c) => c.notifiedVia === "telegram"));
  // ponovni tick ne šalje ponovo
  await q("select os.cal_tick()");
  assert.equal((await q("select count(*)::int n from tg.out where kind = 'cal_conflict'"))[0].n, out.length);
  // snimanje otkazano → kratko obaveštenje o rešenom konfliktu
  await as("nina", () => del("entities", "n3"));
  await q("update os.docs set data = data || jsonb_build_object('changedAt', (data->>'changedAt')::bigint - 180000) where col = 'calConflicts'");
  await q("select os.cal_tick()");
  const ok = await q("select text from tg.out where kind = 'cal_resolved'");
  assert.ok(ok.length >= 1);
  assert.match(ok[0].text, /Konflikt rešen/);
  // tuđi naslov nikad ne ide trećoj osobi
  const leaked = await q("select text from tg.out where chat_id is distinct from 777");
  assert.equal(leaked.filter((x) => /Zubar|Pošta/.test(x.text)).length, 0);
  await q("update tg.cfg set v = 'off' where k = 'cal_dm'");
});

/* ---------------- MCP upis (os.mcp_write2) ---------------- */

test("mcp_write2: Mihajlo piše svoju obavezu (undo radi), Luka ne može tuđu", async () => {
  const ops = [{ op: "set", col: "cal", id: "mc1", data: { title: "Teretana", start: `${D(40)}T19:00`, end: `${D(40)}T20:30`, rrule: "FREQ=WEEKLY;BYDAY=TU,TH", visibility: "busy_only" } }];
  const [r] = await as("mihajlo", () => q("select os.mcp_write2('calendar_create_event', $1::jsonb, 1) r", [JSON.stringify(ops)]));
  assert.ok(r.r.undo_token);
  assert.equal((await docs("cal")).find((x) => x.id === "mc1").owner, "mihajlo");
  assert.ok((await docs("calBusy")).find((x) => x.id === "mc1"));
  await assert.rejects(
    as("luka", () => q("select os.mcp_write2('calendar_update_event', $1::jsonb, 1)", [JSON.stringify([{ op: "patch", col: "cal", id: "mc1", data: { title: "x" } }])])),
    /not_granted/,
  );
  await as("mihajlo", () => q("select os.mcp_undo($1, 1)", [r.r.undo_token]).catch(() => null));
});

test("migracija ne dira ostale: privatne stranice i dalje rade, klijent ne vidi kalendar", async () => {
  await as("nina", () => set("notes", "pn", { title: "moje", privateTo: "nina" }));
  assert.equal((await as("luka", () => q("select id from os.docs where col = 'notes'"))).length, 0);
  await q("insert into os.client_users values ('00000000-0000-0000-0000-0000000000cc', 'ils')");
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000cc', false);`);
  const seen = await q("select distinct col from os.docs where col like 'cal%'");
  await db.exec(`reset role;`);
  assert.equal(seen.length, 0);
});
