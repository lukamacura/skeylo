"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, animate, motion } from "framer-motion";
import {
  BadgeCheck,
  ChevronDown,
  Link2,
  Loader2,
  Timer,
  UploadCloud,
  Wand2,
} from "lucide-react";
import { BRAND, PRODUCTS, cny, eur } from "./data";
import { QcPhoto } from "./art";
import { Card } from "./shop";
import {
  DISPLAY,
  Headline,
  INK,
  LIME,
  MONO,
  Slide,
  Stage,
  pop,
  useBeat,
  useIsPhone,
  useSlideActive,
} from "./kit";

/* Adding a product, timed. Same form twice: Standard (paste the link,
   type the rest, drop the QC photos) and Pro (paste the link, everything
   else is pulled in). The clock is the point. */

const P = PRODUCTS[0];
const RAW = "weidian.com/item.html?itemID=7312904481";

/* step durations in ms and the clock (s) each step ends on */
const STANDARD = [
  { ms: 600, clock: 0 },
  { ms: 900, clock: 4 },
  { ms: 1100, clock: 10 },
  { ms: 750, clock: 14 },
  { ms: 650, clock: 17 },
  { ms: 1300, clock: 24 },
  { ms: 650, clock: 28 },
  { ms: 2600, clock: 28 },
];
const PRO = [
  { ms: 600, clock: 0 },
  { ms: 900, clock: 3 },
  { ms: 1000, clock: 6 },
  { ms: 900, clock: 8 },
  { ms: 650, clock: 9 },
  { ms: 2600, clock: 9 },
];
const ALL = [...STANDARD, ...PRO];
const MS = ALL.map((s) => s.ms);

type Fill = {
  link: boolean;
  pulling: boolean;
  name: number /* letters typed, 0..1 */;
  price: boolean;
  cat: boolean;
  photos: number;
  press: boolean;
  done: boolean;
};

function fillFor(pro: boolean, s: number): Fill {
  if (!pro)
    return {
      link: s >= 1,
      pulling: false,
      name: s >= 2 ? 1 : 0,
      price: s >= 3,
      cat: s >= 4,
      photos: s >= 5 ? 4 : 0,
      press: s === 6,
      done: s >= 7,
    };
  return {
    link: s >= 1,
    pulling: s === 2,
    name: s >= 3 ? 1 : 0,
    price: s >= 3,
    cat: s >= 3,
    photos: s >= 3 ? 4 : 0,
    press: s === 4,
    done: s >= 5,
  };
}

