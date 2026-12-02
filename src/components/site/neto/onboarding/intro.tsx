"use client";

import { motion } from "framer-motion";
import { ArrowRight, ChevronRight } from "lucide-react";
import {
  EASE_OUT,
  Headline,
  MONO,
  NETO_RADIUS,
  RED,
  Slide,
  Visual,
  item,
  pop,
  stagger,
  useDeckGo,
  useSlideActive,
} from "../primitives";
import { DEAL, GOALS, MONTHS, NOT_A_PROMISE, pilotShare } from "./data";
import { SPRING } from "./parts";

/* ------------------------------------------------------------------------
   The opening of the call: the cover, today's agenda (each line jumps to
   its part), the deal in one sentence and the pilot's three goals.
   ------------------------------------------------------------------------ */

/* Cover --------------------------------------------------------------------
   Red, text only: we don't have Neto's original logo yet, so no redrawn
   one (Filip's brief). */

function CoverBody() {
  const active = useSlideActive();
  const fade = (delay: number, y = 0) => ({
    initial: { opacity: 0, y },
    animate: active ? { opacity: 1, y: 0 } : { opacity: 0, y },
    transition: { duration: 0.6, delay, ease: EASE_OUT },
  });
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center py-[6vh]">
      <motion.p
        className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FFD9D6] md:text-[13px]"
        style={{ fontFamily: MONO }}
        {...fade(0.1)}
      >
        Onboarding · decembar 2026
      </motion.p>
      <motion.h1
        className="mt-[2.5vh] text-[clamp(3rem,min(15vw,15svh),8.5rem)] font-black italic leading-[0.92] tracking-[-0.02em]"
        {...fade(0.25, 24)}
      >
        Neto
        <span className="mx-[0.18em] text-[#FFB3AE]">×</span>
        <br className="sm:hidden" />
        Skeylo
      </motion.h1>
      <motion.span
        aria-hidden
        className="mt-[3vh] block h-[4px] w-[min(240px,40vw)] origin-left rounded-full bg-white"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: active ? 1 : 0 }}
        transition={{ duration: 0.7, delay: 0.75, ease: EASE_OUT }}
      />
      <motion.p
        className="mt-[3vh] text-[clamp(1.4rem,min(6vw,5svh),2.6rem)] font-extrabold italic leading-[1.1]"
        {...fade(0.9, 12)}
      >
        „Svaki dinar je bitan.“
      </motion.p>
      <motion.div
        className="mt-[5vh] flex flex-wrap items-center gap-2 md:gap-3"
        {...fade(1.2)}
      >
        {MONTHS.map((m, i) => (
          <span key={m.id} className="flex items-center gap-2 md:gap-3">
            <span
              className="bg-black/15 px-3 py-1.5 text-[13px] font-extrabold md:px-4 md:py-2 md:text-[16px]"
              style={{ borderRadius: NETO_RADIUS }}
            >
              {m.name}
            </span>
            {i < MONTHS.length - 1 && (
              <ArrowRight size={14} className="text-[#FFD9D6]" />
            )}
          </span>
        ))}
        <span
          className="ml-1 text-[11px] uppercase tracking-[0.14em] text-[#FFD9D6] md:text-[12px]"
          style={{ fontFamily: MONO }}
        >
          Pilot · 3 meseca
        </span>
      </motion.div>
    </div>
  );
}

export function Cover() {
  return (
    <Slide
      id="cover"
      theme="red"
      eyebrow={false}
      fit={false}
      className="[&>div]:flex-1"
    >
      <CoverBody />
    </Slide>
  );
}

/* Agenda ----------------------------------------------------------------- */

const AGENDA: [string, string][] = [
  ["Dogovor i cilj", "dogovor"],
  ["Tim i saradnja", "tim"],
  ["Plan po mesecima", "tri-meseca"],
  ["Pilot radnje", "radnje"],
  ["Marketing", "strategija"],
  ["Aplikacija i ERP", "aplikacija"],
  ["Kako merimo", "merenje"],
  ["Šta nam treba", "treba"],
  ["Sledeći koraci", "koraci"],
];

export function Agenda() {
  return (
    <Slide id="agenda" theme="paper">
      <AgendaBody />
    </Slide>
  );
}

