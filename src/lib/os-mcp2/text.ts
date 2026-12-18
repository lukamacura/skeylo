// Dug tekst za Claude-a: čitanje bez boja iz editora, deo teksta (section) i izmena dela
// teksta (text_edits) nad sačuvanim tekstom, tako da boje, bold, liste i sve ostalo oko
// izmene ostane isto.
//
// "Pogled" (View) je tekst koji Claude vidi, sa mapom: za svaki znak pogleda gde je u
// sačuvanom tekstu (-1 = znak koji ne postoji u sačuvanom, npr. ** umesto <b>). Izmena se
// traži u pogledu, svodi na najmanji deo koji se stvarno menja (zajednički početak i kraj
// find/replace se ne diraju) i preko mape primenjuje na sačuvani tekst. Oznake (boje,
// HTML tagovi) unutar izmenjenog dela ostaju na mestu.
import { inline } from "@/lib/os-mcp/markdown";
import { bad } from "./util";

export type View = { text: string; map: number[]; end: number[] };

const COLOR_OPEN = /^<span data-c="[a-z-]+">/;
const COLOR_ANY = /<span data-c="[a-z-]+">|<\/span>/g;

/* Markdown iz OS-a bez <span data-c="…"> oznaka boje */
export function mdView(md: string): View {
  const text: string[] = [],
    map: number[] = [],
    end: number[] = [];
  for (let i = 0; i < md.length; ) {
    const rest = md.slice(i, i + 40);
    const m =
      COLOR_OPEN.exec(rest) ||
      (rest.startsWith("</span>") ? ["</span>"] : null);
    if (m) {
      i += m[0].length;
      continue;
    }
    text.push(md[i]);
    map.push(i);
    end.push(i + 1);
    i++;
  }
  return { text: text.join(""), map, end };
}

export const stripColors = (md: string) => md.replace(COLOR_ANY, "");

const ENT: Record<string, string> = {
  nbsp: " ",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  amp: "&",
  "#39": "'",
};
function entity(s: string): string | null {
  const m = /^&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/i.exec(s);
  if (!m) return null;
  const k = m[1].toLowerCase();
  if (ENT[k] !== undefined) return ENT[k];
  if (k.startsWith("#x")) return String.fromCodePoint(parseInt(k.slice(2), 16));
  if (k.startsWith("#")) return String.fromCodePoint(parseInt(k.slice(1), 10));
  return null;
}

/* HTML (body skripte koja nema Markdown, izveštaj, stranica klijenta) kao Markdown.
   colors = true zadržava boje kao <span data-c="…"> */
export function htmlView(html: string, colors = false): View {
  const text: string[] = [],
    map: number[] = [],
    end: number[] = [];
  const syn = (s: string) => {
    for (const c of s) {
      text.push(c);
      map.push(-1);
      end.push(-1);
    }
  };
  const spans: boolean[] = [];
  const lists: { ol: boolean; n: number }[] = [];
  for (let i = 0; i < html.length; ) {
    const c = html[i];
    if (c === "<") {
      const close = html.indexOf(">", i);
      if (close < 0) {
        text.push(c);
        map.push(i);
        end.push(i + 1);
        i++;
        continue;
      }
      const tag = html.slice(i, close + 1);
      const m = /^<(\/?)([a-z0-9]+)/i.exec(tag);
      const name = m ? m[2].toLowerCase() : "";
      const shut = !!(m && m[1]);
      i = close + 1;
      switch (name) {
        case "br":
          syn("\n");
          break;
        case "hr":
          syn("\n\n---\n\n");
          break;
        case "p":
        case "div":
        case "blockquote":
          syn(shut ? "\n\n" : "\n\n");
          break;
        case "h1":
        case "h2":
        case "h3":
        case "h4":
          syn(shut ? "\n\n" : "\n\n" + "#".repeat(Math.min(3, +name[1])) + " ");
          break;
        case "ul":
        case "ol":
          if (shut) {
            lists.pop();
            syn("\n\n");
          } else {
            const st = /start="(\d+)"/.exec(tag);
            lists.push({ ol: name === "ol", n: st ? +st[1] - 1 : 0 });
          }
          break;
        case "li":
          if (!shut) {
            const l = lists[lists.length - 1];
            const pad = "  ".repeat(Math.max(0, lists.length - 1));
            syn("\n" + pad + (l && l.ol ? `${++l.n}. ` : "- "));
          }
          break;
        case "b":
        case "strong":
          syn("**");
          break;
        case "i":
        case "em":
          syn("_");
          break;
        case "s":
        case "del":
        case "strike":
          syn("~~");
          break;
        case "span":
          if (shut) {
            if (spans.pop() && colors) syn("</span>");
          } else {
            const dc = /data-c="([a-z-]+)"/.exec(tag);
            spans.push(!!dc);
            if (dc && colors) syn(`<span data-c="${dc[1]}">`);
          }
          break;
        default:
          break;
      }
      continue;
    }
    if (c === "&") {
      const e = entity(html.slice(i, i + 12));
      if (e !== null) {
        const len = html.slice(i).indexOf(";") + 1;
        text.push(e);
        map.push(i);
        end.push(i + len);
        i += len;
        continue;
      }
    }
    text.push(c);
    map.push(i);
    end.push(i + 1);
    i++;
  }
  return tidy({ text: text.join(""), map, end });
}

