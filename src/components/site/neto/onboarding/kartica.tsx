"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  Check,
  Clock,
  CreditCard,
  Gift,
  Home,
  KeyRound,
  MapPin,
  ScanBarcode,
  Server,
  Sun,
  Tag,
} from "lucide-react";
import {
  DISPLAY,
  Headline,
  MONO,
  RED,
  Slide,
  Visual,
  item,
  useSlideActive,
} from "../primitives";
import { FIRST_BUY_OFF } from "../redizajn/data";
import { SKETCHES } from "./data";
import { DiagramBox, Sketch } from "./parts";

/* ------------------------------------------------------------------------
   The Neto card, from Luka's third sketch, played as one story (Luka,
   2026-12-01: everything animated, generation shown slowly; the app on
   the phone looks exactly like the offer's card screen):
     1. the customer's ID (their key) and the time go into the generator,
        the number types itself out, it turns into a Code 128 bar code that
        draws itself on the Neto card, the screen goes to 100%;
     2. at the till in the Neto market the scanner reads it, beep, the
        till has the number;
     3. the till sends it to the server, the server checks it and sends
        back the discount, the receipt prints.
   One stage drawn in em (36 x 40), every move a transform or a fade, beat
   by beat, looping with a new code each time. The three steps beside it
   can be tapped; the line under it says what is happening.
   ------------------------------------------------------------------------ */

const W = 360;
const H = 400;

const ID = "#2041";
const TIME = "14:32:05";

/* The beats, how long each one holds, and which step it belongs to. */
const DUR = [
  1300, 1400, 2000, 2600, 1100, 1100, 1400, 1100, 1400, 1000, 1300, 2500,
];
const STEP_OF = [0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 2];
const STEP_START = [0, 5, 8];
const STEPS = ["Telefon pravi kod", "Kasa skenira", "Server vraća popust"];
const SAYS = [
  "Kupac ima svoj ključ (ID), a telefon zna tačno vreme",
  "Ključ i vreme ulaze u generator",
  "Od njih nastaje broj. Novi na svakih 30 sekundi.",
  "Broj postaje Code 128 bar kod na Neto kartici",
  "Ekran na 100% svetline, da skener lako pročita",
  "Neto market, na kasi",
  "Skener čita bar kod",
  "Bip. Kasa ima broj.",
  "Kasa šalje broj serveru",
  "Server proverava: kod važi, kupac je pronađen",
  `Server vraća popust: −${FIRST_BUY_OFF}%`,
  "Račun sa popustom. Kupovina se upisuje kupcu.",
];

/* The same cycle always gives the same code. */
function codeFor(seed: number) {
  let s = (seed * 2654435761 + 97) >>> 0 || 1;
  const r = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
  const bars: { x: number; w: number }[] = [];
  let x = 0;
  const put = (w: number, bar: boolean) => {
    if (bar) bars.push({ x, w });
    x += w;
  };
  put(2, true);
  put(1, false);
  put(1, true);
  put(1, false);
  while (x < 90) {
    put(1 + Math.floor(r() * 3), true);
    put(1 + Math.floor(r() * 3), false);
  }
  put(1, false);
  put(2, true);
  put(1, false);
  put(1, true);
  const number = Array.from({ length: 10 }, () => Math.floor(r() * 10)).join(
    "",
  );
  return { bars, width: x, number };
}

function useBeats() {
  const active = useSlideActive();
  const [cycle, setCycle] = useState(0);
  const [b, setB] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => {
      if (b + 1 < DUR.length) setB(b + 1);
      else {
        setB(0);
        setCycle((c) => c + 1);
      }
    }, DUR[b]);
    return () => clearTimeout(t);
  }, [active, b]);
  return { cycle, b, jump: (step: number) => setB(STEP_START[step]) };
}

const SMOOTH = { type: "spring", bounce: 0, visualDuration: 0.6 } as const;