function AgendaBody() {
  const go = useDeckGo();
  const row = (label: string, id: string, n: string, muted = false) => (
    <motion.li key={id} variants={item}>
      <button
        type="button"
        onClick={() => go?.(id)}
        className="group flex w-full cursor-pointer items-center gap-3 border-b border-[#E4E2DC] py-2 text-left md:gap-4 md:py-3"
      >
        <span
          className="w-7 flex-none text-[12px] font-semibold md:w-9 md:text-[14px]"
          style={{ fontFamily: MONO, color: muted ? "#8A8A8A" : RED }}
        >
          {n}
        </span>
        <span
          className="min-w-0 flex-1 text-[17px] font-extrabold leading-tight md:text-[24px]"
          style={{ color: muted ? "#6B6B6B" : "#000" }}
        >
          {label}
        </span>
        <ChevronRight
          size={18}
          className="flex-none text-[#B5B0A3] transition-transform group-hover:translate-x-1 group-hover:text-[#E2231A]"
        />
      </button>
    </motion.li>
  );
  return (
    <>
      <Headline size="xl">Danas. [[Ceo plan.]]</Headline>
      <Visual className="!mt-4 md:!mt-9">
        <motion.ol
          variants={stagger}
          className="grid md:grid-flow-col md:grid-cols-2 md:grid-rows-5 md:gap-x-12"
        >
          {AGENDA.map(([label, id], i) =>
            row(label, id, String(i + 1).padStart(2, "0")),
          )}
          {row("Dodatak: za Peđu i IT tim", "dodatak", "+", true)}
        </motion.ol>
      </Visual>
    </>
  );
}

/* The deal ---------------------------------------------------------------
   Three months on one bar, cut on the 1st of each month, today marked,
   and the Standard cycle after it, open-ended. */

const CUTS = ["1. 12.", "1. 1.", "1. 2.", "1. 3."];