/* bez razmaka na kraju reda, najviše jedan prazan red, bez praznog početka i kraja */
function tidy(v: View): View {
  const t = v.text;
  const keep: boolean[] = new Array(t.length).fill(true);
  // razmaci pre novog reda
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== "\n") continue;
    for (let j = i - 1; j >= 0 && (t[j] === " " || t[j] === "\t"); j--)
      keep[j] = false;
  }
  // najviše dva \n zaredom (razmaci između njih se ne broje)
  let run = 0;
  for (let i = 0; i < t.length; i++) {
    if (!keep[i]) continue;
    if (t[i] === "\n") {
      run++;
      if (run > 2) keep[i] = false;
    } else if (t[i] !== " " && t[i] !== "\t") run = 0;
    else if (run) keep[i] = false; // razmak na početku reda posle praznog reda (uvlačenje iz HTML-a)
  }
  const text: string[] = [],
    map: number[] = [],
    end: number[] = [];
  for (let i = 0; i < t.length; i++)
    if (keep[i]) {
      text.push(t[i]);
      map.push(v.map[i]);
      end.push(v.end[i]);
    }
  // početak i kraj
  let a = 0,
    b = text.length;
  while (a < b && /\s/.test(text[a])) a++;
  while (b > a && /\s/.test(text[b - 1])) b--;
  return {
    text: text.slice(a, b).join(""),
    map: map.slice(a, b),
    end: end.slice(a, b),
  };
}

/* koliko puta se find pojavljuje (bez preklapanja) */
function occurrences(hay: string, needle: string): number[] {
  const out: number[] = [];
  if (!needle) return out;
  for (
    let i = hay.indexOf(needle);
    i >= 0;
    i = hay.indexOf(needle, i + needle.length)
  )
    out.push(i);
  return out;
}

const TAG = /<[^>]*>/g;
const EMPTY_HTML = /<(b|i|s|strong|em|del|span|a|code)(\s[^>]*)?><\/\1>/g;
const EMPTY_MD = /<span data-c="[a-z-]+"><\/span>/g;

export type EditMode = "md" | "html" | "plain";

