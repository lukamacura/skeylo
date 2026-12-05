"use client";

import { motion } from "framer-motion";
import { DatabaseBackup, Flame, Server, Wrench } from "lucide-react";
import { MONTHLY } from "./data";
import {
  Count,
  DISPLAY,
  Grid,
  Headline,
  INK,
  LIME,
  MONO,
  Slide,
  item,
  pop,
  useSlideActive,
  useTheme,
} from "./kit";

/* One hour of traffic on the day a video takes off, drawn like a status
   page: visitors per minute spike to ~5.000, and the row of minute
   blocks above stays lime the whole way. Numbers are an example. */
const N = 60;
const PEAK_AT = 22;
const VISITS = Array.from({ length: N }, (_, i) => {
  const base = 40 + 18 * Math.sin(i * 1.7) + 10 * Math.cos(i * 0.6);
  if (i < PEAK_AT) return base;
  const k = i - PEAK_AT;
  return base + 4950 * Math.exp(-k / 9) * (k === 0 ? 0.55 : 1);
});
const MAX = 5200;
const W = 600;
const H = 200;

const pts = VISITS.map((v, i) => [(i / (N - 1)) * W, H - (v / MAX) * (H - 10)]);
const LINE = pts
  .map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`)
  .join(" ");
const AREA = `${LINE} L${W} ${H} L0 ${H} Z`;
const PEAK = pts[PEAK_AT + 1];

function Traffic() {
  const active = useSlideActive();
  const t = useTheme();
  return (
    <div
      className="w-full p-4 md:p-6"
      style={{ background: "#111", border: `1px solid ${t.line}` }}
    >
      <div className="flex items-center justify-between gap-3">
        <span
          className="flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] md:text-[11px]"
          style={{ fontFamily: MONO, color: t.muted }}
        >
          <span
            className="block h-2 w-2 rounded-full"
            style={{ background: LIME, boxShadow: `0 0 8px ${LIME}` }}
          />
          Sajt radi · 100%
        </span>
        <span
          className="text-[10px] uppercase tracking-[0.18em] md:text-[11px]"
          style={{ fontFamily: MONO, color: t.muted }}
        >
          primer
        </span>
      </div>

      {/* uptime: one block per minute, all lime */}
      <div className="mt-3 flex gap-[2px]">
        {VISITS.map((_, i) => (
          <motion.span
            key={i}
            className="block h-5 flex-1 md:h-6"
            style={{ background: LIME }}
            initial={{ opacity: 0.12 }}
            animate={{ opacity: active ? 1 : 0.12 }}
            transition={{ delay: 0.2 + i * 0.018, duration: 0.2 }}
          />
        ))}
      </div>

      <div className="relative mt-4">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full"
          aria-hidden
        >
          <defs>
            <linearGradient id="mr-traffic" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#F5F5F0" stopOpacity="0.28" />
              <stop offset="1" stopColor="#F5F5F0" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((f) => (
            <line
              key={f}
              x1="0"
              x2={W}
              y1={H * f}
              y2={H * f}
              stroke="rgba(255,255,255,0.07)"
            />
          ))}
          <motion.path
            d={AREA}
            fill="url(#mr-traffic)"
            initial={{ opacity: 0 }}
            animate={{ opacity: active ? 1 : 0 }}
            transition={{ delay: 1.2, duration: 0.6 }}
          />
          <motion.path
            d={LINE}
            fill="none"
            stroke="#F5F5F0"
            strokeWidth="2"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: active ? 1 : 0 }}
            transition={{ delay: 0.3, duration: 1.6, ease: "easeInOut" }}
          />
          <motion.circle
            cx={PEAK[0]}
            cy={PEAK[1]}
            r="5"
            fill={LIME}
            initial={{ scale: 0 }}
            animate={{ scale: active ? 1 : 0 }}
            transition={{
              delay: 1.1,
              type: "spring",
              stiffness: 400,
              damping: 15,
            }}
          />
        </svg>
        <motion.div
          className="absolute top-0 flex flex-col items-start"
          style={{ left: `${(PEAK[0] / W) * 100 + 2.5}%` }}
          initial={{ opacity: 0, x: -6 }}
          animate={{ opacity: active ? 1 : 0, x: 0 }}
          transition={{ delay: 1.3 }}
        >
          <span
            className="flex items-center gap-1.5 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.12em] md:text-[11px]"
            style={{ background: LIME, color: INK, fontFamily: MONO }}
          >
            <Flame size={12} /> Video ode viralno
          </span>
          <span
            className="mt-1 text-[clamp(1.5rem,6vw,2.2rem)] leading-none text-white"
            style={{ fontFamily: DISPLAY }}
          >
            <Count to={5000} delay={1.2} /> / min
          </span>
        </motion.div>
      </div>
    </div>
  );
}

const ICONS = [Server, Flame, DatabaseBackup, Wrench];

export function Care() {
  const t = useTheme();
  return (
    <Slide backdrop={<Grid fade="20% 80%" />}>
      <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-[0.9fr_1.1fr] md:gap-12">
        <div>
          <Headline>Video eksplodira. [[Sajt ne pada.]]</Headline>
          <motion.div
            variants={item}
            className="mt-4 flex items-end gap-3 md:mt-7"
          >
            <span
              className="text-[clamp(2.6rem,11vw,4.4rem)] leading-[0.9]"
              style={{ fontFamily: DISPLAY, color: LIME }}
            >
              {MONTHLY.price} €
            </span>
            <span
              className="pb-1 text-[11px] uppercase tracking-[0.18em] md:text-[12px]"
              style={{ fontFamily: MONO, color: t.muted }}
            >
              mesečno
            </span>
          </motion.div>
        </div>
        <motion.div variants={pop}>
          <Traffic />
          {/* what the 150 € covers: four icons under the chart */}
          <div className="mt-3 grid grid-cols-4 gap-2 md:mt-4">
            {MONTHLY.lines.map((l, i) => {
              const I = ICONS[i];
              return (
                <div
                  key={l}
                  className="flex flex-col items-center gap-1.5 text-center"
                >
                  <span
                    className="grid h-9 w-9 place-items-center"
                    style={{ border: `1px solid ${t.line}` }}
                  >
                    <I size={16} style={{ color: LIME }} />
                  </span>
                  <span
                    className="text-[9.5px] leading-tight md:text-[12px]"
                    style={{ color: t.muted }}
                  >
                    {l}
                  </span>
                </div>
              );
            })}
          </div>
        </motion.div>
      </div>
    </Slide>
  );
}
