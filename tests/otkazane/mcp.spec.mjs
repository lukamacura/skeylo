// Status "canceled" u MCP-u (src/lib/os-mcp2) nad lažnom bazom (tests/kalendar/fake-db.mjs).
// Pokretanje: npx -y tsx --test tests/otkazane/mcp.spec.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { callTool } from "../../src/lib/os-mcp2/tools";
import { Ctx } from "../../src/lib/os-mcp2/ctx";
import { createDb, fakeSb, TEAM } from "../kalendar/fake-db.mjs";

const D = new Date(),
  Y = D.getFullYear(),
  M = D.getMonth() + 1;
const db = createDb({
  cols: ["items", "scripts", "comments", "entities"],
  seed(S) {
    S("items", "ils-mesec", {
      clientId: "ils",
      type: "month",
      title: "Mesec",
      year: Y,
      month: M,
      order: 1,
    });
    const s = (id, title, status, order) =>
      S("scripts", id, {
        clientId: "ils",
        monthId: "ils-mesec",
        title,
        status,
        order,
        format: "Skit",
        models: [],
        body: "<p>Tekst</p>",
        angle: "Ugao",
      });
    s("skripta-aaa", "Prva", "write", 1000);
    s("skripta-bbb", "Druga", "record", 1500);
    s("skripta-ccc", "Treća", "record", 2000);
    S("comments", "kom-1111", {
      clientId: "ils",
      scriptId: "skripta-bbb",
      text: "Može",
      author: "client",
      authorName: "Ana",
      resolved: false,
      createdAt: 1,
      order: 1,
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
  const t = (await callTool(name, a, x)).text;
  try {
    return JSON.parse(t);
  } catch {
    return t;
  }
}
const find = (where, o = {}) =>
  call("os_find", { entity: "script", where, ...o });
const get = (id) => structuredClone(db.all("scripts").find((d) => d.id === id));
const upd = (id, set) =>
  call("os_update", { entity: "script", changes: [{ id, set }] });

test("os_schema navodi canceled (Otkazano)", async () => {
  assert.match(
    JSON.stringify(await call("os_schema", { entity: "script" })),
    /canceled \(Otkazano\)/,
  );
});
test("otkazivanje, izostavljanje, filter, brojanje, undo", async () => {
  const pre = get("skripta-bbb");
  assert.ok(pre, "zapis u lažnoj bazi");
  const r = await upd("skripta-bbb", { status: "Otkazano" });
  assert.ok(r.undo, JSON.stringify(r));
  const c = get("skripta-bbb");
  assert.deepEqual(
    [c.status, c.canceledFrom, c.canceledOrder, c.canceledBy, c.body, c.angle],
    ["canceled", "record", 1500, "filip", pre.body, pre.angle],
  );
  assert.ok(c.canceledAt);
  const all = await find({ client: "ILS" });
  assert.deepEqual([all.n, all.omitted], [2, 1]);
  const only = await find({ client: "ILS", status: "Otkazano" });
  assert.deepEqual(
    [only.n, only.omitted, only.rows[0][1]],
    [1, undefined, "Druga"],
  );
  const g = await find({ client: "ILS" }, { group_by: ["status"] });
  assert.deepEqual([g.n, g.omitted, g.counts], [2, 1, { write: 1, record: 1 }]);
  const o = await call("os_overview");
  assert.doesNotMatch(JSON.stringify(o), /canceled|Može/);
  assert.match(
    JSON.stringify(o.scripts),
    /"write":1,"record":1|"record":1,"write":1/,
  );
  await call("os_undo", { token: r.undo });
  assert.deepEqual(get("skripta-bbb"), pre);
});
test("vraćanje kroz os_update: ista faza i isto mesto", async () => {
  await upd("skripta-bbb", { status: "canceled" });
  await upd("skripta-bbb", { status: "To Record" });
  const d = get("skripta-bbb");
  assert.deepEqual(
    [d.status, d.order, d.canceledFrom, d.canceledAt],
    ["record", 1500, null, null],
  );
  await upd("skripta-bbb", { status: "canceled" });
  await upd("skripta-bbb", { status: "To Edit" });
  assert.equal(get("skripta-bbb").status, "edit");
});
test("os_create kao otkazana", async () => {
  const r = await call("os_create", {
    entity: "script",
    items: [{ client: "ILS", title: "Nova", status: "canceled" }],
  });
  assert.ok(r.undo, JSON.stringify(r));
  assert.equal((await find({ client: "ILS", status: "canceled" })).n, 1);
});
