"use client";

import { useId, type CSSProperties } from "react";
import { BRAND, type ArtKind, type Product } from "./data";

/* Flat product drawings, no brands, in a 100 × 100 box. They stand in for
   the photos Marko will upload, in the catalogue tiles and in the QC
   "photos" (the same drawing on a grey table with a ruler and a note). */

type ArtProps = {
  kind: ArtKind;
  color: string;
  trim: string;
  /* back: the other side; detail: a close crop for the QC gallery. */
  view?: "front" | "back" | "detail";
  className?: string;
  style?: CSSProperties;
};

const DETAIL_BOX: Record<ArtKind, string> = {
  hoodie: "30 14 40 40",
  sneaker: "46 36 46 46",
  puffer: "32 14 36 36",
  cargo: "18 36 36 36",
  bag: "30 40 40 40",
  tee: "36 18 34 34",
};

export function ProductArt({
  kind,
  color,
  trim,
  view = "front",
  className = "",
  style,
}: ArtProps) {
  const uid = useId().replace(/:/g, "");
  const light = `l${uid}`;
  const box = view === "detail" ? DETAIL_BOX[kind] : "0 0 100 100";
  const back = view === "back";
  return (
    <svg
      viewBox={box}
      className={className}
      style={style}
      aria-hidden
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient id={light} x1="0" y1="0" x2="1" y2="0.3">
          <stop offset="0" stopColor="#fff" stopOpacity="0.16" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.22" />
        </linearGradient>
      </defs>
      {kind === "hoodie" && <Hoodie c={color} t={trim} back={back} l={light} />}
      {kind === "sneaker" && (
        <Sneaker c={color} t={trim} back={back} l={light} />
      )}
      {kind === "puffer" && <Puffer c={color} t={trim} back={back} l={light} />}
      {kind === "cargo" && <Cargo c={color} t={trim} back={back} l={light} />}
      {kind === "bag" && <Bag c={color} t={trim} back={back} l={light} />}
      {kind === "tee" && <Tee c={color} t={trim} back={back} l={light} />}
    </svg>
  );
}

type Part = { c: string; t: string; back: boolean; l: string };

function Hoodie({ c, t, back, l }: Part) {
  const body = "M31 29 Q50 23 69 29 L72 80 Q50 84 28 80 Z";
  const sleeves =
    "M31 29 L18 40 Q12 56 12 76 L21 78 Q22 62 27 50 L31 46 Z M69 29 L82 40 Q88 56 88 76 L79 78 Q78 62 73 50 L69 46 Z";
  const hood = back
    ? "M35 31 Q32 11 50 8 Q68 11 65 31 Q50 38 35 31 Z"
    : "M35 30 Q34 13 50 10 Q66 13 65 30 Q50 35 35 30 Z";
  return (
    <g>
      <path d={sleeves} fill={c} />
      <path d={sleeves} fill={`url(#${l})`} />
      <path
        d="M12 74 L21 76 L21 80 L12 78 Z M88 74 L79 76 L79 80 L88 78 Z"
        fill="#000"
        opacity="0.22"
      />
      <path d={body} fill={c} />
      <path d={body} fill={`url(#${l})`} />
      <path
        d="M28 76 Q50 80 72 76 L72 81 Q50 85 28 81 Z"
        fill="#000"
        opacity="0.2"
      />
      <path d={hood} fill={c} />
      <path d={hood} fill={`url(#${l})`} />
      {back ? (
        <path
          d="M50 9 L50 34"
          stroke="#000"
          strokeOpacity="0.25"
          strokeWidth="0.8"
        />
      ) : (
        <>
          <path
            d="M40 28.5 Q41 17 50 15 Q59 17 60 28.5 Q50 32 40 28.5 Z"
            fill="#000"
            opacity="0.4"
          />
          <path
            d="M45 31 L44 45 M55 31 L56 45"
            stroke={t}
            strokeWidth="1.3"
            strokeLinecap="round"
          />
          <rect x="43.2" y="44.5" width="1.6" height="3" rx="0.5" fill={t} />
          <rect x="55.2" y="44.5" width="1.6" height="3" rx="0.5" fill={t} />
          <path d="M37 58 L63 58 L66 72 L34 72 Z" fill="#000" opacity="0.16" />
          <path
            d="M37 58 L63 58"
            stroke="#000"
            strokeOpacity="0.3"
            strokeWidth="0.7"
          />
        </>
      )}
    </g>
  );
}

