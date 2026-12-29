// Delimičan avans u bazi: node --test tests/fakture/sql.test.mjs (PGLITE_DIR = folder sa @electric-sql/pglite)
import { test } from "node:test";
import assert from "node:assert/strict";
import { otvori, seme, MIG, BACK } from "./baza.mjs";

const novo = async () => {
  const db = await otvori();
  await db.exec(MIG);
  const s = await seme(db);
  const ostatak = async (id) =>
    Number(
      (
        await db.query(
          "select iznos_uplate - os.pred_iskorisceno(id) as o from os.predracuni where id = $1",
          [id],
        )
      ).rows[0].o,
    );
  return { db, ostatak, ...s };
};

test("tri fakture po trećinu: ostaci 823.620, 411.810, 0 i nijedna nema novi prihod", async () => {
  const t = await novo(),
    p = await t.predracun(1, "1235430");
  for (const [i, o] of [823620, 411810, 0].entries()) {
    const f = await t.faktura(i + 1, "411810", [{ id: p.id, iznos: "411810" }]);
    const r = await t.rpc("fak_izdaj", { p_id: f.id });
    assert.equal(r.status, "placena");
    assert.equal(r.ukupno - r.avans, 0);
    assert.equal(r.datum_placanja, "2026-12-07");
    assert.equal(await t.ostatak(p.id), o);
  }
  await assert.rejects(
    t.faktura(4, "1", [{ id: p.id, iznos: "0.01" }]),
    /preostalo je 0,00/,
  );
  await assert.rejects(
    t.rpc("pred_obrisi", { p_id: p.id }),
    /01\/2026.*03\/2026/,
  );
  await assert.rejects(
    t.rpc("pred_placen", {
      p_id: p.id,
      p_datum: "2026-12-07",
      p_iznos: "1000000",
    }),
    /manja od iskorišćenog.*01\/2026/,
  );
  await assert.rejects(
    t.rpc("pred_placen", { p_id: p.id, p_datum: null, p_iznos: null }),
    /iskorišćen/,
  );
});

test("granice iznosa, tuđ kupac i nacrt koji rezerviše", async () => {
  const t = await novo(),
    p = await t.predracun(1, "1000"),
    d = await t.predracun(2, "1000", t.drugi);
  const no = (av, re, cena = "2000") =>
    assert.rejects(t.faktura(9, cena, av), re);
  await no([{ id: p.id, iznos: "1000.01" }], /preostalo je 1.000,00/);
  await no([{ id: p.id, iznos: "0" }], /veći od nule/);
  await no([{ id: p.id, iznos: "-5" }], /veći od nule/);
  await no([{ id: p.id, iznos: "600" }], /veći od vrednosti fakture/, "500");
  await no([{ id: d.id, iznos: "5" }], /drugog klijenta/);
  await no(
    [
      { id: p.id, iznos: "1" },
      { id: p.id, iznos: "1" },
    ],
    /dvaput/,
  );
  await t.faktura(1, "700", [{ id: p.id, iznos: "700" }]);
  assert.equal(await t.ostatak(p.id), 300);
  await no([{ id: p.id, iznos: "301" }], /preostalo je 300,00/);
});

test("delimično pokrivena faktura, izmena, brisanje, storno i brisanje storna", async () => {
  const t = await novo(),
    p = await t.predracun(1, "1235430");
  let f = await t.faktura(1, "500000", [{ id: p.id, iznos: "411810" }]);
  f = await t.faktura(1, "500000", [{ id: p.id, iznos: "300000" }], {
    id: f.id,
  });
  assert.equal(await t.ostatak(p.id), 935430);
  await t.rpc("fak_obrisi", { p_id: f.id });
  assert.equal(await t.ostatak(p.id), 1235430);
  f = await t.faktura(1, "500000", [{ id: p.id, iznos: "411810" }]);
  f = await t.rpc("fak_izdaj", { p_id: f.id });
  assert.equal(f.status, "izdata");
  assert.equal(f.ukupno - f.avans, 88190);
  const s = await t.rpc("fak_storniraj", { p_id: f.id, p_datum: "2026-12-31" });
  assert.equal(await t.ostatak(p.id), 1235430);
  await t.rpc("fak_obrisi", { p_id: s.id });
  assert.equal(await t.ostatak(p.id), 823620);
});

test("više predračuna na jednoj fakturi", async () => {
  const t = await novo(),
    a = await t.predracun(1, "100"),
    b = await t.predracun(2, "100");
  const f = await t.faktura(1, "150", [
    { id: a.id, iznos: "100" },
    { id: b.id, iznos: "50" },
  ]);
  assert.equal(Number(f.avans), 150);
  assert.equal(await t.ostatak(b.id), 50);
});

test("migracija prenosi stare veze, stare fakture ostaju iste; vraćanje i ponovo", async () => {
  const db = await otvori(),
    t = await seme(db);
  const p = await t.predracun(1, "1000");
  const stara = await t.faktura(1, "2000", []);
  await t.rpc("fak_izdaj", { p_id: stara.id });
  const f = await t.faktura(2, "1500", [p.id]);
  await t.rpc("fak_izdaj", { p_id: f.id });
  const slika = async () =>
    (await db.query("select * from os.fakture order by redni_broj")).rows;
  const pre = await slika();
  await db.exec(MIG);
  assert.deepEqual(await slika(), pre);
  assert.equal(
    Number(
      (await db.query("select iznos from os.faktura_avansi")).rows[0].iznos,
    ),
    1000,
  );
  await db.exec(BACK);
  assert.deepEqual(await slika(), pre);
  assert.equal(
    (await db.query("select faktura_id from os.predracuni")).rows[0].faktura_id,
    f.id,
  );
  await assert.rejects(t.faktura(3, "1000", [p.id]));
});

test("vraćanje staje ako je avans podeljen", async () => {
  const t = await novo(),
    p = await t.predracun(1, "1000");
  await t.faktura(1, "400", [{ id: p.id, iznos: "400" }]);
  await assert.rejects(t.db.exec(BACK), /podeljen/);
  await t.db.exec("rollback");
  assert.equal(await t.ostatak(p.id), 600);
});
