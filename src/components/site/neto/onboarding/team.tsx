"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeftRight, MessagesSquare } from "lucide-react";
import {
  Headline,
  MONO,
  NETO_RADIUS,
  RED,
  Slide,
  Visual,
  item,
} from "../primitives";
import { DIRECT, NETO, SKEYLO } from "./data";
import { Packet, curveD, type Curve, type Pt } from "./flow";
import {
  Face,
  SPRING,
  isNeto,
  nameOf,
  useAutoStep,
  type Who,
  DiagramBox,
} from "./parts";

/* ------------------------------------------------------------------------
   Two teams and the one group between them. Neto's five on top, Skeylo's
   six below, every line runs into the shared group; the only direct line
   is the technical one (Peđa and Luka). One message rides the line of the
   person on the card. Tap anyone to see what they do on the project;
   until then the slide walks through everyone on its own.
   ------------------------------------------------------------------------ */

const W = 360;
const H = 272;
const HUB: Pt = [180, 136];
const TOP = 44;
const BOTTOM = 228;

/* Skeylo in Filip's order, mirrored, so Luka sits under Peđa and the
   technical line is short. */
const SK_ORDER = [
  "kuzma",
  "stefan",
  "nina",
  "filip",
  "mihajlo",
  "luka",
] as const;

type Node = { id: Who; at: Pt };

const NODES: Node[] = [
  ...NETO.map((p, i): Node => ({ id: p.id, at: [44 + i * 68, TOP] })),
  ...SK_ORDER.map((id, i): Node => ({ id, at: [34 + i * 58.4, BOTTOM] })),
];

const pos = (id: Who) => NODES.find((n) => n.id === id)!.at;

/* From a face to the group: leave the face straight down (or up), arrive
   at the group from above (or below). */
function toHub([x, y]: Pt): Curve {
  const down = y < HUB[1];
  const y0 = y + (down ? 27 : -27);
  const y1 = HUB[1] + (down ? -19 : 19);
  const mid = (y0 + y1) / 2;
  return [
    [x, y0],
    [x, mid],
    [HUB[0], mid],
    [HUB[0], y1],
  ];
}

const LINES = new Map(NODES.map((n) => [n.id, toHub(n.at)]));

/* The technical line, bowing out to the right around the group. */
const [D_NETO, D_SK, D_LABEL] = DIRECT;
const DIRECT_C: Curve = (() => {
  const [ax, ay] = pos(D_NETO);
  const [bx, by] = pos(D_SK);
  return [
    [ax + 18, ay + 20],
    [W + 4, ay + 70],
    [W + 4, by - 70],
    [bx + 14, by - 22],
  ];
})();

const ORDER: Who[] = [...NETO.map((p) => p.id), ...SKEYLO.map((p) => p.id)];
const STEP_MS = 2600;

/* One message at a time, back and forth on the picked person's line. */
function useBeat() {
  const reduce = useReducedMotion();
  const [beat, setBeat] = useState(0);
  return { beat, next: () => setBeat((b) => b + 1), reduce };
}

