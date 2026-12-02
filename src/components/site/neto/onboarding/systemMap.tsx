"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Check,
  Eye,
  ListChecks,
  Lock,
  ReceiptText,
  ScanBarcode,
  ShoppingCart,
  UserRound,
  Users,
  Warehouse,
  type LucideIcon,
} from "lucide-react";
import {
  HEADLINE_XL,
  MONO,
  RED,
  Slide,
  THEMES,
  Visual,
  item,
  useSlideActive,
} from "../primitives";
import { CATALOG_EXTRA, SKETCHES } from "./data";
import { Packet, curveD, link, type Curve, type Pt } from "./flow";
import { DiagramBox, Kicker, SPRING, Sketch } from "./parts";

/* ------------------------------------------------------------------------
   Luka's first sketch ("Mapa: kako radi u praksi"), made to move, in plain
   words for the owners (Filip's brief: no technical terms here). The Neto
   system in the middle (web + the app), the customer and the till above
   it, the staff and the stock and books below. Three stories play on it
   one after the other: a purchase, a day's tasks (V2), the stock. Each
   step sends a packet down one line and says what it is. The stock is
   only read: nothing in Neto's database changes. Beside it, the condition:
   the meeting with the IT team. The API options are in the appendix.
   ------------------------------------------------------------------------ */

const W = 360;
const H = 330;
const DARK = "#141414";

type NodeId = "kupac" | "kasa" | "sistem" | "zaposleni" | "magacin";

const NODES: Record<
  NodeId,
  { at: Pt; r: number; label: string; icon?: LucideIcon }
> = {
  kupac: { at: [60, 58], r: 40, label: "Kupac", icon: UserRound },
  kasa: { at: [300, 58], r: 40, label: "Kasa", icon: ScanBarcode },
  sistem: { at: [180, 170], r: 58, label: "Neto sistem" },
  zaposleni: { at: [60, 282], r: 40, label: "Zaposleni", icon: Users },
  magacin: {
    at: [300, 282],
    r: 40,
    label: "Magacin i knjige",
    icon: Warehouse,
  },
};

/* One plain line per pair of nodes. Which way a step goes is shown by the
   packet riding it, not by arrowheads. */
const LINE_ENDS = {
  kupacKasa: ["kupac", "kasa"],
  kupacSistem: ["kupac", "sistem"],
  kasaSistem: ["kasa", "sistem"],
  zaposleniSistem: ["zaposleni", "sistem"],
  magacinSistem: ["magacin", "sistem"],
} as const satisfies Record<string, readonly [NodeId, NodeId]>;

type LineId = keyof typeof LINE_ENDS;

const LINES = Object.fromEntries(
  Object.entries(LINE_ENDS).map(([id, [a, b]]) => [
    id,
    link(NODES[a].at, NODES[b].at, 0, [NODES[a].r + 5, NODES[b].r + 5]),
  ]),
) as Record<LineId, Curve>;

/* Each step: the line it rides and whether it rides it backwards. */
const EDGES = {
  barkod: { line: "kupacKasa" },
  racun: { line: "kupacKasa", back: true },
  pita: { line: "kasaSistem" },
  popust: { line: "kasaSistem", back: true },
  belezi: { line: "kasaSistem" },
  zadaci: { line: "zaposleniSistem", back: true },
  uradjeno: { line: "zaposleniSistem" },
  cita: { line: "magacinSistem" },
  menja: { line: "magacinSistem" },
} satisfies Record<string, { line: LineId; back?: boolean }>;

type EdgeId = keyof typeof EDGES;

type Glyph = { text?: string; icon?: LucideIcon };

/* `head` is the slide's headline while the step plays ([[ ]] goes red):
   the words live up there, the diagram stays free of labels. */
type Step = { edge: EdgeId; glyph: Glyph; head: string };

