"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Check, ChevronRight, Flag, MessagesSquare } from "lucide-react";
import {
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
import {
  DECISIONS,
  IT_QUESTIONS,
  KPIS,
  MEASURE,
  NEEDS,
  NEXT,
  STACK,
} from "./data";
import { Faces, SPRING_POP, names } from "./parts";

/* ------------------------------------------------------------------------
   The end of the call: how we measure, what we need from Neto, the
   decisions for today, next steps (the red closing slide), and the door
   to the appendix for Peđa and the IT team. Needs and decisions can be
   ticked on the call; that only lives on this screen.
   ------------------------------------------------------------------------ */

/* Measuring ------------------------------------------------------------------
   37 stores as dots: 24 where the campaign runs, 13 to compare with. */

function Dots({ n, cols, red }: { n: number; cols: number; red: boolean }) {
  const active = useSlideActive();
  return (
    <div
      className="grid w-fit gap-[5px] md:gap-2"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: n }, (_, i) => (
        <motion.span
          key={i}
          className="block h-[13px] w-[13px] rounded-full md:h-[22px] md:w-[22px]"
          style={{ background: red ? RED : "#B5B0A3" }}
          initial={{ scale: 0 }}
          animate={{ scale: active ? 1 : 0 }}
          transition={{
            ...SPRING_POP,
            delay: 0.25 + (red ? 0 : 0.45) + i * 0.018,
          }}
        />
      ))}
    </div>
  );
}

/* "24 radnje", "13 radnji" */
const stores = (n: number) =>
  `${n} ${n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "radnje" : n % 10 === 1 && n % 100 !== 11 ? "radnja" : "radnji"}`;

function Group({
  g,
  red,
  cols,
}: {
  g: (typeof MEASURE)["test"];
  red: boolean;
  cols: number;
}) {
  return (
    <div>
      <Dots n={g.n} cols={cols} red={red} />
      <p className="mt-2 leading-tight md:mt-3">
        <b
          className="block text-[20px] font-black italic md:text-[32px]"
          style={{ color: red ? RED : "#111" }}
        >
          {stores(g.n)}
        </b>
        <b className="block text-[12.5px] font-extrabold md:text-[17px]">
          {g.name}
        </b>
        <span className="block text-[11.5px] text-[#6B6B6B] md:text-[14px]">
          {g.says}
        </span>
      </p>
    </div>
  );
}

export function Measure() {
  return (
    <Slide id="merenje" theme="paper">
      <Headline size="xl">Merimo na kasi. [[Ne na Meti.]]</Headline>
      <Visual className="!mt-4 grid gap-4 md:!mt-9 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-12">
        <div>
          <div className="flex items-start gap-5 md:gap-10">
            <Group g={MEASURE.test} red cols={6} />
            <span
              className="mt-[14px] text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8A8A8A] md:mt-[34px] md:text-[13px]"
              style={{ fontFamily: MONO }}
            >
              vs
            </span>
            <Group g={MEASURE.control} red={false} cols={5} />
          </div>
          <motion.p
            variants={item}
            className="mt-3 bg-white px-3.5 py-2.5 text-[14px] font-extrabold leading-snug md:mt-7 md:px-5 md:py-4 md:text-[19px]"
            style={{ border: "2px solid #000", borderRadius: NETO_RADIUS }}
          >
            {MEASURE.how}
          </motion.p>
        </div>
        <div>
          <p
            className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] md:mb-3 md:text-[11px]"
            style={{ fontFamily: MONO, color: RED }}
          >
            Svake nedelje pratimo
          </p>
          <motion.ul variants={stagger} className="grid gap-1 md:gap-2">
            {KPIS.map((k) => (
              <motion.li
                key={k}
                variants={item}
                className="flex items-center gap-2 border-b border-[#E4E2DC] pb-1 text-[13px] font-bold md:gap-3 md:pb-2 md:text-[17px]"
              >
                <span
                  className="block h-[6px] w-[6px] flex-none rounded-full"
                  style={{ background: RED }}
                />
                {k}
              </motion.li>
            ))}
          </motion.ul>
          <motion.p
            variants={item}
            className="mt-3 flex items-start gap-2 text-[12.5px] font-bold leading-snug text-[#555] md:mt-5 md:text-[15.5px]"
          >
            <Flag
              size={15}
              className="mt-[2px] flex-none"
              style={{ color: RED }}
            />
            {MEASURE.end}
          </motion.p>
        </div>
      </Visual>
    </Slide>
  );
}

/* A tick that can be flipped on the call. */
function Tick({ on, dark = false }: { on: boolean; dark?: boolean }) {
  return (
    <motion.span
      className="grid h-6 w-6 flex-none place-items-center rounded-full md:h-8 md:w-8"
      animate={{
        background: on ? "#16A34A" : dark ? "rgba(255,255,255,0.06)" : "#fff",
        borderColor: on ? "#16A34A" : dark ? "#3A3A3A" : "#C9C5BA",
        scale: on ? [1, 1.18, 1] : 1,
      }}
      transition={{ duration: 0.3 }}
      style={{ borderWidth: 2, borderStyle: "solid" }}
    >
      {on && (
        <Check
          className="h-3.5 w-3.5 text-white md:h-4 md:w-4"
          strokeWidth={3.4}
        />
      )}
    </motion.span>
  );
}

