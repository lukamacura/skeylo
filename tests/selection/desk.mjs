/* Desktop: pravo prevlačenje mišem (Chromium i WebKit), nadole/nagore preko blokova,
   pasus→lista i lista→pasus, dupli klik na reč. Očekivano = tekst između dve tačke. */
import { open } from "./harness.mjs";
import { webkit, chromium } from "playwright";

const engines = process.argv.includes("webkit") ? [["WebKit", webkit]] : process.argv.includes("both") ? [["Chromium", chromium], ["WebKit", webkit]] : [["Chromium", chromium]];
let fails = 0;
for (const [name, engine] of engines) {
  const { browser, page, errors } = await open({ mobile: false, engine });
  await page.waitForSelector("#gpBody > .nb");
  await page.waitForTimeout(1200);
  /* koordinate sredine reči wi u bloku bi + tekst između dve tačke (za očekivanje) */
  const pt = (bi, wi, edge) =>
    page.evaluate(
      ([bi, wi, edge]) => {
        const nb = document.querySelectorAll("#gpBody > .nb")[bi],
          t = nb.querySelector(":scope > .nb-t"),
          w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT),
          ws = [];
        let n;
        while ((n = w.nextNode())) {
          const re = /\S+/g;
          let m;
          while ((m = re.exec(n.data))) ws.push([n, m.index, m.index + m[0].length]);
        }
        const [node, s, e] = ws[wi < 0 ? ws.length + wi : wi];
        const r = document.createRange();
        /* tačka na početku (edge 0) ili kraju (1) reči: x malo unutra */
        r.setStart(node, edge ? e - 1 : s);
        r.setEnd(node, edge ? e : s + 1);
        const b = r.getBoundingClientRect();
        return { x: edge ? b.right - 1 : b.left + 1, y: b.top + b.height / 2 };
      },
      [bi, wi, edge],
    );
  const results = [];
  async function drag(label, a, z, expect) {
    await page.mouse.click(5, 5);
    await page.evaluate(() => getSelection().removeAllRanges());
    await page.waitForTimeout(500); // format traka se gasi animacijom
    const A = await pt(...a),
      Z = await pt(...z);
    await page.mouse.move(A.x, A.y);
    await page.mouse.down();
    const N = 25;
    for (let i = 1; i <= N; i++) {
      await page.mouse.move(A.x + ((Z.x - A.x) * i) / N, A.y + ((Z.y - A.y) * i) / N);
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
    await page.waitForTimeout(150);
    const got = await page.evaluate(() => getSelection().toString().replace(/\s+/g, " ").trim());
    const ok = got === expect;
    if (!ok && process.env.LOG) console.log(label, (await page.evaluate(() => window.__seldbg.slice(-25).map((r) => `${r.t} ${r.kind} ${r.msg} ae=${r.ae}${r.stack}`))).join("\n"));
    if (!ok) fails++;
    results.push(`${ok ? "ok " : "XX "} ${label}\n      očekivano: ${JSON.stringify(expect)}\n      dobijeno:  ${JSON.stringify(got)}`);
  }
  /* blokovi: 0 Prvi, 1 Drugi, 2 Treći, 3-5 lista, 6 Pasus posle liste, 7 Peti */
  await drag("unutar bloka (b1 reč 0 → reč 3)", [1, 0, 0], [1, 3, 1], "Drugi pasus je takođe");
  await drag("nadole b0 'nekoliko' → b2 'pre'", [0, 3, 0], [2, 2, 1], "nekoliko reči za selekciju ovde. Drugi pasus je takođe dovoljno dugačak da bude u dva reda na telefonu, sa još malo teksta. Treći pasus pre");
  await drag("NAGORE b2 'pre' → b0 'nekoliko'", [2, 2, 1], [0, 3, 0], "nekoliko reči za selekciju ovde. Drugi pasus je takođe dovoljno dugačak da bude u dva reda na telefonu, sa još malo teksta. Treći pasus pre");
  await drag("pasus → lista: b2 'pasus' → b4 'stavka'", [2, 1, 0], [4, 1, 1], "pasus pre liste, kratak. Prva stavka liste Druga stavka");
  await drag("lista → pasus: b4 'stavka' → b2 'pasus' (nagore)", [4, 1, 1], [2, 1, 0], "pasus pre liste, kratak. Prva stavka liste Druga stavka");
  await drag("lista → pasus ispod: b4 'Druga' → b6 'liste'", [4, 0, 0], [6, 2, 1], "Druga stavka liste Treća stavka liste Pasus posle liste");
  /* dupli klik */
  await page.mouse.click(5, 5);
  const W = await pt(1, 2, 0);
  await page.mouse.dblclick(W.x + 3, W.y);
  await page.waitForTimeout(150);
  const dbl = await page.evaluate(() => getSelection().toString().trim());
  results.push(`${dbl === "je" ? "ok " : "XX "} dupli klik na 'je' → ${JSON.stringify(dbl)}`);
  if (dbl !== "je") fails++;
  console.log(`\n=== ${name} desktop ===\n` + results.join("\n"));
  if (errors.length) console.log("errors", errors);
  await browser.close();
}
process.exitCode = fails ? 1 : 0;
