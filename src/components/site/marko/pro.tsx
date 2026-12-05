"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, BadgeCheck, Copy, MousePointerClick } from "lucide-react";
import { BRAND, PRODUCTS } from "./data";
import { Tile } from "./art";
import { Logo } from "./shop";
import {
  Count,
  DISPLAY,
  Grid,
  Headline,
  INK,
  LIME,
  Label,
  MONO,
  Slide,
  Sub,
  item,
  pop,
  useBeat,
  useSlideActive,
  useTheme,
} from "./kit";

/* ------------------------------------------------------------------------ */
/* Pro · the link converter                                                  */
/* ------------------------------------------------------------------------ */

const SOURCES = [
  {
    id: "weidian",
    label: "Weidian",
    raw: "https://weidian.com/item.html?itemID=7312904481",
  },
  {
    id: "taobao",
    label: "Taobao",
    raw: "https://item.taobao.com/item.htm?id=68210457733",
  },
  {
    id: "1688",
    label: "1688",
    raw: "https://detail.1688.com/offer/7290118346.html",
  },
];

/* raw → scanning → converted → copied, per source, looping through the
   three until someone taps a source. */
const PHASE_MS = [900, 700, 1300, 1200];

function Converter() {
  const t = useTheme();
  const { step, pick, paused } = useBeat(SOURCES.length * 4, PHASE_MS);
  const src = SOURCES[Math.floor(step / 4) % SOURCES.length];
  const phase = step % 4;
  const [manual, setManual] = useState<{ src: number; phase: number } | null>(
    null,
  );

  /* A tapped source plays its own four phases once, then rests. */
  useEffect(() => {
    if (!manual || manual.phase >= 3) return;
    const id = setTimeout(
      () => setManual((m) => (m ? { ...m, phase: m.phase + 1 } : m)),
      PHASE_MS[manual.phase],
    );
    return () => clearTimeout(id);
  }, [manual]);

  const s = manual ? SOURCES[manual.src] : src;
  const ph = manual ? manual.phase : phase;
  const encoded = encodeURIComponent(s.raw.replace(/^https:\/\//, "")).slice(
    0,
    34,
  );

  return (
    <div
      data-demo
      className="w-full max-w-[560px] p-4 md:p-6"
      style={{ background: "#121212", border: `1px solid ${t.line}` }}
    >
      <div className="flex items-center justify-between">
        <span className="text-[13px] md:text-[15px]">
          <Logo />
        </span>
        <span
          className="text-[10px] uppercase tracking-[0.2em] md:text-[11px]"
          style={{ fontFamily: MONO, color: LIME }}
        >
          Link konverter
        </span>
      </div>

      <div className="mt-4 flex gap-1.5" role="group" aria-label="Izvor linka">
        {SOURCES.map((x, i) => {
          const on = x.id === s.id;
          return (
            <button
              key={x.id}
              onClick={() => {
                if (!paused) pick(step);
                setManual({ src: i, phase: 0 });
              }}
              aria-pressed={on}
              className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] transition-colors duration-200 md:text-[12px]"
              style={{
                fontFamily: MONO,
                background: on ? LIME : "transparent",
                color: on ? INK : t.muted,
                border: `1px solid ${on ? LIME : t.line}`,
              }}
            >
              {x.label}
            </button>
          );
        })}
      </div>

      <div
        className="relative mt-3 overflow-hidden px-3 py-3 text-[12px] md:text-[13.5px]"
        style={{
          fontFamily: MONO,
          background: "#0A0A0A",
          border: `1px solid ${t.line}`,
          color: t.muted,
        }}
      >
        <span className="block truncate">{s.raw}</span>
        {ph === 1 && (
          <motion.span
            aria-hidden
            className="absolute inset-y-0 w-16"
            style={{
              background: `linear-gradient(90deg, transparent, ${LIME}55, transparent)`,
            }}
            initial={{ left: "-15%" }}
            animate={{ left: "105%" }}
            transition={{ duration: 0.65, ease: "easeInOut" }}
          />
        )}
      </div>

      <div className="my-2 flex items-center gap-3">
        <span className="h-px flex-1" style={{ background: t.line }} />
        <motion.span
          className="grid h-8 w-8 place-items-center"
          animate={{
            background: ph >= 1 ? LIME : "#1E1E1E",
            color: ph >= 1 ? INK : t.muted,
          }}
        >
          <ArrowDown size={16} />
        </motion.span>
        <span className="h-px flex-1" style={{ background: t.line }} />
      </div>

      <div
        className="relative flex min-h-[48px] items-center gap-2 overflow-hidden px-3 py-3 text-[12px] md:text-[13.5px]"
        style={{
          fontFamily: MONO,
          background: ph >= 2 ? "rgba(204,255,0,0.07)" : "#0A0A0A",
          border: `1px solid ${ph >= 2 ? LIME : t.line}`,
          transition: "background-color .3s, border-color .3s",
        }}
      >
        <AnimatePresence mode="wait">
          {ph >= 2 ? (
            <motion.span
              key={s.id}
              className="flex min-w-0 flex-1 items-center text-white"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
            >
              <span className="min-w-0 flex-1 truncate">
                <span className="text-white/45">agent.com/item?url=</span>
                {encoded}
              </span>
              <motion.span
                className="ml-1 shrink-0 font-bold"
                style={{ background: LIME, color: INK, padding: "1px 5px" }}
                initial={{ scale: 0.6 }}
                animate={{ scale: 1 }}
                transition={{
                  delay: 0.15,
                  type: "spring",
                  stiffness: 500,
                  damping: 18,
                }}
              >
                &amp;ref={BRAND.code}
              </motion.span>
            </motion.span>
          ) : (
            <span className="flex-1 text-white/25">…</span>
          )}
        </AnimatePresence>
      </div>

      <motion.div
        className="mt-3 flex h-11 items-center justify-center gap-2 text-[12px] font-bold uppercase tracking-[0.16em] md:text-[13px]"
        style={{ fontFamily: MONO }}
        animate={{
          background: ph === 3 ? LIME : ph === 2 ? "#F5F5F0" : "#1E1E1E",
          color: ph >= 2 ? INK : t.muted,
          scale: ph === 3 ? [1, 0.96, 1] : 1,
        }}
        transition={{ duration: 0.3 }}
      >
        {ph === 3 ? (
          <>
            <BadgeCheck size={16} /> Kopirano
          </>
        ) : (
          <>
            <Copy size={15} /> Kopiraj link
          </>
        )}
      </motion.div>
    </div>
  );
}