/* What we need ---------------------------------------------------------------- */

function NeedsBody() {
  const [done, setDone] = useState(() => NEEDS.map((n) => !!n.done));
  return (
    <>
      <Headline size="xl">Šta nam treba [[od Vas.]]</Headline>
      <Visual className="!mt-4 md:!mt-9">
        <motion.ol
          variants={stagger}
          className="grid gap-1.5 md:grid-cols-2 md:gap-3"
        >
          {NEEDS.map((n, i) => (
            <motion.li key={n.label} variants={item}>
              <button
                type="button"
                onClick={() =>
                  setDone((d) => d.map((x, k) => (k === i ? !x : x)))
                }
                aria-pressed={done[i]}
                className="flex h-full w-full cursor-pointer items-center gap-3 bg-white px-3 py-2 text-left md:gap-4 md:px-5 md:py-4"
                style={{
                  border: `1.5px solid ${done[i] ? "#16A34A" : "#E4E2DC"}`,
                  borderRadius: i === 0 ? NETO_RADIUS : 4,
                }}
              >
                <span
                  className="w-5 flex-none text-[12px] font-semibold md:w-7 md:text-[14px]"
                  style={{ fontFamily: MONO, color: RED }}
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <b className="block text-[14.5px] font-extrabold md:text-[19px]">
                    {n.label}
                  </b>
                  <span className="mt-0.5 block text-[11.5px] leading-snug text-[#6B6B6B] md:text-[14.5px]">
                    {n.detail}
                  </span>
                </span>
                <span className="flex flex-none flex-col items-center gap-0.5">
                  <Tick on={done[i]} />
                  <span
                    className="text-[9px] font-semibold uppercase tracking-[0.1em] md:text-[10px]"
                    style={{
                      fontFamily: MONO,
                      color: done[i] ? "#16A34A" : "#8A8A8A",
                    }}
                  >
                    {done[i] ? "Stiglo" : "Čeka"}
                  </span>
                </span>
              </button>
            </motion.li>
          ))}
        </motion.ol>
      </Visual>
    </>
  );
}

export function Needs() {
  return (
    <Slide id="treba" theme="paper">
      <NeedsBody />
    </Slide>
  );
}

/* Decisions for today ---------------------------------------------------------- */

function DecisionsBody() {
  const [agreed, setAgreed] = useState(() => DECISIONS.map(() => false));
  return (
    <>
      <Headline size="xl">Odluke [[za danas.]]</Headline>
      <Visual className="!mt-4 md:!mt-9">
        <motion.ol variants={stagger} className="grid gap-1.5 md:gap-2.5">
          {DECISIONS.map((d, i) => (
            <motion.li key={d.q} variants={item}>
              <button
                type="button"
                onClick={() =>
                  setAgreed((a) => a.map((x, k) => (k === i ? !x : x)))
                }
                aria-pressed={agreed[i]}
                className="flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left transition-colors duration-300 md:gap-5 md:px-5 md:py-3.5"
                style={{
                  background: agreed[i] ? "rgba(22,163,74,0.12)" : "#141414",
                  border: `1px solid ${agreed[i] ? "rgba(22,163,74,0.55)" : "#2A2A2A"}`,
                  borderRadius: i === 0 ? NETO_RADIUS : 4,
                }}
              >
                <span
                  className="w-5 flex-none text-[12px] font-semibold md:w-7 md:text-[14px]"
                  style={{ fontFamily: MONO, color: "#FF4B42" }}
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <b className="block text-[14.5px] font-extrabold md:text-[20px]">
                    {d.q}
                  </b>
                  {d.proposal && (
                    <span className="mt-0.5 block text-[12px] leading-snug text-[#B5B5B5] md:mt-1 md:text-[15.5px]">
                      <span
                        className="font-semibold uppercase tracking-[0.1em] text-[#FF4B42]"
                        style={{ fontFamily: MONO, fontSize: "0.78em" }}
                      >
                        Predlog ·{" "}
                      </span>
                      {d.proposal}
                    </span>
                  )}
                </span>
                <span className="flex flex-none flex-col items-center gap-0.5">
                  <Tick on={agreed[i]} dark />
                  <span
                    className="hidden text-[10px] font-semibold uppercase tracking-[0.1em] md:block"
                    style={{
                      fontFamily: MONO,
                      color: agreed[i] ? "#4ADE80" : "#6B6B6B",
                    }}
                  >
                    {agreed[i] ? "Dogovoreno" : "Otvoreno"}
                  </span>
                </span>
              </button>
            </motion.li>
          ))}
        </motion.ol>
      </Visual>
    </>
  );
}