/* Jedna izmena: vraća nov sačuvani tekst, ili null ako find ne postoji u pogledu. */
export function applyEdit(
  stored: string,
  view: View,
  find: string,
  replace: string,
  mode: EditMode,
): string | null {
  const at = occurrences(view.text, find);
  if (!at.length) return null;
  if (at.length > 1)
    bad(
      `find matches ${at.length} times; include more surrounding text so it matches once.`,
    );
  const pos = at[0];
  // najmanji deo koji se menja
  let p = 0;
  while (p < find.length && p < replace.length && find[p] === replace[p]) p++;
  let s = 0;
  while (
    s < find.length - p &&
    s < replace.length - p &&
    find[find.length - 1 - s] === replace[replace.length - 1 - s]
  )
    s++;
  const a = pos + p,
    b = pos + find.length - s;
  const ins = replace.slice(p, replace.length - s);
  if (a === b && !ins) return stored;
  const conv = (x: string) => (mode === "html" ? inline(x) : x);

  if (a === b) {
    // samo umetanje
    let k: number;
    if (a > 0 && view.map[a - 1] >= 0) k = view.end[a - 1];
    else {
      let j = a;
      while (j < view.map.length && view.map[j] < 0) j++;
      if (j < view.map.length) k = view.map[j];
      else {
        let q = a - 1;
        while (q >= 0 && view.map[q] < 0) q--;
        k = q >= 0 ? view.end[q] : stored.length;
      }
    }
    return clean(stored.slice(0, k) + conv(ins) + stored.slice(k), mode);
  }

  let start = -1,
    stop = -1;
  for (let i = a; i < b; i++)
    if (view.map[i] >= 0) {
      if (start < 0) start = view.map[i];
      stop = Math.max(stop, view.end[i]);
    }
  if (start < 0)
    bad(
      "This edit only changes formatting, which text_edits can't do here. Send the whole text in set instead.",
    );
  const middle = stored.slice(start, stop);
  const tags =
    mode === "plain"
      ? ""
      : (middle.match(mode === "md" ? COLOR_ANY : TAG) || []).join("");
  return clean(
    stored.slice(0, start) + conv(ins) + tags + stored.slice(stop),
    mode,
  );
}

function clean(s: string, mode: EditMode) {
  if (mode === "plain") return s;
  const re = mode === "md" ? EMPTY_MD : EMPTY_HTML;
  let prev;
  do {
    prev = s;
    s = s.replace(re, "");
  } while (s !== prev);
  return s;
}

/* identičan pogled (za obične tekstove i za Markdown pročitan sa colors: true) */
export function plainView(s: string): View {
  const map = Array.from({ length: s.length }, (_, i) => i);
  return { text: s, map, end: map.map((i) => i + 1) };
}

/* section: deo teksta koji sadrži frazu, od naslova (ili ---) pre nje do sledećeg --- ili naslova.
   Naslov je i red koji je ceo podebljan (**THE HOOK**), kako Filip piše skripte. */
const HEAD =
  /^\s*(#{1,6}\s|(<span data-c="[a-z-]+">)?\*\*[^*]+\*\*(<\/span>)?\s*$)/;
const RULE = /^\s*(-{3,}|\*{3,}|_{3,})\s*$/;
export function section(text: string, phrase: string): string | null {
  const s = sectionSpan(text, phrase);
  return s ? text.slice(s[0], s[1]) : null;
}

/* isto kao section, ali vraća [početak, kraj) u tekstu (os_get: footer sa susednim naslovima) */
export function sectionSpan(
  text: string,
  phrase: string,
): [number, number] | null {
  const lines = text.split("\n");
  const f = phrase.toLowerCase();
  let hit = lines.findIndex((l) => l.toLowerCase().includes(f));
  if (hit < 0) {
    // fraza preko više redova
    const flat = text.toLowerCase().indexOf(f);
    if (flat < 0) return null;
    hit = text.slice(0, flat).split("\n").length - 1;
  }
  let a = hit;
  while (a > 0 && !HEAD.test(lines[a]) && !RULE.test(lines[a - 1])) a--;
  if (RULE.test(lines[a])) a++;
  let b = hit + 1;
  while (b < lines.length && !HEAD.test(lines[b]) && !RULE.test(lines[b])) b++;
  const off: number[] = [0];
  for (const l of lines) off.push(off[off.length - 1] + l.length + 1);
  let s = off[a],
    e = Math.min(off[b] - 1, text.length);
  while (s < e && /\s/.test(text[s])) s++;
  while (e > s && /\s/.test(text[e - 1])) e--;
  return [s, e];
}