function Diagram({ at, pick }: { at: Who; pick: (id: Who) => void }) {
  const { beat, next, reduce } = useBeat();
  const lit = (id: Who) =>
    id === at ||
    ((at === D_NETO || at === D_SK) && (id === D_NETO || id === D_SK));
  const directOn = at === D_NETO || at === D_SK;

  return (
    <DiagramBox w={W} h={H} ems={36} max={660} reserve={330}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="absolute inset-0 h-full w-full overflow-visible"
        aria-hidden
      >
        {NODES.map((n) => {
          const on = lit(n.id) && n.id === at;
          return (
            <path
              key={n.id}
              d={curveD(LINES.get(n.id)!)}
              fill="none"
              stroke={on ? RED : "#E4E2DC"}
              strokeWidth={on ? 2.2 : 1.2}
              style={{ transition: "stroke 300ms, stroke-width 300ms" }}
            />
          );
        })}
        <path
          d={curveD(DIRECT_C)}
          fill="none"
          stroke={directOn ? RED : "#D9D6CE"}
          strokeWidth={directOn ? 2.2 : 1.2}
          strokeDasharray="5 5"
          className={directOn ? "neto-onb-dash" : undefined}
          style={{ transition: "stroke 300ms" }}
        />
        {!reduce && (
          <Packet
            key={`${at}-${beat}`}
            c={LINES.get(at)!}
            reverse={beat % 2 === 1}
            ms={1100}
            onDone={next}
          >
            <circle r={3.4} fill={RED} />
          </Packet>
        )}
      </svg>

      {/* the label on the direct line */}
      <span
        className="absolute flex items-center gap-[0.3em] rounded-full px-[0.6em] py-[0.2em] text-[1em] font-extrabold"
        style={{
          left: `${(352 / W) * 100}%`,
          top: `${(HUB[1] / H) * 100}%`,
          transform: "translate(-50%, -50%)",
          background: directOn ? RED : "#fff",
          color: directOn ? "#fff" : "#6B6B6B",
          border: `1px solid ${directOn ? RED : "#D9D6CE"}`,
          transition: "background 300ms, color 300ms",
        }}
      >
        <ArrowLeftRight className="h-[1em] w-[1em]" />
        {D_LABEL}
      </span>

      {/* the group */}
      <div
        className="absolute flex items-center gap-[0.55em] bg-black px-[1em] py-[0.6em] text-white"
        style={{
          left: `${(HUB[0] / W) * 100}%`,
          top: `${(HUB[1] / H) * 100}%`,
          transform: "translate(-50%, -50%)",
          borderRadius: "0.5em 1.6em 0.5em 0.5em",
        }}
      >
        <MessagesSquare
          className="h-[1.6em] w-[1.6em]"
          style={{ color: "#FF4B42" }}
        />
        <span className="leading-[1.1]">
          <b className="block whitespace-nowrap text-[1.3em] font-extrabold italic">
            Neto × Skeylo
          </b>
          <span
            className="block text-[0.85em] uppercase tracking-[0.12em] text-[#B5B5B5]"
            style={{ fontFamily: MONO }}
          >
            Jedna grupa
          </span>
        </span>
      </div>

      {/* the people */}
      {NODES.map((n, i) => {
        const on = n.id === at;
        const neto = isNeto(n.id);
        return (
          <motion.button
            key={n.id}
            type="button"
            onClick={() => pick(n.id)}
            aria-pressed={on}
            aria-label={nameOf(n.id)}
            className="absolute flex w-[6.2em] cursor-pointer flex-col items-center focus-visible:outline-none"
            style={{
              left: `${(n.at[0] / W) * 100}%`,
              top: `${(n.at[1] / H) * 100}%`,
              x: "-50%",
              y: "-37%",
            }}
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: on ? 1.12 : 1 }}
            transition={{ ...SPRING, delay: on ? 0 : 0.1 + i * 0.035 }}
            whileTap={{ scale: 0.94 }}
          >
            <Face
              id={n.id}
              className={neto ? "h-[4.6em] w-[4.6em]" : "h-[4.3em] w-[4.3em]"}
              ring={on ? RED : "#fff"}
            />
            <span className="mt-[0.35em] whitespace-nowrap text-[1.15em] font-extrabold leading-none">
              {nameOf(n.id)}
            </span>
          </motion.button>
        );
      })}

      {/* side labels */}
      <span
        className="absolute left-0 top-0 -translate-y-[60%] text-[0.9em] font-semibold uppercase tracking-[0.14em]"
        style={{ fontFamily: MONO, color: RED }}
      >
        Neto Marketi
      </span>
      <span
        className="absolute bottom-0 left-0 translate-y-[120%] text-[0.9em] font-semibold uppercase tracking-[0.14em] text-[#6B6B6B]"
        style={{ fontFamily: MONO }}
      >
        Skeylo
      </span>
    </DiagramBox>
  );
}

/* Who the picked person is and what they do on the project. */
function Card({ id }: { id: Who }) {
  const neto = NETO.find((p) => p.id === id);
  const sk = SKEYLO.find((p) => p.id === id);
  const role = neto ? neto.role || "Neto Marketi" : sk!.role;
  const chips = neto ? (neto.does ?? []) : sk!.does;
  const direct = id === D_NETO ? D_SK : id === D_SK ? D_NETO : null;

  return (
    <div className="relative h-[124px] w-full md:h-[132px]">
      <AnimatePresence initial={false}>
        <motion.div
          key={id}
          className="absolute inset-0 flex items-center gap-3 bg-white px-3.5 md:gap-4 md:px-5"
          style={{ border: "2px solid #000", borderRadius: NETO_RADIUS }}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={SPRING}
        >
          <Face
            id={id}
            className="h-12 w-12 text-[16px] md:h-16 md:w-16"
            ring={RED}
          />
          <div className="min-w-0">
            <p className="text-[18px] font-extrabold leading-tight md:text-[22px]">
              {sk ? sk.full : nameOf(id)}{" "}
              <span
                className="block text-[13px] font-bold sm:inline md:text-[16px]"
                style={{ color: RED }}
              >
                <span className="hidden sm:inline">· </span>
                {role}
              </span>
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1 md:mt-2 md:gap-1.5">
              {chips.map((label) => (
                <span
                  key={label}
                  className="inline-flex items-center gap-1 rounded-full bg-[#F2F0EA] px-2 py-[2px] text-[11.5px] font-bold md:px-2.5 md:py-1 md:text-[14px]"
                >
                  {label}
                </span>
              ))}
              {direct && (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2 py-[3px] text-[12px] font-bold text-white md:px-2.5 md:py-1 md:text-[14px]"
                  style={{ background: RED }}
                >
                  <ArrowLeftRight size={13} />
                  {nameOf(direct)} · {D_LABEL}
                </span>
              )}
              {neto && !neto.does?.length && !direct && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F2F0EA] px-2 py-[3px] text-[12px] font-bold md:px-2.5 md:py-1 md:text-[14px]">
                  <MessagesSquare size={13} style={{ color: RED }} />U grupi
                </span>
              )}
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/* The slide's state lives inside <Slide>, where it knows it is on screen. */
function TeamBody() {
  const { at, pick } = useAutoStep(ORDER.length, STEP_MS);
  const who = ORDER[at];
  return (
    <>
      <Headline size="xl">Dva tima. [[Jedna grupa.]]</Headline>
      <Visual className="!mt-6 grid items-center gap-7 md:!mt-10 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-12">
        <Diagram at={who} pick={(id) => pick(ORDER.indexOf(id))} />
        <motion.div variants={item} className="lg:max-w-[440px]">
          <Card id={who} />
        </motion.div>
      </Visual>
    </>
  );
}

export function Team() {
  return (
    <Slide id="tim" theme="paper">
      <TeamBody />
    </Slide>
  );
}
