// Utorak sastanci u MCP-u (src/lib/os-mcp2) nad lažnom bazom u memoriji (tests/kalendar/fake-db.mjs).
// Datumi idu od današnjeg dana: T = prvi utorak od danas, P = sastanak nedelju dana ranije (završen).
// Pokretanje: npx -y tsx --test tests/sastanci/mcp.spec.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { callTool } from "../../src/lib/os-mcp2/tools";
import { Ctx } from "../../src/lib/os-mcp2/ctx";
import M from "../../public/os-app/meetcore.js";
import { createDb, fakeSb, TEAM } from "../kalendar/fake-db.mjs";

const TODAY = M.today();
const T = M.upcomingTuesday(TODAY);
const P = M.addDays(T, -7);
const N = M.addDays(T, 7);
const ATT = "Nina, Branka, Tara, Mihajlo, Luka, Filip";

const db = createDb({
  cols: ["items", "tasks", "meetings", "meetingNotes"],
  seed(S) {
    S("items", "K1", {
      clientId: "ils",
      type: "quarter",
      title: "Kvartal 1 2027",
      year: 2027,
      month: 1,
      order: 101,
    });
    S("meetings", "m0", {
      clientId: "ils",
      date: P,
      time: "18:00",
      title: M.title(P),
      attendees: ATT,
      status: "closed",
      closedAt: 1,
      order: M.order(P),
      createdAt: 1,
    });
    S("meetings", "m1", {
      clientId: "ils",
      date: T,
      time: "18:00",
      title: M.title(T),
      attendees: ATT,
      status: "open",
      closedAt: null,
      order: M.order(T),
      createdAt: 2,
    });
    ["Praznici K1", "Otvoreno sa 21.11.", "Taskovi bez roka"].forEach((t, i) =>
      S("meetingNotes", "n" + (i + 1), {
        meetingId: "m1",
        clientId: "ils",
        author: "karter",
        text: t,
        conclusion: "",
        status: "open",
        carriedFrom: null,
        order: 10 + i,
        createdAt: 1797600000000 + i,
        createdBy: "filip",
      }),
    );
  },
});
const ctx = (slug) =>
  new Ctx({
    uid: "u-" + slug,
    slug,
    name: TEAM.find((t) => t.slug === slug).name,
    role: null,
    oauthClient: "claude",
    sb: fakeSb(db, slug),
  });
async function call(name, a = {}, slug = "filip") {
  try {
    return JSON.parse((await callTool(name, a, ctx(slug))).text);
  } catch (e) {
    return { error: e.message };
  }
}
const rowsOf = (r) =>
  r.rows.map((row) => Object.fromEntries(r.cols.map((c, i) => [c, row[i]])));
const meetings = () => db.all("meetings");
const notes = () => db.all("meetingNotes");
/* os_create vraća skraćen id (8 znakova) */
const note = (id) => notes().find((n) => n.id === id || n.id.startsWith(id));

test("os_schema: meeting i meeting_note; task ima meeting i meeting_note", async () => {
  const m = await call("os_schema", { entity: "meeting" });
  const s = JSON.stringify(m);
  for (const k of [
    "date",
    "time",
    "attendees",
    "status",
    "notes",
    "open_notes",
  ])
    assert.ok(s.includes(`"${k}"`) || s.includes(k), k);
  const n = JSON.stringify(await call("os_schema", { entity: "meeting_note" }));
  for (const k of ["meeting", "author", "text", "conclusion", "carried_from"])
    assert.ok(n.includes(k), k);
  assert.ok(n.includes("karter"));
  const t = JSON.stringify(await call("os_schema", { entity: "task" }));
  assert.ok(t.includes("meeting_note"));
});