function Sneaker({ c, t, back, l }: Part) {
  const upper =
    "M12 64 Q10 50 16 44 L28 40 Q34 38 38 42 L46 50 Q52 54 62 55 Q80 56 88 60 Q93 62 92 64 Z";
  return (
    <g transform={back ? "translate(100 0) scale(-1 1)" : undefined}>
      <ellipse cx="50" cy="80" rx="42" ry="3" fill="#000" opacity="0.25" />
      <path
        d="M8 68 Q8 64 12 64 L88 64 Q95 64 94 70 L93 74 Q92 78 86 78 L14 78 Q8 78 8 73 Z"
        fill="#EFECE2"
      />
      <path
        d="M9 72 L93 72"
        stroke="#000"
        strokeOpacity="0.12"
        strokeWidth="0.8"
      />
      <path
        d="M8 74 Q8 78 14 78 L86 78 Q92 78 93 74 Z"
        fill="#000"
        opacity="0.1"
      />
      <path d={upper} fill={c} />
      <path d={upper} fill={`url(#${l})`} />
      <path d="M34 40 Q36 33 43 34 L47 47 Z" fill={c} />
      <path d="M34 40 Q36 33 43 34 L47 47 Z" fill="#000" opacity="0.08" />
      <path
        d="M16 44 Q24 38 34 40 Q32 44 26 45 Q20 46 16 44 Z"
        fill="#000"
        opacity="0.55"
      />
      <path d="M12 64 Q10 52 15 46 L22 50 Q20 58 22 64 Z" fill={t} />
      <path
        d="M28 61 Q46 51 68 58"
        stroke={t}
        strokeWidth="3.2"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M74 57 Q86 58 91 63 L76 63 Z" fill="#000" opacity="0.08" />
      {[0, 1, 2, 3].map((i) => (
        <path
          key={i}
          d={`M${38 + i * 4.2} ${44 + i * 2.6} l3 -2.4`}
          stroke={t}
          strokeWidth="1.1"
          strokeLinecap="round"
        />
      ))}
    </g>
  );
}

function Puffer({ c, t, back, l }: Part) {
  const body = "M30 27 Q50 21 70 27 L73 82 Q50 86 27 82 Z";
  const sleeves =
    "M30 28 L16 38 Q10 56 11 78 L22 80 Q22 60 28 50 Z M70 28 L84 38 Q90 56 89 78 L78 80 Q78 60 72 50 Z";
  return (
    <g>
      <path d={sleeves} fill={c} />
      <path d={sleeves} fill={`url(#${l})`} />
      {[46, 58, 70].map((y) => (
        <path
          key={y}
          d={`M${y < 50 ? 14 : 12} ${y} L${y < 50 ? 27 : 24} ${y + 1} M${y < 50 ? 86 : 88} ${y} L${y < 50 ? 73 : 76} ${y + 1}`}
          stroke="#000"
          strokeOpacity="0.5"
          strokeWidth="1"
        />
      ))}
      <path d={body} fill={c} />
      <path d={body} fill={`url(#${l})`} />
      {[38, 50, 62, 74].map((y) => (
        <g key={y}>
          <path
            d={`M29 ${y - 5} Q50 ${y - 2} 71 ${y - 5}`}
            stroke="#fff"
            strokeOpacity="0.09"
            strokeWidth="3"
            fill="none"
          />
          <path
            d={`M28.5 ${y} Q50 ${y + 3} 71.5 ${y}`}
            stroke="#000"
            strokeOpacity="0.55"
            strokeWidth="1.1"
            fill="none"
          />
        </g>
      ))}
      <path d="M38 27 L38 17 Q50 14 62 17 L62 27 Q50 31 38 27 Z" fill={c} />
      <path
        d="M38 27 L38 17 Q50 14 62 17 L62 27 Q50 31 38 27 Z"
        fill={`url(#${l})`}
      />
      {!back && (
        <>
          <path d="M50 16 L50 84" stroke={t} strokeWidth="1.1" />
          <rect
            x="48.8"
            y="17"
            width="2.4"
            height="4"
            rx="0.6"
            fill="#BDBDB4"
          />
        </>
      )}
    </g>
  );
}