/* The seconds, counting up to where the current step ends. */
function Clock({ to, ms }: { to: number; ms: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  const active = useSlideActive();
  useEffect(() => {
    const node = ref.current;
    if (!node || !active) return;
    const start = to === 0 ? 0 : from.current;
    const c = animate(start, to, {
      duration: to === 0 ? 0 : (ms / 1000) * 0.9,
      ease: "linear",
      onUpdate: (v) => {
        from.current = v;
        node.textContent = `0:${String(Math.round(v)).padStart(2, "0")}`;
      },
    });
    return () => c.stop();
  }, [to, ms, active]);
  return (
    <span ref={ref} style={{ fontVariantNumeric: "tabular-nums" }}>
      0:00
    </span>
  );
}

function Field({
  label,
  children,
  on,
  auto = false,
  className = "",
}: {
  label: string;
  children: React.ReactNode;
  on: boolean;
  auto?: boolean;
  className?: string;
}) {
  return (
    <div className={className}>
      <p
        className="flex items-center gap-[0.4em] text-[0.5em] uppercase tracking-[0.18em] text-black/50"
        style={{ fontFamily: MONO }}
      >
        {label}
        {auto && on && (
          <motion.span
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            className="px-[0.4em] py-[0.05em] font-bold"
            style={{ background: LIME, color: INK }}
          >
            auto
          </motion.span>
        )}
      </p>
      <div
        className="mt-[0.25em] flex h-[2em] items-center overflow-hidden px-[0.6em] text-[0.74em] transition-colors duration-300"
        style={{
          background: "#fff",
          border: `1px solid ${on ? "#0A0A0A" : "#DADAD2"}`,
          color: INK,
        }}
      >
        {children}
      </div>
    </div>
  );
}

function Typed({ text, on, ms }: { text: string; on: boolean; ms: number }) {
  return (
    <span className="relative block truncate">
      <span className="invisible">{text}</span>
      <motion.span
        className="absolute inset-0 block overflow-hidden whitespace-nowrap"
        initial={false}
        animate={{ clipPath: on ? "inset(0 0% 0 0)" : "inset(0 100% 0 0)" }}
        transition={{ duration: on ? ms / 1000 : 0, ease: "linear" }}
      >
        {text}
      </motion.span>
    </span>
  );
}

function Form({ pro, s }: { pro: boolean; s: number }) {
  const f = fillFor(pro, s);
  const typeMs = pro ? 300 : 900;
  return (
    <div className="flex flex-col gap-[0.55em]">
      <Field label="Link proizvoda" on={f.link}>
        <Link2 size="1em" className="mr-[0.4em] shrink-0 text-black/40" />
        <span className="min-w-0 flex-1">
          <Typed text={RAW} on={f.link} ms={250} />
        </span>
        {pro && (
          <span
            className="-mr-[0.6em] ml-[0.4em] flex h-full shrink-0 items-center gap-[0.3em] px-[0.6em] text-[0.8em] font-bold uppercase tracking-[0.1em]"
            style={{ background: INK, color: LIME, fontFamily: MONO }}
          >
            {f.pulling ? (
              <Loader2 size="1.1em" className="animate-spin" />
            ) : (
              <Wand2 size="1.1em" />
            )}
            Povuci
          </span>
        )}
      </Field>
      <div className="grid grid-cols-[1.6fr_1fr] gap-[0.5em]">
        <Field label="Naziv" on={f.name > 0} auto={pro}>
          <Typed text={P.name} on={f.name > 0} ms={typeMs} />
        </Field>
        <Field label="Cena" on={f.price} auto={pro}>
          <span className="flex w-full items-baseline justify-between gap-[0.3em]">
            <Typed text={eur(P.eur)} on={f.price} ms={pro ? 200 : 500} />
            {f.price && (
              <span
                className="shrink-0 text-[0.8em] text-black/45"
                style={{ fontFamily: MONO }}
              >
                {cny(P.eur)}
              </span>
            )}
          </span>
        </Field>
      </div>
      <Field label="Kategorija" on={f.cat} auto={pro}>
        <span className="flex-1">
          {f.cat ? P.cat : <span className="text-black/35">Izaberi</span>}
        </span>
        <ChevronDown size="1em" className="text-black/40" />
      </Field>
      <div>
        <p
          className="flex items-center gap-[0.4em] text-[0.5em] uppercase tracking-[0.18em] text-black/50"
          style={{ fontFamily: MONO }}
        >
          QC slike
          {pro && f.photos > 0 && (
            <span
              className="px-[0.4em] py-[0.05em] font-bold"
              style={{ background: LIME, color: INK }}
            >
              auto
            </span>
          )}
        </p>
        <div
          className="mt-[0.25em] grid grid-cols-4 gap-[0.35em] p-[0.35em]"
          style={{ border: "1px dashed #BDBDB4", background: "#FAFAF6" }}
        >
          {[0, 1, 2, 3].map((n) => (
            <div
              key={n}
              className="relative aspect-square overflow-hidden"
              style={{ background: "#EFEFE8" }}
            >
              {n === 0 && f.photos === 0 && (
                <UploadCloud
                  size="1.2em"
                  className="absolute inset-0 m-auto text-black/30"
                />
              )}
              <AnimatePresence>
                {f.photos > n && (
                  <motion.div
                    className="absolute inset-0"
                    initial={{ opacity: 0, scale: 0.6, y: "-30%" }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{
                      delay: pro ? n * 0.06 : n * 0.22,
                      type: "spring",
                      stiffness: 420,
                      damping: 24,
                    }}
                    style={{ fontSize: "0.35em" }}
                  >
                    <QcPhoto p={P} n={n} className="absolute inset-0" />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </div>
      <p
        className="flex items-center gap-[0.4em] text-[0.56em] text-black/55"
        style={{ fontFamily: MONO }}
      >
        <BadgeCheck size="1.1em" />
        <span
          className="font-bold"
          style={{ background: LIME, color: INK, padding: "0 0.3em" }}
        >
          ref={BRAND.code}
        </span>
        ide na link sam
      </p>
      <motion.div
        animate={{ scale: f.press ? 0.96 : 1 }}
        className="flex h-[2.3em] items-center justify-center gap-[0.4em] text-[0.7em] font-bold uppercase tracking-[0.16em]"
        style={{
          background: f.done ? LIME : INK,
          color: f.done ? INK : "#fff",
          fontFamily: MONO,
          transition: "background-color .25s, color .25s",
        }}
      >
        {f.done ? (
          <>
            <BadgeCheck size="1.2em" /> Objavljeno
          </>
        ) : (
          "Objavi"
        )}
      </motion.div>
    </div>
  );
}

function Tabs({
  pro,
  onPick,
}: {
  pro: boolean;
  onPick: (pro: boolean) => void;
}) {
  return (
    <div
      className="flex gap-[0.3em] p-[0.25em]"
      style={{ background: "#EDEDE6" }}
    >
      {[false, true].map((isPro) => {
        const on = isPro === pro;
        return (
          <button
            key={String(isPro)}
            onClick={() => onPick(isPro)}
            aria-pressed={on}
            className="relative px-[0.8em] py-[0.35em] text-[0.56em] font-bold uppercase tracking-[0.16em]"
            style={{ fontFamily: MONO, color: on ? "#fff" : "rgba(0,0,0,0.5)" }}
          >
            {on && (
              <motion.span
                layoutId="mr-admin-tab"
                className="absolute inset-0"
                style={{ background: INK }}
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative">{isPro ? "Pro" : "Standard"}</span>
          </button>
        );
      })}
    </div>
  );
}

function Preview({ pro, s }: { pro: boolean; s: number }) {
  const f = fillFor(pro, s);
  const ready = f.photos > 0;
  return (
    <div className="flex h-full flex-col">
      <p
        className="text-[0.5em] uppercase tracking-[0.18em] text-black/50"
        style={{ fontFamily: MONO }}
      >
        U katalogu
      </p>
      <div
        className="relative mt-[0.25em] flex-1 overflow-hidden p-[0.6em]"
        style={{ background: INK }}
      >
        <motion.div
          animate={{ opacity: ready ? 1 : 0.25, scale: f.done ? 1.03 : 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 22 }}
          style={{ fontSize: "0.95em" }}
        >
          {ready ? (
            <Card p={P} fresh={f.done} />
          ) : (
            <div className="aspect-[0.78] w-full border border-dashed border-white/20" />
          )}
        </motion.div>
        <AnimatePresence>
          {f.done && (
            <motion.p
              initial={{ opacity: 0, y: "0.6em" }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-[0.5em] text-center text-[0.55em] uppercase tracking-[0.16em]"
              style={{ color: LIME, fontFamily: MONO }}
            >
              Vidi se odmah
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function AdminWindow() {
  const phone = useIsPhone();
  const { step, jump } = useBeat(ALL.length, MS);
  const pro = step >= STANDARD.length;
  const s = pro ? step - STANDARD.length : step;
  const cur = ALL[step];
  const f = fillFor(pro, s);

  const body = (
    <div
      className="absolute inset-0 flex flex-col overflow-hidden"
      style={{
        background: "#F7F7F2",
        color: INK,
        boxShadow:
          "0 30px 70px -30px rgba(0,0,0,0.45), 0 0 0 1px rgba(0,0,0,0.08)",
      }}
    >
      <div
        className="flex h-[2em] shrink-0 items-center gap-[0.35em] px-[0.7em]"
        style={{ background: "#E9E9E2" }}
      >
        {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => (
          <span
            key={c}
            className="block h-[0.55em] w-[0.55em] rounded-full"
            style={{ background: c }}
          />
        ))}
        <span
          className="ml-[0.8em] truncate px-[0.8em] py-[0.15em] text-[0.55em] text-black/55"
          style={{ background: "#fff", fontFamily: MONO }}
        >
          admin.{BRAND.domain}
        </span>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-[0.5em] px-[0.9em] pt-[0.7em]">
        <p
          className="truncate text-[1.15em] uppercase leading-none"
          style={{ fontFamily: DISPLAY }}
        >
          Novi proizvod
        </p>
        <Tabs pro={pro} onPick={(isPro) => jump(isPro ? STANDARD.length : 0)} />
      </div>
      <div className="flex min-h-0 flex-1 gap-[0.9em] px-[0.9em] pb-[0.9em] pt-[0.6em]">
        <div className="min-w-0 flex-1">
          <Form pro={pro} s={s} />
        </div>
        {!phone && (
          <div className="w-[9.5em] shrink-0">
            <Preview pro={pro} s={s} />
          </div>
        )}
      </div>
      {phone && (
        <AnimatePresence>
          {f.done && (
            <motion.div
              className="absolute inset-x-0 bottom-0 top-[2em] flex items-center justify-center"
              style={{ background: "rgba(10,10,10,0.82)" }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <motion.div
                className="w-[10em]"
                initial={{ y: "1.5em", scale: 0.9 }}
                animate={{ y: 0, scale: 1 }}
                transition={{ type: "spring", stiffness: 300, damping: 22 }}
              >
                <Card p={P} fresh />
                <p
                  className="mt-[0.5em] text-center text-[0.6em] uppercase tracking-[0.16em]"
                  style={{ color: LIME, fontFamily: MONO }}
                >
                  Objavljeno · vidi se odmah
                </p>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );

  return (
    <div className="relative">
      <Stage
        w={phone ? 21 : 30}
        h={phone ? 24.6 : 24}
        reserve={phone ? 250 : 240}
        maxW={900}
      >
        {body}
      </Stage>
      <div className="pointer-events-none absolute -top-5 right-2 md:-right-6 md:-top-7">
        <div
          className="flex items-center gap-2 px-3 py-2 text-[clamp(1.4rem,6vw,2.3rem)] leading-none shadow-[0_18px_40px_-18px_rgba(0,0,0,0.6)]"
          style={{ background: INK, color: LIME, fontFamily: DISPLAY }}
        >
          <Timer className="h-[0.7em] w-[0.7em]" />
          <Clock to={cur.clock} ms={cur.ms} />
        </div>
      </div>
    </div>
  );
}

export function Admin() {
  return (
    <Slide>
      <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[0.8fr_1.2fr] md:gap-10">
        <div>
          <Headline>{"Novi proizvod. [[30\u00a0sekundi.]]"}</Headline>
        </div>
        <motion.div variants={pop} className="pt-4 md:pt-0">
          <AdminWindow />
        </motion.div>
      </div>
    </Slide>
  );
}
