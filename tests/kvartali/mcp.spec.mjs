// Kvartali u MCP-u (src/lib/os-mcp2) nad lažnom bazom u memoriji (tests/kalendar/fake-db.mjs).
// Stanje posle migracije: ILS ima K1–K4 2027 tipa quarter, meseci 2026 bez kvartala.
// Pokretanje: npx -y tsx --test tests/kvartali/mcp.spec.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { callTool } from "../../src/lib/os-mcp2/tools";
import { Ctx } from "../../src/lib/os-mcp2/ctx";
import { createDb, fakeSb, TEAM } from "../kalendar/fake-db.mjs";

const K1 = "WAxxS9z4GRzSbxru1isJ",
  K2 = "EpEuOMRT3EKxyScA5ILt",
  K3 = "6gLu2K0Ot3tHHHG7RbMC",
  K4 = "X40g9nwQqxZihJozQGVA";
const DEC = "tGOhn2kDN497vnEyhyN2";

const db = createDb({
  cols: ["items", "scripts", "tasks", "goals", "ledger", "notes", "comments"],
  seed(S) {
    S("items", "ils-p", {
      clientId: "ils",
      type: "platform",
      title: "Client Platform",
      order: 0,
    });
    for (let i = 1; i <= 4; i++)
      S("items", "ils-" + i, {
        clientId: "ils",
        type: "cycle",
        title: "Ciklus " + i,
        order: i,
      });
    S("items", "ils-2026-10", {
      clientId: "ils",
      type: "month",
      title: "Oktobar",
      year: 2026,
      month: 10,
      order: 5,
    });
    S("items", "nov26", {
      clientId: "ils",
      type: "month",
      title: "Novembar",
      year: 2026,
      month: 11,
      order: 1791915724615,
    });
    S("items", DEC, {
      clientId: "ils",
      type: "month",
      title: "Decembar",
      year: 2026,
      month: 12,
      order: 1791915729496,
    });
    [K1, K2, K3, K4].forEach((id, i) =>
      S("items", id, {
        clientId: "ils",
        type: "quarter",
        title: `Kvartal ${i + 1} 2027`,
        year: 2027,
        month: 1 + i * 3,
        order: 101 + i,
        createdBy: "filip",
      }),
    );
    S("items", "neto-dec", {
      clientId: "neto",
      type: "month",
      title: "Decembar",
      year: 2026,
      month: 12,
      order: 1,
    });
    S("notes", "yNzJn9XkjcOORnJB3fz7", {
      title: "Plan K1 2027",
      spaceId: K1,
      md: "# Plan\n",
      order: 1,
    });
    S("scripts", "s-dec", {
      clientId: "ils",
      monthId: DEC,
      title: "Decembarska",
      status: "edit",
      order: 1,
    });
    S("ledger", "l-dec", {
      clientId: "ils",
      monthId: DEC,
      kind: "in",
      amount: 1000,
      cur: "RSD",
      date: "2026-12-05",
      year: 2026,
      month: 12,
    });
    S("ledger", "l-feb", {
      clientId: "ils",
      monthId: null,
      kind: "pay",
      amount: 300,
      cur: "RSD",
      date: "2027-02-10",
      year: 2027,
      month: 2,
      who: "filip",
    });
    S("ledger", "l-apr", {
      clientId: "ils",
      monthId: null,
      kind: "pay",
      amount: 50,
      cur: "RSD",
      date: "2027-04-10",
      year: 2027,
      month: 4,
      who: "filip",
    });
    S("goals", "g-team", {
      title: "3 high ticket klijenta",
      target: 3,
      current: 2,
      order: 1,
    });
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
const item = (id) => db.all("items").find((x) => x.id === id);
const items = () => db.all("items");
const rowsOf = (r) =>
  r.rows.map((row) => Object.fromEntries(r.cols.map((c, i) => [c, row[i]])));

test("os_schema period: tip quarter i polje parent; goal ima client i period; quarter na skripti, kreativi, izveštaju, finansijama, tasku", async () => {
  const p = await call("os_schema", { entity: "period" });
  assert.match(p.fields.type, /quarter/);
  assert.match(p.fields.parent, /ref w/);
  const g = await call("os_schema", { entity: "goal" });
  assert.ok(g.fields.client && g.fields.period, JSON.stringify(g.fields));
  for (const e of ["script", "creative", "report", "finance", "task"]) {
    const s = await call("os_schema", { entity: e });
    assert.ok(s.fields.quarter, e);
  }
});

test("os_find period: kvartali ILS-a, current ostaje na mesecu", async () => {
  const r = await call("os_find", {
    entity: "period",
    where: { client: "ILS", type: "quarter" },
  });
  assert.equal(r.n, 4);
  const c = await call("os_find", {
    entity: "period",
    where: { client: "ILS", current: true },
  });
  assert.deepEqual(
    rowsOf(c).map((x) => x.title),
    ["Decembar 2026"],
  );
});

test("os_create Januar–Mart 2027: svaki dobija parent K1, 2026 se ne dira", async () => {
  const before = JSON.stringify(items().filter((x) => x.year === 2026));
  const r = await call("os_create", {
    entity: "period",
    items: [
      { client: "ILS", month: "2027-01" },
      { client: "ILS", month: "2027-02" },
      { client: "ILS", month: "2027-03" },
    ],
  });
  assert.ok(!r.error, r.error);
  const ms = items().filter((x) => x.type === "month" && x.year === 2027);
  assert.equal(ms.length, 3);
  for (const m of ms) assert.equal(m.parentId, K1, m.title);
  assert.deepEqual(ms.map((m) => m.title).sort(), [
    "Februar",
    "Januar",
    "Mart",
  ]);
  assert.equal(JSON.stringify(items().filter((x) => x.year === 2026)), before);
  assert.ok(!items().some((x) => x.type === "quarter" && x.parentId));
});

test("os_find period where {parent: 'Kvartal 1 2027'}: po imenu, sa i bez klijenta", async () => {
  for (const where of [
    { parent: "Kvartal 1 2027" },
    { client: "ILS", parent: "Kvartal 1 2027" },
    { client: "ILS", parent: "K1 2027" },
  ]) {
    const r = await call("os_find", { entity: "period", where });
    assert.ok(!r.error, r.error);
    assert.deepEqual(
      rowsOf(r)
        .map((x) => x.title)
        .sort(),
      ["Februar 2027", "Januar 2027", "Mart 2027"],
      JSON.stringify(where),
    );
  }
});

test("os_create period type quarter: naslov iz godine i meseca, duplikat odbijen, mesec posle njega dobija parent", async () => {
  const r = await call("os_create", {
    entity: "period",
    items: [{ client: "ILS", type: "quarter", year: 2028, month: 2 }],
  });
  assert.ok(!r.error, r.error);
  const q = items().find((x) => x.type === "quarter" && x.year === 2028);
  assert.equal(q.title, "Kvartal 1 2028");
  assert.equal(q.month, 1);
  const dup = await call("os_create", {
    entity: "period",
    items: [{ client: "ILS", type: "quarter", title: "Kvartal 1 2028" }],
  });
  assert.match(dup.error, /already exists/);
  const m = await call("os_create", {
    entity: "period",
    items: [{ client: "ILS", month: "2028-03" }],
  });
  assert.ok(!m.error, m.error);
  assert.equal(
    items().find((x) => x.type === "month" && x.year === 2028 && x.month === 3)
      .parentId,
    q.id,
  );
});

test("novi kvartal preuzima postojeće mesece bez kvartala; undo vraća sve", async () => {
  const m = await call("os_create", {
    entity: "period",
    items: [{ client: "ILS", month: "2028-05" }],
  });
  assert.ok(!m.error, m.error);
  const may = () =>
    items().find((x) => x.type === "month" && x.year === 2028 && x.month === 5);
  assert.ok(!may().parentId);
  const q = await call("os_create", {
    entity: "period",
    items: [{ client: "ILS", type: "quarter", title: "K2 2028" }],
  });
  assert.ok(!q.error, q.error);
  const k2 = items().find(
    (x) => x.type === "quarter" && x.year === 2028 && x.month === 4,
  );
  assert.equal(k2.title, "K2 2028");
  assert.equal(may().parentId, k2.id);
  const u = await call("os_undo", { token: q.undo });
  assert.ok(!u.error, u.error);
  assert.ok(!items().some((x) => x.id === k2.id));
  assert.ok(!may().parentId);
});

test("kvartal u istom pozivu sa mesecima: meseci ga vide", async () => {
  const r = await call("os_create", {
    entity: "period",
    items: [
      { client: "ILS", month: "2029-07" },
      { client: "ILS", type: "quarter", year: 2029, month: 7 },
      { client: "ILS", month: "2029-08" },
    ],
  });
  assert.ok(!r.error, r.error);
  const q = items().find((x) => x.type === "quarter" && x.year === 2029);
  assert.equal(q.title, "Kvartal 3 2029");
  for (const mo of [7, 8])
    assert.equal(
      items().find(
        (x) => x.type === "month" && x.year === 2029 && x.month === mo,
      ).parentId,
      q.id,
    );
});

test("parent: pogrešan kvartal i kvartal kao roditelj kvartala se odbijaju; promena meseca menja kvartal", async () => {
  const e1 = await call("os_update", {
    entity: "period",
    changes: [{ id: "Februar 2027", set: { parent: "Kvartal 2 2027" } }],
  });
  assert.ok(e1.error, "mora greška");
  const feb = items().find((x) => x.title === "Februar" && x.year === 2027);
  const e2 = await call("os_update", {
    entity: "period",
    changes: [{ id: feb.id, set: { parent: "Kvartal 2 2027" } }],
  });
  assert.match(e2.error, /not in Kvartal 2 2027/);
  const e3 = await call("os_update", {
    entity: "period",
    changes: [{ id: K2, set: { parent: "Kvartal 1 2027" } }],
  });
  assert.match(e3.error, /quarter has no parent/);
  const e4 = await call("os_update", {
    entity: "period",
    changes: [{ id: "ils-1", set: { parent: "Kvartal 1 2027" } }],
  });
  assert.match(e4.error, /Only a month/);
  const mar = items().find((x) => x.title === "Mart" && x.year === 2027);
  const ok = await call("os_update", {
    entity: "period",
    changes: [{ id: mar.id, set: { month: 4, title: "April" } }],
  });
  assert.ok(!ok.error, ok.error);
  assert.equal(item(mar.id).parentId, K2);
  const u = await call("os_undo", { token: ok.undo });
  assert.ok(!u.error, u.error);
  assert.equal(item(mar.id).parentId, K1);
  assert.equal(item(mar.id).month, 3);
});

test("skripte: period ostaje mesec, where {quarter} obuhvata mesece kvartala", async () => {
  const c = await call("os_create", {
    entity: "script",
    items: [
      { client: "ILS", period: "Januar 2027", title: "Januarska" },
      {
        client: "ILS",
        period: "2027-02",
        title: "Februarska",
        status: "To Edit",
      },
    ],
  });
  assert.ok(!c.error, c.error);
  const bad = await call("os_create", {
    entity: "script",
    items: [{ client: "ILS", period: "Kvartal 1 2027", title: "X" }],
  });
  assert.match(bad.error, /goes into a month, not a quarter/);
  for (const where of [
    { quarter: "Kvartal 1 2027" },
    { client: "ILS", quarter: "Kvartal 1 2027" },
    { client: "ILS", quarter: "K1 2027" },
    { quarter: K1.slice(0, 8) },
  ]) {
    const r = await call("os_find", { entity: "script", where });
    assert.ok(!r.error, JSON.stringify(where) + " " + r.error);
    assert.deepEqual(
      rowsOf(r)
        .map((x) => x.title)
        .sort(),
      ["Februarska", "Januarska"],
      JSON.stringify(where),
    );
  }
  const g = await call("os_find", {
    entity: "script",
    where: { client: "ILS", quarter: "Kvartal 1 2027" },
    group_by: ["status"],
  });
  assert.deepEqual(g.counts, { write: 1, edit: 1 });
  const per = await call("os_find", {
    entity: "script",
    where: { client: "ILS", period: "Kvartal 1 2027" },
  });
  assert.match(
    per.error,
    /is a quarter; script records are in months\. Use where \{quarter/,
  );
  const cur = await call("os_find", {
    entity: "script",
    where: { client: "ILS", period: "current" },
  });
  assert.deepEqual(
    rowsOf(cur).map((x) => x.title),
    ["Decembarska"],
  );
  const q = await call("os_find", {
    entity: "script",
    where: { client: "ILS" },
    fields: ["title", "quarter"],
  });
  const by = Object.fromEntries(rowsOf(q).map((x) => [x.title, x.quarter]));
  assert.deepEqual(by, {
    Decembarska: "",
    Januarska: "Kvartal 1 2027",
    Februarska: "Kvartal 1 2027",
  });
  const nq = await call("os_find", {
    entity: "script",
    where: { client: "ILS", quarter: "Decembar 2026" },
  });
  assert.match(nq.error, /not a quarter/);
});

test("finansije: where {quarter} po periodu, a stavke bez perioda po klijentu i mesecu", async () => {
  const jan = items().find((x) => x.title === "Januar" && x.year === 2027);
  const c = await call("os_create", {
    entity: "finance",
    items: [
      {
        client: "ILS",
        period: jan.id,
        kind: "in",
        amount: 500,
        date: "2027-01-10",
      },
    ],
  });
  assert.ok(!c.error, c.error);
  const r = await call("os_find", {
    entity: "finance",
    where: { client: "ILS", quarter: "Kvartal 1 2027" },
    fields: ["amount", "quarter"],
  });
  assert.ok(!r.error, r.error);
  assert.deepEqual(
    rowsOf(r)
      .map((x) => x.amount)
      .sort((a, b) => a - b),
    [300, 500],
  );
  const s = await call("os_find", {
    entity: "finance",
    where: { client: "ILS" },
    group_by: ["quarter"],
    sum: "amount",
  });
  assert.equal(s.sums["Kvartal 1 2027"], 800);
  assert.equal(s.sums["Kvartal 2 2027"], 50);
  assert.equal(s.sums["-"], 1000);
});

test("taskovi: project = kvartal (klijent iz kvartala), where {quarter} hvata i mesece", async () => {
  const jan = items().find((x) => x.title === "Januar" && x.year === 2027);
  const r = await call("os_create", {
    entity: "task",
    items: [
      { title: "Plan kampanje K1", project: "Kvartal 1 2027", client: "ILS" },
      { title: "Retro K1", project: K1, due: "2027-03-31" },
      { title: "Snimanje januar", project: jan.id, client: "ILS" },
      { title: "Nevezan", client: "ILS" },
    ],
  });
  assert.ok(!r.error, r.error);
  const t = db.all("tasks").find((x) => x.title === "Retro K1");
  assert.equal(t.clientId, "ils");
  assert.equal(t.projectId, K1);
  const q = await call("os_find", {
    entity: "task",
    where: { quarter: "Kvartal 1 2027" },
    fields: ["title", "project", "quarter"],
  });
  assert.ok(!q.error, q.error);
  assert.deepEqual(
    rowsOf(q)
      .map((x) => x.title)
      .sort(),
    ["Plan kampanje K1", "Retro K1", "Snimanje januar"],
  );
  const all = await call("os_find", {
    entity: "task",
    where: { client: "ILS" },
    fields: ["title", "quarter"],
  });
  assert.deepEqual(
    Object.fromEntries(rowsOf(all).map((x) => [x.title, x.quarter])),
    {
      "Plan kampanje K1": "Kvartal 1 2027",
      "Retro K1": "Kvartal 1 2027",
      "Snimanje januar": "Kvartal 1 2027",
      Nevezan: "",
      "Montaža ILS": "",
    },
  );
  const p = await call("os_find", {
    entity: "task",
    where: { client: "ILS", project: "Kvartal 1 2027" },
  });
  assert.equal(p.n, 2);
});

test("ciljevi: kvartalni cilj klijenta, timski ostaje timski, period mora biti kvartal", async () => {
  const r = await call("os_create", {
    entity: "goal",
    items: [
      {
        title: "50 leadova",
        target: 50,
        client: "ILS",
        period: "Kvartal 1 2027",
      },
    ],
  });
  assert.ok(!r.error, r.error);
  const g = db.all("goals").find((x) => x.title === "50 leadova");
  assert.equal(g.clientId, "ils");
  assert.equal(g.periodId, K1);
  const bad = await call("os_create", {
    entity: "goal",
    items: [{ title: "X", client: "ILS", period: "Januar 2027" }],
  });
  assert.match(bad.error, /must be a quarter/);
  const f = await call("os_find", {
    entity: "goal",
    where: { client: "ILS", period: "Kvartal 1 2027" },
    fields: ["title", "client", "period"],
  });
  assert.equal(f.n, 1);
  const all = await call("os_find", {
    entity: "goal",
    fields: ["title", "client", "period"],
  });
  assert.deepEqual(
    rowsOf(all).map(({ id: _id, ...x }) => x),
    [
      { title: "3 high ticket klijenta", client: "", period: "" },
      {
        title: "50 leadova",
        client: "Infinity Laser",
        period: "Kvartal 1 2027",
      },
    ],
  );
  const team = db.all("goals").find((x) => x.id === "g-team");
  assert.ok(!("clientId" in team) && !("periodId" in team));
  const u = await call("os_update", {
    entity: "goal",
    changes: [{ id: g.id, set: { client: "" } }],
  });
  assert.ok(!u.error, u.error);
  const g2 = db.all("goals").find((x) => x.id === g.id);
  assert.equal(g2.clientId, null);
  assert.equal(g2.periodId, null);
});

test("stranica Plan K1 2027 je i dalje u K1", async () => {
  const r = await call("os_find", {
    entity: "page",
    q: "Plan K1",
    fields: ["title", "space"],
  });
  assert.deepEqual(
    rowsOf(r).map((x) => x.space),
    ["Kvartal 1 2027"],
  );
});
