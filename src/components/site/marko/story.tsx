"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  BadgeCheck,
  Heart,
  Link2,
  MessageCircle,
  Music2,
  Send,
} from "lucide-react";
import { BRAND, PRODUCTS, eur } from "./data";
import { ProductArt, Tile } from "./art";
import {
  AgentSheet,
  Chips,
  GridOf,
  Hero,
  ProductView,
  SearchBar,
  ShopTop,
  StatusBar,
} from "./shop";
import {
  DISPLAY,
  Grid,
  Headline,
  INK,
  LIME,
  Label,
  MONO,
  Phone,
  Slide,
  item,
  pop,
  useBeat,
  useSlideActive,
  useTheme,
} from "./kit";

/* ------------------------------------------------------------------------ */
/* 01 · Cover                                                                */
/* ------------------------------------------------------------------------ */

/* The catalogue scrolling by itself: hero, search, chips, the grid. */
function CatalogReel() {
  const active = useSlideActive();
  return (
    <div className="absolute inset-0 flex flex-col">
      <StatusBar />
      <ShopTop />
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <motion.div
          animate={
            active
              ? { y: ["0em", "0em", "-25em", "-25em", "0em"] }
              : { y: "0em" }
          }
          transition={{
            duration: 11,
            times: [0, 0.18, 0.5, 0.68, 1],
            repeat: Infinity,
            ease: "easeInOut",
          }}
        >
          <Hero />
          <SearchBar value="" />
          <Chips active="Sve" />
          <GridOf items={PRODUCTS} />
        </motion.div>
      </div>
    </div>
  );
}

function Float({
  children,
  className,
  delay,
}: {
  children: React.ReactNode;
  className: string;
  delay: number;
}) {
  const active = useSlideActive();
  return (
    <motion.div
      className={`absolute z-20 flex items-center gap-1.5 whitespace-nowrap px-2 py-1.5 text-[10px] font-bold uppercase tracking-[0.12em] shadow-[0_18px_40px_-18px_rgba(0,0,0,0.9)] md:gap-2 md:px-3 md:py-2 md:text-[12px] md:tracking-[0.14em] ${className}`}
      style={{ fontFamily: MONO }}
      initial={{ opacity: 0, y: 12, scale: 0.9 }}
      animate={active ? { opacity: 1, y: 0, scale: 1 } : {}}
      transition={{ delay, type: "spring", stiffness: 260, damping: 20 }}
    >
      {children}
    </motion.div>
  );
}

export function Cover() {
  return (
    <Slide
      backdrop={
        <>
          <Grid fade="70% 40%" />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(50% 40% at 72% 45%, rgba(204,255,0,0.13), transparent 70%)",
            }}
          />
        </>
      }
    >
      <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-[1.1fr_1fr] md:gap-10">
        <div>
          <Label dot>Ponuda za Marka Radovića</Label>
          <div className="mt-3 md:mt-5">
            <Headline>Tvoj katalog. [[Tvoja provizija.]]</Headline>
          </div>
        </div>
        <motion.div variants={pop} className="relative mx-auto">
          <Phone reserve="[--ph-r:255px] md:[--ph-r:200px]" max={660}>
            <CatalogReel />
          </Phone>
          {/* Chips hang off the phone's edges, outside its screen: on a
              phone only the short part shows. */}
          <Float
            delay={0.9}
            className="right-[calc(100%-12px)] top-[17%] border border-white/15 bg-[#151515] md:right-[calc(100%-28px)]"
          >
            <span style={{ color: LIME }}>0,9 s</span>
            <span className="hidden text-white md:inline">Učitavanje</span>
          </Float>
          <Float
            delay={1.15}
            className="left-[calc(100%-12px)] top-[45%] bg-[#F5F5F0] text-[#0A0A0A] md:left-[calc(100%-28px)]"
          >
            <BadgeCheck size={14} /> QC
            <span className="hidden md:inline">provereno</span>
          </Float>
          <Float
            delay={1.4}
            className="bottom-[13%] right-[calc(100%-12px)] bg-[#CCFF00] text-[#0A0A0A] md:right-[calc(100%-28px)]"
          >
            <span className="hidden opacity-60 md:inline">Kod</span>
            {BRAND.code}
          </Float>
        </motion.div>
      </div>
    </Slide>
  );
}

/* ------------------------------------------------------------------------ */
/* 02 · From a video to a commission                                         */
/* ------------------------------------------------------------------------ */

const STEPS = [
  { title: "Video na TikToku" },
  { title: "Tvoj katalog" },
  { title: "QC slike" },
  { title: "Kupi preko agenta" },
  { title: "Provizija za tebe" },
];
const STEP_MS = [3400, 2400, 3200, 3000, 3200];

const HOODIE = PRODUCTS[0];