/* A length in the stage's em, for an element whose own font size is
   `scale` times the stage's (its transforms count in its own em). */
const em = (n: number, scale = 1) => `${+(n / scale).toFixed(3)}em`;

/* Types `text` out, one character at a time, from the moment it mounts. */
function Typed({ text, every = 95 }: { text: string; every?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (n >= text.length) return;
    const t = setTimeout(() => setN(n + 1), every);
    return () => clearTimeout(t);
  }, [n, text, every]);
  return (
    <span>
      {text.slice(0, n)}
      <motion.span
        className="ml-[0.05em] inline-block w-[0.08em] bg-current align-middle"
        style={{ height: "1em" }}
        animate={{ opacity: [1, 0, 1] }}
        transition={{ duration: 0.8, repeat: Infinity }}
      />
    </span>
  );
}

/* ------------------------------------------------------------------------ */
/* The phone: the offer's card screen                                       */
/* ------------------------------------------------------------------------ */

function Bars({ seed, drawn }: { seed: number; drawn: boolean }) {
  const { bars, width } = useMemo(() => codeFor(seed), [seed]);
  return (
    <svg
      viewBox={`0 0 ${width} 30`}
      preserveAspectRatio="none"
      className="block h-full w-full"
      aria-hidden
    >
      {bars.map((bar, i) => (
        <motion.rect
          key={i}
          x={bar.x}
          y={0}
          width={bar.w}
          height={30}
          fill="#000"
          style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }}
          initial={false}
          animate={{ scaleY: drawn ? 1 : 0, opacity: drawn ? 1 : 0 }}
          transition={{
            type: "spring",
            bounce: 0,
            visualDuration: 0.3,
            /* slowly, left to right, after the number has landed */
            delay: drawn ? 0.7 + (bar.x / width) * 1.4 : 0,
          }}
        />
      ))}
    </svg>
  );
}

/* The same screen as the offer's app (redizajn/journey.tsx, "Neto
   kartica"), drawn in that phone's em (21.6 x 44) and scaled down to fit. */
