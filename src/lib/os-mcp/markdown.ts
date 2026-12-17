// Tekst skripte: OS čuva Markdown (md) i iz njega pravi HTML (body) za CRM; mdSig je otisak
// body-ja (public/os-app/notes.js, scriptMd). MCP piše isto: md + body + mdSig, pa OS
// prikazuje md, a CRM body. Kad neko sledeći put menja skriptu u OS-u, body se ponovo
// pravi njegovim editorom.

/* isti otisak kao sig() u notes.js (FNV-1a + dužina) */
export function sig(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36) + "." + s.length;
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ] as string,
  );

const COLORS =
  "gray|brown|orange|yellow|green|blue|purple|pink|red|gray-bg|brown-bg|orange-bg|yellow-bg|green-bg|blue-bg|purple-bg|pink-bg|red-bg";

/* Markdown u redu -> HTML: **b**, *i* / _i_, ~~s~~, `kod`, [tekst](https://…),
   <span data-c="boja">…</span> (boja teksta iz OS-a) */
export function inline(src: string): string {
  const keep: string[] = [];
  const hold = (html: string) => `\u0000${keep.push(html) - 1}\u0000`;
  let s = src.replace(/`([^`\n]+)`/g, (_, c) => hold(`<code>${esc(c)}</code>`));
  s = s.replace(
    /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_, t, h) => hold(`<a href="${esc(h)}">`) + t + hold("</a>"),
  );
  s = s.replace(new RegExp(`<span data-c="(${COLORS})">`, "g"), (_, c) =>
    hold(`<span class="nb-tc" data-c="${c}">`),
  );
  s = s.replace(/<\/span>/g, () => hold("</span>"));
  s = esc(s)
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<b>$1</b>")
    .replace(/__(?=\S)([\s\S]*?\S)__/g, "<b>$1</b>")
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<s>$1</s>")
    .replace(/(^|[^*\w])\*(?=\S)([^*\n]*?\S)\*(?!\w)/g, "$1<i>$2</i>")
    .replace(/(^|[^_\w])_(?=\S)([^_\n]*?\S)_(?!\w)/g, "$1<i>$2</i>")
    .replace(/\n/g, "<br>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, n) => keep[+n]);
}

/* Markdown -> body (HTML) sa istim tagovima kao htmlOf() u notes.js:
   p, h1–h3, ul/ol/li (☐/☑ za zadatke), blockquote, hr, b, i, s, code, a */
export function mdToHtml(md: string): string {
  const lines = String(md || "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  let h = "";
  let list: "ul" | "ol" | null = null;
  let para: string[] = [];
  const flush = () => {
    if (para.length) h += `<p>${inline(para.join("\n"))}</p>`;
    para = [];
  };
  const close = () => {
    if (list) h += `</${list}>`;
    list = null;
  };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    let m: RegExpExecArray | null;
    if (!line.trim()) {
      flush();
      close();
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      close();
      h += "<hr>";
    } else if ((m = /^(#{1,3})\s+(.*)$/.exec(line))) {
      flush();
      close();
      h += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`;
    } else if ((m = /^>\s?(.*)$/.exec(line))) {
      flush();
      close();
      h += `<blockquote>${inline(m[1])}</blockquote>`;
    } else if ((m = /^\s*[-*+]\s+(?:\[([ xX])\]\s+)?(.*)$/.exec(line))) {
      flush();
      if (list !== "ul") {
        close();
        h += "<ul>";
        list = "ul";
      }
      const box = m[1] == null ? "" : m[1] === " " ? "☐ " : "☑ ";
      h += `<li>${box}${inline(m[2])}</li>`;
    } else if ((m = /^\s*(\d+)[.)]\s+(.*)$/.exec(line))) {
      flush();
      if (list !== "ol") {
        close();
        h += +m[1] !== 1 ? `<ol start="${+m[1]}">` : "<ol>";
        list = "ol";
      }
      h += `<li>${inline(m[2])}</li>`;
    } else {
      close();
      para.push(line);
    }
  }
  flush();
  close();
  return h;
}

/* body (HTML) -> čitljiv tekst, za skripte čiji md ne odgovara body-ju */
export function htmlToText(html: string): string {
  return String(html || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<hr\s*\/?>/gi, "\n---\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<h([1-3])[^>]*>/gi, (_, n) => "\n\n" + "#".repeat(+n) + " ")
    .replace(/<(b|strong)>/gi, "**")
    .replace(/<\/(b|strong)>/gi, "**")
    .replace(/<(i|em)>/gi, "_")
    .replace(/<\/(i|em)>/gi, "_")
    .replace(/<\/(p|h[1-6]|blockquote|ul|ol|div)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\n- \n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* tekst skripte za Claude-a: md kad odgovara body-ju (kao u OS editoru), inače iz body-ja */
export function scriptText(d: {
  md?: unknown;
  mdSig?: unknown;
  body?: unknown;
}) {
  const body = typeof d.body === "string" ? d.body : "";
  if (typeof d.md === "string" && d.mdSig === sig(body)) return d.md;
  return htmlToText(body);
}

/* polja skripte za upis teksta (Markdown) */
export function scriptBody(md: string) {
  const text = String(md || "")
    .replace(/\r\n?/g, "\n")
    .trim();
  const body = mdToHtml(text);
  return { md: text ? text + "\n" : "", body, mdSig: sig(body) };
}