test("os_find meeting where {client: ILS, status: open} i os_get include notes", async () => {
  const r = await call("os_find", {
    entity: "meeting",
    where: { client: "ILS", status: "open" },
    fields: ["title", "date", "notes", "open_notes"],
  });
  const rows = rowsOf(r);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, M.title(T));
  assert.equal(rows[0].notes, 3);
  assert.equal(rows[0].open_notes, 3);
  const g = await call("os_get", {
    entity: "meeting",
    ids: ["m1"],
    include: ["notes", "tasks"],
  });
  const rec = (g.records || g.rows || [g])[0] || g;
  const ns = rec.notes || (g.include && g.include.notes) || [];
  assert.equal(ns.length, 3, JSON.stringify(g).slice(0, 400));
  assert.equal(ns[0].author, "Karter");
  assert.equal(ns[0].status, "open");
});

test("os_create meeting_note: author karter, bez sastanka ide na sledeći; zatvoren sastanak odbija", async () => {
  const a = await call("os_create", {
    entity: "meeting_note",
    items: [{ client: "ILS", author: "karter", text: "Predlog za 8. mart" }],
  });
  assert.ok(a.ok, JSON.stringify(a));
  const n = note(a.ids[0]);
  assert.equal(n.meetingId, "m1");
  assert.equal(n.author, "karter");
  assert.equal(n.clientId, "ils");
  assert.equal(n.status, "open");
  const b = await call("os_create", {
    entity: "meeting_note",
    items: [{ meeting: M.fmt(T).slice(0, 6), text: "Po datumu" }],
  });
  assert.ok(b.ok, JSON.stringify(b));
  assert.equal(note(b.ids[0]).meetingId, "m1");
  assert.equal(note(b.ids[0]).author, "filip"); // podrazumevano: ko zove
  const c = await call("os_create", {
    entity: "meeting_note",
    items: [{ meeting: P, text: "Kasno" }],
  });
  assert.match(c.error || "", /closed/);
  await call("os_undo", { token: a.undo });
  await call("os_undo", { token: b.undo });
  assert.equal(notes().length, 3);
});

test("os_update meeting_note {conclusion}: concluded, prazan zaključak vraća open", async () => {
  const a = await call("os_update", {
    entity: "meeting_note",
    changes: [{ id: "n1", set: { conclusion: "Pokrivamo 14.2. i 8.3." } }],
  });
  assert.ok(a.ok, JSON.stringify(a));
  assert.equal(note("n1").status, "concluded");
  await call("os_update", {
    entity: "meeting_note",
    changes: [{ id: "n1", set: { conclusion: "" } }],
  });
  assert.equal(note("n1").status, "open");
});

test("task iz zaključka: meeting_note postavlja sastanak i klijenta, To-do sastanka ga vidi", async () => {
  const a = await call("os_create", {
    entity: "task",
    items: [
      {
        title: "Plan snimanja za 8. mart",
        meeting_note: "n2",
        assignees: ["Nina"],
        due: "2027-02-20",
        project: "K1",
      },
    ],
  });
  assert.ok(a.ok, JSON.stringify(a));
  const t = db.all("tasks").find((x) => x.id.startsWith(a.ids[0]));
  assert.equal(t.meetingId, "m1");
  assert.equal(t.meetingNoteId, "n2");
  assert.equal(t.clientId, "ils");
  assert.equal(t.projectId, "K1");
  const g = await call("os_get", {
    entity: "meeting",
    ids: ["m1"],
    include: ["tasks"],
  });
  assert.ok(JSON.stringify(g).includes("Plan snimanja za 8. mart"));
  await call("os_undo", { token: a.undo });
});