function CardScreen({ seed, b }: { seed: number; b: number }) {
  const { number } = useMemo(() => codeFor(seed), [seed]);
  const drawn = b >= 3;
  const bright = b >= 4;
  const scanning = b === 6;
  const read = b >= 7;
  return (
    <div
      className="absolute inset-0 flex flex-col px-[1.2em] pt-[4.2em] text-[#111]"
      style={{ background: "#F7F6F2", fontFamily: DISPLAY }}
    >
      {/* status bar: the brightness turning up */}
      <motion.span
        className="absolute right-[1.6em] top-[1.1em] flex items-center gap-[0.25em] text-[0.8em] font-bold"
        initial={false}
        animate={{
          opacity: bright ? 1 : 0.45,
          color: bright ? RED : "#8A8A8A",
        }}
        transition={{ duration: 0.4 }}
      >
        <Sun className="h-[1.2em] w-[1.2em]" />
        {bright ? "100%" : "40%"}
      </motion.span>

      <div className="flex items-center justify-between">
        <span
          className="inline-block -rotate-2 px-[0.6em] py-[0.1em] text-[1.05em] font-black italic text-white"
          style={{
            background: RED,
            borderRadius: "0.25em 0.7em 0.25em 0.25em",
          }}
        >
          Neto
        </span>
        <span className="text-[0.85em] font-bold text-[#6B6B6B]">
          Moj nalog
        </span>
      </div>
      <b className="mt-[0.9em] block text-[1.55em] font-black italic leading-[1.05]">
        Dobrodošli
        <br />u Neto!
      </b>

      <div
        className="relative mt-[1em] flex aspect-[1.6] w-full flex-col justify-between p-[1em] text-white"
        style={{
          background: `linear-gradient(135deg, ${RED}, #9E120B)`,
          borderRadius: "1.2em",
          boxShadow: "0 1.2em 2.4em -1.2em rgba(226,35,26,0.7)",
        }}
      >
        <span
          className="text-[0.7em] uppercase tracking-[0.14em] opacity-90"
          style={{ fontFamily: MONO }}
        >
          Neto kartica
        </span>
        <span className="flex items-end gap-[0.4em]">
          <b className="text-[2.7em] font-black italic leading-[0.85]">
            −{FIRST_BUY_OFF}%
          </b>
          <span className="pb-[0.15em] text-[0.8em] font-bold leading-[1.1]">
            na prvu
            <br />
            kupovinu
          </span>
        </span>
        <span className="relative block h-[3.4em] overflow-hidden rounded-[0.45em] bg-white px-[0.6em] pb-[1.05em] pt-[0.35em]">
          <Bars seed={seed} drawn={drawn} />
          <motion.span
            className="absolute inset-x-0 bottom-[0.1em] text-center text-[0.6em] tracking-[0.2em] text-black"
            style={{ fontFamily: MONO }}
            initial={false}
            animate={{ opacity: drawn ? 1 : 0 }}
            transition={{ duration: 0.4, delay: drawn ? 2.1 : 0 }}
          >
            99 {number}
          </motion.span>
          {/* the scanner's line: a full-height layer sliding by its own
              height, so it moves by transform only */}
          <AnimatePresence>
            {scanning && (
              <motion.span
                className="absolute inset-0"
                initial={{ y: "6%", opacity: 0 }}
                animate={{ y: ["6%", "66%", "6%", "66%"], opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 1.3, ease: "easeInOut" }}
              >
                <span
                  className="absolute inset-x-[0.3em] top-0 block h-[2px] rounded-full"
                  style={{
                    background: "#FF2A1F",
                    boxShadow: "0 0 8px 2px rgba(255,42,31,0.75)",
                  }}
                />
              </motion.span>
            )}
          </AnimatePresence>
          <motion.span
            className="pointer-events-none absolute inset-0 bg-[#16A34A]"
            initial={false}
            animate={{ opacity: b === 7 ? [0, 0.35, 0] : 0 }}
            transition={{ duration: 0.6 }}
          />
        </span>
        {read && (
          <motion.span
            className="absolute -right-[0.5em] -top-[0.5em] grid h-[2em] w-[2em] place-items-center rounded-full bg-[#16A34A] text-white"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", bounce: 0.4, visualDuration: 0.3 }}
          >
            <Check className="h-[1.2em] w-[1.2em]" strokeWidth={3.4} />
          </motion.span>
        )}
      </div>

      <span className="mt-[1em] flex items-center justify-center gap-[0.5em] text-[0.95em] font-bold text-[#6B6B6B]">
        <ScanBarcode className="h-[1.3em] w-[1.3em]" style={{ color: RED }} />
        Pokažite kod na kasi
      </span>

      <div className="mt-[1.1em] grid grid-cols-2 gap-[0.55em]">
        {(
          [
            [Tag, "Akcije nedelje"],
            [Gift, "Neto Klub"],
            [Bell, "Obaveštenja"],
            [MapPin, "Tvoj Neto"],
          ] as const
        ).map(([Icon, label]) => (
          <span
            key={label}
            className="flex items-center gap-[0.5em] rounded-[0.8em] bg-white px-[0.7em] py-[0.75em] text-[0.85em] font-bold"
            style={{ boxShadow: "inset 0 0 0 1px #E4E2DC" }}
          >
            <Icon
              className="h-[1.25em] w-[1.25em] flex-none"
              style={{ color: RED }}
            />
            {label}
          </span>
        ))}
      </div>

      {/* tab bar */}
      <div
        className="absolute inset-x-0 bottom-0 flex items-start justify-around bg-white px-[1em] pb-[1.8em] pt-[0.7em]"
        style={{ boxShadow: "0 -1px 0 #E4E2DC" }}
      >
        {(
          [
            [Home, "Početna", false],
            [Tag, "Akcije", false],
            [CreditCard, "Kartica", true],
            [Gift, "Klub", false],
          ] as const
        ).map(([Icon, label, on]) => (
          <span
            key={label}
            className="flex flex-col items-center gap-[0.2em] text-[0.7em] font-bold"
            style={{ color: on ? RED : "#8A8A8A" }}
          >
            <Icon className="h-[1.9em] w-[1.9em]" />
            {label}
          </span>
        ))}
      </div>

      {/* the screen turning up to full brightness */}
      <motion.span
        className="pointer-events-none absolute inset-0 bg-white mix-blend-soft-light"
        initial={false}
        animate={{ opacity: bright ? 0.6 : 0 }}
        transition={{ duration: 0.6 }}
      />
      <motion.span
        className="pointer-events-none absolute inset-0 bg-black"
        initial={false}
        animate={{ opacity: bright ? 0 : 0.12 }}
        transition={{ duration: 0.6 }}
      />
    </div>
  );
}

