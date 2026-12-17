// Kalendar u MCP-u (src/lib/os-mcp2/calendar.ts) nad lažnom bazom u memoriji (fake-db.mjs).
// Pokretanje: npx -y tsx --test tests/kalendar/mcp.spec.mjs (tsx razume @/ putanje iz tsconfig-a).
import { test } from "node:test";
import assert from "node:assert/strict";
import { callTool, instructions, TOOLS, WRITE_TOOLS } from "../../src/lib/os-mcp2/tools";
import { Ctx } from "../../src/lib/os-mcp2/ctx";
import { createDb, fakeSb, TEAM } from "./fake-db.mjs";

const db = createDb();
const { C } = db;
const D = db.D;
const ctx = (slug) => new Ctx({ uid: "u-" + slug, slug, name: TEAM.find((t) => t.slug === slug).name, role: null, oauthClient: "claude", sb: fakeSb(db, slug) });
async function call(slug, name, a = {}) {
  try {
    return JSON.parse((await callTool(name, a, ctx(slug))).text);
  } catch (e) {
    return { error: e.message };
  }
}
const dump = async (col) => db.all(col);
const rpcAs = async (slug, name, params) => db.call(slug, name, params);
const LOG = [];
const show = (label, a, out) => LOG.push(`### ${label}\n${JSON.stringify(a)}\n→ ${JSON.stringify(out)}\n`);

test("alati: 11 calendar_* pored 9 postojećih, upisi u WRITE_TOOLS, uputstvo", async () => {
  const names = TOOLS.map((t) => t.name);
  for (const n of ["calendar_list_events", "calendar_get_event", "calendar_create_event", "calendar_update_event", "calendar_delete_event", "calendar_freebusy", "calendar_suggest_time", "calendar_respond_to_event", "calendar_list_conflicts", "calendar_acknowledge_conflict", "calendar_day_overview"])
    assert.ok(names.includes(n), n);
  assert.equal(names.length, 20);
  for (const n of ["os_create", "os_update", "os_delete", "os_undo", "calendar_create_event", "calendar_update_event", "calendar_delete_event", "calendar_respond_to_event", "calendar_acknowledge_conflict"])
    assert.ok(WRITE_TOOLS.has(n), n);
  assert.ok(!WRITE_TOOLS.has("calendar_freebusy"));
  const ins = await instructions(null);
  assert.match(ins, /CALENDAR/);
  assert.match(ins, /shoot always has priority/);
  const size = JSON.stringify(TOOLS).length;
  const cal = JSON.stringify(TOOLS.filter((t) => t.name.startsWith("calendar_"))).length;
  LOG.push(`definicije: ukupno ${size} znakova, kalendar ${cal}, uputstvo ${ins.length}\n`);
});

test("upis bez dozvole u podešavanjima: forbidden (AC19)", async () => {
  const r = await call("mihajlo", "calendar_create_event", { title: "Test", start: `${D(3)}T10:00`, end: `${D(3)}T11:00` });
  assert.match(r.error, /^forbidden: Mihajlo has not allowed AI writes/);
  show("calendar_create_event bez dozvole (Mihajlo)", { title: "Test" }, r);
  for (const slug of ["mihajlo", "luka", "nina"])
    await rpcAs(slug, "doc_set", { p_col: "calCfg", p_id: slug, p_data: { mcpWrite: true, order: 0 } });
});

test("list_events: moje obaveze sa naslovom i konfliktom (Mihajlo)", async () => {
  const a = { from: D(6), to: D(6) };
  const r = await call("mihajlo", "calendar_list_events", a);
  show("calendar_list_events (Mihajlo, dan snimanja)", a, r);
  assert.equal(r.timezone, "Europe/Belgrade");
  const zub = r.events.find((e) => e.title === "Zubar");
  assert.ok(zub, "Zubar");
  assert.equal(zub.visibility, "busy_only");
  assert.equal(zub.conflicts[0].severity, "hard");
  assert.equal(zub.conflicts[0].client, "Infinity Laser");
  assert.match(zub.start, /T14:00:00\+01:00$/);
  const sh = r.events.find((e) => e.kind === "shoot");
  assert.equal(sh.id, `shoot_${D(6)}`);
  assert.equal(sh.title, "Snimanje: Infinity Laser");
  assert.deepEqual(sh.crew, ["mihajlo", "nina"]);
});

