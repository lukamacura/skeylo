"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeftRight,
  BadgePercent,
  BarChart3,
  BookOpen,
  Boxes,
  FileSpreadsheet,
  ScanBarcode,
  ListChecks,
  Star,
  Store,
  Users,
} from "lucide-react";
import {
  DISPLAY,
  Headline,
  MONO,
  RED,
  Slide,
  Visual,
  useSlideActive,
} from "../primitives";
import { ERP, OS_STEP_WHEN } from "./data";
import { Face, Faces, SPRING, SPRING_POP, useAutoStep } from "./parts";

/* ------------------------------------------------------------------------
   The next steps from the second sketch ("Predlog koraka za dalje"), with
   the sticky note from the first one as the condition for step one: talk
   to Peđa, Bogdan and the IT team about the system they use now and
   whether the two can be connected well. Step four was "Taskovi i UI" on
   the sketch; since 2026-12-01 it is the build of the whole ERP (Luka: no
   separate "zadaci"). Four tabs that play on their own; each one shows
   its step and when it happens. In the appendix, for Peđa and IT.
   ------------------------------------------------------------------------ */

const BEAT = 4800;
const weeks = (i: number) => OS_STEP_WHEN[i];

/* 1. ---------------------------------------------------------------------- */

function ItMeeting() {
  return (
    <div className="grid h-full items-center gap-4 md:grid-cols-[auto_minmax(0,1fr)] md:gap-8">
      <div className="flex items-center justify-center gap-3 md:flex-col md:gap-2">
        <div className="flex flex-col items-center">
          <span className="text-[24px] md:text-[30px]">
            <Faces
              ids={["pedja", "bogdan"]}
              className="h-14 w-14 md:h-20 md:w-20"
              ring="#000"
            />
          </span>
          <b className="mt-1 text-[13px] md:text-[15px]">Peđa, Bogdan · IT</b>
        </div>
        <motion.span
          className="grid h-9 w-9 place-items-center rounded-full md:rotate-90"
          style={{ background: RED }}
          animate={{ scale: [1, 1.12, 1] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
        >
          <ArrowLeftRight size={18} />
        </motion.span>
        <div className="flex flex-col items-center">
          <Face id="luka" className="h-14 w-14 md:h-20 md:w-20" ring="#000" />
          <b className="mt-1 text-[13px] md:text-[15px]">Luka · Skeylo</b>
        </div>
      </div>

      {/* the blue sticky note from the sketch */}
      <motion.div
        className="relative mx-auto w-full max-w-[420px] px-4 pb-4 pt-3.5 text-[#0B2A4A] shadow-[0_18px_30px_-18px_rgba(0,0,0,0.8)] md:px-6 md:pb-6 md:pt-5"
        style={{ background: "#3B8FE0", fontFamily: DISPLAY }}
        initial={{ rotate: 6, y: 20, opacity: 0 }}
        animate={{ rotate: -1.5, y: 0, opacity: 1 }}
        transition={{ ...SPRING_POP, delay: 0.15 }}
      >
        <p className="text-[12px] font-black uppercase tracking-[0.1em] md:text-[14px]">
          Uslov za početak
        </p>
        <svg viewBox="0 0 200 8" className="mt-0.5 h-2 w-40" aria-hidden>
          <path
            d="M1 5c8-6 12 4 20 0s12-6 20 0 12 4 20 0 12-6 20 0 12 4 20 0 12-6 20 0 12 4 20 0 12-6 20 0 12 4 20 0"
            fill="none"
            stroke="#0B2A4A"
            strokeWidth="1.6"
          />
        </svg>
        <p className="mt-2 text-[15px] font-extrabold leading-snug md:text-[19px]">
          Koji sistem kasa koristi danas, i kako da oba sistema povežemo bez
          muke.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {["Koji je sistem?", "Ima li API?", "Excel / XML izvoz?"].map(
            (q, i) => (
              <motion.span
                key={q}
                className="rounded-full bg-white/90 px-2.5 py-1 text-[12px] font-bold md:text-[14px]"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...SPRING, delay: 0.5 + i * 0.12 }}
              >
                {q}
              </motion.span>
            ),
          )}
        </div>
      </motion.div>
    </div>
  );
}

