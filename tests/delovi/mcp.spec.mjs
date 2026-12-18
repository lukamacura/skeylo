// os_get u delovima (part / outline / footer / section) nad lažnom bazom u memoriji.
// Svih pet dugih polja: page.content, script.text, report.html, client_page.body, lead.notes.
// Pokretanje: npx -y tsx --test tests/delovi/mcp.spec.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { callTool } from "../../src/lib/os-mcp2/tools";
import { Ctx } from "../../src/lib/os-mcp2/ctx";
import { bounds } from "../../src/lib/os-mcp2/parts";
import { createDb, fakeSb, TEAM } from "../kalendar/fake-db.mjs";

/* ---------------- tekstovi ---------------- */

const WORDS =
  "kampanja klijent snimanje montaža oglas publika ponuda čovek žena škola ćevap đak cena popust kreativa poruka sajt prodaja rezultat budžet nedelja".split(
    " ",
  );
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const word = () => WORDS[Math.floor(rnd() * WORDS.length)];
function sentence() {
  const n = 6 + Math.floor(rnd() * 14);
  const w = Array.from({ length: n }, word);
  w[0] = w[0][0].toUpperCase() + w[0].slice(1);
  const r = rnd();
  if (r < 0.12) w.splice(3, 0, "[Dr. Petrović. Link](https://skeylo.com/a b?x=1)");
  else if (r < 0.2) w.splice(2, 0, "![slika. opis](https://cdn.skeylo.com/x.png)");
  else if (r < 0.28) w.splice(4, 0, "**podebljano. jako**");
  return w.join(" ") + (rnd() < 0.8 ? "." : "!");
}
function para(chars) {
  let p = "";
  while (p.length < chars) p += (p ? " " : "") + sentence();
  return p;
}
function body(chars, opt = {}) {
  const out = [];
  let len = 0;
  let k = 0;
  while (len < chars) {
    let b;
    if (opt.table && k % 5 === 3) {
      const rows = ["<!--tbl {\"w\":[1,2]}-->", "| Kanal | Opis. Detalji |", "| --- | --- |"];
      for (let i = 0; i < 12; i++) rows.push(`| Meta ${i}. | ${sentence()} |`);
      b = rows.join("\n");
    } else b = para(300 + Math.floor(rnd() * 900));
    out.push(b);
    len += b.length + 2;
    k++;
  }
  return out.join("\n\n");
}
const SECTIONS = [
  ["#", "Skeylo Performance", 1200],
  ["##", "USPs", 6900],
  ["##", "Social Proof", 5300],
  ["##", "Irresistible Offer", 9000],
  ["##", "Customer Avatar", 6300],
  ["###", "Avatar 1", 6100],
  ["##", "Web Page", 11900],
];
const BIG = SECTIONS.map(([h, t, n]) => `${h} ${t}\n\n${body(n, { table: t === "USPs" })}`).join("\n\n");
const GROUPS = `# Radnja\n\nUvod.\n\n---\n\n## Eksterijer\n\n---\n\n### 1. Nalepnice\n\n${body(600)}\n\n---\n\n### 2. Reklama\n\n${body(600)}\n\n---\n\n## Enterijer\n\n---\n\n### 3. Kasa\n\n${body(600)}\n\n---\n\nNapomena na kraju.`;
const AMBIG = `# Ponuda\n\n${body(800)}\n\n## Avatar kupca\n\n${body(900)}\n\n## Avatar konkurencije\n\n${body(900)}\n\n## Šta nudimo\n\n${body(700)}\n\n---\n\nKraj posle linije.`;
const HUGE_SECTION = `# Plan\n\n${body(2000)}\n\n## Veliki deo\n\n${body(14000)}\n\n### Podnaslov\n\n${body(16000)}\n\n## Posle\n\n${body(2000)}`;
const SHORT = `## Kratko\n\n${body(5000)}`;
const MID = `## Srednje\n\n${body(35000)}`;
const PLAIN = Array.from({ length: 80 }, () => para(560)).join("\n");

