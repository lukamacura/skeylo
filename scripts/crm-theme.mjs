#!/usr/bin/env node
/* Neto CRM = isti CRM kao Infinity Laser (public/crm-app), samo u Neto bojama i fontu.
   Ova skripta iz ILS fajlova pravi public/crm-app/neto/: index.html, app.css, shell.css,
   motion.css, fonts.css i fontove. Dizajn i animacije se menjaju SAMO u ILS fajlovima,
   pa se pokrene `node scripts/crm-theme.mjs` (radi i sama pre svakog `npm run build`).
   Boje: roze ILS paleta → Neto (crna, crvena #e2231a, topla bela). Ostale boje
   (Skeylo narandžasti laser, sive, plave…) ostaju iste. app.js i crm-db.js su zajednički:
   klijenta biraju po <html data-client>. */
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "public/crm-app");
const OUT = join(SRC, "neto");
const NETO_FONTS = join(ROOT, "src/app/(site)/neto/fonts");
const HEAD = (f) =>
  `/* GENERISANO iz public/crm-app/${f} (scripts/crm-theme.mjs). Ne menjati ručno: izmena ide u ILS fajl, pa se skripta pokrene ponovo. */\n`;

/* ---------- boje ---------- */
function rgb2hsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn,
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h =
    mx === r
      ? (g - b) / d + (g < b ? 6 : 0)
      : mx === g
        ? (b - r) / d + 2
        : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hsl2rgb(h, s, l) {
  const k = (n) => (n + h / 30) % 12,
    a = s * Math.min(l, 1 - l),
    f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
}
/* jedna boja ILS palete → Neto; null = ne dira se */
export function neto([r, g, b]) {
  const [h, s, l] = rgb2hsl(r, g, b);
  const rose = s > 0.06 && (h >= 300 || h <= 14);
  if (!rose) return null;
  if (l < 0.2) return hsl2rgb(0, 0, Math.min(0.2, l * 1.2)); // bordo-crna → neutralna crna
  if (l >= 0.8) return hsl2rgb(40, Math.min(s, 1) * 0.18, l); // roze-krem → topla bela
  if (s < 0.25) return hsl2rgb(40, 0.04, l); // prigušena roze → siva
  return hsl2rgb(2, 0.85, 0.33 + (l - 0.3) * 0.62); // roze akcenat → Neto crvena
}
const hex2 = (n) => n.toString(16).padStart(2, "0");
function mapColors(text) {
  // #rgb, #rrggbb, #rrggbbaa (ne u id-jevima: ispred mora biti razmak, zarez, ( ili :)
  text = text.replace(
    /(^|[\s,(:"'=])#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g,
    (m, pre, hx) => {
      const full =
        hx.length === 3 ? hx.replace(/./g, (c) => c + c) : hx.slice(0, 6);
      const out = neto(
        [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)),
      );
      if (!out) return m;
      return (
        pre +
        "#" +
        out.map(hex2).join("") +
        (hx.length === 8 ? hx.slice(6) : "")
      );
    },
  );
  // rgb()/rgba() sa zarezima
  text = text.replace(
    /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(,\s*[^)]+)?\)/g,
    (m, r, g, b, a) => {
      const out = neto([+r, +g, +b]);
      if (!out) return m;
      return a ? `rgba(${out.join(", ")}${a})` : `rgb(${out.join(", ")})`;
    },
  );
  // --tc: 251, 228, 223;  (koristi se kao rgba(var(--tc), x))
  text = text.replace(
    /(--[\w-]+:\s*)(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})(\s*;)/g,
    (m, pre, r, g, b, post) => {
      const out = neto([+r, +g, +b]);
      return out ? pre + out.join(", ") + post : m;
    },
  );
  return text;
}

/* ---------- Neto "metal": crveni sjaj umesto roze-zlatnog; dugmad na njemu dobijaju belo slovo ---------- */
const NETO_METAL = `--metal: linear-gradient(
    115deg,
    #ff5d55 0%,
    #f0332a 34%,
    #d71e16 58%,
    #f0332a 78%,
    #ff5d55 100%
  );`;
