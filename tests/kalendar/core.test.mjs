// Kalendar: testovi domenskog sloja (public/os-app/calcore.js). Pokretanje: npm run test:kalendar
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const C = require("../../public/os-app/calcore.js");

const TZ = "Europe/Belgrade";
const L = (local) => C.localToMs(local, TZ);
const ev = (o) => C.normPersonal({ id: o.id || "e1", owner: "mihajlo", title: "X", tz: TZ, ...o });
const occ = (o, a, b) => C.occurDates(ev(o), a, b);

/* ---------------- vreme i zone ---------------- */

test("zimsko/letnje: offset i ISO", () => {
  assert.equal(C.iso(L("2026-12-23T14:00"), TZ), "2026-12-23T14:00:00+01:00");
  assert.equal(C.iso(L("2027-07-01T14:00"), TZ), "2027-07-01T14:00:00+02:00");
});

test("DST: nepostojeći sat (28. 3. 2027. 02:30) ide na prvi važeći, 03:00", () => {
  const ms = L("2027-03-28T02:30");
  assert.equal(C.msToLocal(ms, TZ), "2027-03-28T03:00");
  assert.equal(new Date(ms).toISOString(), "2027-03-28T01:00:00.000Z");
});

test("DST: dvosmislen sat (25. 10. 2026. 02:30) uzima prvu pojavu (+02:00)", () => {
  const ms = L("2026-10-25T02:30");
  assert.equal(new Date(ms).toISOString(), "2026-10-25T00:30:00.000Z");
  assert.equal(C.iso(ms, TZ), "2026-10-25T02:30:00+02:00");
});

test("parseWhen: lokalno, sa offsetom, sa Z, datum", () => {
  assert.equal(C.parseWhen("2026-12-23T14:00", TZ).ms, Date.parse("2026-12-23T13:00:00Z"));
  assert.equal(C.parseWhen("2026-12-23T14:00+02:00", TZ).ms, Date.parse("2026-12-23T12:00:00Z"));
  assert.equal(C.parseWhen("2026-12-23T14:00Z", TZ).ms, Date.parse("2026-12-23T14:00:00Z"));
  assert.equal(C.parseWhen("2026-12-23", TZ).date, "2026-12-23");
  assert.equal(C.parseWhen("23.12.2026", TZ), null);
  assert.equal(C.parseWhen("2026-12-23T25:00", TZ), null);
});

/* ---------------- ponavljanja ---------------- */

test("nedeljno uto/čet sa UNTIL", () => {
  const d = occ({ start: "2027-01-05T19:00", end: "2027-01-05T20:30", rrule: "FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20270120" }, "2027-01-01", "2027-02-28");
  assert.deepEqual(d, ["2027-01-05", "2027-01-07", "2027-01-12", "2027-01-14", "2027-01-19"]);
});

test("COUNT se broji od početka serije, i kad prozor počinje kasnije", () => {
  const e = { start: "2026-12-01T09:00", end: "2026-12-01T10:00", rrule: "FREQ=DAILY;COUNT=5" };
  assert.deepEqual(occ(e, "2026-12-04", "2026-12-31"), ["2026-12-04", "2026-12-05"]);
  // exdate ne vraća izgubljenu instancu (RFC: COUNT pa EXDATE)
  assert.deepEqual(occ({ ...e, exdate: ["2026-12-02"] }, "2026-12-01", "2026-12-31"), ["2026-12-01", "2026-12-03", "2026-12-04", "2026-12-05"]);
});

test("svake 2 nedelje, ponedeljkom", () => {
  const d = occ({ start: "2026-12-07T10:00", end: "2026-12-07T11:00", rrule: "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO" }, "2026-12-01", "2027-01-31");
  assert.deepEqual(d, ["2026-12-07", "2026-12-21", "2027-01-04", "2027-01-18"]);
});

test("mesečno 31. preskače mesece bez 31. dana", () => {
  const d = occ({ start: "2027-01-31T10:00", end: "2027-01-31T11:00", rrule: "FREQ=MONTHLY" }, "2027-01-01", "2027-07-31");
  assert.deepEqual(d, ["2027-01-31", "2027-03-31", "2027-05-31", "2027-07-31"]);
});