const md2html = (md) =>
  md
    .split("\n\n")
    .map((b) => {
      const h = /^(#{1,3}) (.*)$/.exec(b);
      if (h) return `<h${h[1].length}>${h[2]}</h${h[1].length}>`;
      if (b.startsWith("|") || b.startsWith("<!--")) return `<p>${b.replace(/\n/g, "<br>")}</p>`;
      return `<p>${b.replace(/\*\*(.*?)\*\*/g, "<b>$1</b>")}</p>`;
    })
    .join("\n");
const HTML = md2html(SECTIONS.map(([h, t, n]) => `${h} ${t}\n\n${body(n)}`).join("\n\n"));

/* ---------------- baza ---------------- */

const ID = (p, i = 0) => (p + String(i).padStart(2, "0") + "xxxxxxxxxxxxxxxxxxxx").slice(0, 20);
const page = (i, md, title = "Strana " + i) => [
  "notes",
  ID("PG", i),
  { title, md, icon: "📄", folderId: null, parentId: null, spaceId: null, privateTo: null, order: i, createdAt: 1, createdBy: "filip" },
];
const db = createDb({
  cols: ["notes", "scripts", "cpages", "leads", "reports", "reportChunks"],
  seed(S) {
    S(...page(0, BIG, "Skeylo Performance"));
    S(...page(1, AMBIG));
    S(...page(2, HUGE_SECTION));
    S(...page(3, SHORT));
    S(...page(4, MID));
    S(...page(5, GROUPS));
    for (let i = 10; i < 30; i++) S(...page(i, `## Strana ${i}\n\n${body(30000 + i * 300)}`));
    S("scripts", ID("SC"), { title: "VSL", clientId: "ils", body: HTML, status: "write", order: 1, createdAt: 1 });
    S("cpages", ID("CP"), { clientId: "ils", title: "Plan", icon: "📄", body: HTML, order: 1, createdAt: 1 });
    S("leads", ID("LD"), { name: "Firma", notes: PLAIN, createdAt: 1 });
    S("reports", ID("RP"), { clientId: "ils", title: "Izveštaj", chunks: 3, createdAt: 1 });
    const third = Math.ceil(HTML.length / 3);
    for (let i = 0; i < 3; i++)
      S("reportChunks", ID("RC", i), { reportId: ID("RP"), clientId: "ils", i, data: HTML.slice(i * third, (i + 1) * third) });
  },
});
const ctx = (slug = "filip") =>
  new Ctx({
    uid: "u-" + slug,
    slug,
    name: TEAM.find((t) => t.slug === slug).name,
    role: null,
    oauthClient: "claude",
    sb: fakeSb(db, slug),
  });
async function raw(name, a) {
  return (await callTool(name, a, ctx())).text;
}
async function call(name, a) {
  try {
    return JSON.parse(await raw(name, a));
  } catch (e) {
    return { error: e.message };
  }
}

const FOOT = /\n\n(\[(?:part|section) [^\n]*\])$/;
const split = (v) => {
  const m = FOOT.exec(v);
  return m ? { text: v.slice(0, m.index), foot: m[1] } : { text: v, foot: null };
};
/* poziv iz footera ("next: os_get(...)") pretvoren u argumente */
function parseCall(foot) {
  const m = /next: os_get\((.*?)\)(?: ·|\])/.exec(foot);
  if (!m) return null;
  const a = {};
  for (const [, k, v] of m[1].matchAll(/(\w+)=((?:\[[^\]]*\])|(?:"(?:[^"\\]|\\.)*")|\w+)/g))
    a[k] = JSON.parse(/^\d+$/.test(v) ? v : v === "true" ? "true" : v);
  return a;
}
async function readAll(entity, id, field, extra = {}) {
  let a = { entity, ids: [id], ...extra };
  const parts = [];
  for (let guard = 0; guard < 20; guard++) {
    const r = await call("os_get", a);
    assert.ok(!r.error, r.error);
    const { text, foot } = split(r[field]);
    parts.push({ text, foot, v: r[field] });
    const next = foot && parseCall(foot);
    if (!next) break;
    a = next;
  }
  return parts;
}
const full = async (entity, id, field) => (await call("os_get", { entity, ids: [id], max_chars: 60000 }))[field];

/* ---------------- 1–4 ---------------- */

test("1. deo 1 ≤ 20.000 sa footerom: part 1/3, sekcije, tačan next poziv", async () => {
  const r = await call("os_get", { entity: "page", ids: [ID("PG", 0)] });
  assert.ok(!r.error, r.error);
  assert.equal(r.title, "Skeylo Performance");
  assert.ok(r.content.length <= 20000, `deo 1 ima ${r.content.length}`);
  const { foot } = split(r.content);
  assert.ok(foot, "nema footera");
  assert.ok(foot.length < 300, `footer ${foot.length}: ${foot}`);
  assert.match(foot, /^\[part 1\/3 · chars 1–\d+ of \d+ · next: os_get\(entity="page", ids=\["PG00xxxx"\], part=2\) · sections: /);
  assert.match(foot, /"USPs" \(p1\)/);
  assert.match(foot, /"Web Page" \(p3\)/);
  assert.equal(String(BIG.length), /of (\d+)/.exec(foot)[1]);
});

test("2. part=2 i part=3 vraćaju ostatak; spojeni delovi = original, znak po znak", async () => {
  const parts = await readAll("page", ID("PG", 0), "content");
  assert.equal(parts.length, 3);
  assert.equal(parts.map((p) => p.text).join(""), BIG);
  assert.match(parts[2].foot, /^\[part 3\/3 · chars \d+–\d+ of \d+ · next: end/);
  parts.forEach((p) => assert.ok(p.v.length <= 20000));
  // part=2 i direktno
  const r2 = await call("os_get", { entity: "page", ids: [ID("PG", 0)], part: 2 });
  assert.equal(split(r2.content).text, parts[1].text);
});

test("3. part=4 vraća grešku 'part 4 of 3'", async () => {
  const r = await call("os_get", { entity: "page", ids: [ID("PG", 0)], part: 4 });
  assert.match(r.error, /part 4 of 3/);
  const s = await call("os_get", { entity: "page", ids: [ID("PG", 3)], part: 2 });
  assert.match(s.error, /part 2 of 1/);
  assert.match((await call("os_get", { entity: "page", ids: [ID("PG", 0)], part: 0 })).error, /part/);
  assert.match((await call("os_get", { entity: "page", ids: [ID("PG", 0)], max_chars: 100 })).error, /max_chars/);
});

test("4. outline=true: naslovi sa nivoom, dužinom i delom, bez teksta, < 1.500", async () => {
  const r = await call("os_get", { entity: "page", ids: [ID("PG", 0)], outline: true });
  const o = r.content;
  assert.ok(o.length < 1500, `outline ${o.length}`);
  const lines = o.split("\n");
  assert.equal(lines[0], `page.content — ${BIG.length} chars, 3 parts`);
  const b = bounds(BIG, 20000);
  const p = (h) => { const at = BIG.indexOf(h); return b.findIndex((x, i) => i > 0 && at < x); };
  const intro = BIG.slice(0, BIG.indexOf("## USPs")).trimEnd().length;
  assert.match(o, new RegExp(`^# Skeylo Performance \\(p1, ${intro} chars\\)$`, "m"));
  const ca = BIG.slice(BIG.indexOf("## Customer Avatar"), BIG.indexOf("## Web Page")).trimEnd().length;
  assert.match(o, new RegExp(`^## Customer Avatar \\(p${p("## Customer Avatar")}, ${ca} chars\\)$`, "m"));
  assert.match(o, new RegExp(`^### Avatar 1 \\(p${p("### Avatar 1")}, \\d+ chars\\)$`, "m"));
  assert.match(o, /^## Web Page \(p3, \d+ chars\)$/m);
  assert.match(o, /^## USPs \(p1, \d+ chars\)$/m);
  assert.ok(!o.includes("kampanja"), "outline ne sme da ima tekst");
  assert.equal(r.title, "Skeylo Performance");
  // bez naslova: broj delova i prvi red svakog dela
  const l = await call("os_get", { entity: "lead", ids: [ID("LD")], outline: true });
  assert.match(l.notes, /^lead\.notes — no headings, \d+ chars, 3 parts\np1: .{1,80}\np2: /);
  assert.ok(l.notes.length < 1500);
});

/* ---------------- 5–8 ---------------- */

test("5. section po naslovu: tačna sekcija sa ### i prev/next; 'avatar' isto; više naslova → kandidati", async () => {
  const want = BIG.slice(BIG.indexOf("## Customer Avatar"), BIG.indexOf("## Web Page")).trimEnd();
  const a = await call("os_get", { entity: "page", ids: [ID("PG", 0)], section: "Customer Avatar" });
  const { text, foot } = split(a.content);
  assert.equal(text, want);
  assert.ok(text.includes("### Avatar 1"));
  assert.equal(foot, `[section "Customer Avatar" · ${want.length} chars · prev: "Irresistible Offer" · next: "Web Page"]`);
  const b = await call("os_get", { entity: "page", ids: [ID("PG", 0)], section: "avatar" });
  assert.equal(b.content, a.content);
  const c = await call("os_get", { entity: "page", ids: [ID("PG", 0)], section: "CUSTOMER  avatár" });
  assert.equal(c.content, a.content);
  // dvosmisleno
  const d = await call("os_get", { entity: "page", ids: [ID("PG", 1)], section: "avatar" });
  assert.match(d.error, /matches 2 headings: "Avatar kupca" \(p1\), "Avatar konkurencije" \(p1\)/);
  // bez dijakritika, i sekcija staje na ---
  const e = await call("os_get", { entity: "page", ids: [ID("PG", 1)], section: "sta nudimo" });
  assert.ok(split(e.content).text.startsWith("## Šta nudimo"));
  assert.ok(!e.content.includes("Kraj posle linije"));
  // fraza iz teksta kao do sada
  const f = await call("os_get", { entity: "page", ids: [ID("PG", 1)], section: "Kraj posle" });
  assert.equal(split(f.content).text, "Kraj posle linije.");
  assert.match(split(f.content).foot, /^\[section "Kraj posle" · 18 chars · prev: "Šta nudimo" · next: none\]$/);
  // --- posle koga odmah ide podnaslov ne završava grupu; --- pa običan tekst završava
  const gr = await call("os_get", { entity: "page", ids: [ID("PG", 5)], section: "eksterijer" });
  const gt = split(gr.content).text;
  assert.equal(gt, GROUPS.slice(GROUPS.indexOf("## Eksterijer"), GROUPS.indexOf("---\n\n## Enterijer")).trimEnd());
  assert.ok(gt.includes("### 1. Nalepnice") && gt.includes("### 2. Reklama"));
  assert.equal(split(gr.content).foot, `[section "Eksterijer" · ${gt.length} chars · prev: "Radnja" · next: "Enterijer"]`);
  const en = split((await call("os_get", { entity: "page", ids: [ID("PG", 5)], section: "enterijer" })).content);
  assert.ok(en.text.includes("### 3. Kasa") && !en.text.includes("Napomena na kraju"));
  const ol = (await call("os_get", { entity: "page", ids: [ID("PG", 5)], outline: true })).content;
  assert.match(ol, new RegExp(`^## Eksterijer \\(p1, ${gt.length} chars\\)$`, "m"));
  const g = await call("os_get", { entity: "page", ids: [ID("PG", 1)], section: "nema ovoga" });
  assert.equal(g.section, "'nema ovoga' not found");
  assert.equal(g.content, undefined);
});

test("6. sekcija od 30k: section + part=1 i part=2", async () => {
  const want = HUGE_SECTION.slice(HUGE_SECTION.indexOf("## Veliki deo"), HUGE_SECTION.indexOf("## Posle")).trimEnd();
  assert.ok(want.length > 28000);
  const parts = await readAll("page", ID("PG", 2), "content", { section: "veliki deo" });
  assert.equal(parts.length, 2);
  assert.equal(parts.map((p) => p.text).join(""), want);
  assert.match(parts[0].foot, /^\[section "Veliki deo" · part 1\/2 · chars 1–\d+ of \d+ · next: os_get\(entity="page", ids=\["PG02xxxx"\], section="veliki deo", part=2\) · prev section: "Plan" · next section: "Posle"\]$/);
  assert.match(parts[1].foot, /part 2\/2 .* next: end/);
  parts.forEach((p) => assert.ok(p.v.length <= 20000));
});

test("7. tekst ispod 20.000: odgovor identičan, bez footera", async () => {
  const r = await call("os_get", { entity: "page", ids: [ID("PG", 3)] });
  assert.equal(r.content, SHORT);
  const w = await raw("os_get", { entity: "page", ids: [ID("PG", 3)] });
  assert.ok(!w.includes("[part "));
});

test("8. max_chars=40000 na tekstu od 35k: jedan deo", async () => {
  assert.ok(MID.length > 34000 && MID.length < 40000);
  const r = await call("os_get", { entity: "page", ids: [ID("PG", 4)], max_chars: 40000 });
  assert.equal(r.content, MID);
  const d = await call("os_get", { entity: "page", ids: [ID("PG", 4)] });
  assert.match(split(d.content).foot, /part 1\/2 .*max_chars|part 1\/2/);
  assert.ok(!/max_chars/.test(split(d.content).foot), "podrazumevani max_chars se ne piše u poziv");
});

/* ---------------- 9 ---------------- */

const LINK = /!?\[[^\]\n]*\]\([^)\n]*\)|<[^<>\n]{1,400}>/g;
function checkCuts(t, b) {
  const lineStart = (c) => c === 0 || t[c - 1] === "\n";
  for (const c of b.slice(1, -1)) {
    const ctx = JSON.stringify(t.slice(Math.max(0, c - 30), c) + "‖" + t.slice(c, c + 30));
    assert.ok(/\s/.test(t[c - 1]) || /\s/.test(t[c]) || t[c - 1] === ">", "usred reči: " + ctx);
    for (const m of t.matchAll(/\*\*[^*\n]{1,300}\*\*/g))
      assert.ok(!(m.index < c && c < m.index + m[0].length), "usred bolda: " + ctx);
    for (const m of t.matchAll(LINK))
      assert.ok(!(m.index < c && c < m.index + m[0].length), "usred linka/taga: " + ctx);
    const ls = t.lastIndexOf("\n", c - 1) + 1;
    const line = t.slice(ls, t.indexOf("\n", c) < 0 ? t.length : t.indexOf("\n", c));
    if (/^\s*\|/.test(line)) assert.ok(lineStart(c), "usred reda tabele: " + ctx);
  }
}
test("9. nijedan deo ne staje usred reči, linka, slike ili reda tabele", async () => {
  for (const t of [BIG, HUGE_SECTION, PLAIN, MID])
    for (const max of [2000, 3333, 5000, 8000, 20000]) {
      const b = bounds(t, max);
      assert.equal(b[0], 0);
      assert.equal(b[b.length - 1], t.length);
      for (let i = 1; i < b.length; i++) {
        assert.ok(b[i] > b[i - 1]);
        assert.ok(b[i] - b[i - 1] <= max - 320, `deo ${b[i] - b[i - 1]} > ${max - 320}`);
      }
      assert.deepEqual(bounds(t, max), b, "isti tekst → iste granice");
      checkCuts(t, b);
    }
  // tabela ostaje cela kad može: nijedan rez unutar tabele za max 20000
  const b = bounds(BIG, 20000);
  for (const c of b.slice(1, -1)) {
    const before = BIG.slice(0, c).split("\n").slice(-2).join("\n");
    assert.ok(!/^\|/m.test(BIG.slice(c, c + 1)) || !/\|\s*$/.test(before), "tabela presečena");
  }
  // HTML (izveštaj): rez posle bloka ili ispred naslova, nikad u tagu
  const h = bounds(HTML, 8000);
  checkCuts(HTML, h);
  for (const c of h.slice(1, -1)) assert.ok(/(<\/p>|<\/h\d>|\n)$/.test(HTML.slice(0, c)) || HTML.slice(c).startsWith("<h"), JSON.stringify(HTML.slice(c - 20, c + 20)));
});

/* ---------------- 10 ---------------- */

test("10. isto za svih pet polja: script.text, report.html, page.content, client_page.body, lead.notes", async () => {
  const cases = [
    ["page", ID("PG", 0), "content"],
    ["script", ID("SC"), "text"],
    ["report", ID("RP"), "html"],
    ["client_page", ID("CP"), "body"],
    ["lead", ID("LD"), "notes"],
  ];
  for (const [entity, id, field] of cases) {
    // report.html je "teško" polje: dolazi samo kad se traži u fields, pa ga nosi i next poziv
    const ex = entity === "report" ? { fields: ["html"] } : {};
    const whole = (await call("os_get", { entity, ids: [id], max_chars: 60000, ...ex }))[field];
    assert.ok(whole.length > 40000 && whole.length <= 60000, `${entity} ${whole.length}`);
    assert.ok(!FOOT.test(whole), `${entity}: 60000 je jedan deo`);
    const parts = await readAll(entity, id, field, ex);
    assert.ok(parts.length >= 3, `${entity}: ${parts.length} delova`);
    assert.equal(parts.map((p) => p.text).join(""), whole, entity);
    parts.forEach((p, i) => {
      assert.ok(p.v.length <= 20000, `${entity} deo ${i + 1}: ${p.v.length}`);
      assert.ok(p.foot.length < 300, p.foot);
      assert.ok(p.foot.startsWith(`[part ${i + 1}/${parts.length} · `), p.foot);
      assert.ok(p.foot.includes(`entity="${entity}"`) || i === parts.length - 1, p.foot);
      if (entity === "report" && i < parts.length - 1) assert.ok(p.foot.includes('fields=["html"]'), p.foot);
    });
    const o = await call("os_get", { entity, ids: [id], outline: true, ...ex });
    const oh = entity === "lead" ? "no headings, " : "";
    assert.ok(o[field].startsWith(`${entity}.${field} — ${oh}${whole.length} chars, ${parts.length} parts`), o[field]);
    assert.ok(o[field].length < 1500);
    if (entity !== "lead") {
      const s = await call("os_get", { entity, ids: [id], section: "social proof", ...ex });
      assert.match(split(s[field]).foot, /^\[section "Social Proof" · \d+ chars · prev: "USPs" · next: "Irresistible Offer"\]$/, entity);
    }
  }
});

/* ---------------- 11 ---------------- */

test("11. os_update text_edits i append, pa os_undo, rade nepromenjeno", async () => {
  const id = ID("PG", 4);
  const before = MID;
  const anchor = before.slice(5000, 5040);
  const u = await call("os_update", {
    entity: "page",
    changes: [{ id, text_edits: [{ field: "content", find: anchor, replace: anchor + " UMETNUTO" }], append: { field: "content", text: "\n\nDodato na kraj." } }],
  });
  assert.ok(!u.error, u.error);
  const now = null;
  const r = await call("os_get", { entity: "page", ids: [id], max_chars: 60000 });
  assert.ok(r.content.includes(anchor + " UMETNUTO"));
  assert.ok(r.content.trimEnd().endsWith("\n\nDodato na kraj."));
  const un = await call("os_undo", { token: u.undo || u.undo_token });
  assert.ok(!un.error, un.error);
  const back = await call("os_get", { entity: "page", ids: [id], max_chars: 60000 });
  assert.equal(back.content, before);
  void now;
  // skripta: text_edits na tekstu iz drugog dela
  const sc = await full("script", ID("SC"), "text");
  const find = sc.slice(30000, 30030);
  const s1 = await call("os_update", { entity: "script", changes: [{ id: ID("SC"), text_edits: [{ field: "text", find, replace: find.toUpperCase() }] }] });
  assert.ok(!s1.error, s1.error);
  assert.ok((await full("script", ID("SC"), "text")).includes(find.toUpperCase()));
  assert.ok(!(await call("os_undo", { token: s1.undo || s1.undo_token })).error);
  assert.equal(await full("script", ID("SC"), "text"), sc);
});

/* ---------------- 12 ---------------- */

test("12. više ids (do 20): svako dugo polje ima svoj footer i svoj next", async () => {
  const ids = Array.from({ length: 20 }, (_, i) => ID("PG", 10 + i));
  const w = await raw("os_get", { entity: "page", ids });
  const r = JSON.parse(w);
  assert.equal(r.records.length, 20);
  assert.ok(w.length < 70000, `odgovor ${w.length}`);
  for (const rec of r.records) {
    const { text, foot } = split(rec.content);
    assert.ok(foot, rec.id);
    assert.ok(foot.includes(`ids=["${rec.id}"]`), foot);
    const next = parseCall(foot);
    assert.equal(next.part, 2);
    assert.ok(next.max_chars >= 2000 && next.max_chars < 20000, foot);
    assert.ok(rec.content.length <= next.max_chars);
    // nastavak preko poziva iz footera daje ostatak
    const all = await readAll("page", rec.id, "content", { max_chars: next.max_chars });
    assert.equal(all[0].text, text);
    const wholeText = (await full("page", rec.id, "content"));
    assert.equal(all.map((p) => p.text).join(""), wholeText);
  }
  // dva zapisa staju u budžet: podrazumevanih 20000 po polju
  const two = await call("os_get", { entity: "page", ids: [ID("PG", 0), ID("PG", 3)] });
  assert.match(split(two.records[0].content).foot, /^\[part 1\/3 /);
  assert.equal(two.records[1].content, SHORT);
  // dvosmislena sekcija u više zapisa je napomena, ne greška
  const m = await call("os_get", { entity: "page", ids: [ID("PG", 1), ID("PG", 0)], section: "avatar" });
  assert.match(m.records[0].section, /matches 2 headings/);
  assert.ok(m.records[1].content.startsWith("## Customer Avatar"));
});
