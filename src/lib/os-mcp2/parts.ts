// Dug tekst u os_get bez tihog sečenja: delovi (part) do max_chars znakova, outline (samo
// naslovi sa veličinom), sekcija po naslovu i footer na kraju dela koji kaže kako dalje.
//
// Granice delova, po prioritetu: ispred naslova, posle ---, posle praznog reda, posle kraja
// rečenice, na početku reda, između reči. Nikad unutar reči, linka/slike, HTML taga ili reda
// tabele; tabela, blok koda i <style> ostaju celi dok god je to moguće. Za HTML (izveštaj):
// ispred <h1>–<h3>, posle <hr>, posle </p>, </div>, </li>… Ista ulazna vrednost uvek daje iste
// granice, a delovi spojeni redom daju tačno originalni tekst.
import { sectionSpan } from "./text";
import { bad, fold } from "./util";

export const MAX_DEFAULT = 20000;
export const MAX_MIN = 2000;
export const MAX_MAX = 60000;
/* mesto za "\n\n" + footer (do 300) unutar max_chars: deo sa footerom nikad nije duži od max_chars */
const FOOT = 320;
export const SEP = "\n\n";

export type Mode = "md" | "html";
export type Head = { lvl: number; title: string; at: number; end: number };
type Struct = {
  mode: Mode;
  heads: Head[];
  cands: number[][]; // cands[k] = mogući rezovi klase k (1 = najbolji), rastuće
  hard: Uint8Array; // rez na poziciji je zabranjen uvek
  soft: Uint8Array; // rez je zabranjen dok postoji drugi
};

const HTML_BLOCK =
  /<\/(p|div|h[1-6]|li|ul|ol|table|tr|section|article|body|blockquote)\s*>/i;
export const modeOf = (t: string): Mode =>
  HTML_BLOCK.test(t) && !/^#{1,6}[ \t]/m.test(t) ? "html" : "md";

