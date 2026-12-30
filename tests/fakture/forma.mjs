// Forma, pregled predračuna i PDF delimičnog avansa: pravi fakture.js u WebKit-u nad lokalnom bazom (PGlite).
// Pokretanje: PGLITE_DIR=… node tests/fakture/forma.mjs [folder za slike i PDF]; Playwright je iz tests/selection.
import http from "node:http";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { otvori, seme, rpcOf, root, MIG } from "./baza.mjs";
const { webkit } = createRequire(root + "/tests/selection/package.json")(
  "playwright",
);
const out = process.argv[2];
const db = await otvori();
await db.exec(MIG);
const s = await seme(db);
const p = await s.predracun(1, "1235430");
const T = { css: "text/css", js: "text/javascript", html: "text/html" };
const srv = http
  .createServer(async (q, r) => {
    const f = path.join(root, "public", q.url.split("?")[0]);
    try {
      let b = await readFile(f);
      if (f.endsWith("index.html"))
        b = String(b).replace(/<script[\s\S]*?<\/script>/g, "");
      r.writeHead(200, {
        "content-type": T[f.split(".").pop()] || "application/octet-stream",
      });
      r.end(b);
    } catch {
      r.writeHead(404).end();
    }
  })
  .listen(0);
await new Promise((r) => srv.once("listening", r));
const browser = await webkit.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
page.setDefaultTimeout(8000);
const pdfs = [];
await page.exposeFunction("t_rpc", async (fn, a) => {
  try {
    return { data: await rpcOf(db)(fn, a), error: null };
  } catch (e) {
    return { data: null, error: { code: e.code, message: e.message } };
  }
});
await page.exposeFunction("t_sel", async (t) => {
  const sub = {
    fakture: ["stavke_fakture", "faktura_id"],
    predracuni: ["stavke_predracuna", "predracun_id"],
  }[t];
  const r = await db.query(
    `select to_jsonb(t)${sub ? ` || jsonb_build_object('stavke', (select coalesce(jsonb_agg(s), '[]') from os.${sub[0]} s where s.${sub[1]} = t.id))` : ""} as r from os.${t} t`,
  );
  return r.rows.map((x) => x.r);
});
await page.exposeFunction(
  "t_pdf",
  (f, b) => void pdfs.push([f, Buffer.from(b)]),
);
await page.goto(`http://localhost:${srv.address().port}/os-app/index.html`);
await page.addScriptTag({ url: "/os-app/fakture-doc.js" });
await page.addScriptTag({ url: "/os-app/fakture.js" });
await page.evaluate(() => {
  document
    .querySelectorAll("#boot,.screen,main")
    .forEach((e) => (e.hidden = true));
  let el = document.querySelector("#fakBody");
  for (; el && el !== document.body; el = el.parentElement) el.hidden = false;
  const from = (t) => {
    const q = {
      select: () => q,
      order: () => q,
      eq: () => q,
      maybeSingle: async () => ({ data: (await t_sel(t))[0], error: null }),
      then: (ok, no) =>
        t_sel(t)
          .then((data) => ({ data, error: null }))
          .then(ok, no),
    };
    return q;
  };
  const storage = {
    from: () => ({
      upload: async (f, b) => (
        await t_pdf(f, [...new Uint8Array(await b.arrayBuffer())]),
        {}
      ),
      remove: async () => ({}),
      download: async () => ({ error: {} }),
    }),
  };
  window.OS = { sb: { from, storage, rpc: (f, a) => t_rpc(f, a) } };
  window.toasts = [];
  const X = {
    esc: (x) =>
      String(x ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`),
    SV: (d, w) =>
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w || 2}">${d}</svg>`,
    toast: (m) => toasts.push(m),
    nav: (h) =>
      location.hash.slice(1) === h ? FK.route(h) : (location.hash = h),
  };
  // Skeylo Finance: raspodela se traži samo kroz paid()
  window.finPaid = [];
  X.fin = () => ({
    paid: async (f) => void finPaid.push(f.broj),
    unpaid: async () => {},
    whyNotUnpaid: () => "",
    invLabel: () => "Rasporedi",
  });
  window.FKX = X;
  window.FK = SKFakture(X);
  addEventListener("hashchange", () => FK.route(location.hash.slice(1)));
});
const go = async (h, sel) => {
  await page.evaluate((h) => (location.hash = h), h);
  await page.waitForSelector(sel);
};
const val = (sel) => page.inputValue(sel);
const txt = (sel) => page.innerText(sel);
const shot = (n) =>
  out && page.screenshot({ path: `${out}/${n}.png`, fullPage: true });
const cena = async (v) => {
  await page.fill("[name=cenaS]", v);
  await page.locator("[name=cenaS]").blur();
};
const rok = () => page.locator("[name=rok_placanja]").isVisible();
const izdaj = async () => {
  await page.click("[data-issue]");
  await page.click(".fk-sheet [type=submit]");
  await page.waitForSelector(".fk-vw");
};
try {
  const mes = [
    ["2026-12-01", "2026-12-31"],
    ["2027-01-01", "2027-01-31"],
    ["2027-02-01", "2027-02-28"],
  ];
  for (const [i, [od, dok]] of mes.entries()) {
    await go("fak-nova~p" + p.id, "[name=avi]");
    assert.equal(await val("[name=datum_prometa_od]"), od);
    assert.equal(await val("[name=datum_prometa_do]"), dok);
    if (i === 0) {
      await cena("411810");
      assert.equal(
        await val("[name=avi]"),
        "411.810,00",
        "podrazumevani iznos",
      );
      await page.click('[data-avq="2"]');
      assert.equal(
        await val("[name=avi]"),
        "411.810,00",
        "1/2 ne prelazi vrednost fakture",
      );
      await cena("1000000");
      await page.click('[data-avq="2"]');
      assert.equal(await val("[name=avi]"), "617.715,00");
      await page.fill("[name=avi]", "1300000");
      assert.match(await txt("#fkMsgs"), /preostalo je 1\.235\.430,00/);
      await page.click('[data-avq="3"]');
      assert.equal(await val("[name=avi]"), "411.810,00");
      assert.match(await txt("#fkTot"), /588\.190,00/);
      // avans pokriva deo: rok ostaje; ceo iznos: rok nestaje; skinut avans: rok se vraća
      const r0 = await val("[name=rok_placanja]");
      assert.ok(r0 && (await rok()), "delimičan avans ima rok");
      await cena("411810");
      assert.equal(await rok(), false, "ceo iznos avansom nema rok");
      await page.waitForFunction(
        () =>
          !/Rok plaćanja/.test(document.querySelector("#fkPrev").textContent),
      );
      await page.locator(".fk-avk").first().click();
      assert.ok(await rok(), "bez avansa rok se vraća");
      assert.equal(await val("[name=rok_placanja]"), r0);
      await page.locator(".fk-avk").first().click();
      assert.equal(await rok(), false);
      await cena("411810");
      await page.fill("[name=datum_izdavanja]", "2026-12-31");
      await shot("forma");
    }
    assert.match(await txt("#fkTot"), /^0,00/);
    await izdaj();
    assert.match(await txt(".fk-ed-hd"), /Plaćeno avansom/i);
    assert.equal(
      await page.locator("[data-act=paid],[data-act=fin]").count(),
      0,
      "plaćena avansom ne traži ni uplatu ni raspodelu",
    );
    assert.deepEqual(await page.evaluate(() => finPaid), []);
  }
  const bez = await db.query(
    "select count(*)::int as n from os.fakture where rok_placanja is null and avans = ukupno and status = 'placena'",
  );
  assert.equal(bez.rows[0].n, 3, "izdate bez roka");
  await go("fak-pr-" + p.id, ".fk-use");
  assert.match(await txt(".fk-side"), /Iskorišćen/i);
  assert.equal(await page.locator(".fk-use a").count(), 3);
  await shot("predracun");
  await page.click("[data-act=prunpaid]");
  await page.waitForFunction(() =>
    toasts.some((t) => /ne može da se vrati/.test(t)),
  );
  let l = await page.evaluate(() => FK.list());
  assert.deepEqual(
    l.map((x) => x.iznos),
    [123543000],
    "prihod je samo uplata po predračunu",
  );
  await go("fak-nova", "[name=cenaS]");
  assert.equal(
    await page.locator("[name=av]").count(),
    0,
    "potrošen predračun se ne nudi",
  );

  // dva predračuna na delimično pokrivenoj fakturi, pa izmena sačuvanog nacrta
  await s.predracun(2, "300000");
  await s.predracun(3, "111810");
  await page.evaluate(() => (FK = SKFakture(FKX)));
  await go("fak-nova~k" + s.kupac, "[name=av]");
  await cena("500000");
  for (const i of [0, 1]) await page.locator(".fk-avk").nth(i).click();
  assert.match(await txt("#fkTot"), /^88\.190,00/);
  await page.click("[data-save]");
  await page.waitForFunction(() => /^#fak-[0-9a-f]{8}-/.test(location.hash));
  assert.match(
    await txt(".fk-avn >> nth=0"),
    /Iskorišćeno\s*0,00/,
    "svoj iznos se ne broji",
  );
  await page.locator("[name=avi]").nth(0).fill("50000");
  assert.match(await txt("#fkTot"), /^(150|338)\./);
  await page.click('[data-avq="1"] >> nth=0');
  await izdaj();
  l = await page.evaluate(() => FK.list());
  assert.ok(
    l.some((x) => x.status === "izdata" && x.iznos === 8819000),
    "za naplatu samo ostatak",
  );

  // nacrt bez roka: posle ponovnog otvaranja rok se vraća kad se avans skine
  const p9 = await s.predracun(9, "100000");
  await page.evaluate(() => (FK = SKFakture(FKX)));
  await go("fak-nova~p" + p9.id, "[name=avi]");
  await cena("100000");
  assert.equal(await rok(), false);
  await page.click("[data-save]");
  await page.waitForFunction(() => /^#fak-[0-9a-f]{8}-/.test(location.hash));
  await page.evaluate(() => (FK = SKFakture(FKX)));
  await page.evaluate(() => FK.route(location.hash.slice(1)));
  await page.waitForSelector("[name=avi]");
  assert.equal(await rok(), false);
  await page.locator(".fk-avk").first().click();
  assert.ok((await rok()) && (await val("[name=rok_placanja]")));
} finally {
  if (errs.length) console.error("greške na strani:", errs);
}
if (out)
  for (const [f, b] of pdfs) await writeFile(`${out}/${path.basename(f)}`, b);
assert.equal(pdfs.length, 4);
assert.deepEqual(errs, []);
await browser.close();
srv.close();
console.log("forma ok");