test("os_update meeting {status: closed}: carry-over, novi sastanak, undo vraća sve", async () => {
  await call("os_update", {
    entity: "meeting_note",
    changes: [{ id: "n3", set: { conclusion: "Nina daje datume do petka" } }],
  });
  const before = JSON.stringify({ m: meetings(), n: notes() });
  const a = await call("os_update", {
    entity: "meeting",
    changes: [{ id: "m1", set: { status: "closed" } }],
  });
  assert.ok(a.ok, JSON.stringify(a));
  const m1 = meetings().find((m) => m.id === "m1");
  assert.equal(m1.status, "closed");
  assert.ok(m1.closedAt);
  const next = meetings().find((m) => m.date === N);
  assert.ok(next, "sledeći utorak napravljen");
  assert.equal(next.title, M.title(N));
  assert.equal(next.time, "18:00");
  assert.equal(next.attendees, ATT);
  assert.equal(next.status, "open");
  assert.equal(note("n1").status, "carried");
  assert.equal(note("n2").status, "carried");
  assert.equal(note("n3").status, "concluded");
  const copies = notes().filter((n) => n.meetingId === next.id);
  assert.deepEqual(copies.map((n) => n.carriedFrom).sort(), ["n1", "n2"]);
  assert.ok(copies.every((n) => n.author === "karter" && n.status === "open"));
  // note na zatvorenom sastanku: odbija; "next" ide na novi
  const c = await call("os_create", {
    entity: "meeting_note",
    items: [{ client: "ILS", meeting: "next", text: "Za sledeći" }],
  });
  assert.equal(note(c.ids[0]).meetingId, next.id);
  await call("os_undo", { token: c.undo });
  const u = await call("os_undo", { token: a.undo });
  assert.ok(u.ok !== false, JSON.stringify(u));
  assert.equal(JSON.stringify({ m: meetings(), n: notes() }), before);
});

test("zatvaranje kad sledeći sastanak već postoji: nema novog, kopije idu na postojeći", async () => {
  const a = await call("os_create", {
    entity: "meeting",
    items: [{ client: "ILS", date: N }],
  });
  assert.ok(a.ok, JSON.stringify(a));
  const nid = a.ids[0];
  const nm = meetings().find((m) => m.id.startsWith(nid));
  assert.equal(nm.title, M.title(N));
  assert.equal(nm.attendees, ATT); // sa prethodnog sastanka
  const b = await call("os_update", {
    entity: "meeting",
    changes: [{ id: "m1", set: { status: "closed" } }],
  });
  assert.ok(b.ok, JSON.stringify(b));
  assert.equal(meetings().filter((m) => m.date === N).length, 1);
  assert.equal(notes().filter((n) => n.meetingId === nm.id).length, 2);
  await call("os_undo", { token: b.undo });
  await call("os_undo", { token: a.undo });
  assert.equal(meetings().length, 2);
});

test("os_create meeting: duplikat datuma odbija, podrazumevani datum je sledeći utorak", async () => {
  const d = await call("os_create", {
    entity: "meeting",
    items: [{ client: "ILS", date: T }],
  });
  assert.match(d.error || "", /already exists/);
  const n = await call("os_create", {
    entity: "meeting",
    items: [{ client: "neto" }],
  });
  assert.ok(n.ok, JSON.stringify(n));
  const m = meetings().find((x) => x.id.startsWith(n.ids[0]));
  assert.equal(m.date, T);
  assert.equal(m.title, M.title(T));
  assert.equal(m.time, "18:00");
  const f = await call("os_find", {
    entity: "meeting_note",
    where: { client: "ILS", meeting: "next" },
    fields: ["text", "author"],
  });
  assert.equal(rowsOf(f).length, 3);
  await call("os_undo", { token: n.undo });
});

test("meetcore: naslov, sledeći utorak, datum iz teksta", () => {
  assert.equal(M.title("2026-12-22"), "Utorak 22.12.2026.");
  assert.equal(M.title("2026-12-23"), "Sreda 23.12.2026.");
  assert.equal(M.nextTuesday("2026-12-22"), "2026-12-29");
  assert.equal(M.nextTuesday("2026-12-22", "2027-01-01"), "2027-01-05");
  assert.equal(M.upcomingTuesday("2026-12-22"), "2026-12-22");
  assert.equal(M.upcomingTuesday("2026-12-18"), "2026-12-22");
  assert.equal(M.parseDate("22.12.2026."), "2026-12-22");
  assert.equal(M.parseDate("22.12.", "2026-12-18"), "2026-12-22");
  assert.equal(M.parseDate("5.1.", "2026-12-18"), "2027-01-05");
});