/* The offer's phone body around it: 21.6 x 44 of its em. */
function PhoneCard({ seed, b }: { seed: number; b: number }) {
  return (
    <div className="absolute inset-0" style={{ fontSize: "0.6em" }}>
      <div
        className="absolute inset-0 p-[0.55em]"
        style={{
          background: "#1b1b1d",
          borderRadius: "3.4em",
          boxShadow:
            "0 0 0 1.5px #8d8d92, 0 0 0 3px #3a3a3c, 0 30px 60px -30px rgba(0,0,0,0.7)",
        }}
      >
        <div
          className="relative h-full w-full overflow-hidden"
          style={{ borderRadius: "2.9em", isolation: "isolate" }}
        >
          <CardScreen seed={seed} b={b} />
          <span className="absolute left-1/2 top-[0.6em] z-30 block h-[1.7em] w-[5.6em] -translate-x-1/2 rounded-full bg-black" />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* The market and the server                                                 */
/* ------------------------------------------------------------------------ */

/* A handheld scanner, pointing left. */
function Scanner({ beam }: { beam: boolean }) {
  return (
    <svg
      viewBox="0 0 120 120"
      className="h-full w-full overflow-visible"
      aria-hidden
    >
      <motion.path
        d="M14 40 L-40 22 L-40 58 Z"
        fill={RED}
        initial={false}
        animate={{ opacity: beam ? [0.15, 0.35, 0.15] : 0 }}
        transition={beam ? { duration: 0.45, repeat: 2 } : { duration: 0.2 }}
      />
      <path
        d="M56 54 L84 108 Q88 116 96 112 L104 108 Q110 104 106 96 L82 50 Z"
        fill="#2A2A2A"
      />
      <path
        d="M70 70 Q66 80 72 84"
        stroke="#555"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
      <rect x="12" y="18" width="84" height="44" rx="16" fill="#333" />
      <rect x="20" y="24" width="68" height="10" rx="5" fill="#444" />
      <rect
        x="8"
        y="28"
        width="10"
        height="24"
        rx="4"
        fill={beam ? RED : "#7A2420"}
      />
    </svg>
  );
}

/* The till: display, keys, and the receipt printer on top. */
function Till({ b, number }: { b: number; number: string }) {
  const showNumber = b >= 7 && b < 11;
  const total = b >= 11;
  return (
    <div className="absolute inset-0">
      <motion.div
        className="absolute left-[2.6em] right-[2.6em] top-[0.6em] rounded-t-[0.3em] bg-white px-[0.5em] pt-[0.4em] text-[#111]"
        style={{ height: "5.6em", y: "-100%", originY: 1, fontFamily: MONO }}
        initial={false}
        animate={{ scaleY: total ? 1 : 0, opacity: total ? 1 : 0 }}
        transition={{ ...SMOOTH, delay: total ? 0.5 : 0 }}
      >
        <p className="flex justify-between text-[0.55em]">
          <span>Kafa</span>
          <span>2.480</span>
        </p>
        <p
          className="flex justify-between text-[0.55em] font-semibold"
          style={{ color: "#16A34A" }}
        >
          <span>−{FIRST_BUY_OFF}% Neto</span>
          <span>−124</span>
        </p>
        <p className="mt-[0.2em] flex justify-between border-t border-dashed border-[#999] pt-[0.2em] text-[0.62em] font-semibold">
          <span>Ukupno</span>
          <span>2.356</span>
        </p>
      </motion.div>
      <div
        className="absolute inset-x-0 bottom-0 top-[0.6em] rounded-[0.8em] bg-[#1A1A1A] p-[0.6em]"
        style={{ boxShadow: "0 1em 2em -1em rgba(0,0,0,0.8)" }}
      >
        <span className="absolute left-[2.4em] right-[2.4em] top-[-0.3em] h-[0.6em] rounded-[0.2em] bg-[#2A2A2A]" />
        <div
          className="flex h-[3.8em] items-center justify-center rounded-[0.4em] bg-[#0B3D22] px-[0.4em] text-center"
          style={{ fontFamily: MONO }}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={total ? "t" : showNumber ? "n" : "i"}
              className="text-[1em] font-semibold leading-tight text-[#7CFFB2]"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2 }}
            >
              {total ? (
                <>
                  2.356 RSD
                  <span className="block text-[0.75em] text-[#C9FFDF]">
                    −{FIRST_BUY_OFF}% Neto kartica
                  </span>
                </>
              ) : showNumber ? (
                <>99 {number}</>
              ) : (
                "Kasa 2"
              )}
            </motion.span>
          </AnimatePresence>
        </div>
        <div className="mt-[0.5em] grid grid-cols-4 gap-[0.3em]">
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} className="h-[0.9em] rounded-[0.2em] bg-[#3A3A3A]" />
          ))}
        </div>
      </div>
    </div>
  );
}