test("list_events: Luka vidi Mihajlovu busy_only obavezu samo kao Zauzet, private_hidden ne vidi, query ne otkriva (AC15)", async () => {
  const a = { who: ["mihajlo"], from: D(0), to: D(8) };
  const r = await call("luka", "calendar_list_events", a);
  show("calendar_list_events (Luka gleda Mihajla)", a, r);
  const txt = JSON.stringify(r);
  assert.ok(!txt.includes("Zubar"));
  assert.ok(!txt.includes("Platiti"));
  const z = r.events.find((e) => e.busy && e.start?.includes(`${D(6)}T14:00`));
  assert.deepEqual(Object.keys(z).sort(), ["busy", "end", "id", "kind", "owner", "start", "title"]);
  assert.equal(z.title, "Zauzet");
  assert.ok(r.events.some((e) => e.title === "Teretana"), "team obaveza ima naslov");
  const q = await call("luka", "calendar_list_events", { who: "mihajlo", from: D(0), to: D(8), query: "zubar" });
  assert.equal(q.events.length, 0);
  const g = await call("luka", "calendar_get_event", { eventId: "p1" });
  assert.equal(g.title, "Zauzet");
  assert.equal(g.description, undefined);
  const hidden = await call("luka", "calendar_get_event", { eventId: "p3" });
  assert.match(hidden.error, /^not_found/);
});

let created = "";
let createUndo = "";
test("create: dryRun ne upisuje i vraća iste konflikte kao pravi upis (AC18); obaveza preko snimanja se upisuje", async () => {
  const before = (await dump("cal")).length;
  const a = { title: "Kozmetičar", start: `${D(6)}T15:00`, end: `${D(6)}T15:30`, dryRun: true };
  const dry = await call("mihajlo", "calendar_create_event", a);
  show("calendar_create_event dryRun (preko snimanja)", a, dry);
  assert.equal(dry.dryRun, true);
  assert.equal((await dump("cal")).length, before);
  assert.equal(dry.conflicts.length, 1);
  assert.equal(dry.warning, "Preklapa se sa snimanjem. Snimanje ima prednost.");
  const real = await call("mihajlo", "calendar_create_event", { ...a, dryRun: undefined });
  show("calendar_create_event (preko snimanja)", { ...a, dryRun: undefined }, real);
  assert.ok(real.undo_token);
  assert.deepEqual(real.conflicts.map((c) => [c.severity, c.overlap]), dry.conflicts.map((c) => [c.severity, c.overlap]));
  assert.equal(real.event.visibility, "busy_only");
  created = real.event.id;
  createUndo = real.undo_token;
  const doc = (await dump("cal")).find((d) => d.id.startsWith(created));
  assert.equal(doc.owner, "mihajlo");
  assert.equal(doc.privateTo, "mihajlo");
  assert.equal(doc.via, "mcp");
  const cf = (await dump("calConflicts")).find((c) => c.eventId === doc.id);
  assert.equal(cf.id, real.conflicts[0].id, "isti id konflikta kao u bazi");
  assert.equal(cf.status, "acknowledged");
  assert.equal(cf.ackVia, "mcp");
  assert.equal(cf.after, true);
  const busy = (await dump("calBusy")).find((d) => d.id === doc.id);
  assert.equal(busy.title, undefined, "calBusy bez naslova");
});