const ENT: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
};
/* naslov bez Markdown/HTML oznaka */
const clean = (s: string) =>
  s
    .replace(/<[^>]*>/g, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/&(#39|[a-z]+);/gi, (m, k) => ENT[k.toLowerCase()] ?? m)
    .replace(/[*_`~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

/* poređenje naslova: mala slova, bez dijakritika (č/ć → c…), bez znakova i emojija */
const norm = (s: string) =>
  fold(s)
    .replace(/[^\p{L}\p{N} ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

function mark(arr: Uint8Array, a: number, b: number) {
  for (let c = Math.max(a + 1, 0); c < b && c < arr.length; c++) arr[c] = 1;
}

function sentenceAndWords(t: string, cands: number[][]) {
  const SENT = /[.!?…][)"'”’»\]]*[ \t]+(?=\S)/g;
  for (let m; (m = SENT.exec(t)); ) cands[4].push(m.index + m[0].length);
  for (let i = 1; i < t.length; i++)
    if ((t[i - 1] === " " || t[i - 1] === "\t") && !/\s/.test(t[i]))
      cands[6].push(i);
}

function structMd(t: string): Struct {
  const n = t.length;
  const hard = new Uint8Array(n + 1),
    soft = new Uint8Array(n + 1);
  const cands: number[][] = [[], [], [], [], [], [], []];
  const heads: Omit<Head, "end">[] = [];
  const rules: [number, number][] = []; // [početak, kraj] linije --- ili <hr>
  let fence: number | null = null;
  let table: number | null = null;
  let prev: { s: string; rule: boolean } | null = null;
  const closeTable = (a: number) => {
    if (table !== null) mark(soft, table, a - 1);
    table = null;
  };
  for (let a = 0; ; ) {
    let b = t.indexOf("\n", a);
    if (b < 0) b = n;
    const s = t.slice(a, b);
    if (a > 0) cands[5].push(a);
    const isFence = /^\s*(```|~~~)/.test(s);
    let rule = false;
    if (fence !== null) {
      if (isFence) {
        mark(soft, fence, b);
        fence = null;
      }
    } else if (isFence) {
      closeTable(a);
      fence = a;
      if (a > 0 && prev && !prev.s.trim()) cands[3].push(a);
    } else {
      if (/^\s*\|/.test(s) || /^\s*<!--\s*tbl/.test(s)) {
        mark(hard, a, b + 1);
        if (table === null) table = a;
      } else closeTable(a);
      const h = /^(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(s);
      rule = /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(s);
      if (h && clean(h[2]))
        heads.push({ lvl: h[1].length, title: clean(h[2]), at: a });
      if (rule) rules.push([a, b]);
      if (a > 0) {
        if (h) cands[1].push(a);
        if (prev?.rule) cands[2].push(a);
        if (prev && !prev.s.trim() && s.trim()) cands[3].push(a);
      }
    }
    prev = { s, rule };
    if (b >= n) break;
    a = b + 1;
  }
  if (fence !== null) mark(soft, fence, n);
  if (table !== null) mark(soft, table, n);
  // link, slika, [@Naslov](#g-id), HTML tag ili komentar (boje, <!--tbl-->), **bold**, `kod`: nikad unutra
  const HARD =
    /!?\[[^\]\n]*\]\([^)\n]*\)|<!--[\s\S]*?-->|<[^<>\n]{1,400}>|\*\*[^*\n]{1,300}\*\*|`[^`\n]{1,300}`/g;
  for (let m; (m = HARD.exec(t)); ) mark(hard, m.index, m.index + m[0].length);
  sentenceAndWords(t, cands);
  for (const c of cands) c.sort((x, y) => x - y);
  return { mode: "md", heads: withEnds(heads, rules, t), cands, hard, soft };
}

function structHtml(t: string): Struct {
  const n = t.length;
  const hard = new Uint8Array(n + 1),
    soft = new Uint8Array(n + 1);
  const cands: number[][] = [[], [], [], [], [], [], []];
  const heads: Omit<Head, "end">[] = [];
  const rules: [number, number][] = []; // [početak, kraj] linije --- ili <hr>
  const H = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi;
  for (let m; (m = H.exec(t)); ) {
    const title = clean(m[2]);
    if (title) heads.push({ lvl: +m[1], title, at: m.index });
    if (m.index > 0) cands[+m[1] <= 3 ? 1 : 3].push(m.index);
  }
  const HR = /<hr\b[^>]*>/gi;
  for (let m; (m = HR.exec(t)); ) {
    rules.push([m.index, m.index + m[0].length]);
    cands[2].push(m.index + m[0].length);
  }
  const END =
    /<\/(p|div|li|ul|ol|table|section|article|blockquote|h[1-6])\s*>/gi;
  for (let m; (m = END.exec(t)); ) cands[3].push(m.index + m[0].length);
  for (let i = 1; i < n; i++) if (t[i - 1] === "\n") cands[5].push(i);
  const KEEP = /<(style|script|table|pre)\b[\s\S]*?<\/\1\s*>/gi;
  for (let m; (m = KEEP.exec(t)); ) mark(soft, m.index, m.index + m[0].length);
  const ROW = /<tr\b[\s\S]*?<\/tr\s*>/gi;
  for (let m; (m = ROW.exec(t)); ) mark(hard, m.index, m.index + m[0].length);
  const TAG = /<!--[\s\S]*?-->|<[^<>]{1,2000}>|&#?\w{1,10};/g;
  for (let m; (m = TAG.exec(t)); ) mark(hard, m.index, m.index + m[0].length);
  sentenceAndWords(t, cands);
  for (const c of cands) c.sort((x, y) => x - y);
  return { mode: "html", heads: withEnds(heads, rules, t), cands, hard, soft };
}

/* sekcija traje do sledećeg naslova istog ili višeg nivoa ili do ---. Izuzetak: --- posle
   koga odmah dolazi njen podnaslov ("## Eksterijer", ---, "### 1. …") je samo razdelnik
   unutar sekcije, inače bi grupa imala samo naslov. */
function withEnds(
  hs: Omit<Head, "end">[],
  rules: [number, number][],
  t: string,
): Head[] {
  const n = t.length;
  return hs.map((h, i) => {
    let end = n;
    for (let j = i + 1; j < hs.length; j++)
      if (hs[j].lvl <= h.lvl) {
        end = hs[j].at;
        break;
      }
    for (const [ra, rb] of rules) {
      if (ra <= h.at) continue;
      if (ra >= end) break;
      const g = hs.find((x) => x.at > ra);
      const sub = g && g.lvl > h.lvl && !t.slice(rb, g.at).trim();
      if (!sub) {
        end = ra;
        break;
      }
    }
    return { ...h, end };
  });
}

/* struktura se računa jednom po tekstu (os_get za više polja i delova istog teksta) */
const cache = new Map<string, Struct>();
function struct(t: string): Struct {
  let s = cache.get(t);
  if (!s) {
    s = modeOf(t) === "html" ? structHtml(t) : structMd(t);
    if (cache.size >= 8) cache.clear();
    cache.set(t, s);
  }
  return s;
}

/* poslednji dozvoljen rez klase k u [lo, hi] */
function last(S: Struct, k: number, lo: number, hi: number, soft: boolean) {
  const c = S.cands[k];
  let l = 0,
    r = c.length;
  while (l < r) {
    const m = (l + r) >> 1;
    if (c[m] <= hi) l = m + 1;
    else r = m;
  }
  for (let i = l - 1; i >= 0 && c[i] >= lo; i--) {
    const p = c[i];
    if (!S.hard[p] && !(soft && S.soft[p])) return p;
  }
  return -1;
}

const PASSES: { cls: number[]; min: number; soft: boolean }[] = [
  { cls: [1, 2, 3, 4, 5, 6], min: 0.5, soft: true },
  { cls: [1, 2, 3, 4, 5, 6], min: 0, soft: true },
  { cls: [5, 6], min: 0, soft: false },
];

/* granice delova [0, b1, …, n]; tekst do max ostaje jedan deo */
export function bounds(t: string, max: number): number[] {
  const n = t.length;
  if (n <= max) return [0, n];
  const S = struct(t);
  const cap = max - FOOT;
  const out = [0];
  let s = 0;
  while (n - s > cap) {
    const e = s + cap;
    let p = -1;
    for (const P of PASSES) {
      const lo = s + 1 + Math.floor(cap * P.min);
      for (const k of P.cls) {
        p = last(S, k, lo, e, P.soft);
        if (p > s) break;
      }
      if (p > s) break;
    }
    if (p <= s) {
      // bez ijednog razmaka u cap znakova (npr. dug URL): seče se na cap, nikad usred para znakova
      p = e;
      const code = t.charCodeAt(p - 1);
      if (code >= 0xd800 && code <= 0xdbff) p--;
    }
    out.push(p);
    s = p;
  }
  out.push(n);
  return out;
}

const partOf = (b: number[], at: number) => {
  let k = 1;
  while (k < b.length - 1 && b[k] <= at) k++;
  return k;
};
const q = (s: string, len = 40) =>
  '"' +
  (s.length > len ? s.slice(0, len - 1) + "…" : s).replace(/"/g, "'") +
  '"';
const top = (S: Struct) => S.heads.filter((h) => h.lvl <= 3);

export type CallArgs = {
  entity: string;
  id: string;
  fields?: string[];
  section?: string;
  max: number;
  colors?: boolean;
};
export function callStr(c: CallArgs, part: number) {
  return (
    `os_get(entity="${c.entity}", ids=["${c.id}"]` +
    (c.fields?.length ? `, fields=${JSON.stringify(c.fields)}` : "") +
    (c.section !== undefined ? `, section=${JSON.stringify(c.section)}` : "") +
    (c.max !== MAX_DEFAULT ? `, max_chars=${c.max}` : "") +
    (c.colors ? ", colors=true" : "") +
    `, part=${part})`
  );
}

function partFooter(S: Struct, b: number[], i: number, c: CallArgs): string {
  const n = b.length - 1;
  const total = b[n];
  const base =
    `[part ${i}/${n} · chars ${b[i - 1] + 1}–${b[i]} of ${total} · next: ` +
    (i < n ? callStr(c, i + 1) : "end");
  const all = top(S).map((h) => ({ h, p: partOf(b, h.at) }));
  if (!all.length) return base + "]";
  let items = all.length > 12 ? all.filter((x) => x.p === i) : all;
  let rest = all.length - items.length;
  const build = () => {
    const list = items.map((x) => `${q(x.h.title, 32)} (p${x.p})`);
    if (rest) list.push(`+${rest} more, outline=true for all`);
    return base + " · sections: " + list.join(", ") + "]";
  };
  let f = build();
  while (f.length > 299 && items.length) {
    items = items.slice(0, -1);
    rest++;
    f = build();
  }
  return f;
}

/* outline=true: samo struktura, ispod ~1.500 znakova i za tekst od 50k */
export function outline(t: string, label: string, max: number): string {
  const S = struct(t);
  const b = bounds(t, max);
  const n = b.length - 1;
  const head = `${label} — ${t.length} chars, ${n} part${n === 1 ? "" : "s"}`;
  const hs = top(S);
  if (!hs.length) {
    const lines = [
      `${label} — no headings, ${t.length} chars, ${n} part${n === 1 ? "" : "s"}`,
    ];
    for (let i = 1; i <= n; i++) {
      const first =
        t
          .slice(b[i - 1], b[i])
          .split("\n")
          .find((l) => l.trim()) || "";
      const pv = clean(first);
      lines.push(`p${i}: ${pv.length > 80 ? pv.slice(0, 79) + "…" : pv}`);
    }
    return lines.join("\n");
  }
  // naslov dokumenta (prvi, obuhvata sve ostale): veličina njegovog uvoda, ne celog teksta
  const title = hs.length > 1 && hs[0].end > hs[hs.length - 1].at;
  const line = (h: Head) =>
    `${"#".repeat(h.lvl)} ${h.title.length > 60 ? h.title.slice(0, 59) + "…" : h.title} (p${partOf(b, h.at)}, ${
      title && h === hs[0]
        ? t.slice(h.at, hs[1].at).trimEnd().length
        : t.slice(h.at, h.end).trimEnd().length
    } chars)`;
  const intro = t.slice(0, hs[0].at).trim()
    ? [`(intro) (p1, ${hs[0].at} chars)`]
    : [];
  let lines = [head, ...intro, ...hs.map(line)];
  if (lines.join("\n").length > 1500) {
    const h2 = hs.filter((h) => h.lvl <= 2);
    const hidden = hs.length - h2.length;
    if (h2.length)
      lines = [
        head,
        ...intro,
        ...h2.map(line),
        ...(hidden
          ? [`(${hidden} ### headings hidden; section="<title>" lists one)`]
          : []),
      ];
  }
  if (lines.join("\n").length > 1500) {
    const keep: string[] = [];
    let len = 0;
    for (const l of lines) {
      if (len + l.length > 1400) break;
      keep.push(l);
      len += l.length + 1;
    }
    keep.push(
      `+${lines.length - keep.length} more headings; section="<title>" reads one`,
    );
    lines = keep;
  }
  return lines.join("\n");
}