function mapMetal(css) {
  css = css.replace(/--metal:\s*linear-gradient\([^;]*\);/, NETO_METAL);
  return css.replace(/\{[^{}]*var\(--metal\)[^{}]*\}/g, (blk) =>
    blk.replace(/(\n\s*color:\s*)#(?:242424|1a1a1a|121212)(\s*;)/g, "$1#fff$2"),
  );
}

/* ---------- font: Rubik (kao Neto ponude) umesto DM Serif + Poppins ---------- */
function mapFonts(css) {
  css = css
    .replace(
      /--f-display:[^;]+;/,
      '--f-display: "Rubik", ui-sans-serif, system-ui, sans-serif;',
    )
    .replace(
      /--f-body:[^;]+;/,
      '--f-body: "Rubik", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;',
    );
  // naslovi: Neto je debeo kurziv; dodaje se na kraj svakog pravila sa display fontom
  return css.replace(
    /\{([^{}]*font-family:\s*var\(--f-display\)[^{}]*)\}/g,
    (m, body) =>
      `{${body.replace(/\s*$/, "")}\n  font-weight: 800;\n  font-style: italic;\n  letter-spacing: -0.015em;\n}`,
  );
}

const FONTS_CSS = `${HEAD("fonts.css").replace("public/crm-app/fonts.css", "src/app/(site)/neto/fonts")}@font-face {
  font-family: "Rubik";
  font-style: normal;
  font-weight: 300 900;
  font-display: swap;
  src: url(/crm-app/neto/fonts/Rubik.woff2) format("woff2");
}
@font-face {
  font-family: "Rubik";
  font-style: italic;
  font-weight: 300 900;
  font-display: swap;
  src: url(/crm-app/neto/fonts/Rubik-Italic.woff2) format("woff2");
}
`;

async function main() {
  await mkdir(join(OUT, "fonts"), { recursive: true });
  for (const f of ["app.css", "shell.css", "motion.css"]) {
    let css = mapColors(await readFile(join(SRC, f), "utf8"));
    if (f !== "motion.css") css = mapMetal(mapFonts(css));
    await writeFile(join(OUT, f), HEAD(f) + css);
  }
  // Kalam (rukopis u skriptama) ostaje kao u ILS-u
  const ilsFonts = await readFile(join(SRC, "fonts.css"), "utf8");
  const kalam = (
    ilsFonts.match(/@font-face\s*\{[^}]*"Kalam"[^}]*\}/g) || []
  ).join("\n");
  await writeFile(join(OUT, "fonts.css"), FONTS_CSS + kalam + "\n");
  for (const f of ["Rubik.woff2", "Rubik-Italic.woff2", "OFL-Rubik.txt"])
    await copyFile(join(NETO_FONTS, f), join(OUT, "fonts", f));

  let html = await readFile(join(SRC, "index.html"), "utf8");
  const swap = (a, b) => {
    if (!html.includes(a)) throw new Error("index.html: nema " + a);
    html = html.split(a).join(b);
  };
  swap('data-client="ils"', 'data-client="neto"');
  swap(
    "<title>Infinity Laser · Skeylo</title>",
    '<title>Neto Market · Skeylo</title>\n<meta name="robots" content="noindex">',
  );
  swap(
    'aria-label="Infinity Laser Studio × Skeylo"',
    'aria-label="Neto Market × Skeylo"',
  );
  for (const f of ["fonts.css", "app.css", "shell.css", "motion.css"])
    swap(`href="/crm-app/${f}"`, `href="/crm-app/neto/${f}"`);
  html = html.replace(
    /<link rel="preload" href="\/os-app\/fonts\/[^"]+" as="font"[^>]*>\n?/g,
    "",
  );
  swap(
    '<link rel="preload" href="/crm-app/app.js" as="script">',
    '<link rel="preload" href="/crm-app/neto/fonts/Rubik-Italic.woff2" as="font" type="font/woff2" crossorigin>\n<link rel="preload" href="/crm-app/neto/fonts/Rubik.woff2" as="font" type="font/woff2" crossorigin>\n<link rel="preload" href="/crm-app/app.js" as="script">',
  );
  html = mapColors(html).replace(
    "<!doctype html>",
    "<!doctype html>\n<!-- GENERISANO iz public/crm-app/index.html (scripts/crm-theme.mjs). Ne menjati ručno. -->",
  );
  await writeFile(join(OUT, "index.html"), html);
  console.log("crm-theme: public/crm-app/neto/ osvežen");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e) => {
    console.error("crm-theme:", e.message);
    process.exit(1);
  });
