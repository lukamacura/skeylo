"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Flag } from "lucide-react";
import {
  Count,
  Headline,
  MONO,
  NETO_RADIUS,
  RED,
  Slide,
  Visual,
  item,
  pop,
  stagger,
  useSlideActive,
} from "../primitives";
import CatalogDemo from "../CatalogDemo";
import { DemoStage } from "../DemoStage";
import {
  CATALOG_EXTRA,
  CATALOG_RULES,
  CATALOG_STEPS,
  CATALOG_STORES,
  CONTENT_FORMATS,
  PRODUCTION,
  STRATEGY,
} from "./data";
import { SPRING, useAutoStep } from "./parts";

/* ------------------------------------------------------------------------
   Marketing in three slides: the strategy comes before any content
   (December), the Interaktivni Katalog as the campaign's customer path
   (with the offer's demo phone, at the agreed 5%), and the content itself:
   40 + 40 videos and two campaigns, in the formats from the strategy.
   ------------------------------------------------------------------------ */

/* Strategy -----------------------------------------------------------------
   Five steps on one plain line; only the active stretch is lit and one
   dot rides it to the next step (see minimal flow diagrams). */

const STEP_MS = 2800;

function Chain({ at, pick }: { at: number; pick: (i: number) => void }) {
  const active = useSlideActive();
  return (
    <div className="relative flex items-center">
      {STRATEGY.map((s, i) => {
        const on = i === at;
        const past = i < at;
        const Icon = s.icon;
        return (
          <div
            key={s.name}
            className={`flex items-center ${i < STRATEGY.length - 1 ? "flex-1" : ""}`}
          >
            <button
              type="button"
              onClick={() => pick(i)}
              aria-pressed={on}
              aria-label={s.name}
              className="relative flex flex-none cursor-pointer flex-col items-center"
            >
              <motion.span
                className="grid h-11 w-11 place-items-center rounded-full md:h-[72px] md:w-[72px]"
                animate={{
                  scale: on ? 1.1 : 1,
                  background: on ? RED : past ? "#000" : "#fff",
                  color: on || past ? "#fff" : "#000",
                  borderColor: on ? RED : "#000",
                }}
                style={{ borderWidth: 2.5, borderStyle: "solid" }}
                transition={SPRING}
              >
                <Icon className="h-5 w-5 md:h-8 md:w-8" />
              </motion.span>
              <span
                className="absolute top-full mt-1.5 whitespace-nowrap text-[10.5px] font-extrabold transition-colors duration-300 md:mt-3 md:text-[17px]"
                style={{ color: on ? RED : "#111" }}
              >
                {s.name}
              </span>
            </button>
            {i < STRATEGY.length - 1 && (
              <span className="relative mx-1 block h-[2px] flex-1 overflow-hidden md:mx-2">
                <span
                  className="absolute inset-0 transition-colors duration-300"
                  style={{ background: on ? RED : "#D9D6CE" }}
                />
                {on && active && (
                  <motion.span
                    key={`${at}`}
                    className="absolute inset-0"
                    initial={{ x: "-10%" }}
                    animate={{ x: "100%" }}
                    transition={{
                      duration: 1.1,
                      delay: 0.3,
                      ease: [0.45, 0, 0.25, 1],
                    }}
                  >
                    <span
                      className="absolute -top-[4px] left-0 block h-[10px] w-[10px] rounded-full"
                      style={{ background: RED }}
                    />
                  </motion.span>
                )}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function StrategyBody() {
  const { at, pick } = useAutoStep(STRATEGY.length, STEP_MS);
  const s = STRATEGY[at];
  return (
    <>
      <Headline size="xl">Prvo istraživanje. [[Pa sadržaj.]]</Headline>
      <Visual className="!mt-6 md:!mt-14">
        <div className="mx-auto max-w-[920px] px-3 md:px-6">
          <Chain at={at} pick={pick} />
        </div>
        <div className="relative mx-auto mt-12 h-[112px] max-w-[920px] md:mt-20 md:h-[150px]">
          <AnimatePresence initial={false}>
            <motion.div
              key={at}
              className="absolute inset-0 flex items-center gap-4 bg-white px-4 md:gap-6 md:px-7"
              style={{ border: "2px solid #000", borderRadius: NETO_RADIUS }}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={SPRING}
            >
              <span
                className="flex-none text-[34px] font-black italic leading-none md:text-[64px]"
                style={{ color: RED }}
              >
                {at + 1}
              </span>
              <span className="min-w-0">
                <b className="block text-[19px] font-extrabold italic leading-tight md:text-[30px]">
                  {s.name}
                </b>
                <span className="mt-1 block text-[13.5px] leading-snug text-[#555] md:text-[19px]">
                  {s.says}
                </span>
              </span>
            </motion.div>
          </AnimatePresence>
        </div>
        <motion.p
          variants={item}
          className="mx-auto mt-3 flex max-w-[920px] items-center gap-2 text-[13px] font-bold text-[#6B6B6B] md:mt-6 md:text-[16px]"
        >
          <ArrowRight size={15} style={{ color: RED }} />
          Decembar: strategija. Januar: prve skripte iz nje.
        </motion.p>
      </Visual>
    </>
  );
}

export function Strategy() {
  return (
    <Slide id="strategija" theme="paper">
      <StrategyBody />
    </Slide>
  );
}

/* The Interaktivni Katalog --------------------------------------------------
   The customer's six steps beside the demo phone; the steps of the screen
   the phone is on are lit. On a phone only the phone stays. */

function CatalogBody() {
  const [screen, setScreen] = useState(0);
  return (
    <>
      <div className="lg:hidden">
        <Headline size="xl" center>
          Interaktivni Katalog. [[Od oglasa do kase.]]
        </Headline>
      </div>
      <motion.div
        variants={item}
        className="mt-3 grid w-full items-center lg:mt-0 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16"
      >
        <div className="hidden lg:block">
          <Headline size="xl">
            Interaktivni Katalog. [[Od oglasa do kase.]]
          </Headline>
          <ol className="mt-8 grid gap-2">
            {CATALOG_STEPS.map((s, i) => {
              const on = s.screens.includes(screen);
              return (
                <li
                  key={s.text}
                  className="flex items-center gap-3 rounded-[10px] px-3 py-2 transition-colors duration-300"
                  style={{
                    background: on ? "rgba(226,35,26,0.08)" : "transparent",
                  }}
                >
                  <span
                    className="grid h-7 w-7 flex-none place-items-center rounded-full text-[13px] font-black italic transition-colors duration-300"
                    style={{
                      background: on ? RED : "#E4E2DC",
                      color: on ? "#fff" : "#6B6B6B",
                    }}
                  >
                    {i + 1}
                  </span>
                  <span
                    className="text-[17px] font-bold leading-snug"
                    style={{ color: on ? "#000" : "#6B6B6B" }}
                  >
                    {s.text}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="mt-6 flex flex-wrap gap-1.5">
            {CATALOG_RULES.map((r) => (
              <span
                key={r}
                className="rounded-full bg-white px-3 py-1.5 text-[14px] font-bold"
                style={{ border: "1px solid #D9D6CE" }}
              >
                {r}
              </span>
            ))}
          </div>
        </div>
        <DemoStage>
          <div className="w-[350px]">
            <CatalogDemo
              extra={CATALOG_EXTRA}
              stores={CATALOG_STORES}
              onScreen={setScreen}
            />
          </div>
        </DemoStage>
      </motion.div>
    </>
  );
}

export function Catalog() {
  return (
    <Slide
      id="katalog"
      theme="paper"
      fit={false}
      className="!py-4 lg:!py-8 [&_[data-demo]~p]:hidden"
    >
      <CatalogBody />
    </Slide>
  );
}

/* Content -------------------------------------------------------------------
   The numbers of the pilot, the formats, and footage from Neto's own
   stores (the offer's clips). */

const CLIPS = [2, 3, 1].map((n) => ({
  src: `/clients/neto/video_${n}.mp4`,
  poster: `/clients/neto/video_${n}.webp`,
}));

const STATS: { n: number; label: string; sub: string; flag?: boolean }[] = [
  { n: 40, label: "kreativa za oglase", sub: "20 u januaru + 20 u februaru" },
  { n: 40, label: "organskih videa", sub: "20 u januaru + 20 u februaru" },
  { n: 2, label: "Meta kampanje", sub: "Januar i februar", flag: true },
];

function ContentBody() {
  return (
    <>
      <Headline size="xl">40 + 40 videa. [[Dve kampanje.]]</Headline>
      <Visual className="!mt-4 md:!mt-9">
        <motion.div
          variants={stagger}
          className="grid grid-cols-3 gap-2 md:gap-4"
        >
          {STATS.map((s) => (
            <motion.div
              key={s.label}
              variants={pop}
              custom={0}
              className="px-2.5 py-2 md:px-5 md:py-4"
              style={{
                background: s.flag ? "rgba(226,35,26,0.14)" : "#141414",
                border: `1px solid ${s.flag ? "rgba(226,35,26,0.55)" : "#2A2A2A"}`,
                borderRadius: NETO_RADIUS,
              }}
            >
              <b
                className="flex items-center gap-2 text-[30px] font-black italic leading-none md:text-[56px]"
                style={{ color: s.flag ? "#FF4B42" : "#fff" }}
              >
                <Count to={s.n} duration={1.1} delay={0.3} />
                {s.flag && (
                  <Flag className="h-4 w-4 md:h-7 md:w-7" strokeWidth={2.6} />
                )}
              </b>
              <span className="mt-1 block text-[12.5px] font-extrabold leading-tight md:mt-2 md:text-[18px]">
                {s.label}
              </span>
              <span className="mt-0.5 hidden text-[13px] text-[#8A8A8A] md:block">
                {s.sub}
              </span>
            </motion.div>
          ))}
        </motion.div>

        <div className="mt-4 grid gap-4 md:mt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-8">
          <div>
            <p
              className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A8A8A] md:mb-3 md:text-[11px]"
              style={{ fontFamily: MONO }}
            >
              Formati
            </p>
            <motion.ul
              variants={stagger}
              className="grid grid-cols-2 gap-1.5 md:gap-2"
            >
              {CONTENT_FORMATS.map((f, i) => (
                <motion.li
                  key={f.name}
                  variants={item}
                  className={`rounded-[8px] px-2.5 py-1.5 md:px-3.5 md:py-2.5 ${i === CONTENT_FORMATS.length - 1 ? "col-span-2" : ""}`}
                  style={{ background: "rgba(255,255,255,0.06)" }}
                >
                  <b className="block text-[12.5px] font-extrabold leading-tight md:text-[16px]">
                    {f.name}
                  </b>
                  <span className="block text-[11px] leading-snug text-[#9A9A9A] md:text-[13.5px]">
                    {f.says}
                  </span>
                </motion.li>
              ))}
            </motion.ul>
          </div>
          <motion.div variants={item}>
            <p
              className="mb-2 hidden text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A8A8A] md:mb-3 md:block md:text-[11px]"
              style={{ fontFamily: MONO }}
            >
              Snimano u Vašim radnjama
            </p>
            <div className="grid grid-cols-3 gap-1.5 md:gap-2">
              {CLIPS.map((c, i) => (
                <video
                  key={c.src}
                  className={`aspect-[2/1] w-full object-cover md:aspect-video ${i ? "hidden md:block" : "col-span-3 md:col-span-1"}`}
                  style={{
                    borderRadius: i === 2 ? "3px 14px 3px 3px" : 3,
                    background: "#141414",
                  }}
                  src={c.src}
                  poster={c.poster}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                />
              ))}
            </div>
            <p className="mt-2 text-[12px] leading-snug text-[#B5B5B5] md:mt-3 md:text-[14.5px]">
              {PRODUCTION}
            </p>
          </motion.div>
        </div>
      </Visual>
    </>
  );
}

export function Content() {
  return (
    <Slide id="sadrzaj" theme="dark">
      <ContentBody />
    </Slide>
  );
}
