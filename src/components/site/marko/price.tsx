"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  Check,
  CreditCard,
  Database,
  Hammer,
  Handshake,
  Palette,
  Rocket,
} from "lucide-react";
import { MONTHLY, PACKS, type Pack } from "./data";
import {
  CARD,
  DISPLAY,
  Grid,
  Headline,
  INK,
  LIME,
  MONO,
  Slide,
  item,
  pop,
  useBeat,
  useIsPhone,
  useTheme,
} from "./kit";

const money = (n: number) => n.toLocaleString("de-DE") + " €";

/* ------------------------------------------------------------------------ */
/* Price: two packages, cheapest first, one monthly fee                       */
/* ------------------------------------------------------------------------ */

function PackCard({ p }: { p: Pack }) {
  const dark = !!p.pick;
  const fg = dark ? "#F5F5F0" : INK;
  const muted = dark ? "#9C9C94" : "#5E5E57";
  return (
    <div
      className="relative flex h-full flex-col p-5 md:p-7"
      style={{
        background: dark ? INK : "#fff",
        color: fg,
        border: dark ? `1.5px solid ${LIME}` : "1px solid #DADAD2",
        boxShadow: dark ? `0 30px 60px -30px rgba(0,0,0,0.55)` : "none",
      }}
    >
      {p.pick && (
        <span
          className="absolute -top-3 right-5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] md:text-[11px]"
          style={{ background: LIME, color: INK, fontFamily: MONO }}
        >
          Preporuka
        </span>
      )}
      <p
        className="text-[11px] uppercase tracking-[0.2em] md:text-[12px]"
        style={{ fontFamily: MONO, color: muted }}
      >
        [ {p.name} ]
      </p>
      <p
        className="mt-2 text-[clamp(2.8rem,12vw,4.4rem)] leading-[0.9]"
        style={{ fontFamily: DISPLAY, color: dark ? LIME : INK }}
      >
        {money(p.price)}
      </p>
      <p
        className="mt-1.5 text-[11px] uppercase tracking-[0.14em] md:text-[12px]"
        style={{ fontFamily: MONO, color: muted }}
      >
        Jednokratno · {p.days}
      </p>
      <ul className="mb-5 mt-4 flex flex-col gap-2 md:mt-5 md:gap-2.5">
        {p.lines.map((l, i) => (
          <li
            key={l}
            className="flex items-start gap-2.5 text-[14px] leading-snug md:text-[15px]"
          >
            <span
              className="mt-[2px] grid h-[18px] w-[18px] shrink-0 place-items-center"
              style={{
                background: dark
                  ? LIME
                  : i === 0 && p.id === "pro"
                    ? LIME
                    : INK,
                color: dark ? INK : i === 0 && p.id === "pro" ? INK : LIME,
              }}
            >
              <Check size={12} strokeWidth={3} />
            </span>
            <span className={i === 0 && p.id === "pro" ? "font-semibold" : ""}>
              {l}
            </span>
          </li>
        ))}
      </ul>
      <a
        href={p.pay}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-auto flex items-center justify-center gap-2 text-[12px] font-bold uppercase tracking-[0.16em] transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#CCFF00] active:scale-[0.98] md:text-[13px]"
        style={{
          fontFamily: MONO,
          background: dark ? LIME : INK,
          color: dark ? INK : "#F5F5F0",
          height: 46,
        }}
      >
        Plati {money(p.price)}
        <ArrowUpRight size={15} />
      </a>
    </div>
  );
}

function Monthly() {
  return (
    <div
      className="mt-4 flex flex-col gap-2 px-5 py-3.5 md:mt-6 md:flex-row md:items-center md:gap-6 md:px-7"
      style={{ background: INK, color: "#F5F5F0" }}
    >
      <p className="flex items-baseline gap-2 whitespace-nowrap">
        <span
          className="text-[11px] uppercase tracking-[0.18em] text-white/55"
          style={{ fontFamily: MONO }}
        >
          + Održavanje
        </span>
        <span
          className="text-[1.7rem] leading-none"
          style={{ fontFamily: DISPLAY, color: LIME }}
        >
          {MONTHLY.price} €
        </span>
        <span
          className="text-[11px] uppercase tracking-[0.18em] text-white/55"
          style={{ fontFamily: MONO }}
        >
          / mes
        </span>
      </p>
      <p className="text-[12.5px] leading-snug text-white/65 md:text-[13.5px]">
        Server, CDN, backup i izmene. Za oba paketa.
      </p>
    </div>
  );
}