export function Pro() {
  return (
    <Slide backdrop={<Grid fade="50% 100%" />}>
      <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[1fr_1.1fr] md:gap-12">
        <div>
          <Label dot>Pro</Label>
          <div className="mt-3">
            <Headline>{"Svaki link. [[Tvoj\u00a0kod.]]"}</Headline>
          </div>
          <Sub>I za proizvode kojih nema u katalogu.</Sub>
        </div>
        <motion.div variants={pop} className="flex justify-center">
          <Converter />
        </motion.div>
      </div>
    </Slide>
  );
}

/* ------------------------------------------------------------------------ */
/* Pro · clicks per product                                                  */
/* ------------------------------------------------------------------------ */

const TOP = [
  { p: PRODUCTS[0], clicks: 412 },
  { p: PRODUCTS[1], clicks: 298 },
  { p: PRODUCTS[2], clicks: 187 },
  { p: PRODUCTS[4], clicks: 121 },
];
const SOURCES_SPLIT = [
  { label: "TikTok", pct: 64, color: LIME },
  { label: "Instagram", pct: 24, color: "#F5F5F0" },
  { label: "Discord", pct: 12, color: "#6B6B64" },
];
/* clicks per day for a week; the spike is the day a video took off */
const WEEK = [180, 210, 195, 1284, 760, 420, 380];
const DAYS = ["P", "U", "S", "Č", "P", "S", "N"];