export function Decisions() {
  return (
    <Slide id="odluke" theme="dark">
      <DecisionsBody />
    </Slide>
  );
}

/* Next steps: the closing slide, red ---------------------------------------- */

export function NextSteps() {
  return (
    <Slide id="koraci" theme="red">
      <Headline size="xl">Sledeći koraci. [[Ove nedelje.]]</Headline>
      <Visual className="!mt-4 md:!mt-9">
        <motion.ol
          variants={stagger}
          className="grid gap-1.5 md:grid-cols-2 md:gap-3"
        >
          {NEXT.map((n, i) => (
            <motion.li
              key={n.what}
              variants={pop}
              custom={i % 2 ? 1 : -1}
              className="flex items-center gap-3 bg-black/15 px-3.5 py-2.5 md:gap-4 md:px-5 md:py-5"
              style={{ borderRadius: i === 0 ? NETO_RADIUS : 4 }}
            >
              <span className="flex-none text-[26px] font-black italic leading-none text-white/70 md:text-[44px]">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1 leading-tight">
                <b className="block text-[15px] font-extrabold md:text-[21px]">
                  {n.what}
                </b>
                <span className="mt-1.5 flex items-center gap-2 md:mt-2.5">
                  {n.who.length > 0 && (
                    <Faces
                      ids={n.who}
                      className="h-6 w-6 md:h-8 md:w-8"
                      ring={RED}
                      bg="#000"
                    />
                  )}
                  <span className="text-[12.5px] font-bold text-[#FFD9D6] md:text-[15px]">
                    {n.team ?? names(n.who)}
                    {n.with ? `, ${n.with}` : ""}
                  </span>
                </span>
              </span>
            </motion.li>
          ))}
        </motion.ol>
        <motion.p
          variants={item}
          className="mt-4 flex items-center gap-2 text-[13px] font-bold text-[#FFD9D6] md:mt-9 md:text-[16px]"
        >
          <MessagesSquare size={16} />
          Sve ostalo: u našoj zajedničkoj WhatsApp grupi.
        </motion.p>
      </Visual>
    </Slide>
  );
}

/* The appendix's door ----------------------------------------------------------- */

const APPENDIX: [string, string][] = [
  ["Lukine skice", "skice"],
  ["Model podataka", "temelj"],
  ["Četiri koraka do veze sa kasom", "os-koraci"],
];

function AppendixBody() {
  const go = useDeckGo();
  return (
    <>
      <Headline size="xl">Za Peđu i IT tim. [[Detalji.]]</Headline>
      <Visual className="!mt-4 grid gap-5 md:!mt-9 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-12">
        <div>
          <p
            className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A8A8A] md:mb-3 md:text-[11px]"
            style={{ fontFamily: MONO }}
          >
            U dodatku
          </p>
          <motion.ul variants={stagger} className="grid">
            {APPENDIX.map(([label, id]) => (
              <motion.li key={id} variants={item}>
                <button
                  type="button"
                  onClick={() => go?.(id)}
                  className="group flex w-full cursor-pointer items-center gap-3 border-b border-[#2A2A2A] py-2 text-left md:py-3"
                >
                  <span className="min-w-0 flex-1 text-[16px] font-extrabold md:text-[21px]">
                    {label}
                  </span>
                  <ChevronRight
                    size={18}
                    className="flex-none text-[#6B6B6B] transition-transform group-hover:translate-x-1 group-hover:text-[#FF4B42]"
                  />
                </button>
              </motion.li>
            ))}
          </motion.ul>
          <motion.div
            variants={item}
            className="mt-4 flex flex-wrap gap-1.5 md:mt-7"
          >
            {STACK.map((s) => (
              <span
                key={s}
                className="rounded-full px-3 py-1 text-[12px] font-semibold text-[#E5E5E5] md:text-[14px]"
                style={{
                  fontFamily: MONO,
                  background: "rgba(255,255,255,0.07)",
                  border: "1px solid #2A2A2A",
                }}
              >
                {s}
              </span>
            ))}
          </motion.div>
        </div>
        <div>
          <p
            className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] md:mb-3 md:text-[11px]"
            style={{ fontFamily: MONO, color: "#FF4B42" }}
          >
            Pitanja za IT
          </p>
          <motion.ol variants={stagger} className="grid gap-1 md:gap-2">
            {IT_QUESTIONS.map((q, i) => (
              <motion.li
                key={q}
                variants={item}
                className="flex items-start gap-2.5 text-[13px] font-bold leading-snug text-[#E5E5E5] md:gap-3 md:text-[16.5px]"
              >
                <span
                  className="mt-[1px] w-5 flex-none text-[11px] font-semibold text-[#8A8A8A] md:w-6 md:text-[13px]"
                  style={{ fontFamily: MONO }}
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                {q}
              </motion.li>
            ))}
          </motion.ol>
        </div>
      </Visual>
    </>
  );
}

export function Appendix() {
  return (
    <Slide id="dodatak" theme="dark">
      <AppendixBody />
    </Slide>
  );
}