test("update: pomeranje rešava konflikt (resolvedConflicts), version štiti od tuđe izmene", async () => {
  const g = await call("mihajlo", "calendar_get_event", { eventId: created });
  show("calendar_get_event (moja obaveza)", { eventId: created }, g);
  assert.ok(g.version);
  const stale = await call("mihajlo", "calendar_update_event", { eventId: created, version: g.version - 1, patch: { start: `${D(6)}T17:00` } });
  assert.match(stale.error, /^conflict_version/);
  const a = { eventId: created, version: g.version, patch: { start: `${D(6)}T17:00`, end: `${D(6)}T18:00` } };
  const r = await call("mihajlo", "calendar_update_event", a);
  show("calendar_update_event (pomeri posle snimanja)", a, r);
  assert.equal(r.resolvedConflicts.length, 1);
  assert.deepEqual(r.conflicts, []);
  const cf = (await dump("calConflicts")).find((c) => c.id === r.resolvedConflicts[0]);
  assert.equal(cf.status, "resolved_moved");
  // samo početak: trajanje ostaje (1 h)
  const r2 = await call("mihajlo", "calendar_update_event", { eventId: created, patch: { start: `${D(6)}T18:00` } });
  assert.deepEqual(r2.conflicts, []);
  assert.ok(r2.undo_token);
  const doc = (await dump("cal")).find((d) => d.id.startsWith(created));
  assert.equal(doc.start, `${D(6)}T18:00`);
  assert.equal(doc.end, `${D(6)}T19:00`);
  // undo poslednje izmene vraća 17:00–18:00
  const u = await callTool("os_undo", { token: r2.undo_token }, ctx("mihajlo"));
  show("os_undo (izmena iz kalendara)", { token: r2.undo_token }, JSON.parse(u.text));
  const doc2 = (await dump("cal")).find((d) => d.id.startsWith(created));
  assert.equal(doc2.start, `${D(6)}T17:00`);
});

test("undo pravljenja odbija ako je neko posle menjao isti zapis (AC16)", async () => {
  const u = await call("mihajlo", "os_undo", { token: createUndo });
  assert.match(u.error, /changed after that/);
});

test("Luka ne može da menja ni briše tuđu obavezu, ni snimanje (AC15)", async () => {
  const a = await call("luka", "calendar_update_event", { eventId: "p1", patch: { title: "x" } });
  assert.match(a.error, /^forbidden: only the owner/);
  const b = await call("luka", "calendar_delete_event", { eventId: "p2" });
  assert.match(b.error, /^forbidden/);
  const c = await call("nina", "calendar_update_event", { eventId: `shoot_${D(6)}`, patch: { start: `${D(6)}T11:00` } });
  assert.match(c.error, /Snimanje se menja u rasporedu/);
  show("calendar_update_event nad snimanjem (Nina)", { eventId: `shoot_${D(6)}` }, c);
});