function TikTokScreen() {
  /* The finger lands on the link once the video has had a moment. */
  const [tap, setTap] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setTap(true), 2300);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="absolute inset-0" style={{ background: "#111" }}>
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(80% 60% at 50% 42%, #3A3B35 0%, #141414 75%)",
        }}
      />
      <motion.div
        className="absolute inset-x-[8%] top-[17%] h-[52%]"
        animate={{ scale: [1, 1.05, 1], rotate: [0, -1.5, 0] }}
        transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
      >
        <ProductArt
          kind={HOODIE.art}
          color={HOODIE.color}
          trim={HOODIE.trim}
          className="h-full w-full"
        />
      </motion.div>
      <StatusBar />
      <div className="absolute inset-x-0 top-[3.1em] flex justify-center gap-[1.2em] text-[0.8em] font-semibold">
        <span className="text-white/55">Prati</span>
        <span className="border-b-2 border-white pb-[0.2em] text-white">
          Za tebe
        </span>
      </div>
      <div className="absolute bottom-[5.5em] right-[0.8em] flex flex-col items-center gap-[1.1em] text-[0.62em] font-semibold text-white">
        <span
          className="grid h-[3.6em] w-[3.6em] place-items-center rounded-full border-2 border-white text-[0.9em] font-bold"
          style={{ background: INK, color: LIME }}
        >
          MR
        </span>
        {[
          [Heart, "48,2K"],
          [MessageCircle, "1.204"],
          [Send, "3.910"],
        ].map(([I, n], k) => {
          const Icon = I as typeof Heart;
          return (
            <span key={k} className="flex flex-col items-center gap-[0.2em]">
              <Icon
                size="2.6em"
                fill={k === 0 ? "#FE2C55" : "white"}
                stroke="none"
              />
              {n as string}
            </span>
          );
        })}
      </div>
      <div className="absolute bottom-[1.3em] left-[1em] right-[4.5em] text-white">
        <p className="text-[0.78em] font-bold">{BRAND.handle}</p>
        <p className="mt-[0.2em] text-[0.72em] leading-snug">
          QC hoodie ispod 25 € · link je ispod
        </p>
        <motion.div
          className="relative mt-[0.5em] inline-flex items-center gap-[0.35em] px-[0.6em] py-[0.35em] text-[0.68em] font-bold"
          style={{ background: LIME, color: INK, fontFamily: MONO }}
          animate={{ scale: tap ? 0.94 : 1 }}
        >
          <Link2 size="1.1em" /> {BRAND.domain}
          {tap && (
            <span
              aria-hidden
              className="absolute left-1/2 top-1/2 h-[2.6em] w-[2.6em] rounded-full"
              style={{
                border: "2px solid #fff",
                animation: "mr-ping 0.9s ease-out infinite",
              }}
            />
          )}
        </motion.div>
        <p className="mt-[0.5em] flex items-center gap-[0.35em] text-[0.62em] text-white/80">
          <Music2 size="1em" /> originalni zvuk · {BRAND.handle}
        </p>
      </div>
      <div className="absolute inset-x-0 bottom-0 h-[0.2em] bg-white/20">
        <motion.span
          className="block h-full bg-white"
          initial={{ width: "8%" }}
          animate={{ width: "64%" }}
          transition={{ duration: 3.2, ease: "linear" }}
        />
      </div>
    </div>
  );
}

function OpenScreen() {
  return (
    <div className="absolute inset-0 flex flex-col" style={{ background: INK }}>
      <StatusBar />
      <ShopTop />
      <motion.span
        className="absolute left-0 top-[5.7em] z-40 h-[0.18em]"
        style={{ background: LIME, boxShadow: `0 0 8px ${LIME}` }}
        initial={{ width: "0%", opacity: 1 }}
        animate={{ width: "100%", opacity: [1, 1, 0] }}
        transition={{ duration: 0.9, times: [0, 0.8, 1] }}
      />
      <motion.div
        initial={{ opacity: 0, y: "1em" }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25, duration: 0.5 }}
      >
        <Hero />
        <SearchBar value="" />
        <Chips active="Sve" />
        <GridOf items={PRODUCTS.slice(0, 4)} pulseId="hoodie" />
      </motion.div>
      <motion.span
        className="absolute right-[1em] top-[6.4em] z-40 px-[0.5em] py-[0.25em] text-[0.7em] font-bold"
        style={{ background: "#F5F5F0", color: INK, fontFamily: MONO }}
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.9, type: "spring", stiffness: 400, damping: 18 }}
      >
        0,9 s
      </motion.span>
    </div>
  );
}

function QcScreen({ buy }: { buy: boolean }) {
  const { step } = useBeat(3, 950);
  return (
    <div className="absolute inset-0 flex flex-col" style={{ background: INK }}>
      <StatusBar />
      <ShopTop />
      <div className="relative min-h-0 flex-1">
        <ProductView p={HOODIE} photo={buy ? 0 : step} buyPressed={buy} />
        <AgentSheet p={HOODIE} open={buy} />
      </div>
    </div>
  );
}