function ServerBox({ b }: { b: number }) {
  const ok = b >= 9;
  return (
    <div
      className="absolute inset-0 flex items-center gap-[0.7em] rounded-[0.9em] bg-[#141414] px-[0.9em]"
      style={{
        border: `0.12em solid ${ok ? "#16A34A" : "#333"}`,
        transition: "border-color 300ms",
      }}
    >
      <span
        className="grid h-[4.2em] w-[4.2em] flex-none place-items-center rounded-[0.8em] text-white"
        style={{ background: RED }}
      >
        <Server className="h-[2.2em] w-[2.2em]" />
      </span>
      <span className="min-w-0 leading-tight">
        <b className="block text-[1.6em] font-extrabold text-white">
          Neto server
        </b>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={ok ? "ok" : "wait"}
            className="block text-[1.1em] font-semibold"
            style={{ color: ok ? "#4ADE80" : "#8A8A8A", fontFamily: MONO }}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2 }}
          >
            {ok ? `✓ kod važi · kupac ${ID}` : "API · čeka"}
          </motion.span>
        </AnimatePresence>
      </span>
    </div>
  );
}

/* The generator: what goes in, then the number being made. */
function Generator({ b, number }: { b: number; number: string }) {
  const stage = b === 0 ? "idle" : b === 1 ? "in" : b === 2 ? "type" : "done";
  return (
    <motion.div
      className="absolute left-[7em] top-[6.6em] flex h-[5.6em] w-[22em] flex-col items-center justify-center rounded-[0.9em] text-white"
      style={{
        background: "#141414",
        border: "0.12em solid #333",
        fontFamily: MONO,
      }}
      initial={false}
      animate={{
        opacity: b <= 3 ? 1 : 0,
        scale: b === 1 ? [1, 1.05, 1] : 1,
        borderColor: b >= 1 && b <= 3 ? RED : "#333333",
      }}
      transition={{ duration: 0.5 }}
    >
      <span className="text-[0.95em] uppercase tracking-[0.14em] text-[#8A8A8A]">
        Generator · Code 128
      </span>
      <span className="mt-[0.25em] h-[1.6em] text-[1.5em] font-semibold">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={stage}
            className="block"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25 }}
          >
            {stage === "idle" ? (
              <span className="text-[#555]">· · ·</span>
            ) : stage === "in" ? (
              <span>
                {ID} <span style={{ color: RED }}>+</span> {TIME}
              </span>
            ) : stage === "type" ? (
              <Typed text={`99 ${number}`} />
            ) : (
              <span style={{ color: "#4ADE80" }}>99 {number}</span>
            )}
          </motion.span>
        </AnimatePresence>
      </span>
    </motion.div>
  );
}

