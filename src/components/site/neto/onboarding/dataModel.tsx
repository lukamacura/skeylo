"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Boxes,
  ListChecks,
  ReceiptText,
  Store,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import {
  Headline,
  MONO,
  NETO_RADIUS,
  RED,
  Slide,
  Visual,
  item,
} from "../primitives";
import { SKETCHES } from "./data";
import { SPRING, Sketch, useAutoStep, DiagramBox } from "./parts";

/* ------------------------------------------------------------------------
   Luka's second sketch ("Basic dijagram klasa"): what Neto OS is built on.
   A store has its staff, its tasks, its customers and its stock; staff
   have tasks; customers have purchases. Tap a part and its links light up,
   with a few example rows of what it holds. The rows are made up.
   ------------------------------------------------------------------------ */

const W = 380;
const H = 250;
const BOX_H = 40;

type Id = "radnje" | "zaposleni" | "zadaci" | "kupci" | "lager" | "transakcije";

const BOXES: Record<
  Id,
  { at: [number, number]; w: number; label: string; icon: LucideIcon }
> = {
  radnje: { at: [190, 32], w: 124, label: "Radnje", icon: Store },
  zaposleni: { at: [46, 128], w: 86, label: "Zaposleni", icon: Users },
  zadaci: { at: [150, 128], w: 82, label: "Zadaci", icon: ListChecks },
  kupci: { at: [254, 128], w: 82, label: "Kupci", icon: UserRound },
  lager: { at: [340, 128], w: 72, label: "Lager", icon: Boxes },
  transakcije: {
    at: [254, 214],
    w: 112,
    label: "Transakcije",
    icon: ReceiptText,
  },
};

const ORDER: Id[] = [
  "radnje",
  "zaposleni",
  "zadaci",
  "kupci",
  "transakcije",
  "lager",
];

const BUS = 82;
const top = (id: Id) => BOXES[id].at[1] - BOX_H / 2;
const bottom = (id: Id) => BOXES[id].at[1] + BOX_H / 2;

/* Every link, as an orthogonal path like the sketch. */
const LINKS: { a: Id; b: Id; d: string }[] = [
  ...(["zaposleni", "zadaci", "kupci", "lager"] as Id[]).map((b) => ({
    a: "radnje" as Id,
    b,
    d: `M190 ${bottom("radnje")}V${BUS}H${BOXES[b].at[0]}V${top(b)}`,
  })),
  {
    a: "zaposleni",
    b: "zadaci",
    d: `M${46 + 41} 128H${150 - 41}`,
  },
  {
    a: "kupci",
    b: "transakcije",
    d: `M254 ${bottom("kupci")}V${top("transakcije")}`,
  },
];

const SAMPLE: Record<Id, { rows: [string, string][]; says: string }> = {
  radnje: {
    rows: [
      ["Fruškogorska", "otvorena u 07:00"],
      ["Checklista", "12/12 ✓"],
    ],
    says: "Svaka radnja ima svoje ljude, zadatke, kupce i lager.",
  },
  zaposleni: {
    rows: [
      ["Ana", "Fruškogorska · 3 zadatka"],
      ["Marko", "Fruškogorska · 2 zadatka"],
    ],
    says: "Svako vidi samo svoju radnju i svoje zadatke.",
  },
  zadaci: {
    rows: [
      ["Popuniti raf sa kafom", "Ana ✓"],
      ["Prijem robe u 10:00", "Marko"],
    ],
    says: "Zadatak ima radnju, osobu i rok.",
  },
  kupci: {
    rows: [
      ["Kupac #2041", "Neto kartica · 14 kupovina"],
      ["Kupac #2042", "nov · −5% na prvu"],
    ],
    says: "Kupac iz aplikacije, vezan za radnju u kojoj kupuje.",
  },
  transakcije: {
    rows: [
      ["#1042 · 678 RSD", "−5% · Fruškogorska"],
      ["#1041 · 2.356 RSD", "Neto kartica"],
    ],
    says: "Svaka kupovina sa kase, upisana kupcu.",
  },
  lager: {
    rows: [
      ["Mleko 1 l", "12 / 30 ⚠"],
      ["Mlevena kafa", "16 / 20"],
    ],
    says: "Stanje po radnji, čitano iz magacina.",
  },
};

