"use client";

import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { Check } from "lucide-react";
import {
  Headline,
  MONO,
  NETO_RADIUS,
  RED,
  Slide,
  Visual,
  pop,
  useSlideActive,
} from "../primitives";
import { PIPELINE } from "./data";
import {
  Faces,
  SPRING,
  SPRING_POP,
  names,
  useAutoStep,
  DiagramBox,
} from "./parts";

/* ------------------------------------------------------------------------
   One video, from the script to the report, as a track the eye can
   follow: eight stops on a snake (four and four), a red dot that travels
   it, and beside it the real photo of that step from our own work. The
   one stop where Neto says yes (the plan of the week) is red: nothing is
   shot without it. The stops follow the production board.
   ------------------------------------------------------------------------ */

const STEP_MS = 2400;
const N = PIPELINE.length;
const PER_ROW = 4;

/* Stops in a 400 x 180 box: row one left to right, row two back. */
const W = 400;
const H = 200;
const X = [50, 150, 250, 350];
const Y = [44, 140];
const at = (i: number): [number, number] => {
  const row = Math.floor(i / PER_ROW);
  const col = i % PER_ROW;
  return [row ? X[PER_ROW - 1 - col] : X[col], Y[row]];
};

/* The track: along row one, a U-turn down the right, back along row two. */
const TRACK = `M${X[0]} ${Y[0]}H${X[3]}C${X[3] + 46} ${Y[0]} ${X[3] + 46} ${Y[1]} ${X[3]} ${Y[1]}H${X[0]}`;

function Snake({ step, pick }: { step: number; pick: (i: number) => void }) {
  const active = useSlideActive();
  return (
    <DiagramBox w={W} h={H} ems={40} max={620} reserve={360}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="absolute inset-0 h-full w-full overflow-visible"
        aria-hidden
      >
        <path
          d={TRACK}
          fill="none"
          stroke="#E4E2DC"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <motion.path
          d={TRACK}
          fill="none"
          stroke={RED}
          strokeWidth="6"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{
            pathLength: active ? (step === 0 ? 0.001 : stepShare(step)) : 0,
          }}
          transition={SPRING}
        />
      </svg>

      {PIPELINE.map((s, i) => {
        const [sx, sy] = at(i);
        const on = i === step;
        const past = i < step;
        const Icon = s.icon;
        return (
          <motion.button
            key={i}
            type="button"
            onClick={() => pick(i)}
            aria-pressed={on}
            aria-label={s.label}
            className="absolute flex w-[9em] cursor-pointer flex-col items-center"
            style={{
              left: `${(sx / W) * 100}%`,
              top: `${(sy / H) * 100}%`,
              x: "-50%",
              y: "-2.6em",
            }}
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ ...SPRING_POP, delay: 0.25 + i * 0.05 }}
            whileTap={{ scale: 0.94 }}
          >
            <motion.span
              className="grid h-[5.2em] w-[5.2em] place-items-center rounded-full"
              animate={{
                scale: on ? 1.14 : 1,
                background: s.yours
                  ? on || past
                    ? RED
                    : "#fff"
                  : on
                    ? "#000"
                    : past
                      ? "#000"
                      : "#fff",
                color: s.yours
                  ? on || past
                    ? "#fff"
                    : RED
                  : on || past
                    ? "#fff"
                    : "#000",
              }}
              transition={SPRING}
              style={{
                border: `0.25em solid ${s.yours ? RED : "#000"}`,
                boxShadow: on
                  ? `0 0 0 0.45em ${s.yours ? "rgba(226,35,26,0.2)" : "rgba(0,0,0,0.1)"}`
                  : "none",
              }}
            >
              {s.yours && past ? (
                <Check className="h-[2.3em] w-[2.3em]" strokeWidth={3} />
              ) : (
                <Icon className="h-[2.2em] w-[2.2em]" />
              )}
            </motion.span>
            <span
              className="mt-[0.5em] whitespace-nowrap text-[1.3em] font-extrabold leading-none transition-colors duration-300"
              style={{ color: s.yours ? RED : on ? "#000" : "#555" }}
            >
              {s.yours ? "Vaše ✓" : (s.short ?? s.label)}
            </span>
          </motion.button>
        );
      })}
    </DiagramBox>
  );
}