/* ------------------------------------------------------------------------ */
/* The stage                                                                 */
/* ------------------------------------------------------------------------ */

function Stage({ cycle, b }: { cycle: number; b: number }) {
  const { number } = useMemo(() => codeFor(cycle), [cycle]);
  const step = STEP_OF[b];
  const gen = step === 0;
  const scan = step === 1;
  const send = step === 2;

  /* where each piece stands, per step (em, top-left) */
  const phone = gen
    ? { x: em(11.5), y: em(13.3), rotate: 0, opacity: 1 }
    : scan
      ? { x: em(12.5), y: em(10), rotate: -9, opacity: 1 }
      : { x: em(-16), y: em(10), rotate: -9, opacity: 0 };
  const scanner = scan
    ? { x: em(25), y: em(16.5), opacity: 1 }
    : { x: em(40), y: em(16.5), opacity: 0 };
  const till = gen
    ? { x: em(0), y: em(32), opacity: 0 }
    : scan
      ? { x: em(0), y: em(27.5), opacity: 1 }
      : { x: em(12), y: em(27.5), opacity: 1 };

  return (
    <DiagramBox w={W} h={H} ems={36} max={520} reserve={300}>
      <motion.div
        key={cycle}
        className="absolute inset-0"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.4 }}
      >
        {/* where we are */}
        <motion.span
          className="absolute left-0 top-0 flex items-center gap-[0.4em] rounded-full px-[0.8em] py-[0.3em] text-[1.3em] font-bold"
          initial={false}
          animate={{ opacity: gen ? 0 : 1, y: gen ? -6 : 0 }}
          transition={SMOOTH}
          style={{ background: "rgba(255,255,255,0.08)", color: "#CFCFCF" }}
        >
          <span
            className="px-[0.35em] text-[0.9em] font-black italic text-white"
            style={{ background: RED, borderRadius: "0.2em 0.6em 0.2em 0.2em" }}
          >
            Neto
          </span>
          market · kasa 2
        </motion.span>

        {/* 1. the key and the time go into the generator */}
        <motion.span
          className="absolute flex items-center gap-[0.4em] rounded-full bg-white px-[0.8em] py-[0.4em] text-[1.4em] font-extrabold text-[#111]"
          initial={{ opacity: 0, x: em(0.3, 1.4), y: em(0.6, 1.4), scale: 0.8 }}
          animate={
            b === 0
              ? { x: em(0.3, 1.4), y: em(0.6, 1.4), opacity: 1, scale: 1 }
              : { x: em(10, 1.4), y: em(8, 1.4), opacity: 0, scale: 0.6 }
          }
          transition={{ ...SMOOTH, visualDuration: b === 1 ? 0.9 : 0.5 }}
        >
          <KeyRound className="h-[1.1em] w-[1.1em]" style={{ color: RED }} />
          ID kupca <span style={{ fontFamily: MONO }}>{ID}</span>
        </motion.span>
        <motion.span
          className="absolute flex items-center gap-[0.4em] rounded-full bg-white px-[0.8em] py-[0.4em] text-[1.4em] font-extrabold text-[#111]"
          initial={{
            opacity: 0,
            x: em(20.5, 1.4),
            y: em(0.6, 1.4),
            scale: 0.8,
          }}
          animate={
            b === 0
              ? { x: em(20.5, 1.4), y: em(0.6, 1.4), opacity: 1, scale: 1 }
              : { x: em(17, 1.4), y: em(8, 1.4), opacity: 0, scale: 0.6 }
          }
          transition={{
            ...SMOOTH,
            visualDuration: b === 1 ? 0.9 : 0.5,
            delay: b === 0 ? 0.15 : 0,
          }}
        >
          <Clock className="h-[1.1em] w-[1.1em]" style={{ color: RED }} />
          <span style={{ fontFamily: MONO }}>{TIME}</span>
        </motion.span>

        <Generator b={b} number={number} />

        {/* the number dropping from the generator onto the card */}
        <motion.span
          className="absolute rounded-full px-[0.6em] py-[0.25em] text-[1.2em] font-semibold text-white"
          style={{
            background: "#16A34A",
            fontFamily: MONO,
            left: "50%",
            x: "-50%",
          }}
          initial={false}
          animate={
            b === 3
              ? {
                  y: [em(10.5, 1.2), em(22.5, 1.2)],
                  opacity: [1, 1, 0],
                  scale: [1, 1, 0.6],
                }
              : { y: em(10.5, 1.2), opacity: 0 }
          }
          transition={
            b === 3
              ? { duration: 0.75, ease: [0.4, 0, 0.6, 1] }
              : { duration: 0.2 }
          }
        >
          99 {number}
        </motion.span>

        {/* the phone (the offer's: 21.6 x 44 of its em at 0.6) */}
        <motion.div
          className="absolute h-[26.4em] w-[12.96em]"
          initial={false}
          animate={phone}
          transition={SMOOTH}
        >
          <PhoneCard seed={cycle} b={b} />
        </motion.div>

        {/* 2. the scanner */}
        <motion.div
          className="absolute h-[11em] w-[11em]"
          initial={false}
          animate={scanner}
          transition={SMOOTH}
        >
          <Scanner beam={b === 6} />
          <AnimatePresence>
            {b === 7 && (
              <motion.span
                className="absolute -top-[1.2em] left-[2em] rounded-full bg-[#16A34A] px-[0.6em] py-[0.15em] text-[1.3em] font-black italic text-white"
                initial={{ opacity: 0, y: 6, scale: 0.8 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{
                  type: "spring",
                  bounce: 0.4,
                  visualDuration: 0.3,
                }}
              >
                Bip!
              </motion.span>
            )}
          </AnimatePresence>
        </motion.div>

        {/* the till */}
        <motion.div
          className="absolute h-[11.5em] w-[12em]"
          initial={false}
          animate={till}
          transition={SMOOTH}
        >
          <Till b={b} number={number} />
        </motion.div>

        {/* 3. the server, and the line to it */}
        <motion.span
          className="absolute left-[17.9em] top-[12em] h-[15.5em] w-0 border-l-[0.15em] border-dashed border-[#444]"
          initial={false}
          animate={{ opacity: send && b < 11 ? 1 : 0, scaleY: send ? 1 : 0 }}
          style={{ originY: 1 }}
          transition={SMOOTH}
        />
        <motion.div
          className="absolute left-[6.5em] top-[3em] h-[9em] w-[23em]"
          initial={false}
          animate={{ opacity: send ? 1 : 0, y: send ? 0 : -16 }}
          transition={SMOOTH}
        >
          <ServerBox b={b} />
        </motion.div>
        {/* up: the number; down: the discount */}
        <motion.span
          className="absolute w-[13em] rounded-full px-[0.6em] py-[0.35em] text-center text-[1.3em] font-semibold text-white"
          style={{
            background: "#333",
            fontFamily: MONO,
            left: "50%",
            x: "-50%",
          }}
          initial={false}
          animate={
            b === 8
              ? { y: [em(25.5, 1.3), em(12, 1.3)], opacity: [0, 1, 1, 0] }
              : { y: em(25.5, 1.3), opacity: 0 }
          }
          transition={
            b === 8
              ? { duration: 1.1, ease: [0.45, 0, 0.25, 1] }
              : { duration: 0.15 }
          }
        >
          99 {number}
        </motion.span>
        <motion.span
          className="absolute rounded-full px-[0.7em] py-[0.25em] text-[1.8em] font-black italic text-white"
          style={{ background: RED, left: "50%", x: "-50%" }}
          initial={false}
          animate={
            b === 10
              ? { y: [em(12, 1.8), em(25, 1.8)], opacity: [0, 1, 1, 0] }
              : { y: em(12, 1.8), opacity: 0 }
          }
          transition={
            b === 10
              ? { duration: 1.1, ease: [0.45, 0, 0.25, 1] }
              : { duration: 0.15 }
          }
        >
          −{FIRST_BUY_OFF}%
        </motion.span>
      </motion.div>
    </DiagramBox>
  );
}