export function Price() {
  const phone = useIsPhone();
  const [pick, setPick] = useState<Pack["id"]>("pro");
  const shown = PACKS.find((p) => p.id === pick)!;
  return (
    <Slide>
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <Headline>Izaberi [[paket.]]</Headline>
        </div>
        {phone && (
          <motion.div
            variants={item}
            className="flex p-1"
            style={{ background: "#E4E4DC" }}
            role="tablist"
          >
            {PACKS.map((p) => {
              const on = p.id === pick;
              return (
                <button
                  key={p.id}
                  role="tab"
                  aria-selected={on}
                  onClick={() => setPick(p.id)}
                  className="relative flex-1 px-3 py-2.5 text-[12px] font-bold uppercase tracking-[0.16em]"
                  style={{
                    fontFamily: MONO,
                    color: on ? "#fff" : "rgba(0,0,0,0.55)",
                  }}
                >
                  {on && (
                    <motion.span
                      layoutId="mr-pack-tab"
                      className="absolute inset-0"
                      style={{ background: INK }}
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 34,
                      }}
                    />
                  )}
                  <span className="relative">
                    {p.name} · {money(p.price)}
                  </span>
                </button>
              );
            })}
          </motion.div>
        )}
      </div>

      <motion.div variants={pop} className="mt-5 md:mt-8">
        {phone ? (
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={shown.id}
              initial={{ opacity: 0, x: shown.id === "pro" ? 24 : -24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: shown.id === "pro" ? -24 : 24 }}
              transition={{ duration: 0.22 }}
            >
              <PackCard p={shown} />
            </motion.div>
          </AnimatePresence>
        ) : (
          <div className="grid grid-cols-2 gap-5">
            {PACKS.map((p) => (
              <PackCard key={p.id} p={p} />
            ))}
          </div>
        )}
        <Monthly />
      </motion.div>
    </Slide>
  );
}

/* ------------------------------------------------------------------------ */
/* Start: from confirmation to launch, per package                         */
/* ------------------------------------------------------------------------ */

/* Luka's six steps. Days are working days after payment; they differ by
   package (Standard is done by day 10, Pro by day 14). */
const PLAN = [
  {
    title: "Potvrda",
    note: "Biraš Standard ili Pro",
    days: { standard: "Danas", pro: "Danas" },
    I: Handshake,
  },
  {
    title: "Plaćanje",
    note: "Karticom, preko Stripe-a",
    days: { standard: "Danas", pro: "Danas" },
    I: CreditCard,
  },
  {
    title: "Dizajn",
    note: "Tvoj brend, prvo na telefonu",
    days: { standard: "Dan 1–2", pro: "Dan 1–3" },
    I: Palette,
  },
  {
    title: "Informacioni sistem",
    note: "Admin, baza proizvoda, tvoj kod",
    days: { standard: "Dan 3–4", pro: "Dan 4–7" },
    I: Database,
  },
  {
    title: "Izrada",
    note: "Katalog, QC galerija, linkovi",
    days: { standard: "Dan 5–8", pro: "Dan 8–12" },
    I: Hammer,
  },
  {
    title: "Test i lansiranje",
    note: "Brzina i linkovi, pa link u bio",
    days: { standard: "Dan 9–10", pro: "Dan 13–14" },
    I: Rocket,
  },
] as const;

const TOTAL: Record<Pack["id"], number> = { standard: 10, pro: 14 };

type Step = (typeof PLAN)[number];

