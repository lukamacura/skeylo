/* Regresija editora posle prelaska na jedan contenteditable: kucanje, Enter, spajanje,
   prečice, slash, bold, brisanje/kopiranje preko blokova, undo, Cmd+A, naslov, liste,
   tabela, zadatak, kod, autosave, selekcija koja stoji.
   node edit.mjs [chromium|webkit|mobile|all] [filter] */
import { open, launch } from "./harness.mjs";
import { webkit, chromium } from "playwright";

const which = process.argv[2] || "all";
const ROOT = process.env.ROOT || "gpBody";
const PATH = ROOT === "gpBody" ? "/os#g-tnote1" : "/os#s-tscript1";
const filter = process.argv[3] || "";
const RUNS = {
  chromium: { name: "Chromium desktop", engine: chromium, mobile: false },
  webkit: { name: "WebKit desktop", engine: webkit, mobile: false },
  mobile: { name: "WebKit iPhone", engine: webkit, mobile: true },
};
const runs = which === "all" ? Object.values(RUNS) : [RUNS[which]];
let total = 0,
  failed = 0;

for (const R of runs) {
  const browser = await launch(R.engine);
  const MOD = "Meta";
  console.log(`\n=== ${R.name} ===`);
  const T = [];
  const test = (name, fn, opt = {}) => T.push({ name, fn, ...opt });

  /* ---------- pomoćne ---------- */
  const H = (page) => ({
    st: () =>
      page.evaluate(() => {
        const root = document.getElementById(ROOT);
        const bs = [...root.querySelectorAll(":scope > .nb")];
        const s = getSelection();
        let caret = null;
        if (s.rangeCount) {
          const e = s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement;
          const nb = e.closest(".nb");
          const t = e.closest(".nb-t, .tb-c");
          if (nb && t) {
            const r = document.createRange();
            r.selectNodeContents(t);
            r.setEnd(s.anchorNode, s.anchorOffset);
            caret = { b: bs.indexOf(nb), off: r.toString().length };
          }
        }
        const a = document.activeElement;
        return {
          bl: bs.map((b) => [b.dataset.t + (b.dataset.l && b.dataset.l !== "0" ? ":" + b.dataset.l : ""), (b.querySelector(":scope > .nb-t") || b).innerText.replace(/\u200b/g, "").replace(/\n$/, "")]),
          html: bs.map((b) => (b.querySelector(":scope > .nb-t") || {}).innerHTML || ""),
          caret,
          sel: s.toString().replace(/\u200b/g, ""),
          collapsed: s.isCollapsed,
          ae: a.id ? "#" + a.id : a.className ? "." + String(a.className).split(" ")[0] : a.tagName,
        };
      }),
    pt: (bi, wi, edge) =>
      page.evaluate(
        ([bi, wi, edge]) => {
          const nb = document.querySelectorAll("#" + ROOT + " > .nb")[bi],
            t = nb.querySelector(":scope > .nb-t") || nb,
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
          r.setStart(node, edge ? e - 1 : s);
          r.setEnd(node, edge ? e : s + 1);
          const b = r.getBoundingClientRect();
          return { x: edge ? b.right - 1 : b.left + 1, y: b.top + b.height / 2 };
        },
        [bi, wi, edge],
      ),
    /* test postavlja selekciju (kao da je korisnik označio), ne app */
    select: (a, z) =>
      page.evaluate(
        ([a, z]) => {
          const P = ([bi, wi, edge]) => {
            const t = document.querySelectorAll("#" + ROOT + " > .nb")[bi].querySelector(":scope > .nb-t");
            const w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT),
              ws = [];
            let n;
            while ((n = w.nextNode())) {
              const re = /\S+/g;
              let m;
              while ((m = re.exec(n.data))) ws.push([n, m.index, m.index + m[0].length]);
            }
            const [node, s, e] = ws[wi < 0 ? ws.length + wi : wi];
            return [node, edge ? e : s];
          };
          const root = document.getElementById(ROOT);
          if (document.activeElement !== root) root.focus({ preventScroll: true });
          const A = P(a),
            Z = P(z);
          getSelection().setBaseAndExtent(A[0], A[1], Z[0], Z[1]);
        },
        [a, z],
      ),
  });
  const tap = async (page, p) => (R.mobile ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y));
  async function place(page, bi, wi, edge) {
    await page.evaluate((bi) => {
      const b = document.querySelectorAll("#" + ROOT + " > .nb")[bi].getBoundingClientRect();
      if (b.top < 80 || b.bottom > innerHeight - 120) scrollBy(0, b.top - innerHeight / 3);
    }, bi);
    await page.waitForTimeout(100);
    const p = await H(page).pt(bi, wi, edge);
    /* tap na telefonu poravna kursor na granicu reči: za kraj reda tapni malo iza teksta */
    if (R.mobile && edge && wi === -1) p.x += 6;
    await tap(page, p);
    await page.waitForTimeout(250);
  }
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /* ---------- testovi ---------- */
  test("kucanje na kraju bloka", async (page, h, base) => {
    await place(page, 0, -1, 1);
    await page.keyboard.type(" X1");
    const s = await h.st();
    return [s.bl[0][1] === base.bl[0][1] + " X1" && eq(s.bl.slice(1), base.bl.slice(1)), s.bl[0][1]];
  });
  test("tap/klik stavlja kursor, fokus na editor", async (page, h) => {
    await place(page, 1, 2, 1);
    const s = await h.st();
    return [s.caret && s.caret.b === 1 && s.caret.off === "Drugi pasus je".length && s.ae === "#" + ROOT + "", JSON.stringify(s.caret) + " " + s.ae];
  });
  test("Enter deli blok, kucanje ide u novi", async (page, h, base) => {
    await place(page, 1, 1, 1);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(100);
    await page.keyboard.type("Y");
    const s = await h.st();
    return [s.bl.length === base.bl.length + 1 && s.bl[1][1] === "Drugi pasus" && s.bl[2][1].startsWith("Y") && s.bl[2][1].includes("je takođe"), JSON.stringify(s.bl.slice(1, 3))];
  });
  test("Backspace na početku spaja blokove", async (page, h, base) => {
    await place(page, 1, 1, 1);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(100);
    await page.keyboard.press("Backspace");
    await page.waitForTimeout(100);
    const s = await h.st();
    return [eq(s.bl, base.bl) && s.caret && s.caret.b === 1, JSON.stringify(s.bl[1]) + " " + JSON.stringify(s.caret)];
  });
  test("Enter na kraju pa kucanje u prazan blok", async (page, h, base) => {
    await place(page, 2, -1, 1);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(100);
    await page.keyboard.type("Novi");
    const s = await h.st();
    return [s.bl[2][1] === base.bl[2][1] && eq(s.bl[3], ["p", "Novi"]), JSON.stringify(s.bl.slice(2, 4))];
  });
  test("prečica '- ' pravi listu", async (page, h) => {
    await place(page, 2, -1, 1);
    await page.keyboard.press("Enter");
    await page.keyboard.type("- ab");
    await page.waitForTimeout(100);
    const s = await h.st();
    return [eq(s.bl[3], ["ul", "ab"]), JSON.stringify(s.bl[3])];
  });
  test("'/' otvara slash meni, Escape zatvara", async (page, h) => {
    await place(page, 2, -1, 1);
    await page.keyboard.press("Enter");
    await page.keyboard.type("/");
    await page.waitForTimeout(200);
    const open1 = await page.evaluate(() => { const e = document.querySelector(".nslash"); return !!e && !e.hidden && getComputedStyle(e).display !== "none"; });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    const open2 = await page.evaluate(() => { const e = document.querySelector(".nslash"); return !!e && !e.hidden && getComputedStyle(e).display !== "none"; });
    return [open1 && !open2, `otvoren=${open1} posle Esc=${open2}`];
  });
  test("bold na označenoj reči", async (page, h) => {
    await place(page, 1, 0, 1);
    await h.select([1, 1, 0], [1, 1, 1]);
    await page.waitForTimeout(250);
    if (R.mobile) await page.locator(".nmbar [data-m=b]").tap();
    else await page.keyboard.press(`${MOD}+b`);
    await page.waitForTimeout(150);
    const s = await h.st();
    return [/<b>pasus<\/b>|<strong>pasus<\/strong>/.test(s.html[1]), s.html[1].slice(0, 60)];
  });
  test("brisanje selekcije preko 3 bloka", async (page, h, base) => {
    await place(page, 0, 0, 1);
    await h.select([0, 3, 0], [2, 2, 1]);
    await page.waitForTimeout(150);
    await page.keyboard.press("Backspace");
    await page.waitForTimeout(150);
    const s = await h.st();
    return [s.bl.length === base.bl.length - 2 && s.bl[0][1] === "Prvi pasus ima  liste, kratak." && eq(s.bl.slice(1), base.bl.slice(3)), JSON.stringify(s.bl[0])];
  });
  test("kucanje preko selekcije više blokova", async (page, h, base) => {
    await place(page, 0, 0, 1);
    await h.select([0, 3, 0], [2, 2, 1]);
    await page.waitForTimeout(150);
    await page.keyboard.type("Q");
    await page.waitForTimeout(150);
    const s = await h.st();
    return [s.bl.length === base.bl.length - 2 && s.bl[0][1] === "Prvi pasus ima Q liste, kratak.", JSON.stringify(s.bl[0])];
  });
  test("kopiranje preko blokova (pasus→lista)", async (page, h) => {
    await place(page, 0, 0, 1);
    await h.select([2, 1, 0], [4, 1, 1]);
    await page.waitForTimeout(150);
    const got = await page.evaluate(() => {
      let out = null;
      const f = (e) => (out = e.clipboardData && e.clipboardData.getData("text/plain"));
      window.addEventListener("copy", f);
      const ev = new ClipboardEvent("copy", { clipboardData: new DataTransfer(), bubbles: true, cancelable: true });
      getSelection().anchorNode.parentElement.dispatchEvent(ev);
      window.removeEventListener("copy", f);
      return out;
    });
    return [got === "pasus pre liste, kratak.\nPrva stavka liste\nDruga stavka", JSON.stringify(got)];
  });
  test("undo vraća otkucano", async (page, h, base) => {
    await place(page, 0, -1, 1);
    await page.keyboard.type("Z");
    await page.waitForTimeout(150);
    await page.keyboard.press(`${MOD}+z`);
    await page.waitForTimeout(200);
    const s = await h.st();
    return [s.bl[0][1] === base.bl[0][1], JSON.stringify(s.bl[0])];
  });
  test("Cmd+A: blok, pa ceo dokument", async (page, h, base) => {
    await place(page, 1, 1, 1);
    await page.keyboard.press(`${MOD}+a`);
    const a1 = (await h.st()).sel;
    await page.keyboard.press(`${MOD}+a`);
    const a2 = (await h.st()).sel;
    return [a1 === base.bl[1][1] && a2.startsWith("Prvi pasus") && a2.includes("Poslednji pasus."), JSON.stringify([a1.slice(0, 30), a2.slice(0, 20), a2.slice(-20)])];
  }, { desktop: true });
  test("naslov ↓ ulazi u prvi blok, ↑ vraća u naslov", async (page, h) => {
    await page.locator("#" + (ROOT === "gpBody" ? "gpTitle" : "edTitle") + "").click();
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(100);
    const s1 = await h.st();
    await page.keyboard.press("ArrowUp");
    await page.waitForTimeout(100);
    const s2 = await h.st();
    return [s1.caret && s1.caret.b === 0 && s1.ae === "#" + ROOT + "" && s2.ae === "#" + (ROOT === "gpBody" ? "gpTitle" : "edTitle") + "", `${JSON.stringify(s1.caret)} ${s1.ae} → ${s2.ae}`];
  }, { desktop: true });
  test("Tab uvlači stavku liste", async (page, h) => {
    await place(page, 4, 0, 1);
    await page.keyboard.press("Tab");
    await page.waitForTimeout(100);
    const s = await h.st();
    return [s.bl[4][0] === "ul:1" && s.caret && s.caret.b === 4, JSON.stringify(s.bl[4]) + JSON.stringify(s.caret)];
  }, { desktop: true });
  test("Alt+Backspace na početku bloka spaja, ne gazi strukturu", async (page, h, base) => {
    await place(page, 1, 0, 0);
    await page.keyboard.press("Home");
    await page.keyboard.press("Alt+Backspace");
    await page.waitForTimeout(150);
    const s = await h.st();
    return [s.bl.length === base.bl.length - 1 && s.bl[0][1] === base.bl[0][1] + base.bl[1][1], JSON.stringify(s.bl[0])];
  }, { desktop: true });
  test("tabela: kucanje u ćeliju i Tab", async (page, h) => {
    const c = page.locator("#" + ROOT + " .tb tbody .tb-c").first();
    await c.click();
    await page.keyboard.press("End");
    await page.keyboard.type("X");
    await page.keyboard.press("Tab");
    await page.waitForTimeout(100);
    const r = await page.evaluate(() => {
      const cs = [...document.querySelectorAll("#" + ROOT + " .tb tbody .tb-c")];
      return { t: cs[0].innerText, ae: cs.indexOf(document.activeElement) };
    });
    return [r.t === "jedanX" && r.ae === 1, JSON.stringify(r)];
  }, { desktop: true });
  test("zadatak: klik na kvadratić", async (page, h) => {
    const ck = page.locator("#" + ROOT + " .nb[data-t=todo] .nb-ck");
    await (R.mobile ? ck.tap() : ck.click());
    await page.waitForTimeout(150);
    const done = await page.evaluate(() => document.querySelector("#" + ROOT + " .nb[data-t=todo]").classList.contains("done"));
    return [done, "done=" + done];
  });
  test("kod: kucanje i Enter ostaju u bloku koda", async (page, h, base) => {
    const i = base.bl.findIndex((b) => b[0] === "code");
    await place(page, i, -1, 1);
    await page.keyboard.type("1");
    await page.keyboard.press("Enter");
    await page.keyboard.type("b");
    await page.waitForTimeout(100);
    const s = await h.st();
    return [s.bl.length === base.bl.length && s.bl[i][1] === "kod()1\nb", JSON.stringify(s.bl[i])];
  });
  test("autosave čuva md, a selekcija ga preživi", async (page, h, base, W) => {
    await place(page, 0, -1, 1);
    await page.keyboard.type("S");
    await h.select([1, 1, 0], [3, 1, 1]);
    const before = (await h.st()).sel;
    await page.waitForTimeout(2500);
    const after = (await h.st()).sel;
    const saved = W.some((w) => JSON.stringify(w.body).includes("ovde.S"));
    return [saved && before === after && before.length > 20, `saved=${saved} sel isto=${before === after}`];
  });
  test("selekcija stoji 10 s (bez ijedne programske izmene)", async (page, h) => {
    await place(page, 1, 0, 1);
    await h.select([1, 2, 0], [4, 1, 1]);
    const n0 = await page.evaluate(() => window.__seldbg.length);
    const before = (await h.st()).sel;
    await page.waitForTimeout(10000);
    const after = (await h.st()).sel;
    const app = await page.evaluate((n0) => window.__seldbg.slice(n0).filter((r) => /^(SEL|FOCUS|SCROLLCALL)/.test(r.kind) && /notes\.js/.test(r.stack)).map((r) => r.kind + r.stack), n0);
    return [before === after && !app.length, `isto=${before === after} app=${JSON.stringify(app)}`];
  }, { slow: true });

  for (const t of T) {
    if (filter && !t.name.includes(filter)) continue;
    if (t.desktop && R.mobile) continue;
    total++;
    const { ctx, page, writes, errors } = await open({ mobile: R.mobile, engine: R.engine, browser, path: PATH });
    await page.evaluate((r) => (window.ROOT = r), ROOT);
    let ok = false,
      info = "";
    try {
      await page.waitForSelector("#" + ROOT + " > .nb");
      await page.waitForTimeout(900);
      const h = H(page);
      const base = await h.st();
      [ok, info] = await t.fn(page, h, base, writes);
    } catch (e) {
      info = "IZUZETAK " + String(e).split("\n")[0];
    }
    if (errors.length) {
      ok = false;
      info += " | greške: " + errors.join("; ");
    }
    if (!ok) failed++;
    console.log(`${ok ? "ok " : "XX "} ${t.name}${ok ? "" : "\n      " + info}`);
    await ctx.close();
  }
  await browser.close();
}
console.log(`\n${total - failed}/${total} prošlo`);
process.exitCode = failed ? 1 : 0;
