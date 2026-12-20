// Daily/Weekly Organisation: migracija docs/organisation/organisation.sql u lokalnom Postgresu (PGlite,
// bez produkcije), posle docs/kalendar/kalendar.sql i docs/sastanci/sastanci.sql.
// Proverava: tuđi orgTasks se ne vide (docs_read), čuvar vlasnika (doc_set/doc_update/doc_delete i
// mcp_write2 + mcp_undo), da ostale kolekcije rade kao pre, i flag u calCfg/filip.
// Pokretanje: node --test tests/organisation/sql.test.mjs (traži @electric-sql/pglite;
// PGLITE_DIR = folder sa node_modules).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const req2 = createRequire(
  path.join(process.env.PGLITE_DIR || root, "package.json"),
);
const { PGlite } = await import(req2.resolve("@electric-sql/pglite"));

const U = {
  filip: "00000000-0000-0000-0000-00000000000f",
  mihajlo: "00000000-0000-0000-0000-00000000000a",
  luka: "00000000-0000-0000-0000-00000000000b",
};
let db;
const q = async (sql, params) => (await db.query(sql, params)).rows;
async function as(who, f) {
  await db.exec(
    `set role authenticated; select set_config('request.jwt.claim.sub', '${U[who]}', false);`,
  );
  try {
    return await f();
  } finally {
    await db.exec(
      `reset role; select set_config('request.jwt.claim.sub', '', false);`,
    );
  }
}
const set = (col, id, data) =>
  q("select os.doc_set($1, $2, $3::jsonb)", [col, id, JSON.stringify(data)]);
const upd = (col, id, data) =>
  q("select os.doc_update($1, $2, $3::jsonb)", [col, id, JSON.stringify(data)]);
const del = (col, id) => q("select os.doc_delete($1, $2)", [col, id]);
const read = async (col) =>
  (
    await q("select id, data from os.docs where col = $1 order by id", [col])
  ).map((r) => ({ id: r.id, ...r.data }));
const T = (title, extra = {}) => ({
  scope: "day",
  date: "2026-12-19",
  title,
  status: "open",
  order: 1000,
  ...extra,
});

before(async () => {
  db = new PGlite();
  await db.exec(
    readFileSync(path.join(root, "tests/kalendar/pg-stubs.sql"), "utf8"),
  );
  await db.exec(
    readFileSync(path.join(root, "docs/kalendar/kalendar.sql"), "utf8"),
  );
  await db.exec(
    readFileSync(path.join(root, "docs/sastanci/sastanci.sql"), "utf8").replace(
      /^-- 2\. Telegram[\s\S]*$/m,
      "",
    ),
  );
  // os.mcp_undo iz docs/os/mcp.sql (tabele su u pg-stubs.sql)
  const mcp = readFileSync(path.join(root, "docs/os/mcp.sql"), "utf8");
  await db.exec(
    mcp.slice(
      mcp.indexOf("create or replace function os.mcp_undo"),
      mcp.indexOf("grant execute on function os.mcp_undo"),
    ),
  );
  await db.exec(
    "grant execute on function os.mcp_undo(text, int) to authenticated;",
  );
  await db.exec(
    readFileSync(path.join(root, "docs/organisation/organisation.sql"), "utf8"),
  );
});

test("flag: calCfg/filip.features.organisation = true", async () => {
  const [r] = await q(
    "select data from os.docs where col = 'calCfg' and id = 'filip'",
  );
  assert.equal(r.data.features.organisation, true);
});

test("vlasnik se upisuje sam, privateTo = vlasnik; drugi ne vide", async () => {
  await as("filip", () => set("orgTasks", "t1", T("Skripte za ILS")));
  await as("filip", () =>
    set("orgTasks", "t2", T("Teretana", { owner: "", privateTo: null })),
  );
  const all = await as("filip", () => read("orgTasks"));
  assert.equal(all.length, 2);
  assert.ok(all.every((t) => t.owner === "filip" && t.privateTo === "filip"));
  assert.equal((await as("luka", () => read("orgTasks"))).length, 0);
  assert.equal((await as("mihajlo", () => read("orgTasks"))).length, 0);
});

test("tuđ task ne može da se menja, briše ni upiše kao tuđi", async () => {
  await assert.rejects(
    as("luka", () => upd("orgTasks", "t1", { status: "done" })),
    /not_granted|not_found/,
  );
  await assert.rejects(
    as("luka", () => del("orgTasks", "t1")),
    /not_granted/,
  );
  await assert.rejects(
    as("luka", () => set("orgTasks", "t1", T("preko", { owner: "luka" }))),
    /not_granted/,
  );
  await assert.rejects(
    as("luka", () => set("orgTasks", "x9", T("kao Filip", { owner: "filip" }))),
    /not_granted/,
  );
  await assert.rejects(
    as("filip", () => upd("orgTasks", "t1", { owner: "luka" })),
    /not_granted/,
  );
  const [t1] = await q(
    "select data from os.docs where col = 'orgTasks' and id = 't1'",
  );
  assert.equal(t1.data.status, "open");
  assert.equal(t1.data.owner, "filip");
});

test("vlasnik menja i briše svoje", async () => {
  await as("filip", () => upd("orgTasks", "t1", { status: "done", doneAt: 1 }));
  await as("filip", () => del("orgTasks", "t2"));
  const all = await as("filip", () => read("orgTasks"));
  assert.deepEqual(
    all.map((t) => [t.id, t.status]),
    [["t1", "done"]],
  );
});

test("MCP: mcp_write2 piše orgTasks, undo vraća; tuđi ne prolazi", async () => {
  const [{ v }] = await q("select os.schema_version() v");
  const ops = [
    { op: "set", col: "orgTasks", id: "m1", data: T("Plan nedelje") },
    {
      op: "patch",
      col: "orgTasks",
      id: "t1",
      data: { status: "missed", note: "bolestan" },
    },
  ];
  const [r] = await as("filip", () =>
    q("select os.mcp_write2('os_create', $1::jsonb, $2) r", [
      JSON.stringify(ops),
      v,
    ]),
  );
  const tok = r.r.undo_token;
  let all = await as("filip", () => read("orgTasks"));
  assert.equal(all.find((t) => t.id === "m1").privateTo, "filip");
  assert.equal(all.find((t) => t.id === "t1").status, "missed");
  await as("filip", () => q("select os.mcp_undo($1, $2)", [tok, v]));
  all = await as("filip", () => read("orgTasks"));
  assert.deepEqual(
    all.map((t) => [t.id, t.status]),
    [["t1", "done"]],
  );
  await assert.rejects(
    as("luka", () =>
      q("select os.mcp_write2('os_update', $1::jsonb, $2)", [
        JSON.stringify([
          { op: "patch", col: "orgTasks", id: "t1", data: { status: "open" } },
        ]),
        v,
      ]),
    ),
    /not_granted|not_found/,
  );
});

test("ostalo radi kao pre: timski task i privatna stranica", async () => {
  await as("luka", () => set("tasks", "k1", { title: "Sajt", done: false }));
  assert.equal((await as("filip", () => read("tasks"))).length, 1);
  await as("luka", () =>
    set("notes", "n1", { title: "Moje", privateTo: "luka" }),
  );
  assert.equal((await as("filip", () => read("notes"))).length, 0);
  assert.equal((await as("luka", () => read("notes"))).length, 1);
});