test("serija: jedan termin, ovaj i sledeći, brisanje dryRun", async () => {
  // sledeći utorak ili četvrtak posle danas
  let inst = "";
  for (let k = 1; k < 9 && !inst; k++) if ([2, 4].includes(C.dow(C.dn(D(k))))) inst = D(k);
  const a = { eventId: "p2", instanceStart: inst, patch: { start: `${inst}T20:00`, end: `${inst}T21:00` } };
  const r = await call("mihajlo", "calendar_update_event", a);
  show("calendar_update_event (samo jedan termin serije)", a, r);
  assert.ok(r.created?.length === 1, JSON.stringify(r));
  const cal = await dump("cal");
  const exc = cal.find((d) => d.recurringEventId === "p2");
  assert.equal(exc.originalDate, inst);
  assert.equal(exc.start, `${inst}T20:00`);
  assert.ok(cal.find((d) => d.id === "p2").exdate.includes(inst));
  const l = await call("mihajlo", "calendar_list_events", { from: inst, to: inst, kinds: ["personal"] });
  assert.equal(l.events.filter((e) => e.title === "Teretana").length, 1, "jedan termin, ne dva");
  // ovaj i sledeći od nedelju dana kasnije: stara serija dobija UNTIL
  const later = C.addDays(inst, 7);
  const b = { eventId: "p2", instanceStart: later, scope: "this_and_following", patch: { title: "Teretana (novo)" }, dryRun: true };
  const rb = await call("mihajlo", "calendar_update_event", b);
  show("calendar_update_event dryRun (ovaj i sledeći)", b, rb);
  assert.equal(rb.dryRun, true);
  const rb2 = await call("mihajlo", "calendar_update_event", { ...b, dryRun: undefined });
  assert.ok(rb2.undo_token);
  const p2 = (await dump("cal")).find((d) => d.id === "p2");
  assert.match(p2.rrule, new RegExp("UNTIL=" + C.addDays(later, -1).replace(/-/g, "")));
  const nu = (await dump("cal")).find((d) => d.title === "Teretana (novo)");
  assert.equal(nu.start.slice(0, 10), later);
  // brisanje cele nove serije, dryRun ne briše
  const c = { eventId: nu.id, scope: "all", dryRun: true };
  const rc = await call("mihajlo", "calendar_delete_event", c);
  show("calendar_delete_event dryRun (cela serija)", c, rc);
  assert.ok((await dump("cal")).some((d) => d.id === nu.id));
  const rc2 = await call("mihajlo", "calendar_delete_event", { eventId: nu.id, scope: "all" });
  assert.ok(rc2.undo_token);
  assert.ok(!(await dump("cal")).some((d) => d.id === nu.id));
  const u = await call("mihajlo", "os_undo", { token: rc2.undo_token });
  assert.equal(u.ok, 1);
  assert.ok((await dump("cal")).some((d) => d.id === nu.id), "undo vraća seriju");
});

test("freebusy: snimanje sa nazivom klijenta, tuđe bez detalja, allFree", async () => {
  const a = { who: ["mihajlo", "nina"], from: D(6), to: D(6) };
  const r = await call("luka", "calendar_freebusy", a);
  show("calendar_freebusy (Luka pita za Mihajla i Ninu)", a, r);
  assert.equal(r.people.mihajlo.summary, "has_shoot");
  assert.ok(r.people.mihajlo.busy.some((b) => b.type === "shoot" && b.label === "Snimanje: Infinity Laser"));
  assert.ok(!JSON.stringify(r).includes("Zubar"));
  assert.ok(r.allFree.length >= 1);
  assert.match(r.allFree[0].start, /T16:30:00/);
});

test("suggest_time: snimanje 6 h za Mihajla i Filipa, bez hard konflikata", async () => {
  const a = { who: ["mihajlo", "filip"], durationMinutes: 360, purpose: "shoot", from: D(1), to: D(12), maxResults: 3 };
  const r = await call("nina", "calendar_suggest_time", a);
  show("calendar_suggest_time (snimanje 6 h)", a, r);
  assert.equal(r.suggestions.length, 3);
  for (const s of r.suggestions) assert.ok(!(s.conflicts || []).some((c) => c.severity === "hard"));
  assert.equal(r.suggestions[0].note, "Svi slobodni.");
});