function DoneScreen() {
  return (
    <div
      className="absolute inset-0 flex flex-col"
      style={{ background: "#F5F5F0", color: INK }}
    >
      <StatusBar color={INK} />
      <div className="flex items-center justify-between border-b border-black/10 px-[1.1em] py-[0.8em] text-[0.8em] font-bold">
        <span>agent.com</span>
        <span className="text-[0.8em] font-medium text-black/50">Korpa</span>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center px-[1.6em] text-center">
        <motion.span
          className="grid h-[4.4em] w-[4.4em] place-items-center rounded-full"
          style={{ background: INK, color: LIME }}
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 380, damping: 16 }}
        >
          <BadgeCheck size="2.4em" />
        </motion.span>
        <p
          className="mt-[0.7em] text-[1.9em] uppercase leading-[0.95]"
          style={{ fontFamily: DISPLAY }}
        >
          Porudžbina poslata
        </p>
        <div className="mt-[0.9em] flex w-full items-center gap-[0.7em] rounded-[0.6em] bg-white p-[0.6em] text-left shadow-sm">
          <Tile p={HOODIE} className="h-[3.2em] w-[3.2em] shrink-0" />
          <div className="min-w-0 text-[0.75em]">
            <p className="truncate font-bold">{HOODIE.name}</p>
            <p className="text-black/55">{eur(HOODIE.eur)}</p>
          </div>
        </div>
        <motion.div
          className="mt-[0.6em] flex w-full items-center justify-between px-[0.8em] py-[0.6em] text-[0.66em] font-bold uppercase tracking-[0.14em]"
          style={{ background: INK, color: LIME, fontFamily: MONO }}
          initial={{ opacity: 0, y: "0.6em" }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
        >
          <span>Affiliate kod</span>
          <span>{BRAND.code} ✓</span>
        </motion.div>
      </div>
    </div>
  );
}

function JourneyPhone({ step }: { step: number }) {
  return (
    <AnimatePresence initial={false} mode="popLayout">
      <motion.div
        key={step === 3 ? 2 : step}
        className="absolute inset-0"
        initial={{ opacity: 0, x: "18%" }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: "-18%" }}
        transition={{ duration: 0.36, ease: [0.2, 0.8, 0.2, 1] }}
      >
        {step === 0 && <TikTokScreen />}
        {step === 1 && <OpenScreen />}
        {(step === 2 || step === 3) && <QcScreen buy={step === 3} />}
        {step === 4 && <DoneScreen />}
      </motion.div>
    </AnimatePresence>
  );
}

function StepRail({ step, pick }: { step: number; pick: (i: number) => void }) {
  const t = useTheme();
  return (
    <ol className="relative mt-6 hidden flex-col md:flex">
      <span
        aria-hidden
        className="absolute bottom-5 left-[15px] top-5 w-px"
        style={{ background: t.line }}
      />
      {STEPS.map((s, i) => {
        const on = i === step;
        return (
          <motion.li key={s.title} variants={item}>
            <button
              onClick={() => pick(i)}
              className="relative flex w-full items-start gap-4 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#CCFF00]"
            >
              <span
                className="relative z-10 grid h-[31px] w-[31px] shrink-0 place-items-center text-[12px] font-bold transition-colors duration-300"
                style={{
                  fontFamily: MONO,
                  background: on ? LIME : INK,
                  color: on ? INK : t.muted,
                  border: `1px solid ${on ? LIME : "rgba(255,255,255,0.18)"}`,
                }}
              >
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="min-w-0 pt-0.5">
                <span
                  className="block text-[19px] uppercase leading-tight transition-colors duration-300 lg:text-[22px]"
                  style={{ fontFamily: DISPLAY, color: on ? t.fg : t.muted }}
                >
                  {s.title}
                </span>
              </span>
            </button>
          </motion.li>
        );
      })}
    </ol>
  );
}

export function Journey() {
  const { step, pick } = useBeat(STEPS.length, STEP_MS);
  const t = useTheme();
  return (
    <Slide backdrop={<Grid fade="30% 50%" />}>
      <div className="grid grid-cols-1 items-center gap-4 md:grid-cols-[1fr_auto] md:gap-12">
        <div>
          <Headline>{"Od videa [[do\u00a0provizije.]]"}</Headline>
          <StepRail step={step} pick={pick} />
        </div>
        <motion.div variants={pop} className="flex flex-col items-center">
          <Phone reserve="[--ph-r:300px] md:[--ph-r:220px]" max={620}>
            <JourneyPhone step={step} />
          </Phone>
          {/* phones: the step as one line and five dots under the phone */}
          <div className="mt-3 flex w-full flex-col items-center md:hidden">
            <p
              className="text-[18px] uppercase"
              style={{ fontFamily: DISPLAY }}
            >
              <span
                style={{ color: LIME, fontFamily: MONO }}
                className="mr-2 text-[13px]"
              >
                {String(step + 1).padStart(2, "0")}
              </span>
              {STEPS[step].title}
            </p>
            <div className="mt-2 flex gap-1.5">
              {STEPS.map((s, i) => (
                <button
                  key={s.title}
                  onClick={() => pick(i)}
                  aria-label={s.title}
                  className="h-[5px] transition-all duration-300"
                  style={{
                    width: i === step ? 22 : 8,
                    background: i === step ? LIME : t.line,
                  }}
                />
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    </Slide>
  );
}