function Diagram({ at, pick }: { at: Id; pick: (id: Id) => void }) {
  const lit = (l: (typeof LINKS)[number]) => l.a === at || l.b === at;
  const near = new Set<Id>([at]);
  LINKS.forEach((l) => {
    if (lit(l)) {
      near.add(l.a);
      near.add(l.b);
    }
  });

  return (
    <DiagramBox w={W} h={H} ems={38} max={640} reserve={350}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="absolute inset-0 h-full w-full overflow-visible"
        aria-hidden
      >
        {/* dim links first, lit ones on top */}
        {[...LINKS]
          .sort((x, y) => Number(lit(x)) - Number(lit(y)))
          .map((l) => {
            const on = lit(l);
            return (
              <path
                key={`${l.a}-${l.b}`}
                d={l.d}
                fill="none"
                stroke={on ? RED : "#CFCBC0"}
                strokeWidth={on ? 2.4 : 1.4}
                strokeLinejoin="round"
                style={{ transition: "stroke 300ms, stroke-width 300ms" }}
              />
            );
          })}
      </svg>

      {(Object.keys(BOXES) as Id[]).map((id, i) => {
        const b = BOXES[id];
        const on = id === at;
        const close = near.has(id);
        const Icon = b.icon;
        return (
          <motion.button
            key={id}
            type="button"
            onClick={() => pick(id)}
            aria-pressed={on}
            className="absolute flex cursor-pointer items-center justify-center gap-[0.3em] whitespace-nowrap text-[1.12em] font-extrabold"
            style={{
              left: `${((b.at[0] - b.w / 2) / W) * 100}%`,
              top: `${((b.at[1] - BOX_H / 2) / H) * 100}%`,
              width: `${(b.w / W) * 100}%`,
              height: `${(BOX_H / H) * 100}%`,
              borderRadius: "0.3em 1em 0.3em 0.3em",
              border: "0.16em solid",
            }}
            initial={{ opacity: 0, y: 10 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: on ? 1.06 : 1,
              background: on ? RED : "#FFFFFF",
              color: on ? "#FFFFFF" : close ? RED : "#111111",
              borderColor: on || close ? RED : "#111111",
            }}
            transition={{ ...SPRING, delay: on ? 0 : 0.05 + i * 0.04 }}
            whileTap={{ scale: 0.95 }}
          >
            <Icon className="h-[1.05em] w-[1.05em] flex-none" />
            {b.label}
          </motion.button>
        );
      })}
    </DiagramBox>
  );
}

function Card({ id }: { id: Id }) {
  const s = SAMPLE[id];
  const b = BOXES[id];
  return (
    <div className="relative h-[124px] md:h-[150px]">
      <AnimatePresence initial={false}>
        <motion.div
          key={id}
          className="absolute inset-0 flex flex-col justify-center bg-white px-3.5 py-3 md:px-5"
          style={{ border: "2px solid #000", borderRadius: NETO_RADIUS }}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={SPRING}
        >
          <p className="flex items-center gap-2 text-[16px] font-extrabold md:text-[19px]">
            <b.icon size={18} style={{ color: RED }} />
            {b.label}
            <span
              className="ml-auto text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#8A8A8A] md:text-[10.5px]"
              style={{ fontFamily: MONO }}
            >
              primer
            </span>
          </p>
          <div className="mt-1.5 grid gap-1 md:mt-2">
            {s.rows.map(([k, v], i) => (
              <motion.p
                key={k}
                className="flex items-baseline justify-between gap-3 rounded-[6px] bg-[#F7F6F2] px-2.5 py-1 text-[12.5px] md:text-[14.5px]"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ ...SPRING, delay: 0.12 + i * 0.08 }}
              >
                <b className="truncate font-bold">{k}</b>
                <span
                  className="flex-none text-[#555]"
                  style={{ fontFamily: MONO, fontSize: "0.88em" }}
                >
                  {v}
                </span>
              </motion.p>
            ))}
          </div>
          <p className="mt-1.5 text-[12.5px] leading-snug text-[#555] md:mt-2 md:text-[14.5px]">
            {s.says}
          </p>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/* The slide's state lives inside <Slide>, where it knows it is on screen. */
function DataModelBody() {
  const { at, pick } = useAutoStep(ORDER.length, 2800);
  const id = ORDER[at];
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <Headline size="xl">Temelj sistema. [[Sve povezano.]]</Headline>
        <motion.div variants={item}>
          <Sketch
            sketch={SKETCHES.temelj}
            tilt={-4}
            className="w-[54px] md:w-[84px]"
          />
        </motion.div>
      </div>
      <Visual className="!mt-5 grid items-center gap-5 md:!mt-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-12">
        <Diagram at={id} pick={(x) => pick(ORDER.indexOf(x))} />
        <Card id={id} />
      </Visual>
    </>
  );
}

export function DataModel() {
  return (
    <Slide id="temelj" theme="paper">
      <DataModelBody />
    </Slide>
  );
}