const SCENES: { id: string; label: string; icon: LucideIcon; steps: Step[] }[] =
  [
    {
      id: "kupovina",
      label: "Kupovina",
      icon: ShoppingCart,
      steps: [
        {
          edge: "barkod",
          glyph: { icon: ScanBarcode },
          head: "Kupac pokaže [[barkod.]]",
        },
        {
          edge: "pita",
          glyph: { text: "%?" },
          head: "Kasa pita: [[koji popust?]]",
        },
        {
          edge: "popust",
          glyph: { text: `−${CATALOG_EXTRA}%` },
          head: `Sistem odgovara: [[−${CATALOG_EXTRA}%.]]`,
        },
        {
          edge: "racun",
          glyph: { icon: ReceiptText },
          head: "Račun [[sa popustom.]]",
        },
        {
          edge: "belezi",
          glyph: { icon: UserRound },
          head: "Sistem pamti: [[ko, šta i gde.]]",
        },
      ],
    },
    {
      id: "zadaci",
      label: "Zadaci",
      icon: ListChecks,
      steps: [
        {
          edge: "zadaci",
          glyph: { icon: ListChecks },
          head: "Svako vidi [[svoje zadatke.]]",
        },
        {
          edge: "uradjeno",
          glyph: { icon: Check },
          head: "Urađeno? [[Vidite odmah.]]",
        },
      ],
    },
    {
      id: "magacin",
      label: "Magacin",
      icon: Warehouse,
      steps: [
        {
          edge: "cita",
          glyph: { icon: Eye },
          head: "Sistem magacin [[samo čita.]]",
        },
        {
          edge: "menja",
          glyph: { icon: Lock },
          head: "U Vašoj bazi [[ništa ne menja.]]",
        },
        {
          edge: "zadaci",
          glyph: { icon: ShoppingCart },
          head: "Fali robe? [[Stiže zadatak.]]",
        },
      ],
    },
  ];

const TRAVEL_MS = 1100;
const STEP_MS = 2700;

/* Plays the stories: step after step, and the next story after the last
   step of this one. A tapped story keeps playing, on its own. */
function usePlay() {
  const active = useSlideActive();
  const reduce = useReducedMotion();
  const [scene, setScene] = useState(0);
  const [step, setStep] = useState(0);
  const [tick, setTick] = useState(0);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!active || reduce) return;
    const t = setTimeout(
      () => {
        const n = SCENES[scene].steps.length;
        if (step + 1 < n) setStep(step + 1);
        else {
          setStep(0);
          if (!held) setScene((s) => (s + 1) % SCENES.length);
        }
        setTick((k) => k + 1);
      },
      step === 0 && tick === 0 ? STEP_MS + 500 : STEP_MS,
    );
    return () => clearTimeout(t);
  }, [active, reduce, scene, step, tick, held]);

  return {
    scene,
    step,
    tick,
    pickScene: (i: number) => {
      setHeld(true);
      setScene(i);
      setStep(0);
      setTick((k) => k + 1);
    },
    pickStep: (i: number) => {
      setStep(i);
      setTick((k) => k + 1);
    },
  };
}

function GlyphMark({ g, size = 1 }: { g: Glyph; size?: number }) {
  const w = g.text ? 12 + g.text.length * 7.2 : 26;
  return (
    <g transform={`scale(${size})`}>
      <rect
        x={-w / 2}
        y={-11}
        width={w}
        height={22}
        rx={11}
        fill={RED}
        stroke="#fff"
        strokeWidth={2}
      />
      {g.text ? (
        <text
          y={4.6}
          textAnchor="middle"
          fontSize={12.5}
          fontWeight={900}
          fill="#fff"
          style={{ fontStyle: "italic" }}
        >
          {g.text}
        </text>
      ) : (
        g.icon && (
          <g.icon
            x={-7}
            y={-7}
            width={14}
            height={14}
            color="#fff"
            strokeWidth={2.6}
          />
        )
      )}
    </g>
  );
}