/* ------------------------------------------------------------------------ */

function KarticaBody() {
  const { cycle, b, jump } = useBeats();
  const step = STEP_OF[b];
  return (
    <div className="grid items-center gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)] lg:gap-12">
      <div>
        <div className="flex items-start justify-between gap-3">
          <Headline size="xl">Neto kartica. [[Od koda do popusta.]]</Headline>
          <motion.div variants={item} className="lg:hidden">
            <Sketch sketch={SKETCHES.kartica} tilt={4} className="w-[78px]" />
          </motion.div>
        </div>

        {/* the three steps */}
        <motion.ol
          variants={item}
          className="mt-3 grid grid-cols-3 gap-1.5 md:mt-6 md:gap-2 lg:grid-cols-1"
        >
          {STEPS.map((s, i) => {
            const on = i === step;
            return (
              <li key={s}>
                <button
                  type="button"
                  onClick={() => jump(i)}
                  aria-pressed={on}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-[10px] px-2.5 py-2 text-left transition-colors duration-300 md:px-3.5 md:py-3"
                  style={{
                    background: on
                      ? "rgba(226,35,26,0.14)"
                      : "rgba(255,255,255,0.04)",
                    border: `1px solid ${on ? "rgba(226,35,26,0.6)" : "#262626"}`,
                  }}
                >
                  <span
                    className="grid h-6 w-6 flex-none place-items-center rounded-full text-[12px] font-black text-white transition-colors duration-300 md:h-7 md:w-7 md:text-[13px]"
                    style={{ background: on || i < step ? RED : "#2A2A2A" }}
                  >
                    {i + 1}
                  </span>
                  <span
                    className="text-[12px] font-extrabold leading-tight transition-colors duration-300 md:text-[17px]"
                    style={{ color: on ? "#fff" : "#8A8A8A" }}
                  >
                    {s}
                  </span>
                </button>
              </li>
            );
          })}
        </motion.ol>

        <div className="mt-8 hidden lg:block">
          <Sketch sketch={SKETCHES.kartica} tilt={-3} className="w-[170px]" />
        </div>
      </div>

      <Visual className="!mt-1 lg:!mt-0">
        <Stage cycle={cycle} b={b} />
        {/* what is happening, in words, under the picture */}
        <div className="relative mx-auto mt-2 h-[40px] max-w-[520px] md:h-[44px]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={b}
              className="absolute inset-0 text-center text-[14px] font-bold leading-snug text-white md:text-[16px]"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4, transition: { duration: 0.1 } }}
              transition={{ duration: 0.2 }}
            >
              {SAYS[b]}
            </motion.p>
          </AnimatePresence>
        </div>
      </Visual>
    </div>
  );
}

export function Kartica() {
  return (
    <Slide id="kartica" theme="dark">
      <KarticaBody />
    </Slide>
  );
}