function Cargo({ c, t, back, l }: Part) {
  const legs = "M28 20 L72 20 L77 88 L56 88 L50 42 L44 88 L23 88 Z";
  return (
    <g>
      <path d={legs} fill={c} />
      <path d={legs} fill={`url(#${l})`} />
      <rect x="28" y="13" width="44" height="7" fill={c} />
      <rect x="28" y="13" width="44" height="7" fill="#000" opacity="0.18" />
      {[33, 45, 55, 67].map((x) => (
        <rect
          key={x}
          x={x}
          y="12"
          width="1.8"
          height="8.5"
          fill="#000"
          opacity="0.25"
        />
      ))}
      <path
        d="M23 83 L44 83 L44 88 L23 88 Z M56 83 L77 83 L77 88 L56 88 Z"
        fill="#000"
        opacity="0.2"
      />
      {!back && (
        <path
          d="M50 20 L50 40"
          stroke="#000"
          strokeOpacity="0.3"
          strokeWidth="0.8"
        />
      )}
      <path
        d="M22.5 48 L34 48 L35 64 L23.5 64 Z M77.5 48 L66 48 L65 64 L76.5 64 Z"
        fill={t}
      />
      <path
        d="M22.5 48 L34 48 L34 53 L22.6 53 Z M77.5 48 L66 48 L66 53 L77.4 53 Z"
        fill="#000"
        opacity="0.25"
      />
    </g>
  );
}

function Bag({ c, t, back, l }: Part) {
  return (
    <g>
      <path d="M22 44 Q50 0 78 44" stroke={c} strokeWidth="3.4" fill="none" />
      <path
        d="M22 44 Q50 0 78 44"
        stroke="#fff"
        strokeOpacity="0.08"
        strokeWidth="1"
        fill="none"
      />
      <rect x="17" y="40" width="66" height="42" rx="9" fill={c} />
      <rect x="17" y="40" width="66" height="42" rx="9" fill={`url(#${l})`} />
      {!back && (
        <>
          <path
            d="M23 48 L77 48"
            stroke={t}
            strokeWidth="1.2"
            strokeDasharray="1.4 1"
          />
          <rect
            x="24"
            y="54"
            width="52"
            height="22"
            rx="5"
            fill="#000"
            opacity="0.22"
          />
          <rect x="44.5" y="60" width="11" height="9" rx="1.8" fill={t} />
          <rect x="47" y="62.4" width="6" height="4.2" rx="1" fill={c} />
        </>
      )}
    </g>
  );
}

function Tee({ c, t, back, l }: Part) {
  const shape =
    "M31 22 Q50 30 69 22 L88 33 L82 47 L72 43 L72 85 Q50 88 28 85 L28 43 L18 47 L12 33 Z";
  return (
    <g>
      <path d={shape} fill={c} />
      <path d={shape} fill={`url(#${l})`} />
      <path
        d={back ? "M40 22.5 Q50 25 60 22.5" : "M40 22.5 Q50 31 60 22.5"}
        stroke="#000"
        strokeOpacity="0.28"
        strokeWidth="1.6"
        fill="none"
      />
      {!back && (
        <rect
          x="55"
          y="36"
          width="9"
          height="5"
          rx="0.8"
          fill={t}
          opacity="0.9"
        />
      )}
    </g>
  );
}