export function Start() {
  const t = useTheme();
  const phone = useIsPhone();
  const [pack, setPack] = useState<Pack["id"]>("pro");
  /* one stop per step, then a rest on launch */
  const { step } = useBeat(PLAN.length + 1, [...PLAN.map(() => 850), 2600]);
  const at = Math.min(step, PLAN.length - 1);
  const pct = at / (PLAN.length - 1);

  const tabs = (
    <motion.div
      variants={item}
      role="tablist"
      className="mt-4 inline-flex p-1 md:mt-6"
      style={{ background: CARD, border: `1px solid ${t.line}` }}
    >
      {PACKS.map((p) => {
        const on = p.id === pack;
        return (
          <button
            key={p.id}
            role="tab"
            aria-selected={on}
            onClick={() => setPack(p.id)}
            className="relative px-4 py-2 text-[11.5px] font-bold uppercase tracking-[0.14em] md:px-5 md:text-[12px]"
            style={{ fontFamily: MONO, color: on ? INK : t.muted }}
          >
            {on && (
              <motion.span
                layoutId="mr-start-tab"
                className="absolute inset-0"
                style={{ background: LIME }}
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative">
              {p.name} · {TOTAL[p.id]} dana
            </span>
          </button>
        );
      })}
    </motion.div>
  );

  return (
    <Slide backdrop={<Grid fade="50% 30%" />}>
      <div className="flex flex-col items-start md:items-center md:text-center">
        <Headline center={!phone}>
          {"Od potvrde [[do\u00a0lansiranja.]]"}
        </Headline>
        {tabs}
      </div>

      {phone ? (
        /* phones: the steps run down */
        <motion.ol
          variants={pop}
          className="relative mt-5 flex flex-col gap-3.5"
        >
          <span
            aria-hidden
            className="absolute bottom-4 left-[17px] top-4 w-[2px]"
            style={{ background: t.line }}
          />
          <motion.span
            aria-hidden
            className="absolute left-[17px] top-4 w-[2px] origin-top"
            style={{ background: LIME, height: "calc(100% - 32px)" }}
            animate={{ scaleY: pct }}
            transition={{ type: "spring", stiffness: 120, damping: 20 }}
          />
          {PLAN.map((m, i) => (
            <Milestone
              key={m.title}
              m={m}
              n={i + 1}
              day={m.days[pack]}
              on={i <= at}
              now={i === at}
              row
            />
          ))}
        </motion.ol>
      ) : (
        <motion.div
          variants={pop}
          className="relative mx-auto mt-12 w-full max-w-6xl"
        >
          <div
            className="relative mx-[8.33%] h-[2px]"
            style={{ background: t.line }}
          >
            <motion.span
              className="absolute inset-y-0 left-0 block w-full origin-left"
              style={{ background: LIME, boxShadow: `0 0 10px ${LIME}` }}
              animate={{ scaleX: pct }}
              transition={{ type: "spring", stiffness: 120, damping: 20 }}
            />
          </div>
          <ol className="-mt-[20px] grid grid-cols-6">
            {PLAN.map((m, i) => (
              <Milestone
                key={m.title}
                m={m}
                n={i + 1}
                day={m.days[pack]}
                on={i <= at}
                now={i === at}
              />
            ))}
          </ol>
        </motion.div>
      )}
    </Slide>
  );
}

function Milestone({
  m,
  n,
  day,
  on,
  now,
  row = false,
}: {
  m: Step;
  n: number;
  day: string;
  on: boolean;
  now: boolean;
  row?: boolean;
}) {
  const t = useTheme();
  const { I } = m;
  const tag = (
    <span
      className="flex items-center gap-2 text-[10.5px] uppercase tracking-[0.16em] md:justify-center md:text-[11px]"
      style={{ fontFamily: MONO }}
    >
      <span style={{ color: t.muted }}>0{n}</span>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={day}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16 }}
          style={{ color: on ? LIME : t.muted }}
        >
          {day}
        </motion.span>
      </AnimatePresence>
    </span>
  );
  return (
    <li
      className={`relative flex ${row ? "items-center gap-3.5" : "flex-col items-center text-center"}`}
    >
      <motion.span
        className="relative z-10 grid h-[36px] w-[36px] shrink-0 place-items-center md:h-[40px] md:w-[40px]"
        animate={{
          background: on ? LIME : INK,
          color: on ? INK : t.muted,
          scale: now ? 1.12 : 1,
        }}
        transition={{ type: "spring", stiffness: 380, damping: 22 }}
        style={{ border: `1px solid ${on ? LIME : "rgba(255,255,255,0.2)"}` }}
      >
        <I size={17} />
      </motion.span>
      <span className={row ? "min-w-0 flex-1" : "mt-3 px-2"}>
        {tag}
        <span
          className="mt-0.5 block text-[18px] uppercase leading-[1.05] transition-colors duration-300 md:mt-1 md:text-[21px]"
          style={{ fontFamily: DISPLAY, color: on ? t.fg : t.muted }}
        >
          {m.title}
        </span>
        <span
          className="mt-0.5 block text-[12.5px] leading-snug md:mt-1.5 md:text-[13.5px]"
          style={{ color: t.muted }}
        >
          {m.note}
        </span>
      </span>
    </li>
  );
}