/* 2. ---------------------------------------------------------------------- */

const MINI = [
  { x: 50, y: 14, w: 34, label: "Radnje" },
  { x: 12, y: 58, w: 21, label: "Zaposleni" },
  { x: 37, y: 58, w: 21, label: "Zadaci" },
  { x: 62, y: 58, w: 21, label: "Kupci" },
  { x: 87, y: 58, w: 21, label: "Lager" },
  { x: 62, y: 88, w: 26, label: "Transakcije" },
];

function Blueprint() {
  return (
    <div
      className="relative mx-auto h-full max-w-[560px] overflow-hidden rounded-[10px]"
      style={{
        background: "#123A6B",
        backgroundImage:
          "linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px)",
        backgroundSize: "16px 16px",
      }}
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
        aria-hidden
      >
        {[
          "M50 21V36H12V51",
          "M50 36H37V51",
          "M50 36H62V51",
          "M50 36H87V51",
          "M62 65V81",
          "M22.5 58H26.5",
        ].map((d, i) => (
          <motion.path
            key={d}
            d={d}
            fill="none"
            stroke="#9CC7FF"
            strokeWidth="0.7"
            vectorEffect="non-scaling-stroke"
            style={{ strokeWidth: 1.6 }}
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{
              duration: 0.5,
              delay: 0.5 + i * 0.12,
              ease: "easeOut",
            }}
          />
        ))}
      </svg>
      {MINI.map((b, i) => (
        <motion.span
          key={b.label}
          className="absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-[5px] border-2 border-[#9CC7FF] bg-[#0E2F57] py-1 text-[11px] font-extrabold text-white md:text-[14px]"
          style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%` }}
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ ...SPRING_POP, delay: 0.1 + i * 0.09 }}
        >
          {b.label}
        </motion.span>
      ))}
      <span
        className="absolute bottom-2 right-3 text-[9.5px] uppercase tracking-[0.14em] text-[#9CC7FF] md:text-[11px]"
        style={{ fontFamily: MONO }}
      >
        Next.js · Supabase
      </span>
    </div>
  );
}

/* 3. ---------------------------------------------------------------------- */

/* Dots running the wire: both ways, one way, or a file once a day. Each
   dot rides a full-width layer that slides by its own width, so it moves
   by transform only. */
function Rider({
  delay,
  back = false,
  color,
}: {
  delay: number;
  back?: boolean;
  color: string;
}) {
  return (
    <motion.span
      className="absolute inset-0"
      animate={{ x: back ? ["100%", "0%"] : ["0%", "100%"] }}
      transition={{ duration: 1.4, repeat: Infinity, ease: "linear", delay }}
    >
      <span
        className="absolute left-0 top-1/2 -ml-1 -mt-1 h-2 w-2 rounded-full"
        style={{ background: color }}
      />
    </motion.span>
  );
}

function Wire({ kind }: { kind: "live" | "read" | "file" }) {
  return (
    <span className="relative mx-3 block h-6 flex-1 overflow-hidden md:mx-4">
      <span className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 bg-[#333]" />
      {kind !== "file" &&
        [0, 1, 2].map((k) => (
          <Rider
            key={`r${k}`}
            delay={k * 0.47}
            color={kind === "live" ? RED : "#FF8A84"}
          />
        ))}
      {kind === "live" &&
        [0, 1, 2].map((k) => (
          <Rider key={`l${k}`} delay={0.23 + k * 0.47} back color="#fff" />
        ))}
      {kind === "file" && (
        <motion.span
          className="absolute inset-y-0 left-[11px] right-[11px]"
          animate={{ x: ["0%", "0%", "100%", "100%"], opacity: [0, 1, 1, 0] }}
          transition={{
            duration: 3.2,
            repeat: Infinity,
            times: [0, 0.15, 0.7, 1],
            ease: "easeInOut",
          }}
        >
          <span className="absolute left-0 top-1/2 -ml-[11px] -mt-[11px] grid h-[22px] w-[22px] place-items-center rounded-[4px] bg-[#1D7A45] text-white">
            <FileSpreadsheet size={14} />
          </span>
        </motion.span>
      )}
    </span>
  );
}

const WAYS: {
  kind: "live" | "read" | "file";
  name: string;
  note: string;
  best?: boolean;
}[] = [
  { kind: "live", name: "API uživo", note: "popust u trenutku", best: true },
  { kind: "read", name: "API · samo čitanje", note: "sistem samo čita" },
  { kind: "file", name: "Excel / XML", note: "izvoz, npr. jednom dnevno" },
];

function Connection() {
  return (
    <div className="mx-auto grid h-full max-w-[600px] content-center gap-2.5 md:gap-3.5">
      {WAYS.map((w, i) => (
        <motion.div
          key={w.kind}
          className="rounded-[10px] px-3 py-2 md:px-4 md:py-3"
          style={{
            background: w.best
              ? "rgba(226,35,26,0.12)"
              : "rgba(255,255,255,0.04)",
            border: `1px solid ${w.best ? "rgba(226,35,26,0.6)" : "#2A2A2A"}`,
          }}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...SPRING, delay: 0.1 + i * 0.1 }}
        >
          <p className="mb-1 flex items-center gap-2 text-[13px] font-extrabold md:text-[16px]">
            {w.name}
            {w.best && (
              <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-[1px] text-[10.5px] font-black uppercase text-white md:text-[11.5px]"
                style={{ background: RED }}
              >
                <Star size={10} fill="#fff" />
                Najbolje
              </span>
            )}
            <span className="ml-auto text-[11px] font-semibold text-[#8A8A8A] md:text-[13px]">
              {w.note}
            </span>
          </p>
          <div className="flex items-center">
            <span className="flex items-center gap-1 text-[11.5px] font-bold text-[#CFCFCF] md:text-[13px]">
              <ScanBarcode size={15} style={{ color: "#FF4B42" }} />
              Kasa
            </span>
            <Wire kind={w.kind} />
            <span
              className="rounded-[5px] px-1.5 py-[1px] text-[11.5px] font-black italic text-white md:text-[13px]"
              style={{ background: RED }}
            >
              Neto sistem
            </span>
          </div>
        </motion.div>
      ))}
    </div>
  );
}

/* 4. ---------------------------------------------------------------------- */

/* The ERP's sectors (data.ts ERP), BI first; they come in one by one and
   the one being built is lit. */
const SECTOR_ICON: Record<string, React.ElementType> = {
  kupci: Users,
  akcije: BadgePercent,
  artikli: Boxes,
  zadaci: ListChecks,
  radnje: Store,
  bi: BarChart3,
  znanje: BookOpen,
};
const MODULES: [React.ElementType, string][] = ERP.map((e) => [
  SECTOR_ICON[e.id],
  e.name,
]);

function Modules() {
  const active = useSlideActive();
  const reduce = useReducedMotion();
  const [lit, setLit] = useState(0);
  useEffect(() => {
    if (!active || reduce) return;
    const t = setTimeout(() => setLit((l) => (l + 1) % MODULES.length), 850);
    return () => clearTimeout(t);
  }, [active, reduce, lit]);

  return (
    <div className="mx-auto flex h-full max-w-[600px] flex-col justify-center">
      <div className="grid grid-cols-4 gap-1.5 md:grid-cols-7 md:gap-2.5">
        {MODULES.map(([Icon, label], i) => {
          const on = i === lit;
          return (
            <motion.div
              key={label}
              className="flex flex-col items-center gap-1.5 rounded-[12px] px-1 py-2.5 text-center md:gap-2 md:py-5"
              style={{
                background: on
                  ? "rgba(226,35,26,0.16)"
                  : "rgba(255,255,255,0.05)",
                border: `1px solid ${on ? "rgba(226,35,26,0.6)" : "#262626"}`,
                transition: "background 300ms, border-color 300ms",
              }}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...SPRING, delay: 0.1 + i * 0.07 }}
            >
              <Icon
                className="h-6 w-6 md:h-7 md:w-7"
                style={{ color: on ? "#FF4B42" : "#8A8A8A" }}
              />
              <span className="text-[11px] font-extrabold leading-tight md:text-[13.5px]">
                {label}
              </span>
            </motion.div>
          );
        })}
      </div>
      <p
        className="mt-4 text-center text-[11px] uppercase tracking-[0.14em] text-[#8A8A8A] md:text-[12px]"
        style={{ fontFamily: MONO }}
      >
        Jedan sistem · web i telefon
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------------ */

const STEPS: { label: string; short: string; View: () => ReactNode }[] = [
  { label: "Sastanak sa IT-jem", short: "IT sastanak", View: ItMeeting },
  { label: "Temelj sistema", short: "Temelj", View: Blueprint },
  { label: "Veza sa kasom", short: "Kasa", View: Connection },
  { label: "Izgradnja ERP-a", short: "ERP", View: Modules },
];

/* The slide's state lives inside <Slide>, where it knows it is on screen. */
function OsStepsBody() {
  const active = useSlideActive();
  const { at, pick, playing } = useAutoStep(STEPS.length, BEAT);
  const { View } = STEPS[at];
  return (
    <>
      <Headline size="xl">Do veze sa kasom. [[Četiri koraka.]]</Headline>
      <Visual className="!mt-4 md:!mt-8">
        <div className="grid grid-cols-4 gap-1.5 md:gap-3">
          {STEPS.map((s, i) => {
            const on = i === at;
            return (
              <button
                key={s.label}
                type="button"
                onClick={() => pick(i)}
                aria-pressed={on}
                className="relative cursor-pointer overflow-hidden rounded-[10px] px-2 pb-2.5 pt-2 text-left transition-colors duration-300 md:px-4 md:pb-3.5 md:pt-3"
                style={{
                  background: on
                    ? "rgba(226,35,26,0.14)"
                    : "rgba(255,255,255,0.04)",
                  border: `1px solid ${on ? "rgba(226,35,26,0.6)" : "#262626"}`,
                }}
              >
                <span
                  className="block text-[10px] font-semibold uppercase tracking-[0.12em] md:text-[11px]"
                  style={{
                    fontFamily: MONO,
                    color: on || i < at ? "#FF4B42" : "#6B6B6B",
                  }}
                >
                  {i < at ? "✓ " : ""}
                  {String(i + 1).padStart(2, "0")}
                </span>
                <b className="mt-0.5 block text-[12.5px] font-extrabold leading-tight md:text-[17px]">
                  <span className="md:hidden">{s.short}</span>
                  <span className="hidden md:inline">{s.label}</span>
                </b>
                <span className="mt-0.5 hidden text-[12px] text-[#8A8A8A] md:block">
                  {weeks(i)}
                </span>
                {on && active && (
                  <motion.i
                    key={`${at}-${playing}`}
                    aria-hidden
                    className="absolute bottom-0 left-0 block h-[2px] w-full origin-left"
                    style={{ background: RED }}
                    initial={{ scaleX: playing ? 0 : 1 }}
                    animate={{ scaleX: 1 }}
                    transition={{
                      duration: playing ? BEAT / 1000 : 0,
                      ease: "linear",
                    }}
                  />
                )}
              </button>
            );
          })}
        </div>
        <div className="relative mt-3 h-[290px] md:mt-5 md:h-[300px]">
          <AnimatePresence initial={false}>
            <motion.div
              key={at}
              className="absolute inset-0"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={SPRING}
            >
              <View />
            </motion.div>
          </AnimatePresence>
        </div>
        <p
          className="mt-2 text-center text-[11px] uppercase tracking-[0.14em] text-[#8A8A8A] md:hidden"
          style={{ fontFamily: MONO }}
        >
          {weeks(at)}
        </p>
      </Visual>
    </>
  );
}

export function OsSteps() {
  return (
    <Slide id="os-koraci" theme="dark">
      <OsStepsBody />
    </Slide>
  );
}