function DealBody() {
  const active = useSlideActive();
  const today = pilotShare();
  return (
    <>
      <Headline size="xl">{DEAL.headline}</Headline>
      <Visual className="!mt-6 md:!mt-12">
        <div className="grid gap-4 md:grid-cols-[minmax(0,3fr)_minmax(0,1.15fr)] md:gap-6">
          {/* the pilot */}
          <div>
            <div className="relative">
              <div className="grid grid-cols-3 gap-1">
                {MONTHS.map((m, i) => (
                  <motion.div
                    key={m.id}
                    className="relative px-2.5 pb-3 pt-2.5 md:px-5 md:pb-8 md:pt-5"
                    style={{
                      background: i === 0 ? "rgba(226,35,26,0.18)" : "#141414",
                      border: `1px solid ${i === 0 ? "rgba(226,35,26,0.55)" : "#2A2A2A"}`,
                      borderRadius: i === 2 ? "4px 22px 4px 4px" : 4,
                    }}
                    initial={{ opacity: 0, y: 14 }}
                    animate={
                      active ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }
                    }
                    transition={{ ...SPRING, delay: 0.3 + i * 0.12 }}
                  >
                    <span
                      className="block text-[10px] uppercase tracking-[0.12em] text-[#8A8A8A] md:text-[11px]"
                      style={{ fontFamily: MONO }}
                    >
                      {m.year}
                    </span>
                    <b className="block text-[16px] font-extrabold italic leading-tight md:text-[30px]">
                      {m.name}
                    </b>
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-[#B5B5B5] md:mt-1 md:text-[17px]">
                      {m.title}
                    </span>
                  </motion.div>
                ))}
              </div>
              {/* today */}
              <motion.span
                className="pointer-events-none absolute -top-2 bottom-[-6px] w-[2px]"
                style={{
                  left: `calc(${today * 100}% - 1px)`,
                  background: "#fff",
                }}
                initial={{ scaleY: 0 }}
                animate={{ scaleY: active ? 1 : 0 }}
                transition={{ duration: 0.5, delay: 0.9, ease: EASE_OUT }}
              >
                <span
                  className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white px-2 py-[1px] text-[10px] font-extrabold uppercase tracking-[0.1em] text-black md:text-[11px]"
                  style={{ fontFamily: MONO }}
                >
                  Danas
                </span>
              </motion.span>
            </div>
            {/* the 1st of each month */}
            <div className="relative mt-2 h-4">
              {CUTS.map((c, i) => (
                <span
                  key={c}
                  className="absolute top-0 whitespace-nowrap text-[10.5px] font-semibold text-[#8A8A8A] md:text-[12px]"
                  style={{
                    fontFamily: MONO,
                    left: `${(i / 3) * 100}%`,
                    transform:
                      i === 0
                        ? "none"
                        : i === 3
                          ? "translateX(-100%)"
                          : "translateX(-50%)",
                  }}
                >
                  {c}
                </span>
              ))}
            </div>
          </div>

          {/* after the pilot */}
          <motion.div
            className="flex flex-col justify-center px-3.5 py-3 md:px-5 md:py-4"
            style={{
              border: "1.5px dashed #3A3A3A",
              borderRadius: NETO_RADIUS,
            }}
            initial={{ opacity: 0, x: 16 }}
            animate={active ? { opacity: 1, x: 0 } : { opacity: 0, x: 16 }}
            transition={{ ...SPRING, delay: 0.75 }}
          >
            <span
              className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em] text-[#8A8A8A] md:text-[11px]"
              style={{ fontFamily: MONO }}
            >
              <ArrowRight size={12} /> Posle pilota
            </span>
            <b className="mt-0.5 block text-[17px] font-extrabold italic md:text-[24px]">
              {DEAL.after.name}
            </b>
            {DEAL.after.lines.map((l) => (
              <span
                key={l}
                className="mt-0.5 block text-[12.5px] leading-snug text-[#B5B5B5] md:text-[15px]"
              >
                {l}
              </span>
            ))}
          </motion.div>
        </div>

        <motion.ul
          variants={stagger}
          className="mt-5 flex flex-wrap gap-1.5 md:mt-10 md:gap-2.5"
        >
          {DEAL.facts.map((f) => (
            <motion.li
              key={f}
              variants={item}
              className="rounded-full px-3 py-1.5 text-[12.5px] font-bold text-[#E5E5E5] md:px-4 md:py-2 md:text-[16px]"
              style={{
                background: "rgba(255,255,255,0.07)",
                border: "1px solid #2A2A2A",
              }}
            >
              {f}
            </motion.li>
          ))}
        </motion.ul>
      </Visual>
    </>
  );
}

export function Deal() {
  return (
    <Slide id="dogovor" theme="dark">
      <DealBody />
    </Slide>
  );
}

/* The goals -------------------------------------------------------------- */

export function Goals() {
  return (
    <Slide id="cilj" theme="paper">
      <Headline size="xl">Cilj pilota. [[Tri stvari.]]</Headline>
      <Visual className="!mt-5 md:!mt-10">
        <motion.div
          variants={stagger}
          className="grid gap-2.5 md:grid-cols-3 md:gap-5"
        >
          {GOALS.map((g, i) => (
            <motion.article
              key={g.title}
              variants={pop}
              custom={i === 1 ? 0 : i ? 1.5 : -1.5}
              className="flex items-start gap-3 bg-white px-4 py-3 md:block md:px-6 md:py-6"
              style={{ border: "2px solid #000", borderRadius: NETO_RADIUS }}
            >
              <span
                className="flex-none text-[30px] font-black italic leading-none md:text-[56px]"
                style={{ color: RED }}
              >
                {i + 1}
              </span>
              <span className="block md:mt-4">
                <b className="block text-[16.5px] font-extrabold leading-tight md:text-[23px]">
                  {g.title}
                </b>
                <span className="mt-1 block text-[13.5px] leading-snug text-[#555] md:mt-2 md:text-[16.5px]">
                  {g.text}
                </span>
              </span>
            </motion.article>
          ))}
        </motion.div>
        <motion.p
          variants={item}
          className="mt-5 flex items-center gap-3 text-[15px] font-extrabold italic md:mt-10 md:text-[21px]"
        >
          <span
            aria-hidden
            className="block h-[3px] w-8 flex-none rounded-full md:w-12"
            style={{ background: RED }}
          />
          {NOT_A_PROMISE}
        </motion.p>
      </Visual>
    </Slide>
  );
}
