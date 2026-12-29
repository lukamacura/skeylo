// docs/os/otkazane-skripte.sql u lokalnom Postgresu (PGlite, bez produkcije): klijent ne vidi
// otkazanu skriptu ni njene komentare i ne može da je komentariše, tim vidi sve, vraćanje vraća sve.
// Pokretanje: node --test tests/otkazane/sql.test.mjs (PGLITE_DIR = folder sa node_modules).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const { PGlite } = await import(
  createRequire(
    path.join(process.env.PGLITE_DIR || root, "package.json"),
  ).resolve("@electric-sql/pglite")
);
const F = "00000000-0000-0000-0000-00000000000f",
  C = "00000000-0000-0000-0000-0000000000cc";
let db;
const q = async (s, p) => (await db.query(s, p)).rows;
async function as(u, f) {
  await db.exec(
    `set role authenticated; select set_config('request.jwt.claim.sub', '${u}', false);`,
  );
  try {
    return await f();
  } finally {
    await db.exec("reset role");
  }
}
const ids = async () =>
  (await q("select id from os.docs order by id")).map((r) => r.id).join();
const status = (s) =>
  as(F, () =>
    q("select os.doc_update('scripts','s1',$1::jsonb)", [
      JSON.stringify({ status: s }),
    ]),
  );
const comment = (sid) =>
  as(C, () =>
    q("select os.crm_doc($1::jsonb)", [
      JSON.stringify({ clientId: "ils", scriptId: sid }),
    ]),
  );

before(async () => {
  db = new PGlite();
  await db.exec(
    readFileSync(path.join(root, "tests/kalendar/pg-stubs.sql"), "utf8"),
  );
  // skraćene funkcije sa istim redovima koje migracija menja
  await db.exec(`
    insert into os.people (user_id, slug, name) values ('${F}', 'filip', 'Filip');
    insert into os.client_users values ('${C}', 'ils');
    create function os.crm_doc(p_col text, p_id text, p_data jsonb) returns jsonb language plpgsql stable security definer as $f$
    declare cid text := os.my_client(); d jsonb := p_data; begin
      if not exists (select 1 from os.docs s where s.col = 'scripts' and s.id = d->>'scriptId' and s.client_id = cid)
      then raise exception 'not_granted' using errcode = '42501'; end if; return d; end $f$;
    create function os.crm_doc(j jsonb) returns jsonb language sql as $f$ select os.crm_doc('comments', 'x', j) $f$;
    create function os.tg_scripts_done(p_month text) returns jsonb language plpgsql security definer as $f$
    declare n int; begin
      select count(*) into n from os.docs s
      where s.col = 'scripts' and s.data->>'monthId' = p_month
        and s.data->>'title' <> ''; return to_jsonb(n); end $f$;
    insert into os.docs (col, id, data) values
      ('scripts', 's1', '{"clientId":"ils","monthId":"m","title":"A","status":"write"}'),
      ('scripts', 's2', '{"clientId":"ils","monthId":"m","title":"B"}'),
      ('scripts', 'n1', '{"clientId":"neto","monthId":"k","title":"N"}'),
      ('comments', 'c1', '{"clientId":"ils","scriptId":"s1","text":"x"}'),
      ('comments', 'c2', '{"clientId":"ils","scriptId":"s2","text":"y"}'),
      ('notes', 'p1', '{"privateTo":"luka"}'), ('notes', 'p2', '{}');`);
  const sql = readFileSync(
    path.join(root, "docs/os/otkazane-skripte.sql"),
    "utf8",
  );
  await db.exec(sql);
  await db.exec(sql); // ponovno pokretanje ne smeta
});

test("klijent vidi svoje dok nisu otkazane", async () => {
  assert.equal(await as(C, ids), "c1,c2,s1,s2");
  await comment("s1");
});
test("otkazana: ni skripta, ni komentar, ni upis; tim vidi sve", async () => {
  await status("canceled");
  assert.equal(await as(C, ids), "c2,s2");
  assert.equal(
    (await as(C, () => q("select 1 from os.docs where id = 's1'"))).length,
    0,
  );
  await assert.rejects(comment("s1"), /not_granted/);
  await comment("s2");
  assert.equal(await as(F, ids), "c1,c2,n1,p2,s1,s2");
  assert.equal((await q("select os.tg_scripts_done('m') n"))[0].n, 1);
});
test("vraćena: opet vidljiva sa starim komentarom", async () => {
  await status("write");
  assert.equal(await as(C, ids), "c1,c2,s1,s2");
  await comment("s1");
});
