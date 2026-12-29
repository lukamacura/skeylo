// Isplate iz raspodele kroz MCP (src/lib/os-mcp2) nad lažnom bazom (tests/kalendar/fake-db.mjs).
// Pokretanje: npx -y tsx --test tests/raspodela/mcp.spec.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { callTool } from "../../src/lib/os-mcp2/tools";
import { Ctx } from "../../src/lib/os-mcp2/ctx";
import { createDb, fakeSb, TEAM } from "../kalendar/fake-db.mjs";

const PAY = "fk-f1_mihajlo_a1";
const db = createDb({
  cols: ["items", "ledger", "finances", "expenses", "entities"],
  seed(S) {
    S("items", "neto-dec", {
      clientId: "neto",
      type: "month",
      title: "Decembar 2026",
      year: 2026,
      month: 12,
      order: 1,
    });
    const base = {
      cur: "RSD",
      clientId: "neto",
      monthId: "neto-dec",
      year: 2026,
      month: 12,
      forYear: 2026,
      forMonth: 12,
      invoiceNo: "PR-01/2026",
      createdAt: 1,
      order: 1,
      date: "2026-12-07",
    };
    S("ledger", "fk-f1", {
      ...base,
      kind: "in",
      amount: 1235430,
      invoiceId: "f1",
      split: { status: "done", exps: [], mihajlo: 318308 },
    });
    S("ledger", "fk-f1_x0", {
      ...base,
      kind: "exp",
      amount: 72000,
      note: "porez",
      splitId: "fk-f1",
    });
    S("ledger", PAY, {
      ...base,
      kind: "pay",
      who: "mihajlo",
      amount: 40000,
      note: "monitor",
      splitId: "fk-f1",
    });
  },
});
async function call(name, a = {}) {
  const x = new Ctx({
    uid: "u-filip",
    slug: "filip",
    name: TEAM.find((t) => t.slug === "filip").name,
    role: null,
    oauthClient: "claude",
    sb: fakeSb(db, "filip"),
  });
  let t;
  try {
    t = (await callTool(name, a, x)).text;
  } catch (e) {
    return { error: e.message };
  }
  try {
    return JSON.parse(t);
  } catch {
    return t;
  }
}
const get = (id) => structuredClone(db.all("ledger").find((d) => d.id === id));
const upd = (id, set) =>
  call("os_update", { entity: "finance", changes: [{ id, set }] });

test("isplate iste fakture imaju različite id-jeve u spisku", async () => {
  const r = await call("os_find", {
    entity: "finance",
    where: { client: "Neto Diskont" },
  });
  const ids = r.rows.map((x) => x[0]);
  assert.ok(ids.includes(PAY), JSON.stringify(r));
  assert.equal(new Set(ids).size, 3);
});
test("izmena isplate menja istu stavku i čuva vezu sa predračunom", async () => {
  const pre = get(PAY),
    n = db.all("ledger").length;
  assert.ok(pre, "zapis u lažnoj bazi");
  const r = await upd(PAY, { amount: 41000, date: "2027-01-03" });
  assert.ok(r.undo, JSON.stringify(r));
  const d = get(PAY);
  assert.deepEqual(
    [d.amount, d.date, d.year, d.month, d.splitId, d.who, d.invoiceNo],
    [41000, "2027-01-03", 2027, 1, "fk-f1", "mihajlo", "PR-01/2026"],
  );
  assert.deepEqual([d.monthId, d.forMonth], ["neto-dec", 12]);
  assert.equal(db.all("ledger").length, n);
  await call("os_undo", { token: r.undo });
  assert.deepEqual(get(PAY), pre);
});
test("nula, vrsta i klijent se odbijaju", async () => {
  const pre = get(PAY);
  for (const set of [{ amount: 0 }, { kind: "exp" }, { client: "ILS" }]) {
    const r = await upd(PAY, set);
    assert.ok(!r.undo, JSON.stringify([set, r]));
  }
  assert.deepEqual(get(PAY), pre);
});
test("uplata i troškovi raspodele ostaju zaključani", async () => {
  for (const id of ["fk-f1", "fk-f1_x0"]) {
    assert.match(JSON.stringify(await upd(id, { amount: 5 })), /invoice split/);
    const r = await call("os_delete", { entity: "finance", ids: [id] });
    assert.match(JSON.stringify(r), /invoice split/);
    assert.ok(get(id));
  }
});
test("brisanje isplate i undo", async () => {
  const pre = get(PAY);
  const r = await call("os_delete", { entity: "finance", ids: [PAY] });
  assert.ok(r.undo, JSON.stringify(r));
  assert.equal(get(PAY), undefined);
  await call("os_undo", { token: r.undo });
  assert.deepEqual(get(PAY), pre);
});