test("sastanak sa pozvanima: dryRun pokazuje konflikt pozvanog, pa poziv i odgovor", async () => {
  const a = { title: "Dogovor oko kampanje", start: `${D(6)}T12:00`, end: `${D(6)}T13:00`, attendees: ["Mihajlo", "Luka"], dryRun: true };
  const r = await call("nina", "calendar_create_event", a);
  show("calendar_create_event dryRun (sastanak preko snimanja)", a, r);
  assert.deepEqual(r.invites, ["mihajlo", "luka"]);
  assert.ok(r.conflicts.some((c) => c.who === "mihajlo"));
  assert.ok(r.notify.includes("mihajlo"));
  const m = await call("nina", "calendar_create_event", { ...a, start: `${D(3)}T12:00`, end: `${D(3)}T13:00`, dryRun: undefined });
  assert.ok(m.undo_token);
  const id = m.event.id;
  const a2 = { eventId: id, response: "declined", comment: "Kod zubara sam" };
  const rr = await call("luka", "calendar_respond_to_event", a2);
  show("calendar_respond_to_event (Luka odbija)", a2, rr);
  assert.ok(rr.undo_token);
  const g = await call("nina", "calendar_get_event", { eventId: id });
  show("calendar_get_event (sastanak)", { eventId: id }, g);
  const lu = g.attendees.find((x) => x.who === "luka");
  assert.equal(lu.response, "declined");
  assert.equal(lu.comment, "Kod zubara sam");
  const no = await call("filip", "calendar_respond_to_event", { eventId: id, response: "accepted" });
  assert.match(no.error, /^forbidden/);
  const ch = await call("mihajlo", "calendar_update_event", { eventId: id, patch: { title: "x" } });
  assert.match(ch.error, /^forbidden: only the organizer/);
});

test("konflikti: tim (Nina), potvrda samo za svoj", async () => {
  const a = { who: "team", from: D(0), to: D(30) };
  const r = await call("nina", "calendar_list_conflicts", a);
  show("calendar_list_conflicts (Nina, ceo tim)", a, r);
  const z = r.conflicts.find((c) => c.who === "mihajlo" && c.event.id === "p1");
  assert.equal(z.event.title, "Zauzet");
  const own = await call("mihajlo", "calendar_list_conflicts", {});
  assert.equal(own.conflicts.find((c) => c.event.id === "p1").event.title, "Zubar");
  const nope = await call("nina", "calendar_acknowledge_conflict", { conflictId: z.id });
  assert.match(nope.error, /^forbidden/);
  const ok = await call("mihajlo", "calendar_acknowledge_conflict", { conflictId: z.id, action: "dismiss" });
  show("calendar_acknowledge_conflict (Mihajlo, dismiss)", { conflictId: z.id, action: "dismiss" }, ok);
  assert.equal(ok.status, "dismissed");
});

test("day_overview: ekipa za 3 dana", async () => {
  const a = { date: D(6), days: 3 };
  const r = await call("nina", "calendar_day_overview", a);
  show("calendar_day_overview (Nina, 3 dana)", a, r);
  const d6 = r.days[0];
  assert.equal(d6.people.mihajlo.status, "has_shoot");
  assert.equal(d6.shoot.client, "Infinity Laser");
  assert.ok(d6.people.mihajlo.busy.some((b) => b.includes("Zauzet")));
  assert.ok(!JSON.stringify(r).includes("Zubar"));
  assert.ok(r.days[2].shoot.draft, "dan u pripremi");
});

test("get_event: snimanje", async () => {
  const r = await call("nina", "calendar_get_event", { eventId: `shoot_${D(6)}` });
  show("calendar_get_event (snimanje)", { eventId: `shoot_${D(6)}` }, r);
  assert.equal(r.kind, "shoot");
  assert.ok(r.conflicts.length >= 1);
  assert.ok(!JSON.stringify(r).includes("Zubar"));
});

test("postojeći alati rade (AC20): os_schema, os_find", async () => {
  const s = await callTool("os_schema", {}, ctx("nina"));
  assert.ok(s.text.length > 100);
  const f = await callTool("os_find", { entity: "task", where: { assignees: "mihajlo" } }, ctx("nina"));
  assert.ok(!JSON.parse(f.text).error, f.text);
});

test("primeri poziva (MCP_EXAMPLES=putanja upisuje primere u fajl)", async () => {
  if (!process.env.MCP_EXAMPLES) return;
  const fs = await import("node:fs");
  fs.writeFileSync(process.env.MCP_EXAMPLES, LOG.join("\n"));
});