function Diagram({
  scene,
  step,
  tick,
}: {
  scene: number;
  step: number;
  tick: number;
}) {
  const now = SCENES[scene].steps[step];
  const e: { line: LineId; back?: boolean } = EDGES[now.edge];
  const busy = new Set<NodeId>(LINE_ENDS[e.line]);

  return (
    <DiagramBox w={W} h={H} ems={36} max={600} reserve={300}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="absolute inset-0 h-full w-full overflow-visible"
        aria-hidden
      >
        {(Object.keys(LINES) as LineId[]).map((id) => {
          const on = id === e.line;
          return (
            <path
              key={id}
              d={curveD(LINES[id])}
              fill="none"
              stroke={on ? RED : "#2E2E2E"}
              strokeWidth={on ? 2.4 : 1.4}
              strokeLinecap="round"
              style={{ transition: "stroke 300ms, stroke-width 300ms" }}
            />
          );
        })}
        <Packet
          key={`${tick}`}
          c={LINES[e.line]}
          reverse={e.back}
          ms={TRAVEL_MS}
          span={[0.04, 0.8]}
          hold
        >
          <GlyphMark g={now.glyph} />
        </Packet>
      </svg>

      {(Object.keys(NODES) as NodeId[]).map((id) => {
        const n = NODES[id];
        const on = busy.has(id);
        const style: CSSProperties = {
          left: `${(n.at[0] / W) * 100}%`,
          top: `${(n.at[1] / H) * 100}%`,
          width: `${(n.r * 2) / 10}em`,
          height: `${(n.r * 2) / 10}em`,
        };
        if (id === "sistem")
          return (
            <motion.span
              key={id}
              className="absolute flex flex-col items-center justify-center rounded-full text-center text-white"
              style={{ ...style, x: "-50%", y: "-50%", background: RED }}
              animate={{
                scale: on ? 1.04 : 1,
                boxShadow: on
                  ? "0 0 0 0.7em rgba(226,35,26,0.22)"
                  : "0 0 0 0em rgba(226,35,26,0)",
              }}
              transition={SPRING}
            >
              <b className="text-[2em] font-black italic leading-[0.95]">
                Neto
                <br />
                sistem
              </b>
              <span
                className="mt-[0.5em] text-[1em] font-semibold text-[#FFD9D6]"
                style={{ fontFamily: MONO }}
              >
                web + aplikacija
              </span>
            </motion.span>
          );
        const Icon = n.icon!;
        return (
          <motion.span
            key={id}
            className="absolute flex flex-col items-center justify-center rounded-full text-center"
            style={{
              ...style,
              x: "-50%",
              y: "-50%",
              background: DARK,
              border: "0.2em solid",
            }}
            animate={{
              borderColor: on ? RED : "#333333",
              color: on ? "#FFFFFF" : "#B5B5B5",
            }}
            transition={{ duration: 0.3 }}
            initial={false}
          >
            <Icon
              className="h-[2.2em] w-[2.2em]"
              style={{ color: on ? "#FF4B42" : "#8A8A8A" }}
            />
            <span className="mt-[0.3em] px-[0.4em] text-[1.1em] font-extrabold leading-[1.05]">
              {n.label}
            </span>
          </motion.span>
        );
      })}
    </DiagramBox>
  );
}

function Tabs({ scene, pick }: { scene: number; pick: (i: number) => void }) {
  return (
    <div className="relative grid grid-cols-3 rounded-full border border-[#333] p-1">
      <motion.span
        aria-hidden
        className="absolute inset-y-1 left-1 w-[calc((100%-8px)/3)] rounded-full bg-white"
        initial={false}
        animate={{ x: `${scene * 100}%` }}
        transition={SPRING}
      />
      {SCENES.map((s, i) => (
        <button
          key={s.id}
          type="button"
          aria-pressed={scene === i}
          onClick={() => pick(i)}
          className="relative flex cursor-pointer items-center justify-center gap-1.5 rounded-full px-2 py-2 text-[13px] font-extrabold transition-colors duration-300 md:text-[15px]"
          style={{ color: scene === i ? "#000" : "#BDBDBD" }}
        >
          <s.icon size={15} className="flex-none" />
          {s.label}
        </button>
      ))}
    </div>
  );
}

/* The steps of the story as numbered dots: where we are, and a way back. */
function Dots({
  scene,
  step,
  pickStep,
}: {
  scene: number;
  step: number;
  pickStep: (i: number) => void;
}) {
  const steps = SCENES[scene].steps;
  return (
    <div className="flex items-center justify-center gap-2 lg:justify-start">
      {steps.map((_, i) => {
        const on = i === step;
        return (
          <button
            key={`${scene}-${i}`}
            type="button"
            onClick={() => pickStep(i)}
            aria-label={`Korak ${i + 1}`}
            aria-current={on ? "step" : undefined}
            className="grid h-8 w-8 cursor-pointer place-items-center rounded-full text-[13px] font-black transition-colors duration-300 md:h-9 md:w-9 md:text-[14px]"
            style={{
              background: on
                ? RED
                : i < step
                  ? "rgba(226,35,26,0.25)"
                  : "rgba(255,255,255,0.08)",
              color: on ? "#fff" : i < step ? "#FF8A84" : "#8A8A8A",
            }}
          >
            {i + 1}
          </button>
        );
      })}
    </div>
  );
}

