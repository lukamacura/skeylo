// Lokalni Postgres (PGlite) sa šemom faktura pre avansa sa iznosom + migracija docs/fakture/avans-iznos.sql.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, "../..");
const read = (f) => readFileSync(path.join(root, f), "utf8");
export const MIG = read("docs/fakture/avans-iznos.sql");
export const BACK = read("docs/fakture/avans-iznos-rollback.sql");
export const PRE =
  `create role anon; create role authenticated; create role service_role;
  create schema auth; create function auth.uid() returns uuid language sql as 'select null::uuid';
  create schema os; create function os.is_member() returns boolean language sql stable as 'select true';
  create schema tg; create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid, bucket_id text, name text);
` + read("tests/fakture/sema-pre.sql");
export async function otvori() {
  const req = createRequire(
    path.join(process.env.PGLITE_DIR || root, "package.json"),
  );
  const { PGlite } = await import(req.resolve("@electric-sql/pglite"));
  const db = new PGlite();
  await db.exec(PRE);
  return db;
}
/* RPC kao iz aplikacije: imenovani argumenti */
export function rpcOf(db) {
  return async (fn, args) => {
    const k = Object.keys(args);
    const r = await db.query(
      `select os.${fn}(${k.map((n, i) => `${n} => $${i + 1}`).join(", ")}) as r`,
      k.map((n) => args[n]),
    );
    return r.rows[0].r;
  };
}
/* izdavalac, dva kupca, plaćen predračun od 1.235.430 */
export async function seme(db) {
  const rpc = rpcOf(db);
  await db.exec(
    `insert into os.izdavalac (id, naziv, tekuci_racun, mesto_izdavanja) values (1, 'Test PR Novi Sad', '160-1-11', 'Novi Sad') on conflict (id) do update set naziv = excluded.naziv, tekuci_racun = excluded.tekuci_racun, mesto_izdavanja = excluded.mesto_izdavanja;`,
  );
  const kl = async (n) =>
    (
      await db.query(
        "insert into os.klijenti (naziv) values ($1) returning id",
        [n],
      )
    ).rows[0].id;
  const kupac = await kl("PROBA ŠĐČĆŽ DOO"),
    drugi = await kl("DRUGI DOO");
  const predracun = async (redni_broj, cena, klijent_id = kupac) => {
    const p = await rpc("pred_sacuvaj", {
      p: {
        redni_broj,
        klijent_id,
        datum_izdavanja: "2026-12-01",
        period_od: "2026-12-01",
        period_do: "2027-02-28",
        stavke: [{ opis: "Usluge marketinga", cena }],
      },
    });
    await rpc("pred_izdaj", { p_id: p.id });
    return rpc("pred_placen", {
      p_id: p.id,
      p_datum: "2026-12-07",
      p_iznos: null,
    });
  };
  const faktura = (redni_broj, cena, avansi, x = {}) =>
    rpc("fak_sacuvaj", {
      p: {
        redni_broj,
        klijent_id: kupac,
        datum_izdavanja: "2026-12-31",
        datum_prometa_od: "2026-12-01",
        datum_prometa_do: "2026-12-31",
        stavke: [{ opis: "Usluge marketinga", cena }],
        avansi,
        ...x,
      },
    });
  return { rpc, kupac, drugi, predracun, faktura };
}