function Week() {
  const active = useSlideActive();
  const max = Math.max(...WEEK);
  return (
    <div className="relative">
      <div className="flex h-[64px] gap-1.5 md:h-[120px]">
        {WEEK.map((v, i) => (
          <div key={i} className="flex flex-1 flex-col justify-end">
            <motion.span
              className="block w-full origin-bottom"
              style={{
                height: `${(v / max) * 100}%`,
                background: i === 3 ? LIME : "rgba(255,255,255,0.18)",
              }}
              initial={{ scaleY: 0 }}
              animate={{ scaleY: active ? 1 : 0 }}
              transition={{
                delay: 0.3 + i * 0.06,
                type: "spring",
                stiffness: 160,
                damping: 20,
              }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1.5">
        {DAYS.map((d, i) => (
          <span
            key={i}
            className="flex-1 text-center text-[10px] text-white/40"
            style={{ fontFamily: MONO }}
          >
            {d}
          </span>
        ))}
      </div>
      <motion.span
        className="absolute left-[50%] top-0 -translate-x-1/2 -translate-y-[115%] whitespace-nowrap px-2 py-1 text-[10px] font-bold uppercase tracking-[0.12em]"
        style={{ background: LIME, color: INK, fontFamily: MONO }}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: active ? 1 : 0, y: 0 }}
        transition={{ delay: 1 }}
      >
        Novi video
      </motion.span>
    </div>
  );
}

function StatsWindow() {
  const active = useSlideActive();
  const max = TOP[0].clicks;
  return (
    <div
      className="w-full p-4 text-white md:p-6"
      style={{
        background: INK,
        boxShadow: "0 30px 70px -30px rgba(0,0,0,0.5)",
      }}
    >
      <div className="flex items-center justify-between">
        <span className="text-[13px] md:text-[14px]">
          <Logo />
        </span>
        <span
          className="text-[10px] uppercase tracking-[0.18em] text-white/45"
          style={{ fontFamily: MONO }}
        >
          primer
        </span>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-4 md:mt-4 md:grid-cols-[1fr_1.1fr] md:gap-7">
        <div>
          <p
            className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] text-white/50"
            style={{ fontFamily: MONO }}
          >
            <MousePointerClick size={13} /> Klikovi danas
          </p>
          <p
            className="mt-1 text-[clamp(2.6rem,10vw,3.6rem)] leading-none"
            style={{ fontFamily: DISPLAY, color: LIME }}
          >
            <Count to={1284} delay={0.3} />
          </p>
          <div className="mt-7 md:mt-10">
            <Week />
          </div>
        </div>

        <div>
          <p
            className="text-[10px] uppercase tracking-[0.18em] text-white/50"
            style={{ fontFamily: MONO }}
          >
            Najviše klikova
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {TOP.map(({ p, clicks }, i) => (
              <li
                key={p.id}
                className={`items-center gap-2.5 ${i === 3 ? "hidden md:flex" : "flex"}`}
              >
                <Tile p={p} className="h-9 w-9 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2 text-[12.5px] md:text-[13.5px]">
                    <span className="truncate font-semibold">{p.name}</span>
                    <span
                      className="shrink-0 text-white/60"
                      style={{ fontFamily: MONO }}
                    >
                      {clicks}
                    </span>
                  </div>
                  <div className="mt-1 h-[5px] bg-white/10">
                    <motion.span
                      className="block h-full origin-left"
                      style={{
                        width: `${(clicks / max) * 100}%`,
                        background: i === 0 ? LIME : "rgba(255,255,255,0.55)",
                      }}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: active ? 1 : 0 }}
                      transition={{
                        delay: 0.5 + i * 0.1,
                        duration: 0.7,
                        ease: [0.2, 0.8, 0.2, 1],
                      }}
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <p
            className="mt-4 text-[10px] uppercase tracking-[0.18em] text-white/50"
            style={{ fontFamily: MONO }}
          >
            Odakle dolaze
          </p>
          <div className="mt-2 flex h-2.5 overflow-hidden">
            {SOURCES_SPLIT.map((x, i) => (
              <motion.span
                key={x.label}
                className="block h-full origin-left"
                style={{ width: `${x.pct}%`, background: x.color }}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: active ? 1 : 0 }}
                transition={{ delay: 0.9 + i * 0.15, duration: 0.5 }}
              />
            ))}
          </div>
          <div
            className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-white/60"
            style={{ fontFamily: MONO }}
          >
            {SOURCES_SPLIT.map((x) => (
              <span key={x.label} className="flex items-center gap-1.5">
                <span
                  className="block h-2 w-2"
                  style={{ background: x.color }}
                />
                {x.label} {x.pct}%
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Stats() {
  return (
    <Slide>
      <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-[0.75fr_1.25fr] md:gap-10">
        <div>
          <Label dot>Pro</Label>
          <div className="mt-3">
            <Headline>Znaš šta [[prodaje.]]</Headline>
          </div>
        </div>
        <motion.div variants={item}>
          <StatsWindow />
        </motion.div>
      </div>
    </Slide>
  );
}