export type SectionHit =
  | {
      kind: "one";
      a: number;
      b: number;
      title: string;
      prev?: string;
      next?: string;
    }
  | { kind: "many"; heads: Head[] }
  | null;

/* section: prvo naslov (bez dijakritika, i deo naslova), pa fraza iz teksta kao do sada */
export function findSection(t: string, phrase: string): SectionHit {
  const S = struct(t);
  const qn = norm(phrase);
  if (qn) {
    const exact = S.heads.filter((h) => norm(h.title) === qn);
    let pool = exact.length
      ? exact
      : S.heads.filter((h) => norm(h.title).includes(qn));
    // podnaslov unutar druge pogođene sekcije ne pravi dvosmislenost ("avatar" → Customer Avatar)
    pool = pool.filter(
      (h) => !pool.some((g) => g !== h && g.at < h.at && h.at < g.end),
    );
    if (pool.length > 1) return { kind: "many", heads: pool };
    if (pool.length === 1) {
      const h = pool[0];
      let b = h.end;
      while (b > h.at && /\s/.test(t[b - 1])) b--;
      const prev = [...S.heads]
        .reverse()
        .find((g) => g.at < h.at && g.lvl <= h.lvl);
      const next = S.heads.find((g) => g.at >= h.end && g.lvl <= h.lvl);
      return {
        kind: "one",
        a: h.at,
        b,
        title: h.title,
        prev: prev?.title,
        next: next?.title,
      };
    }
  }
  const sp = sectionSpan(t, phrase);
  if (!sp) return null;
  const hs = top(S);
  const prev = [...hs].reverse().find((g) => g.at < sp[0]);
  const next = hs.find((g) => g.at >= sp[1]);
  return {
    kind: "one",
    a: sp[0],
    b: sp[1],
    title: phrase,
    prev: prev?.title,
    next: next?.title,
  };
}