/* How much of the track lies behind stop `i`. Row one is 300 long, the
   U-turn about 130, row two 300. */
function stepShare(i: number) {
  const seg = [0, 100, 200, 300, 430, 530, 630, 730];
  return seg[i] / 730;
}

/* The step on screen: its photo (or Neto's stamp), who does it, what. */
function Step({ step }: { step: number }) {
  const s = PIPELINE[step];
  return (
    <div className="relative h-[150px] md:h-[210px]">
      <AnimatePresence initial={false}>
        <motion.div
          key={step}
          className="absolute inset-0 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 md:gap-6"
          initial={{ opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -14 }}
          transition={SPRING}
        >
          <motion.div
            className="relative h-[136px] w-[112px] bg-white p-1.5 pb-5 shadow-[0_16px_30px_-16px_rgba(0,0,0,0.5)] md:h-[196px] md:w-[164px] md:p-2 md:pb-7"
            initial={{ rotate: step % 2 ? 5 : -5, scale: 0.9 }}
            animate={{ rotate: step % 2 ? 2.5 : -2.5, scale: 1 }}
            transition={SPRING_POP}
            style={{ borderRadius: 3 }}
          >
            {s.photo ? (
              <span className="relative block h-full w-full overflow-hidden bg-[#222]">
                <Image
                  src={s.photo.src}
                  alt={s.label}
                  fill
                  sizes="(min-width: 768px) 164px, 112px"
                  className="object-cover"
                  style={{ objectPosition: s.photo.pos }}
                />
              </span>
            ) : (
              <span
                className="grid h-full w-full place-items-center"
                style={{ background: "#FDECEB" }}
              >
                <motion.span
                  className="grid h-[70px] w-[70px] place-items-center rounded-full text-white md:h-[96px] md:w-[96px]"
                  style={{
                    background: RED,
                    border: "4px double #fff",
                    boxShadow: `0 0 0 3px ${RED}`,
                  }}
                  initial={{ scale: 1.6, rotate: -18, opacity: 0 }}
                  animate={{ scale: 1, rotate: -8, opacity: 1 }}
                  transition={{ ...SPRING_POP, delay: 0.15 }}
                >
                  <Check
                    className="h-9 w-9 md:h-12 md:w-12"
                    strokeWidth={3.2}
                  />
                </motion.span>
              </span>
            )}
            <span
              className="absolute inset-x-0 bottom-1 text-center text-[9px] font-semibold uppercase tracking-[0.12em] text-[#666] md:bottom-1.5 md:text-[10.5px]"
              style={{ fontFamily: MONO }}
            >
              {String(step + 1).padStart(2, "0")} / {N}
            </span>
          </motion.div>
          <div className="min-w-0">
            <b
              className="block text-[24px] font-black italic leading-[1.02] tracking-[-0.01em] md:text-[34px]"
              style={{ color: s.yours ? RED : "#000" }}
            >
              {s.label}
            </b>
            <p className="mt-1.5 text-[14.5px] leading-snug text-[#444] md:mt-2 md:text-[18px]">
              {s.note}
            </p>
            <span className="mt-2.5 flex items-center gap-2 md:mt-3.5">
              <Faces ids={s.who} className="h-7 w-7 md:h-9 md:w-9" />
              <span className="text-[13px] font-bold md:text-[15px]">
                {names(s.who)}
              </span>
            </span>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/* The slide's state lives inside <Slide>, where it knows it is on screen. */
function PipelineBody() {
  const { at: step, pick } = useAutoStep(N, STEP_MS);
  return (
    <>
      <Headline size="xl">Put jednog videa. [[Jedno odobrenje.]]</Headline>
      <Visual className="!mt-5 grid items-center gap-6 md:!mt-9 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12">
        <Snake step={step} pick={pick} />
        <motion.div
          variants={pop}
          custom={0}
          className="w-full"
          style={{ borderRadius: NETO_RADIUS }}
        >
          <Step step={step} />
        </motion.div>
      </Visual>
    </>
  );
}

export function Pipeline() {
  return (
    <Slide id="put-videa" theme="paper">
      <PipelineBody />
    </Slide>
  );
}