/* The headline is the step: it changes as the story plays. Two lines are
   kept for it, so the diagram under it never jumps. */
function StepHead({ scene, step }: { scene: number; step: number }) {
  const parts = SCENES[scene].steps[step].head
    .split(/(\[\[.*?\]\])/g)
    .filter(Boolean);
  return (
    <div className={`relative min-h-[2.1em] ${HEADLINE_XL}`}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.h1
          key={`${scene}-${step}`}
          className="font-extrabold italic tracking-[-0.01em]"
          initial={{ opacity: 0, y: "0.25em" }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: "-0.15em", transition: { duration: 0.12 } }}
          transition={SPRING}
        >
          {parts.map((p, i) =>
            p.startsWith("[[") ? (
              <span
                key={i}
                className="rounded-[2px] px-[0.06em]"
                style={{
                  color: THEMES.dark.hl,
                  background: `linear-gradient(${THEMES.dark.swipe}, ${THEMES.dark.swipe}) no-repeat left 88% / 100% 70%`,
                  WebkitBoxDecorationBreak: "clone",
                  boxDecorationBreak: "clone",
                }}
              >
                {p.slice(2, -2)}
              </span>
            ) : (
              <span key={i}>{p}</span>
            ),
          )}
        </motion.h1>
      </AnimatePresence>
    </div>
  );
}

/* The condition for connecting the till, as the blue sticky note from the
   sketch: a full note on a wide screen, one line on a phone. */
function Condition({ short = false }: { short?: boolean }) {
  if (short)
    return (
      <p className="flex items-center justify-center gap-2 text-[12px] font-bold text-[#CFCFCF]">
        <span
          className="rounded-[3px] px-1.5 py-[1px] text-[10px] font-black uppercase tracking-[0.08em] text-[#0B2A4A]"
          style={{ background: "#3B8FE0" }}
        >
          Uslov
        </span>
        Sastanak sa IT-jem o kasi i bazi
      </p>
    );
  return (
    <div
      className="relative max-w-[360px] px-5 pb-5 pt-4 text-[#0B2A4A] shadow-[0_18px_30px_-18px_rgba(0,0,0,0.8)]"
      style={{ background: "#3B8FE0", rotate: "-1.5deg" }}
    >
      <p className="text-[13px] font-black uppercase tracking-[0.1em]">Uslov</p>
      <p className="mt-1.5 text-[18px] font-extrabold leading-snug">
        Sastanak sa IT-jem: koji sistem kase koristite, i da li može da se
        poveže.
      </p>
    </div>
  );
}

/* The slide's state lives inside <Slide>, where it knows it is on screen. */
function SystemMapBody() {
  const { scene, step, tick, pickScene, pickStep } = usePlay();
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <motion.div variants={item} className="min-w-0 flex-1">
          <Kicker color="#FF4B42">Kako sistem radi</Kicker>
          <div className="mt-1.5 md:mt-2">
            <StepHead scene={scene} step={step} />
          </div>
        </motion.div>
        <motion.div variants={item} className="lg:hidden">
          <Sketch sketch={SKETCHES.mapa} className="w-[54px]" />
        </motion.div>
      </div>
      <Visual className="!mt-3 grid items-center gap-3 md:!mt-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-12">
        <div className="lg:order-2">
          <Tabs scene={scene} pick={pickScene} />
          <div className="mt-6 hidden lg:block">
            <Dots scene={scene} step={step} pickStep={pickStep} />
          </div>
          <div className="mt-8 hidden items-start gap-6 lg:flex">
            <Condition />
            <Sketch sketch={SKETCHES.mapa} className="w-[84px]" />
          </div>
        </div>
        <div className="lg:order-1">
          <Diagram scene={scene} step={step} tick={tick} />
          <div className="mt-3 grid gap-2.5 lg:hidden">
            <Dots scene={scene} step={step} pickStep={pickStep} />
            <Condition short />
          </div>
        </div>
      </Visual>
    </>
  );
}

export function SystemMap() {
  return (
    <Slide id="sistem" theme="dark">
      <SystemMapBody />
    </Slide>
  );
}
