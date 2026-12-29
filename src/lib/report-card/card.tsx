// Naslovna slika izveštaja (1200×630) za pregled linka na WhatsApp-u, Viberu, Slack-u:
// samo naziv izveštaja, u bojama i fontu klijenta. Novi klijent = novi dizajn u DESIGNS.
// Fontovi su statični izvodi (latinica) istih fontova koje koristi CRM; next/og ne čita woff2.
import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactElement } from "react";
import { ImageResponse } from "next/og";

const W = 1200,
  H = 630;
const asset = (name: string) =>
  readFile(join(process.cwd(), "src/lib/report-card", name));
const uri = (type: string, b: Buffer | string) =>
  `data:${type};base64,${Buffer.from(b).toString("base64")}`;

type Font = {
  name: string;
  data: Buffer;
  weight: 400 | 900;
  style: "normal" | "italic";
};
type Design = (title: string) => Promise<{ el: ReactElement; fonts: Font[] }>;

const clip = (s: string, n: number) =>
  s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s;

/* najveća veličina slova pri kojoj tekst staje u okvir; em = prosečna širina slova */
function fit(
  parts: string[],
  o: { w: number; h: number; max: number; min: number; em: number; lh: number },
) {
  for (let s = o.max; s > o.min; s -= 4) {
    const perLine = o.w / (s * o.em);
    let lines = 0,
      ok = true;
    for (const p of parts) {
      let used = 0;
      lines++;
      for (const word of p.split(" ")) {
        if (word.length > perLine) ok = false;
        if (used && used + 1 + word.length > perLine) {
          lines++;
          used = word.length;
        } else used += (used ? 1 : 0) + word.length;
      }
    }
    if (ok && lines * s * o.lh <= o.h) return s;
  }
  return o.min;
}

/* „Polovina Decembra - Izveštaj“ → dva reda; bez crtice se izdvaja poslednja reč */
function split(title: string): [string, string] {
  const dash = /^(.+?)\s+[-–—·]\s+(.+)$/.exec(title);
  // „16 - Day Report“: broj ispred crtice nije naslov za sebe
  if (dash && /\p{L}{3}/u.test(dash[1])) return [dash[1], dash[2]];
  const i = title.lastIndexOf(" ");
  return i < 0 ? ["", title] : [title.slice(0, i), title.slice(i + 1)];
}

/* Infinity Laser: tamna bordo, orbite, DM Serif sa rose-gold kurzivom */
const ils: Design = async (raw) => {
  const [a, b] = split(clip(raw, 90));
  const [regular, italic, knot] = await Promise.all([
    asset("DMSerifDisplay.ttf"),
    asset("DMSerifDisplay-Italic.ttf"),
    asset("ils-knot.png"),
  ]);
  const size = fit(a ? [a, b] : [b], {
    w: 1010,
    h: 340,
    max: 128,
    min: 44,
    em: 0.5,
    lh: 1.12,
  });
  const bg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
<defs><radialGradient id="g" cx="50%" cy="42%" r="75%"><stop offset="0" stop-color="#54222f"/><stop offset=".55" stop-color="#2a1019"/><stop offset="1" stop-color="#140a0e"/></radialGradient></defs>
<rect width="${W}" height="${H}" fill="url(#g)"/>
<g fill="none" stroke="#e8b4b8">
<circle cx="-90" cy="60" r="470" stroke-opacity=".10" stroke-width="70"/><circle cx="-90" cy="60" r="470" stroke-opacity=".42" stroke-width="1.5"/>
<circle cx="1290" cy="600" r="470" stroke-opacity=".10" stroke-width="70"/><circle cx="1290" cy="600" r="470" stroke-opacity=".42" stroke-width="1.5"/>
<circle cx="600" cy="1010" r="800" stroke-opacity=".12" stroke-width="1.5"/>
</g></svg>`;
  return {
    fonts: [
      { name: "DM", data: regular, weight: 400, style: "normal" },
      { name: "DM", data: italic, weight: 400, style: "italic" },
    ],
    el: (
      <div
        style={{
          width: W,
          height: H,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          backgroundImage: `url(${uri("image/svg+xml", bg)})`,
          fontFamily: "DM",
          fontSize: size,
          lineHeight: 1.12,
          textAlign: "center",
          color: "#fbeeec",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={uri("image/png", knot)}
          width={112}
          height={112}
          alt=""
          style={{ marginBottom: 26 }}
        />
        {a ? (
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              maxWidth: 1060,
            }}
          >
            {a}
          </div>
        ) : null}
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            maxWidth: 1060,
            padding: "0 14px 10px",
            fontStyle: "italic",
            backgroundImage:
              "linear-gradient(100deg,#fbe4df,#e3a7ad 55%,#c9858f)",
            backgroundClip: "text",
            color: "transparent",
          }}
        >
          {b}
        </div>
      </div>
    ),
  };
};

/* Neto: naslov u crvenoj traci iz logotipa (isti oblik i presavijen ugao) */
const neto: Design = async (raw) => {
  const title = clip(raw, 90);
  const rubik = await asset("Rubik-BlackItalic.ttf");
  const size = fit([title], {
    w: 900,
    h: 320,
    max: 150,
    min: 44,
    em: 0.56,
    lh: 1.04,
  });
  const bg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
<defs><linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ed1d26"/><stop offset="1" stop-color="#b11115"/></linearGradient>
<radialGradient id="g" cx="50%" cy="50%" r="70%"><stop offset="0" stop-color="#343434"/><stop offset="1" stop-color="#121212"/></radialGradient></defs>
<rect width="${W}" height="${H}" fill="url(#g)"/>
<path d="M1010,500L1122,494L950,610L942,590Z" fill="#8c0304"/>
<path d="M62,48L1150,112L1153,150L1122,496L98,506L58,120Z" fill="url(#r)"/>
</svg>`;
  return {
    fonts: [{ name: "Rubik", data: rubik, weight: 900, style: "italic" }],
    el: (
      <div
        style={{
          width: W,
          height: H,
          display: "flex",
          backgroundImage: `url(${uri("image/svg+xml", bg)})`,
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 130,
            top: 96,
            width: 940,
            height: 400,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            fontFamily: "Rubik",
            fontWeight: 900,
            fontStyle: "italic",
            fontSize: size,
            lineHeight: 1.04,
            letterSpacing: "-0.02em",
            color: "#fff",
          }}
        >
          {title}
        </div>
      </div>
    ),
  };
};

const DESIGNS: Record<string, Design> = { ils, neto };

export async function reportCard(client: string, title: string) {
  const { el, fonts } = await DESIGNS[client](title);
  return new ImageResponse(el, { width: W, height: H, fonts }).arrayBuffer();
}
