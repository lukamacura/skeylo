/* Korak 2: radi ono što radi iOS hvatač. Dupli tap = kursor pa selekcija reči (kao WebKit),
   zatim Selection.extend reč po reč kroz blokove. Posle svakog koraka 100 ms i provera
   da li je kod promenio selekciju, skrol, fokus; log iz probe.js (programske izmene). */
import { open } from "./harness.mjs";

const mobile = process.argv[2] !== "desktop";
const vv = process.argv.includes("vv");
const { browser, page, errors } = await open({ mobile });
await page.waitForSelector("#gpBody > .nb");
await page.waitForTimeout(1200);

await page.evaluate(() => {
  /* reči kao tačke: [blok, čvor, ofset kraja/početka reči] */
  const root = document.getElementById("gpBody");
  const blocks = [...root.querySelectorAll(":scope > .nb")];
  window.__pts = (bi) => {
    const t = blocks[bi].querySelector(":scope > .nb-t");
    const w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
    const out = [];
    let n;
    while ((n = w.nextNode())) {
      const re = /\S+/g;
      let m;
      while ((m = re.exec(n.data))) out.push({ n, s: m.index, e: m.index + m[0].length });
    }
    return out;
  };
  window.__desc = () => {
    const s = getSelection();
    if (!s.rangeCount) return "none";
    const d = (n, o) => {
      const e = n.nodeType === 1 ? n : n.parentElement;
      const nb = e.closest(".nb");
      const bi = nb ? blocks.indexOf(nb) : -1;
      return `b${bi}@${n.nodeType === 3 ? JSON.stringify(n.data.slice(Math.max(0, o - 5), o) + "|" + n.data.slice(o, o + 5)) : e.tagName + ":" + o}`;
    };
    return d(s.anchorNode, s.anchorOffset) + " ⇢ " + d(s.focusNode, s.focusOffset);
  };
  window.__blocks = blocks;
});

const mark = (m) => page.evaluate((m) => window.__seldbg.push({ t: "--", kind: "TEST", msg: m, y: Math.round(scrollY), ae: "", stack: "" }), m);
const results = [];

/* dupli tap na reč u bloku bi, reč wi: prvi tap kursor, drugi selekcija reči */
async function doubleTap(bi, wi) {
  const box = await page.evaluate(
    ([bi, wi]) => {
      const p = window.__pts(bi)[wi];
      const r = document.createRange();
      r.setStart(p.n, p.s);
      r.setEnd(p.n, p.e);
      const b = r.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    },
    [bi, wi],
  );
  await page.touchscreen.tap(box.x, box.y);
  await page.waitForTimeout(350);
  await step(`dupli tap: reč ${wi} u b${bi}`, ([bi, wi]) => {
    const p = window.__pts(bi)[wi];
    getSelection().setBaseAndExtent(p.n, p.s, p.n, p.e);
    return window.__desc();
  }, [bi, wi]);
}
async function step(label, fn, arg) {
  const want = await page.evaluate(fn, arg);
  await page.waitForTimeout(100);
  const got = await page.evaluate(() => ({
    d: window.__desc(),
    y: Math.round(scrollY),
    ae: (() => {
      const a = document.activeElement;
      return a.id ? "#" + a.id : a.className ? "." + String(a.className).split(" ")[0] : a.tagName;
    })(),
    str: getSelection().toString().replace(/\s+/g, " ").slice(0, 60),
  }));
  results.push({ label, ok: got.d === want, want, got: got.d, y: got.y, ae: got.ae, str: got.str });
}

/* hvatač: kraj (focus) ide na kraj/početak reči, blok po blok */
async function drag(dir, fromB, toB) {
  const order = [];
  if (dir > 0) for (let b = fromB; b <= toB; b++) order.push(b);
  else for (let b = fromB; b >= toB; b--) order.push(b);
  for (const bi of order) {
    const n = await page.evaluate((bi) => window.__pts(bi).length, bi);
    const idx = dir > 0 ? [...Array(n).keys()] : [...Array(n).keys()].reverse();
    for (const wi of idx.filter((_, i) => i % 2 === 0)) {
      await step(`extend ${dir > 0 ? "↓" : "↑"} b${bi} w${wi}`, ([bi, wi, dir]) => {
        const p = window.__pts(bi)[wi];
        getSelection().extend(p.n, dir > 0 ? p.e : p.s);
        return window.__desc();
      }, [bi, wi, dir]);
      if (vv) {
        await page.setViewportSize({ width: 393, height: results.length % 2 ? 452 : 659 });
        await page.waitForTimeout(60);
      }
    }
  }
}

await mark("A: dupli tap u b1, hvatač nadole kroz 3 bloka (b1→b4, pasus→lista)");
await doubleTap(1, 3);
await drag(1, 1, 4);
await mark("B: nazad nagore do b1");
await drag(-1, 4, 1);
await page.evaluate(() => getSelection().removeAllRanges()); await page.locator("#gpTitle").tap();
await page.waitForTimeout(400);
await mark("C: dupli tap u b5 (lista), gornji hvatač nagore kroz 3 bloka (lista→pasus)");
await doubleTap(5, 2);
/* gornji hvatač = početak; okrenemo selekciju da je focus na početku, kao kad se vuče gornji */
await step("okreni (focus na početak reči)", () => {
  const s = getSelection();
  const r = s.getRangeAt(0);
  s.setBaseAndExtent(r.endContainer, r.endOffset, r.startContainer, r.startOffset);
  return window.__desc();
});
await drag(-1, 5, 2);

const bad = results.filter((r) => !r.ok);
console.log(`\n=== ${mobile ? "WebKit iPhone" : "Chromium desktop"}${vv ? " + visualViewport" : ""}: ${results.length} koraka, ${bad.length} gde je selekcija posle 100 ms drugačija od postavljene ===`);
for (const r of results)
  console.log(`${r.ok ? "ok " : "XX "} ${r.label.padEnd(34)} y=${r.y} ae=${r.ae}${r.ok ? "" : `\n      postavljeno: ${r.want}\n      posle 100ms: ${r.got}`}`);
const log = await page.evaluate(() => window.__seldbg.filter((r) => r.kind !== "sc").map((r) => `${r.t} ${r.kind} ${r.msg} y=${r.y} ae=${r.ae}${r.stack}`));
console.log("\n=== programske izmene, fokus, skrol, contenteditable (probe.js) ===");
console.log(log.join("\n"));
console.log("errors", errors);
await browser.close();
