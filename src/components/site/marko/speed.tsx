"use client";

import { memo, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { BadgeCheck } from "lucide-react";
import { PRODUCTS } from "./data";
import { Tile } from "./art";
import { Chips, GridOf, Hero, ShopTop, StatusBar } from "./shop";
import {
  DISPLAY,
  Grid,
  Headline,
  INK,
  LIME,
  MONO,
  Phone,
  Slide,
  pop,
  useSlideActive,
  useTheme,
} from "./kit";

/* Two phones open the same catalogue at the same moment. The left one is
   a usual site (spinner, grey boxes, photos dropping in, the page jumping);
   the right one is Marko's, done in under a second. The clock runs in
   tenths, loops, and stops while the slide is off screen. */
const SLOW = 4.8;
const FAST = 0.9;
const LOOP = 7.2;

function useRaceClock() {
  const active = useSlideActive();
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!active) return;
    let start = performance.now();
    const id = setInterval(() => {
      const s = (performance.now() - start) / 1000;
      if (s > LOOP) {
        start = performance.now();
        setT(0);
      } else setT(s);
    }, 100);
    return () => clearInterval(id);
  }, [active]);
  return t;
}

const sec = (s: number) => s.toFixed(1).replace(".", ",") + " s";

/* The clock ticks ten times a second; the screens only change at these
   moments, so they render from a stage number and skip the other ticks. */
const SLOW_AT = [1.3, 1.9, 2.3, 2.7, 3.6, SLOW];
const slowStage = (t: number) => SLOW_AT.filter((at) => t >= at).length;

const SlowSite = memo(function SlowSite({ stage }: { stage: number }) {
  const shown = stage >= 1;
  /* the photos come in one by one, the last one at SLOW */
  const loaded = [2, 4, 5, 6].map((k) => stage >= k);
  const shift = stage >= 3;
  return (
    <div
      className="absolute inset-0 flex flex-col"
      style={{ background: "#ECECE6" }}
    >
      <StatusBar color="#222" />
      {!shown ? (
        <div className="grid flex-1 place-items-center">
          <span
            className="block h-[2.4em] w-[2.4em] animate-spin rounded-full border-[0.3em] border-black/10"
            style={{ borderTopColor: "#777" }}
          />
        </div>
      ) : (
        <div className="flex-1 overflow-hidden px-[1em]">
          <div className="flex h-[2.6em] items-center justify-between">
            <span className="h-[0.8em] w-[6em] rounded bg-black/15" />
            <span className="h-[1.2em] w-[1.2em] rounded bg-black/10" />
          </div>
          <motion.div
            animate={{ y: shift ? "2.6em" : 0 }}
            transition={{ duration: 0.12 }}
          >
            <span className="block h-[1.4em] w-[70%] rounded bg-black/15" />
            <span className="mt-[0.5em] block h-[0.8em] w-[45%] rounded bg-black/10" />
            <div className="mt-[1em] grid grid-cols-2 gap-[0.6em]">
              {PRODUCTS.slice(0, 4).map((p, i) => (
                <div key={p.id}>
                  <div className="relative aspect-square overflow-hidden rounded-[0.3em] bg-black/10">
                    {loaded[i] ? (
                      <motion.div
                        className="absolute inset-0"
                        initial={{ clipPath: "inset(0 0 100% 0)" }}
                        animate={{ clipPath: "inset(0 0 0% 0)" }}
                        transition={{ duration: 0.5, ease: "linear" }}
                      >
                        <Tile p={p} className="h-full w-full" />
                      </motion.div>
                    ) : (
                      <span className="absolute inset-0 animate-pulse bg-black/5" />
                    )}
                  </div>
                  <span className="mt-[0.4em] block h-[0.6em] w-[80%] rounded bg-black/15" />
                </div>
              ))}
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
});

const FastCatalog = memo(function FastCatalog() {
  return (
    <motion.div
      className="flex min-h-0 flex-1 flex-col"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18 }}
    >
      <ShopTop />
      <div className="min-h-0 flex-1 overflow-hidden">
        <Hero />
        <Chips active="Sve" />
        <GridOf items={PRODUCTS.slice(0, 4)} />
      </div>
    </motion.div>
  );
});

function FastSite({ t }: { t: number }) {
  const shown = t >= FAST;
  return (
    <div className="absolute inset-0 flex flex-col" style={{ background: INK }}>
      <StatusBar />
      {!shown ? (
        <div className="flex-1">
          <span
            className="block h-[0.2em]"
            style={{
              width: `${Math.min(100, (t / FAST) * 100)}%`,
              background: LIME,
              boxShadow: `0 0 8px ${LIME}`,
            }}
          />
        </div>
      ) : (
        <FastCatalog />
      )}
    </div>
  );
}

function Lane({ slow, t }: { slow?: boolean; t: number }) {
  const th = useTheme();
  const end = slow ? SLOW : FAST;
  const done = t >= end;
  const clock = Math.min(t, end);
  return (
    <div className="flex min-w-0 flex-col items-center">
      <Phone
        reserve="[--ph-r:300px] md:[--ph-r:270px]"
        cap="calc((100vw - 56px) / 2 / 0.49)"
        max={540}
      >
        {slow ? <SlowSite stage={slowStage(t)} /> : <FastSite t={t} />}
      </Phone>
      <div className="mt-3 flex flex-col items-center md:mt-4">
        <span
          className="text-[10px] uppercase tracking-[0.18em] md:text-[11px]"
          style={{ fontFamily: MONO, color: th.muted }}
        >
          {slow ? "Običan sajt" : "Tvoj katalog"}
        </span>
        <span
          className="mt-1 flex items-center gap-1.5 text-[clamp(1.9rem,8vw,3rem)] leading-none"
          style={{
            fontFamily: DISPLAY,
            color: slow ? (done ? "#FF6A5C" : th.fg) : done ? LIME : th.fg,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {sec(clock)}
          {!slow && done && <BadgeCheck className="h-[0.6em] w-[0.6em]" />}
        </span>
      </div>
    </div>
  );
}

export function Speed() {
  const t = useRaceClock();
  return (
    <Slide backdrop={<Grid />}>
      <div className="flex flex-col items-center text-center">
        <Headline center>{"Otvara se [[za 1\u00a0sekund.]]"}</Headline>
      </div>
      <motion.div
        variants={pop}
        className="mx-auto mt-5 grid grid-cols-2 gap-4 md:mt-7 md:gap-14"
      >
        <Lane slow t={t} />
        <Lane t={t} />
      </motion.div>
    </Slide>
  );
}