/* --- Tiles ---------------------------------------------------------------- */

/* The square image of a catalogue card: the product on its dark tile. */
export function Tile({
  p,
  className = "",
  style,
}: {
  p: Product;
  className?: string;
  style?: CSSProperties;
}) {
  const pos = /\babsolute\b/.test(className) ? "" : "relative";
  return (
    <div
      className={`${pos} overflow-hidden ${className}`}
      style={{
        background: `radial-gradient(90% 80% at 50% 38%, #2A2B26 0%, ${p.tile} 70%)`,
        ...style,
      }}
    >
      <ProductArt
        kind={p.art}
        color={p.color}
        trim={p.trim}
        className="absolute inset-[9%] h-[82%] w-[82%]"
      />
    </div>
  );
}

/* A QC photo: the item on the grey table, a ruler, the agent's note with
   the catalogue's name. Four of them per product. */
export function QcPhoto({
  p,
  n,
  className = "",
  style,
}: {
  p: Product;
  n: number;
  className?: string;
  style?: CSSProperties;
}) {
  const view = n === 1 ? "back" : n === 2 ? "detail" : "front";
  const tilt = [-4, 3, 0, -1.5][n % 4];
  /* "relative" would beat a passed "absolute" and leave the photo 0px tall */
  const pos = /\babsolute\b/.test(className) ? "" : "relative";
  return (
    <div
      className={`${pos} overflow-hidden ${className}`}
      style={{
        background:
          "radial-gradient(120% 90% at 40% 30%, #A3A19A 0%, #85837C 55%, #5F5D57 100%)",
        ...style,
      }}
    >
      {/* the cloth of the table */}
      <div
        aria-hidden
        className="absolute inset-0 opacity-[0.18]"
        style={{
          backgroundImage:
            "repeating-linear-gradient(45deg, rgba(0,0,0,0.35) 0 1px, transparent 1px 3px)",
        }}
      />
      <ProductArt
        kind={p.art}
        color={p.color}
        trim={p.trim}
        view={view}
        className="absolute inset-[8%] h-[84%] w-[84%]"
        style={{
          transform: `rotate(${tilt}deg)`,
          filter: "drop-shadow(0 0.5em 0.6em rgba(0,0,0,0.35))",
        }}
      />
      {n === 3 && <Ruler />}
      <div
        className="absolute right-[6%] top-[6%] px-[0.5em] py-[0.3em] text-[0.62em] leading-tight"
        style={{
          background: "#FBFAF4",
          color: "#222",
          transform: "rotate(4deg)",
          boxShadow: "0 0.15em 0.4em rgba(0,0,0,0.3)",
          fontFamily: "var(--font-mr-mono), monospace",
          fontWeight: 700,
        }}
      >
        {BRAND.name}
        <br />
        <span style={{ fontWeight: 400, opacity: 0.7 }}>QC · 04.12</span>
      </div>
    </div>
  );
}

function Ruler() {
  return (
    <div
      aria-hidden
      className="absolute bottom-[7%] left-[-4%] h-[9%] w-[108%]"
      style={{
        background: "#F2D33B",
        transform: "rotate(-6deg)",
        boxShadow: "0 0.2em 0.4em rgba(0,0,0,0.3)",
        backgroundImage:
          "repeating-linear-gradient(90deg, #1a1a1a 0 1px, transparent 1px 6px), repeating-linear-gradient(90deg, #1a1a1a 0 1.5px, transparent 1.5px 30px)",
        backgroundSize: "100% 35%, 100% 60%",
        backgroundRepeat: "no-repeat",
      }}
    />
  );
}
