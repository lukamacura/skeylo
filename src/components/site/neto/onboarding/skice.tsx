"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Headline, Slide, Visual, useSlideActive } from "../primitives";
import { SKETCHES, type SketchInfo } from "./data";
import { SPRING, Sketch } from "./parts";

/* ------------------------------------------------------------------------
   Luka's three sketches, big (2026-12-01: "neka se skice moje vide
   bolje"), right before the slides they turned into: how it works, the
   foundation with the next steps, and how the bar code is made. One at a
   time, as large as the screen allows, with a switch (it turns on its own
   until someone taps). A tap on a sketch opens it full screen.
   ------------------------------------------------------------------------ */

const LIST: [string, SketchInfo, number][] = [
  ["Kako radi", SKETCHES.mapa, -2.5],
  ["Temelj", SKETCHES.temelj, 2],
  ["Bar kod", SKETCHES.kartica, -1.5],
];

/* The polaroid's width for a given free height: the photo plus its white
   border (3% around, 12% under, both of the width). */
const widthFor = (sk: SketchInfo, free: string, cap: string) =>
  `min(${cap}, calc((${free}) / ${(0.94 * (sk.h / sk.w) + 0.18).toFixed(4)}))`;

function SkiceBody() {
  const active = useSlideActive();
  const reduce = useReducedMotion();
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!active || held || reduce) return;
    const t = setTimeout(() => setAt((a) => (a + 1) % LIST.length), 5200);
    return () => clearTimeout(t);
  }, [active, held, reduce, at]);

  const [, sk, tilt] = LIST[at];

  return (
    <>
      <div className="md:flex md:items-end md:justify-between md:gap-8">
        <Headline size="xl">Počelo je [[na papiru.]]</Headline>
        <div className="relative mx-auto mt-4 grid w-full max-w-[360px] grid-cols-3 rounded-full border border-[#D9D6CE] bg-white p-1 md:mx-0 md:mt-0 md:w-[380px] md:flex-none">
          <motion.span
            aria-hidden
            className="absolute inset-y-1 left-1 w-[calc((100%-8px)/3)] rounded-full bg-black"
            initial={false}
            animate={{ x: `${at * 100}%` }}
            transition={SPRING}
          />
          {LIST.map(([name], i) => (
            <button
              key={name}
              type="button"
              aria-pressed={at === i}
              onClick={() => {
                setHeld(true);
                setAt(i);
              }}
              className="relative cursor-pointer rounded-full py-2 text-[13.5px] font-extrabold transition-colors duration-300 md:text-[15px]"
              style={{ color: at === i ? "#fff" : "#6B6B6B" }}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      <Visual className="!mt-4 md:!mt-6">
        <div className="relative flex h-[calc(100svh-250px)] items-start justify-center md:h-[calc(100svh-290px)]">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.div
              key={at}
              initial={{ opacity: 0, x: 40, rotate: 4 }}
              animate={{ opacity: 1, x: 0, rotate: 0 }}
              exit={{ opacity: 0, x: -40, rotate: -4 }}
              transition={SPRING}
            >
              <div className="md:hidden">
                <Sketch
                  sketch={sk}
                  tilt={tilt}
                  caption
                  width={widthFor(sk, "100svh - 262px", "88vw")}
                />
              </div>
              <div className="hidden md:block">
                <Sketch
                  sketch={sk}
                  tilt={tilt}
                  caption
                  width={widthFor(sk, "100svh - 310px", "min(80vw, 1040px)")}
                />
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </Visual>
    </>
  );
}

export function Skice() {
  return (
    <Slide id="skice" theme="paper">
      <SkiceBody />
    </Slide>
  );
}