test("mesečno: poslednji petak i prvi ponedeljak", () => {
  assert.deepEqual(occ({ start: "2026-12-25T10:00", end: "2026-12-25T11:00", rrule: "FREQ=MONTHLY;BYDAY=-1FR" }, "2026-12-01", "2027-03-31"), ["2026-12-25", "2027-01-29", "2027-02-26", "2027-03-26"]);
  assert.deepEqual(occ({ start: "2027-01-04T10:00", end: "2027-01-04T11:00", rrule: "FREQ=MONTHLY;BYDAY=1MO" }, "2027-01-01", "2027-03-31"), ["2027-01-04", "2027-02-01", "2027-03-01"]);
});

test("mesečno BYMONTHDAY=-1 (poslednji dan)", () => {
  assert.deepEqual(occ({ start: "2027-01-31T10:00", end: "2027-01-31T11:00", rrule: "FREQ=MONTHLY;BYMONTHDAY=-1" }, "2027-01-01", "2027-04-30"), ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
});

test("godišnje 29. februar samo u prestupnim godinama", () => {
  assert.deepEqual(occ({ allDay: true, date: "2028-02-29", endDate: "2028-03-01", rrule: "FREQ=YEARLY" }, "2028-01-01", "2033-12-31"), ["2028-02-29", "2032-02-29"]);
});

test("radni dani (WEEKLY BYDAY=MO..FR) i DAILY sa BYDAY filterom", () => {
  const a = occ({ start: "2026-12-17T08:00", end: "2026-12-17T09:00", rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR" }, "2026-12-17", "2026-12-23");
  const b = occ({ start: "2026-12-17T08:00", end: "2026-12-17T09:00", rrule: "FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR" }, "2026-12-17", "2026-12-23");
  assert.deepEqual(a, ["2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23"]);
  assert.deepEqual(a, b);
});

test("nepodržan RRULE daje invalid_input", () => {
  assert.throws(() => C.parseRule("FREQ=HOURLY"), (e) => e.code === "invalid_input");
  assert.throws(() => C.parseRule("FREQ=WEEKLY;BYSETPOS=1"), (e) => e.code === "invalid_input");
  assert.throws(() => C.parseRule("FREQ=WEEKLY;COUNT=3;UNTIL=20270101"), (e) => e.code === "invalid_input");
  assert.equal(C.ruleFrom({ freq: "weekly", byDay: ["MO", "WE"], until: "2027-03-31" }), "FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270331");
});

test("AC5: teretana u 19:00 ostaje 19:00 posle prelaska na letnje vreme", () => {
  const e = ev({ start: "2027-03-23T19:00", end: "2027-03-23T20:30", rrule: "FREQ=WEEKLY;BYDAY=TU,TH" });
  const xs = C.instances(e, L("2027-03-20T00:00"), L("2027-04-03T00:00"));
  assert.deepEqual(xs.map((x) => C.msToLocal(x.s, TZ)), ["2027-03-23T19:00", "2027-03-25T19:00", "2027-03-30T19:00", "2027-04-01T19:00"]);
  assert.deepEqual(xs.map((x) => C.msToHm(x.e, TZ)), ["20:30", "20:30", "20:30", "20:30"]);
  assert.equal(xs[0].e - xs[0].s, 90 * 6e4);
  assert.equal(C.iso(xs[2].s, TZ), "2027-03-30T19:00:00+02:00");
});

test("AC2: celodnevna 24.12. je 24.12. i u drugoj zoni (bez konverzije datuma)", () => {
  const e = ev({ allDay: true, date: "2026-12-24", endDate: "2026-12-25", tz: "America/New_York" });
  const xs = C.instances(e, L("2026-12-20T00:00"), L("2026-12-30T00:00"));
  assert.equal(xs.length, 1);
  assert.equal(xs[0].inst, "2026-12-24");
  assert.equal(xs[0].date, "2026-12-24");
});

test("višednevni odmor 26.12.–2.1. (endDate ekskluzivan 3.1.)", () => {
  const e = ev({ allDay: true, date: "2026-12-26", endDate: "2027-01-03" });
  const xs = C.instances(e, L("2027-01-02T10:00"), L("2027-01-02T11:00"));
  assert.equal(xs.length, 1);
  assert.equal(C.instances(e, L("2027-01-03T00:00"), L("2027-01-03T10:00")).length, 0);
});

test("izuzetak: jedan termin pomeren, jedan obrisan (AC3)", () => {
  const master = { id: "m", owner: "filip", title: "Trening", start: "2027-01-05T19:00", end: "2027-01-05T20:00", rrule: "FREQ=WEEKLY;BYDAY=TU", tz: TZ };
  let id = 0;
  const nid = () => "n" + ++id;
  const moved = C.seriesOps(master, "2027-01-12", { start: "2027-01-13T18:00", end: "2027-01-13T19:00" }, "this", [], nid);
  assert.equal(moved.set.length, 1);
  assert.deepEqual(moved.patch[0].data.exdate, ["2027-01-12"]);
  const exc = { id: moved.set[0].id, ...moved.set[0].data };
  assert.equal(exc.recurringEventId, "m");
  assert.equal(exc.originalDate, "2027-01-12");
  const m2 = { ...master, exdate: moved.patch[0].data.exdate };
  const del = C.seriesOps(m2, "2027-01-19", null, "this", [exc], nid);
  const m3 = { ...m2, exdate: del.patch[0].data.exdate };
  const src = { personal: [C.normPersonal(m3), C.normPersonal(exc)], meetings: [] };
  const xs = C.personEvents("filip", L("2027-01-01T00:00"), L("2027-01-31T00:00"), src);
  assert.deepEqual(xs.map((x) => C.msToLocal(x.s, TZ)), ["2027-01-05T19:00", "2027-01-13T18:00", "2027-01-26T19:00"]);
});

test("ovaj i sledeći deli seriju (stara dobija UNTIL, nova počinje od instance, COUNT se deli)", () => {
  const master = { id: "m", owner: "filip", title: "T", start: "2027-01-05T19:00", end: "2027-01-05T20:00", rrule: "FREQ=WEEKLY;BYDAY=TU;COUNT=6", tz: TZ };
  const ops = C.seriesOps(master, "2027-01-19", { start: "2027-01-19T18:00", end: "2027-01-19T19:00" }, "this_and_following", [], () => "nw");
  assert.equal(ops.patch[0].data.rrule, "FREQ=WEEKLY;BYDAY=TU;UNTIL=20270118");
  assert.equal(ops.set[0].data.rrule, "FREQ=WEEKLY;BYDAY=TU;COUNT=4");
  const all = [C.normPersonal({ ...master, ...ops.patch[0].data }), C.normPersonal({ id: "nw", ...ops.set[0].data })];
  const xs = C.personEvents("filip", L("2027-01-01T00:00"), L("2027-03-31T00:00"), { personal: all, meetings: [] });
  assert.deepEqual(xs.map((x) => C.msToLocal(x.s, TZ)), ["2027-01-05T19:00", "2027-01-12T19:00", "2027-01-19T18:00", "2027-01-26T18:00", "2027-02-02T18:00", "2027-02-09T18:00"]);
});

/* ---------------- privatnost ---------------- */

test("AC4/AC8: busy_only drugima je 'Zauzet', private_hidden se ne vidi i ne zauzima", () => {
  const b = ev({ title: "Zubar", visibility: "busy_only", start: "2026-12-23T14:00", end: "2026-12-23T15:00" });
  const t = ev({ id: "e2", title: "Teretana", visibility: "team", location: "Fitpass", start: "2026-12-23T19:00", end: "2026-12-23T20:00" });
  const h = ev({ id: "e3", title: "Platiti račun", visibility: "private_hidden", start: "2026-12-23T10:00", end: "2026-12-23T11:00" });
  assert.equal(C.visibleTo(b, "luka").title, "Zauzet");
  assert.equal(C.visibleTo(b, "luka").location, null);
  assert.equal(C.visibleTo(b, "mihajlo").title, "Zubar");
  assert.equal(C.visibleTo(b, "nina").title, "Zauzet"); // privatnost važi i za Ninu
  assert.equal(C.visibleTo(t, "nina").title, "Teretana");
  assert.equal(C.visibleTo(h, "luka"), null);
  const p = C.projection({ owner: "mihajlo", title: "Zubar", description: "Dr X", visibility: "busy_only", start: "2026-12-23T14:00", end: "2026-12-23T15:00" });
  assert.equal(p.title, undefined);
  assert.equal(p.description, undefined);
  assert.equal(p.masked, true);
  assert.equal(C.projection({ owner: "x", visibility: "private_hidden" }), null);
  const src = { personal: [b, t, h], meetings: [] };
  const busy = C.busyOf("mihajlo", L("2026-12-23T00:00"), L("2026-12-24T00:00"), src);
  assert.deepEqual(busy.map((x) => x.eventId), ["e1", "e2"]);
});

/* ---------------- snimanja i konflikti ---------------- */

const shootSrc = (extra = {}) => ({
  team: { defaultCrew: ["mihajlo", "nina"], bufferMin: 30 },
  clients: [{ id: "ils", name: "Infinity Laser" }],
  entities: [
    { id: "a", date: "2026-12-23", start: "10:00", duration: 180, clientId: "ils" },
    { id: "b", date: "2026-12-23", start: "13:00", duration: 180, clientId: "ils" },
  ],
  dayItems: [],
  days: [{ id: "2026-12-23", orgDone: true }],
  personal: [],
  meetings: [],
  ...extra,
});

test("snimanje: interval od prve do poslednje stavke, ekipa podrazumevana", () => {
  const s = C.shootOf("2026-12-23", shootSrc());
  assert.equal(C.msToLocal(s.s, TZ), "2026-12-23T10:00");
  assert.equal(C.msToLocal(s.e, TZ), "2026-12-23T16:00");
  assert.deepEqual(s.crew, ["mihajlo", "nina"]);
  const s2 = C.shootOf("2026-12-23", shootSrc({ dayItems: [{ id: "t", date: "2026-12-23", start: "09:00", duration: 45, kind: "travel" }], days: [{ id: "2026-12-23", crew: ["filip"] }] }));
  assert.equal(C.msToLocal(s2.s, TZ), "2026-12-23T09:00");
  assert.deepEqual(s2.crew, ["filip"]);
  assert.equal(s2.done, false);
});

test("snimanje preko ponoći (18:00–02:00)", () => {
  const s = C.shootOf("2026-12-23", shootSrc({ entities: [{ id: "a", date: "2026-12-23", start: "18:00", duration: 480, clientId: "ils" }] }));
  assert.equal(C.msToLocal(s.e, TZ), "2026-12-24T02:00");
  const late = ev({ start: "2026-12-24T01:00", end: "2026-12-24T03:00" });
  const cs = C.conflicts(shootSrc({ entities: [{ id: "a", date: "2026-12-23", start: "18:00", duration: 480, clientId: "ils" }], personal: [late] }), "2026-12-23", "2026-12-23");
  assert.equal(cs.length, 1);
  assert.equal(cs[0].severity, "hard");
});

test("konflikti: busy = hard, tentative = soft, samo buffer = soft, free i private_hidden nisu", () => {
  const src = shootSrc({
    personal: [
      ev({ id: "zubar", start: "2026-12-23T14:00", end: "2026-12-23T15:00" }),
      ev({ id: "moz", showAs: "tentative", start: "2026-12-23T11:00", end: "2026-12-23T12:00" }),
      ev({ id: "buf", start: "2026-12-23T16:10", end: "2026-12-23T17:00" }),
      ev({ id: "free", showAs: "free", start: "2026-12-23T12:00", end: "2026-12-23T13:00" }),
      ev({ id: "hid", visibility: "private_hidden", start: "2026-12-23T12:00", end: "2026-12-23T13:00" }),
      ev({ id: "dodir", start: "2026-12-23T16:30", end: "2026-12-23T17:30" }),
      ev({ id: "filip", owner: "filip", start: "2026-12-23T12:00", end: "2026-12-23T13:00" }),
    ],
  });
  const cs = C.conflicts(src, "2026-12-23", "2026-12-23");
  const by = Object.fromEntries(cs.map((c) => [c.eventId, c.severity]));
  assert.deepEqual(by, { zubar: "hard", moz: "soft", buf: "soft" });
  const z = cs.find((c) => c.eventId === "zubar");
  assert.equal(C.msToLocal(z.os, TZ), "2026-12-23T14:00");
  assert.equal(C.msToLocal(z.oe, TZ), "2026-12-23T15:00");
});

test("AC13: dodir granica (14:00/14:00) nije konflikt", () => {
  const src = shootSrc({ team: { defaultCrew: ["mihajlo"], bufferMin: 0 }, personal: [ev({ id: "x", start: "2026-12-23T16:00", end: "2026-12-23T17:00" }), ev({ id: "y", start: "2026-12-23T09:00", end: "2026-12-23T10:00" })] });
  assert.equal(C.conflicts(src, "2026-12-23", "2026-12-23").length, 0);
});

test("celodnevna busy obaveza na dan snimanja = hard; serija se broji po instanci", () => {
  const src = shootSrc({
    personal: [ev({ id: "odmor", allDay: true, date: "2026-12-22", endDate: "2026-12-24" }), ev({ id: "ser", start: "2026-12-16T15:00", end: "2026-12-16T15:30", rrule: "FREQ=WEEKLY;BYDAY=WE" })],
  });
  const cs = C.conflicts(src, "2026-12-01", "2026-12-31");
  assert.deepEqual(cs.map((c) => [c.eventId, c.inst, c.severity]).sort(), [["odmor", "2026-12-22", "hard"], ["ser", "2026-12-23", "hard"]]);
});

test("nedovršen dan (orgDone false) ne pravi konflikte, osim u pregledu za Ninu", () => {
  const src = shootSrc({ days: [], personal: [ev({ id: "zubar", start: "2026-12-23T14:00", end: "2026-12-23T15:00" })] });
  assert.equal(C.conflicts(src, "2026-12-23", "2026-12-23").length, 0);
  assert.equal(C.conflictsOfDay("2026-12-23", src).length, 1);
});

test("sastanak zauzima pozvane, odbijen poziv ne", () => {
  const m = C.normMeeting({ id: "t1", kind: "event", title: "Planiranje", start: "2026-12-23T11:00", end: "2026-12-23T12:00", assignees: ["mihajlo", "nina"], createdBy: "filip", rsvp: { nina: { r: "declined" } } });
  const src = shootSrc({ meetings: [m] });
  const cs = C.conflicts(src, "2026-12-23", "2026-12-23");
  assert.deepEqual(cs.map((c) => c.person), ["mihajlo"]);
  assert.equal(cs[0].eventKind, "meeting");
});

/* ---------------- status dana i predlozi ---------------- */

test("status dana: free / partially / mostly / has_shoot", () => {
  const src = shootSrc({
    personal: [ev({ id: "p", owner: "filip", start: "2026-12-22T14:00", end: "2026-12-22T15:30" }), ev({ id: "q", owner: "luka", allDay: true, date: "2026-12-22", endDate: "2026-12-23" })],
  });
  assert.equal(C.dayStatus("nina", "2026-12-22", src).status, "free");
  assert.equal(C.dayStatus("filip", "2026-12-22", src).status, "partially_busy");
  assert.equal(C.dayStatus("luka", "2026-12-22", src).status, "mostly_busy");
  assert.equal(C.dayStatus("mihajlo", "2026-12-23", src).status, "has_shoot");
});

test("predlog za 6h snimanja: preskače dan sa snimanjem, nedelju, i rangira bez konflikta prvo", () => {
  const src = shootSrc({
    personal: [ev({ id: "z", start: "2026-12-24T12:00", end: "2026-12-24T13:00" })],
  });
  const r = C.suggest({ who: ["mihajlo", "nina"], durationMinutes: 360, from: "2026-12-23", to: "2026-12-28", purpose: "shoot", now: 0 }, src);
  assert.ok(r.length >= 3 && r.length <= 5);
  const days = r.map((x) => x.date);
  assert.ok(!days.includes("2026-12-23"), "dan sa snimanjem nije predložen bez konflikta");
  assert.ok(!days.includes("2026-12-27"), "nedelja nije dan snimanja");
  assert.ok(r.every((x) => x.hard === 0));
  const d24 = r.find((x) => x.date === "2026-12-24");
  if (d24) assert.ok(C.msToHm(d24.start, TZ) >= "13:30" || C.msToHm(d24.end, TZ) <= "11:30");
  assert.equal(r[0].note.length > 0, true);
});

test("predlog u Cockpitu (order early): najranije u danu, pa najbliže datumu", () => {
  const src = shootSrc({
    entities: [],
    days: [],
    personal: [ev({ id: "n", owner: "nina", start: "2026-12-28T08:00", end: "2026-12-28T10:00" })],
  });
  const q = { who: ["mihajlo", "nina"], durationMinutes: 360, from: "2026-12-28", to: "2026-12-30", purpose: "shoot", now: 0 };
  const early = C.suggest(Object.assign({ order: "early" }, q), src);
  // 28. je Nina zauzeta do 10 (+30 min buffer), pa su 29. i 30. u 08:00 ranije u danu
  assert.deepEqual(early.map((x) => [x.date, C.msToHm(x.start, TZ)]), [
    ["2026-12-29", "08:00"],
    ["2026-12-30", "08:00"],
    ["2026-12-28", "10:30"],
  ]);
  // MCP rang: bliže from, pa bliže sredini dana
  const mcp = C.suggest(q, src);
  assert.equal(mcp[0].date, "2026-12-28");
});

test("predlog: soft konflikt se rangira niže, opciona osoba diže rang", () => {
  const src = shootSrc({
    entities: [],
    days: [],
    personal: [ev({ id: "t", owner: "mihajlo", showAs: "tentative", start: "2026-12-28T09:00", end: "2026-12-28T18:00" }), ev({ id: "f", owner: "filip", start: "2026-12-29T09:00", end: "2026-12-29T18:00" })],
  });
  const r = C.suggest({ who: ["mihajlo"], optional: ["filip"], durationMinutes: 60, from: "2026-12-28", to: "2026-12-29", purpose: "meeting", now: 0, maxResults: 3 }, src);
  assert.equal(r[0].date, "2026-12-29"); // 28. ima soft konflikt
  assert.equal(r[0].soft, 0);
  assert.match(r.find((x) => x.date === "2026-12-28").note, /Možda/);
});

test("validacija: prazan naslov, kraj pre početka, loš datum", () => {
  assert.throws(() => C.validate({ title: " ", start: "2026-12-23T10:00", end: "2026-12-23T11:00" }), /Naslov/);
  assert.throws(() => C.validate({ title: "a", start: "2026-12-23T10:00", end: "2026-12-23T10:00" }), /Kraj mora/);
  assert.throws(() => C.validate({ title: "a", allDay: true, date: "24.12." }), /date/);
  const ok = C.validate({ title: "a", allDay: true, date: "2026-12-24" });
  assert.equal(ok.endDate, "2026-12-25");
});

test("opis ponavljanja na srpskom", () => {
  assert.equal(C.describeRule("FREQ=WEEKLY;BYDAY=TU,TH", "2027-01-05"), "Utorkom i četvrtkom");
  assert.equal(C.describeRule("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", "2027-01-05"), "Svakog radnog dana");
  assert.equal(C.describeRule("FREQ=MONTHLY", "2027-01-31"), "Mesečno, 31. (neki meseci se preskaču)");
  assert.equal(C.describeRule("", "2027-01-31"), "Ne ponavlja se");
});