export type LongOpts = {
  part: number;
  max: number;
  outline: boolean;
  section?: string;
  label: string; // "page.content"
  call: CallArgs;
  single: boolean; // jedan zapis: dvosmislen section je greška, inače napomena
};

/* vrednost dugog polja za os_get; note = napomena umesto teksta (section nije nađen) */
export function longValue(
  t: string,
  o: LongOpts,
): { v?: string; note?: string } {
  if (o.outline) return { v: outline(t, o.label, o.max) };
  const noPart = (n: number): never =>
    bad(
      `part ${o.part} of ${n}: ${o.label} of ${o.call.id} has ${n} part${n === 1 ? "" : "s"}.`,
    );
  if (o.section !== undefined) {
    const hit = findSection(t, o.section);
    if (!hit) return { note: `'${o.section}' not found` };
    if (hit.kind === "many") {
      const b = bounds(t, o.max);
      const msg = `section ${q(o.section)} matches ${hit.heads.length} headings: ${hit.heads
        .map((h) => `${q(h.title, 60)} (p${partOf(b, h.at)})`)
        .join(", ")}. Use the full heading.`;
      if (o.single) bad(msg);
      return { note: msg };
    }
    const st = t.slice(hit.a, hit.b);
    const b = bounds(st, o.max);
    const n = b.length - 1;
    if (o.part > n) noPart(n);
    const nav = (pre: string) =>
      `${pre}: ${hit.prev ? q(hit.prev) : "none"} · ${pre === "prev" ? "next" : "next section"}: ${hit.next ? q(hit.next) : "none"}`;
    if (n === 1)
      return {
        v:
          st +
          SEP +
          `[section ${q(hit.title)} · ${st.length} chars · ${nav("prev")}]`,
      };
    const i = o.part;
    return {
      v:
        st.slice(b[i - 1], b[i]) +
        SEP +
        `[section ${q(hit.title)} · part ${i}/${n} · chars ${b[i - 1] + 1}–${b[i]} of ${st.length} · next: ${
          i < n ? callStr(o.call, i + 1) : "end"
        } · ${nav("prev section")}]`,
    };
  }
  const b = bounds(t, o.max);
  const n = b.length - 1;
  if (o.part > n) noPart(n);
  if (n === 1) return { v: t };
  const i = o.part;
  return {
    v: t.slice(b[i - 1], b[i]) + SEP + partFooter(struct(t), b, i, o.call),
  };
}
