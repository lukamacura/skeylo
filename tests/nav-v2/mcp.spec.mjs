// nav_v2 u MCP-u (src/lib/os-mcp2): General klijenta po efektivnom mesecu, prikačeno, kind foldera
// i os_create page {client, title} → General klijenta. Lažna baza u memoriji (tests/kalendar/fake-db.mjs).
// Pokretanje: npx -y tsx --test tests/nav-v2/mcp.spec.mjs
// Napomena: "tekući" je pravi današnji mesec, a ILS ima mesece do Decembra 2026; posle 2026-12
// tekući ostaje Decembar 2026 (poslednji mesec pre danas).
import { test } from "node:test";
import assert from "node:assert/strict";
import { callTool } from "../../src/lib/os-mcp2/tools";
import { Ctx } from "../../src/lib/os-mcp2/ctx";
import { createDb, fakeSb, TEAM } from "../kalendar/fake-db.mjs";

const OKT = "ils-okt",
  NOV = "ils-nov",
  DEC = "tGOhn2kDN497vnEyhyN2",
  K1 = "WAxxS9z4GRzSbxru1isJ";
const at = (y, m, d) => Date.UTC(y, m - 1, d, 10);

const db = createDb({
  cols: ["items", "notes", "noteFolders", "files"],
  seed(S) {
    const M = (id, title, month) =>
      S("items", id, { clientId: "ils", type: "month", title, year: 2026, month, order: month });
    M(OKT, "Oktobar", 10);
    M(NOV, "Novembar", 11);
    M(DEC, "Decembar", 12);
    S("items", K1, { clientId: "ils", type: "quarter", title: "Kvartal 1 2027", year: 2027, month: 1, order: 101 });
    S("items", "neto-dec", { clientId: "neto", type: "month", title: "Decembar", year: 2026, month: 12, order: 1 });
    const P = (id, d) => S("notes", id, { icon: "", md: "", parentId: null, privateTo: null, ...d, order: d.createdAt });
    // General ILS-a: po createdAt
    P("g-tretmani", { title: "ILS tretmani lica", spaceId: "k:ils", createdAt: at(2026, 10, 22) });
    P("g-utm", { title: "UTM linkovi", spaceId: "k:ils", createdAt: at(2026, 12, 3), md: "utm_source=meta" });
    P("g-moved", { title: "Ručno u novembar", spaceId: "k:ils", createdAt: at(2026, 12, 10), month: "2026-11" });
    // prostor Decembar 2026: mesec prostora, i podstranica napravljena kasnije
    P("d-prez", { title: "Q1 2027 - Prezentacija", spaceId: DEC, createdAt: at(2026, 12, 15) });
    P("d-play", { title: "Play Store listings", spaceId: DEC, createdAt: at(2026, 12, 5), md: "UTM za Play" });
    P("d-sub", { title: "Podstrana", spaceId: DEC, parentId: "d-prez", createdAt: at(2026, 12, 16) });
    // kvartal: nema mesec
    P("k-plan", { title: "Plan K1 2027", spaceId: K1, createdAt: at(2026, 12, 12) });
    // tuđe i lično
    P("neto-g", { title: "Neto General", spaceId: "k:neto", createdAt: at(2026, 12, 4) });
    P("priv", { title: "Moje", spaceId: null, privateTo: "filip", createdAt: at(2026, 12, 6) });
    S("noteFolders", "fv7ygcc6hx", { name: "Fakture", spaceId: "k:ils", folderId: null, pageId: null, privateTo: null, createdAt: at(2026, 11, 26), order: 1 });
    S("noteFolders", "f-video", { name: "Video", spaceId: DEC, folderId: null, pageId: null, privateTo: null, createdAt: at(2026, 12, 2), order: 2 });
    S("files", "fil2hiyvymw3vyyff", { name: "google_faktura1.pdf", type: "application/pdf", spaceId: "k:ils", folderId: null, privateTo: null, createdAt: at(2026, 11, 5), order: 3 });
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
const rowsOf = (r) => {
  assert.ok(!r.error, r.error);
  return (r.rows || []).map((row) => Object.fromEntries(r.cols.map((c, i) => [c, row[i]])));
};
const titles = async (where, extra = {}) =>
  rowsOf(await call("os_find", { entity: "page", where, ...extra })).map((x) => x.title);
const note = (id) => db.all("notes").find((x) => x.id === id);

test("os_schema: page, page_folder i file znaju client, month i pinned; folder ima kind", async () => {
  for (const e of ["page", "page_folder", "file"]) {
    const s = await call("os_schema", { entity: e });
    for (const k of ["client", "month", "pinned"]) assert.ok(s.fields[k], `${e}.${k}: ${JSON.stringify(s.fields)}`);
  }
  const f = await call("os_schema", { entity: "page_folder" });
  assert.match(f.fields.kind, /invoices/);
});

test("os_find page where {client: ILS}: General i periodi ILS-a, bez Neta i ličnog; od najnovijeg", async () => {
  const t = await titles({ client: "ILS" });
  assert.deepEqual(t, [
    "Podstrana",
    "Q1 2027 - Prezentacija",
    "Plan K1 2027",
    "Ručno u novembar",
    "Play Store listings",
    "UTM linkovi",
    "ILS tretmani lica",
  ]);
});

test("os_find page where {client: ILS, month: current}: decembar (General po createdAt + prostor Decembar), od najnovijeg", async () => {
  assert.deepEqual(await titles({ client: "ILS", month: "current" }), [
    "Podstrana", // podstranica ide sa glavnom stranom (Decembar)
    "Q1 2027 - Prezentacija",
    "Play Store listings",
    "UTM linkovi",
  ]);
  assert.deepEqual(await titles({ client: "ILS", month: "2026-12" }), await titles({ client: "ILS", month: "current" }));
  assert.deepEqual(await titles({ client: "ILS", month: "2026-11" }), ["Ručno u novembar"]);
  assert.deepEqual(await titles({ client: "ILS", month: "2026-10" }), ["ILS tretmani lica"]);
  const r = await call("os_find", { entity: "page", where: { client: "ILS", month: "Decembar" } });
  assert.match(r.error, /YYYY-MM/);
});

test("month se vidi u listi; kvartal nema mesec", async () => {
  const r = rowsOf(await call("os_find", { entity: "page", where: { client: "ILS" }, fields: ["title", "month", "client"] }));
  const m = Object.fromEntries(r.map((x) => [x.title, x.month]));
  assert.equal(m["Plan K1 2027"], "");
  assert.equal(m["Ručno u novembar"], "2026-11");
  assert.equal(m["UTM linkovi"], "2026-12");
  const one = rowsOf(await call("os_find", { entity: "page", where: { id: "d-prez" }, fields: ["title", "client"] }));
  assert.equal(one[0].client, "Infinity Laser");
});

test("os_update page {pinned: true}, pa where {client: ILS, pinned: true}; prostor se ne menja", async () => {
  const u = await call("os_update", { entity: "page", changes: [{ id: "g-tretmani", set: { pinned: true } }] });
  assert.ok(!u.error, u.error);
  assert.equal(note("g-tretmani").pinned, true);
  assert.ok(note("g-tretmani").pinnedAt > 0);
  assert.equal(note("g-tretmani").spaceId, "k:ils");
  assert.deepEqual(await titles({ client: "ILS", pinned: true }), ["ILS tretmani lica"]);
  const un = await call("os_undo", { token: u.undo || u.undo_token });
  assert.ok(!un.error, un.error);
  assert.equal(note("g-tretmani").pinned, undefined);
  assert.deepEqual(await titles({ client: "ILS", pinned: true }), []);
});

test("os_update page {month}: premešta u mesec, prostor ostaje; '' vraća automatski", async () => {
  const u = await call("os_update", { entity: "page", changes: [{ id: "d-play", set: { month: "2026-11" } }] });
  assert.ok(!u.error, u.error);
  assert.equal(note("d-play").spaceId, DEC);
  assert.ok((await titles({ client: "ILS", month: "2026-11" })).includes("Play Store listings"));
  await call("os_update", { entity: "page", changes: [{ id: "d-play", set: { month: "" } }] });
  assert.equal(note("d-play").month, null);
  assert.ok((await titles({ client: "ILS", month: "current" })).includes("Play Store listings"));
  const bad = await call("os_update", { entity: "page", changes: [{ id: "d-play", set: { month: "2026-13" } }] });
  assert.match(bad.error, /YYYY-MM/);
});

test("os_create page {client: ILS, title}: General ILS-a, tekući mesec; os_undo je briše", async () => {
  const c = await call("os_create", { entity: "page", items: [{ client: "ILS", title: "Test" }] });
  assert.ok(!c.error, c.error);
  const n = db.all("notes").find((x) => x.title === "Test");
  assert.equal(n.spaceId, "k:ils");
  assert.equal(n.month, "2026-12");
  assert.equal(n.privateTo, null);
  assert.ok(n.createdAt > 0);
  assert.equal((await titles({ client: "ILS", month: "current" }))[0], "Test");
  const un = await call("os_undo", { token: c.undo || c.undo_token });
  assert.ok(!un.error, un.error);
  assert.ok(!db.all("notes").some((x) => x.title === "Test"));
});

test("os_create page sa space radi kao do sada (bez month)", async () => {
  const c = await call("os_create", { entity: "page", items: [{ client: "ILS", space: "Decembar 2026", title: "U mesecu" }] });
  assert.ok(!c.error, c.error);
  const n = db.all("notes").find((x) => x.title === "U mesecu");
  assert.equal(n.spaceId, DEC);
  assert.equal(n.month, undefined);
  await call("os_undo", { token: c.undo || c.undo_token });
});

test("page_folder kind invoices i file u folder Fakture, pa undo", async () => {
  const u = await call("os_update", { entity: "page_folder", changes: [{ id: "fv7ygcc6hx", set: { kind: "invoices" } }] });
  assert.ok(!u.error, u.error);
  assert.equal(db.all("noteFolders").find((x) => x.id === "fv7ygcc6hx").kind, "invoices");
  const k = rowsOf(await call("os_find", { entity: "page_folder", where: { client: "ILS", kind: "invoices" } }));
  assert.deepEqual(k.map((x) => x.name), ["Fakture"]);
  const f = await call("os_update", { entity: "file", changes: [{ id: "fil2hiyvymw3vyyff", set: { folder: "Fakture" } }] });
  assert.ok(!f.error, f.error);
  const file = db.all("files").find((x) => x.id === "fil2hiyvymw3vyyff");
  assert.equal(file.folderId, "fv7ygcc6hx");
  assert.equal(file.spaceId, "k:ils");
  await call("os_undo", { token: f.undo || f.undo_token });
  await call("os_undo", { token: u.undo || u.undo_token });
  assert.equal(db.all("noteFolders").find((x) => x.id === "fv7ygcc6hx").kind, undefined);
});

test("page_folder i file: where {client, month}, od najnovijeg", async () => {
  const f = rowsOf(await call("os_find", { entity: "page_folder", where: { client: "ILS" } }));
  assert.deepEqual(f.map((x) => x.name), ["Video", "Fakture"]);
  const fi = rowsOf(await call("os_find", { entity: "file", where: { client: "ILS", month: "2026-11" } }));
  assert.deepEqual(fi.map((x) => x.name), ["google_faktura1.pdf"]);
});
