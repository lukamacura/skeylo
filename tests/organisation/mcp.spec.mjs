// Daily/Weekly Organisation u MCP-u (org_task) nad lažnom bazom u memoriji (tests/kalendar/fake-db.mjs,
// sa os.org_guard i privatnim orgTasks kao u docs/organisation/organisation.sql).
// Modul je uključen za Filipa i Mihajla (calCfg/{slug}.features.organisation), za Luku nije.
// Pokretanje: npx -y tsx --test tests/organisation/mcp.spec.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { callTool } from "../../src/lib/os-mcp2/tools";
import { Ctx } from "../../src/lib/os-mcp2/ctx";
import { createDb, fakeSb, TEAM } from "../kalendar/fake-db.mjs";

const TODAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Belgrade",
}).format(new Date());
const addDays = (d, n) =>
  new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const MON = addDays(
  TODAY,
  -((new Date(TODAY + "T12:00:00Z").getUTCDay() + 6) % 7),
);

const db = createDb({
  cols: ["tasks", "orgTasks"],
  seed(S) {
    S("calCfg", "filip", { order: 0, features: { organisation: true } });
    S("calCfg", "mihajlo", { order: 0, features: { organisation: true } });
    const T = (id, owner, scope, date, title, status = "open", extra = {}) =>
      S("orgTasks", id, {
        owner,
        privateTo: owner,
        scope,
        date,
        title,
        note: "",
        status,
        order: 1000,
        doneAt: status === "done" ? 1 : null,
        missedAt: status === "missed" ? 1 : null,
        movedFrom: null,
        createdAt: 1,
        updatedAt: 1,
        ...extra,
      });
    T("o1", "filip", "day", TODAY, "Skripte za ILS", "done", { order: 1000 });
    T("o2", "filip", "day", TODAY, "Teretana", "open", { order: 2000 });
    T("o3", "filip", "day", addDays(TODAY, -1), "Pozvati Bojana", "done");
    T("o4", "filip", "week", MON, "Zatvoriti Neto onboarding", "open");
    T("m1", "mihajlo", "day", TODAY, "Montaža ILS", "open");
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
  (r.rows || []).map((row) =>
    Object.fromEntries(r.cols.map((c, i) => [c, row[i]])),
  );
const org = () => db.all("orgTasks");
const byId = (id) => org().find((t) => t.id === id || t.id.startsWith(id));

test("os_schema: org_task sa poljima iz specifikacije", async () => {
  const s = JSON.stringify(await call("os_schema", { entity: "org_task" }));
  for (const k of [
    "scope",
    "date",
    "title",
    "status",
    "note",
    "position",
    "moved_from",
    "done_at",
    "missed_at",
  ])
    assert.ok(s.includes(k), k);
});

test("os_find where {person: me, date: today}: samo moji današnji", async () => {
  const r = await call("os_find", {
    entity: "org_task",
    where: { person: "me", date: "today" },
    fields: ["title", "status"],
  });
  const rows = rowsOf(r);
  assert.deepEqual(
    rows.map((x) => x.title),
    ["Skripte za ILS", "Teretana"],
  );
  const m = rowsOf(
    await call(
      "os_find",
      { entity: "org_task", where: { date: "today" }, fields: ["title"] },
      "mihajlo",
    ),
  );
  assert.deepEqual(
    m.map((x) => x.title),
    ["Montaža ILS"],
  );
});

test("isključen modul (Luka): prazno i bez upisa", async () => {
  const r = await call("os_find", { entity: "org_task" }, "luka");
  assert.equal(rowsOf(r).length, 0);
  const c = await call(
    "os_create",
    { entity: "org_task", items: [{ date: "today", title: "x" }] },
    "luka",
  );
  assert.match(c.error || "", /not enabled/);
  const o = await call("os_overview", {}, "luka");
  assert.equal(o.my_day, undefined);
});

test("tuđ task se ne vidi ni po id-ju ni kroz upis", async () => {
  const g = await call("os_get", { entity: "org_task", ids: ["m1"] });
  assert.ok(
    g.error || !JSON.stringify(g).includes("Montaža"),
    JSON.stringify(g),
  );
  const u = await call("os_update", {
    entity: "org_task",
    changes: [{ id: "m1", set: { status: "done" } }],
  });
  assert.ok(u.error, JSON.stringify(u));
  assert.equal(byId("m1").status, "open");
});

test("os_create 10 zapisa odjednom: nedeljni plan, pozicije na kraj liste, week = ponedeljak", async () => {
  const items = [];
  for (let i = 0; i < 7; i++)
    items.push({ date: addDays(MON, 7 + i), title: "Dan " + (i + 1) });
  items.push({ date: addDays(MON, 7), title: "Drugi task ponedeljka" });
  items.push({ scope: "week", date: addDays(MON, 10), title: "Cilj A" });
  items.push({ scope: "week", date: "next_week", title: "Cilj B" });
  const r = await call("os_create", { entity: "org_task", items }, "filip");
  // "next_week" nije jedan datum: upis traži dan
  assert.match(r.error || "", /one date/);
  items[9].date = addDays(MON, 7);
  const ok = await call("os_create", { entity: "org_task", items });
  assert.ok(ok.ok, JSON.stringify(ok));
  assert.equal(ok.ids.length, 10);
  const mine = org().filter((t) => t.date >= addDays(MON, 7));
  assert.equal(mine.length, 10);
  assert.ok(mine.every((t) => t.owner === "filip" && t.privateTo === "filip"));
  assert.ok(mine.every((t) => t.status === "open"));
  const mon = mine
    .filter((t) => t.scope === "day" && t.date === addDays(MON, 7))
    .sort((a, b) => a.order - b.order);
  assert.deepEqual(
    mon.map((t) => t.title),
    ["Dan 1", "Drugi task ponedeljka"],
  );
  const goals = mine.filter((t) => t.scope === "week");
  assert.ok(
    goals.every((t) => t.date === addDays(MON, 7)),
    "week -> ponedeljak",
  );
  const f = rowsOf(
    await call("os_find", {
      entity: "org_task",
      where: { scope: "week", date: "next_week" },
      fields: ["title"],
    }),
  );
  assert.deepEqual(f.map((x) => x.title).sort(), ["Cilj A", "Cilj B"]);
  await call("os_undo", { token: ok.undo });
  assert.equal(org().filter((t) => t.date >= addDays(MON, 7)).length, 0);
});

test("os_update status missed + razlog, os_undo vraća", async () => {
  const u = await call("os_update", {
    entity: "org_task",
    changes: [{ id: "o2", set: { status: "missed", note: "bolestan" } }],
  });
  assert.ok(u.ok, JSON.stringify(u));
  assert.equal(byId("o2").status, "missed");
  assert.equal(byId("o2").note, "bolestan");
  assert.ok(byId("o2").missedAt > 0);
  assert.equal(byId("o2").doneAt, null);
  await call("os_undo", { token: u.undo });
  assert.equal(byId("o2").status, "open");
  assert.equal(byId("o2").note, "");
});

test("os_update date: prebacivanje upisuje moved_from i vraća open", async () => {
  await call("os_update", {
    entity: "org_task",
    changes: [{ id: "o2", set: { status: "missed" } }],
  });
  const u = await call("os_update", {
    entity: "org_task",
    changes: [{ id: "o2", set: { date: "tomorrow" } }],
  });
  assert.ok(u.ok, JSON.stringify(u));
  const t = byId("o2");
  assert.equal(t.date, addDays(TODAY, 1));
  assert.equal(t.movedFrom, TODAY);
  assert.equal(t.status, "open");
  await call("os_update", {
    entity: "org_task",
    changes: [{ id: "o2", set: { date: "today" } }],
  });
});

test("group_by status za ovu nedelju i red u os_overview", async () => {
  const g = await call("os_find", {
    entity: "org_task",
    where: { person: "me", scope: "day", date: "this_week" },
    group_by: ["status"],
  });
  const s = JSON.stringify(g);
  assert.ok(s.includes("done") && s.includes("open"), s);
  const o = await call("os_overview", {});
  assert.match(
    o.my_day,
    /^Moj dan: 1\/2 urađeno, 0 propušten, 1 otvoren; streak \d+$/,
  );
});

test("os_delete i os_undo", async () => {
  const d = await call("os_delete", { entity: "org_task", ids: ["o4"] });
  assert.ok(d.ok, JSON.stringify(d));
  assert.equal(byId("o4"), undefined);
  await call("os_undo", { token: d.undo });
  assert.equal(byId("o4").title, "Zatvoriti Neto onboarding");
});
