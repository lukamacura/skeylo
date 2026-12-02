"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  CalendarDays,
  Check,
  CheckCheck,
  Mic,
  Pencil,
  Plus,
} from "lucide-react";
import {
  Headline,
  MONO,
  RED,
  Slide,
  item,
  useSlideActive,
} from "../primitives";
import { Phone } from "../redizajn/os";
import {
  CHAT,
  EVERY_MONTH,
  NETO,
  RHYTHM,
  SKEYLO,
  WEEKDAYS,
  type ChatMsg,
} from "./data";
import { Face, SPRING, isNeto, nameOf } from "./parts";

/* ------------------------------------------------------------------------
   One week in the shared group, played on a phone: Monday's plan waiting
   for Neto's one yes of the week, the shoot on Wednesday, the app on
   test, Friday's report with its explanation. The days light up as the
   chat reaches them. Neto's messages are on the right (the phone is
   theirs); names, photo and plan are examples.
   ------------------------------------------------------------------------ */

const FIRST_MS = 700;
const EVERY_MS = 1300;
const HOLD_MS = 4200;
const MEMBERS = NETO.length + SKEYLO.length;

const WA = {
  bg: "#EFEAE2",
  mine: "#D9FDD3",
  head: "#F7F6F2",
  tick: "#53BDEB",
};

/* Sender colours, like a group chat gives them. */
const INK: Record<string, string> = {
  filip: "#C2410C",
  mihajlo: "#7C3AED",
  stefan: "#0F766E",
  luka: RED,
  nina: "#BE185D",
  kuzma: "#1D4ED8",
};

const DAY_NAMES = ["Ponedeljak", "Utorak", "Sreda", "Četvrtak", "Petak"];

function useChat() {
  const active = useSlideActive();
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(0);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (!active) return;
    if (reduce) {
      setShown(CHAT.length);
      return;
    }
    if (shown >= CHAT.length) {
      const t = setTimeout(() => {
        setShown(0);
        setRun((r) => r + 1);
      }, HOLD_MS);
      return () => clearTimeout(t);
    }
    const t = setTimeout(
      () => setShown((s) => s + 1),
      shown ? EVERY_MS : FIRST_MS,
    );
    return () => clearTimeout(t);
  }, [active, reduce, shown]);

  const day = shown ? CHAT[shown - 1].day : -1;
  return { shown, run, day };
}

function Report() {
  const bars = [38, 52, 46, 70, 88];
  return (
    <span className="mt-[0.4em] block rounded-[0.6em] bg-[#F7F6F2] p-[0.6em]">
      <span className="flex h-[3.6em] items-end gap-[0.35em]">
        {bars.map((h, i) => (
          <motion.span
            key={i}
            className="block flex-1 origin-bottom rounded-t-[0.2em]"
            style={{
              height: `${h}%`,
              background: i === bars.length - 1 ? RED : "#C9C5BA",
            }}
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ ...SPRING, delay: 0.25 + i * 0.07 }}
          />
        ))}
      </span>
      <span className="mt-[0.45em] block text-[0.85em] font-bold text-[#555]">
        Šta radi, šta menjamo i zašto
      </span>
    </span>
  );
}

/* The plan of the week inside Monday's message: the scripts, by format. */
const PLAN = ["Korpa od 2.000 dinara", "Akcija nedelje", "Ulična anketa"];

function Bubble({ m, last }: { m: ChatMsg; last: boolean }) {
  const mine = isNeto(m.who);
  return (
    <motion.div
      layout="position"
      className={`flex items-end gap-[0.4em] ${mine ? "justify-end" : ""}`}
      initial={{ opacity: 0, y: 14, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={SPRING}
      style={{ originX: mine ? 1 : 0, originY: 1 }}
    >
      {!mine && (
        <Face id={m.who} className="h-[2.2em] w-[2.2em]" ring="transparent" />
      )}
      <div
        className="max-w-[78%] px-[0.65em] pb-[0.35em] pt-[0.4em] shadow-[0_1px_0.5px_rgba(0,0,0,0.13)]"
        style={{
          background: mine ? WA.mine : "#fff",
          borderRadius: mine
            ? "0.75em 0.75em 0.2em 0.75em"
            : "0.75em 0.75em 0.75em 0.2em",
        }}
      >
        {!mine && (
          <b
            className="block text-[0.85em] font-extrabold"
            style={{ color: INK[m.who] ?? RED }}
          >
            {nameOf(m.who)}
          </b>
        )}
        {m.kind === "photo" && (
          <span className="relative mb-[0.35em] mt-[0.2em] block aspect-[4/3] w-[13em] overflow-hidden rounded-[0.5em]">
            <Image
              src="/people/mihac/2.webp"
              alt=""
              fill
              sizes="200px"
              className="object-cover"
            />
          </span>
        )}
        {m.kind === "ask" && (
          <span className="mb-[0.35em] mt-[0.2em] block w-[13em] rounded-[0.5em] bg-[#F7F6F2] px-[0.6em] py-[0.45em]">
            {PLAN.map((p, i) => (
              <span
                key={p}
                className="flex items-center gap-[0.4em] py-[0.1em] text-[0.82em] font-semibold text-[#333]"
              >
                <span
                  className="w-[1.1em] flex-none font-bold"
                  style={{ color: RED }}
                >
                  {i + 1}
                </span>
                {p}
              </span>
            ))}
            <span className="block pl-[1.5em] text-[0.78em] text-[#8A8A8A]">
              + još 2 skripte
            </span>
          </span>
        )}
        <span className="text-[0.98em] leading-[1.3] text-[#111]">
          {m.text}
        </span>
        {m.kind === "report" && <Report />}
        <span className="float-right ml-[0.6em] mt-[0.35em] flex items-center gap-[0.2em] text-[0.7em] text-[#667781]">
          {m.at}
          {mine && (
            <CheckCheck
              className="h-[1.2em] w-[1.2em]"
              style={{ color: WA.tick }}
            />
          )}
        </span>
        <span className="block clear-both" />
        {m.kind === "ask" && (
          <span className="mt-[0.35em] grid grid-cols-2 gap-[0.3em] border-t border-[#E9E5DC] pt-[0.35em] text-[0.9em] font-bold">
            <span
              className="flex items-center justify-center gap-[0.25em] rounded-[0.4em] py-[0.25em] transition-colors duration-500"
              style={{
                background: last ? "#F2F0EA" : "#16A34A",
                color: last ? "#16A34A" : "#fff",
              }}
            >
              <Check className="h-[1.1em] w-[1.1em]" />
              Odobri
            </span>
            <span className="flex items-center justify-center gap-[0.25em] rounded-[0.4em] bg-[#F2F0EA] py-[0.25em] text-[#555]">
              <Pencil className="h-[1em] w-[1em]" />
              Izmena
            </span>
          </span>
        )}
      </div>
    </motion.div>
  );
}

function Chat({ shown, run }: { shown: number; run: number }) {
  const msgs = CHAT.slice(0, shown);
  return (
    <div className="flex h-full flex-col" style={{ background: WA.bg }}>
      {/* the group's header */}
      <div
        className="flex flex-none items-center gap-[0.6em] border-b border-black/5 px-[0.9em] pb-[0.6em] pt-[3em]"
        style={{ background: WA.head }}
      >
        <span
          className="grid h-[2.6em] w-[2.6em] flex-none place-items-center rounded-full text-[0.85em] font-black italic text-white"
          style={{ background: RED }}
        >
          N×S
        </span>
        <span className="min-w-0 leading-tight">
          <b className="block text-[1.05em] font-extrabold text-[#111]">
            Neto × Skeylo
          </b>
          <span className="block truncate text-[0.78em] text-[#667781]">
            {MEMBERS} članova · primer
          </span>
        </span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col justify-end gap-[0.45em] overflow-hidden px-[0.7em] pb-[0.5em]">
        <AnimatePresence mode="popLayout" initial={false}>
          {msgs.map((m, i) => {
            const newDay = i === 0 || CHAT[i - 1].day !== m.day;
            return (
              <motion.div
                key={`${run}-${i}`}
                layout="position"
                className="flex flex-col gap-[0.45em]"
                exit={{ opacity: 0 }}
              >
                {newDay && (
                  <span className="mx-auto mt-[0.3em] rounded-[0.5em] bg-white/90 px-[0.7em] py-[0.15em] text-[0.75em] font-semibold text-[#54656F] shadow-[0_1px_0.5px_rgba(0,0,0,0.1)]">
                    {DAY_NAMES[m.day]}
                  </span>
                )}
                <Bubble m={m} last={i === msgs.length - 1} />
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* the input */}
      <div className="flex flex-none items-center gap-[0.5em] px-[0.6em] pb-[1.4em] pt-[0.3em]">
        <Plus className="h-[1.4em] w-[1.4em] text-[#54656F]" />
        <span className="flex-1 rounded-full bg-white px-[0.9em] py-[0.5em] text-[0.85em] text-[#9AA4AA]">
          Poruka
        </span>
        <span className="grid h-[2.3em] w-[2.3em] place-items-center rounded-full bg-[#1DAA61] text-white">
          <Mic className="h-[1.1em] w-[1.1em]" />
        </span>
      </div>
    </div>
  );
}

/* The days of the week: pills over the phone on a phone, a list with what
   happens that day on a wide screen. */
function Week({ day }: { day: number }) {
  return (
    <>
      <div className="flex justify-center gap-1.5 lg:hidden">
        {WEEKDAYS.map((d, i) => {
          const on = i === day;
          const r = RHYTHM.find((x) => x.day === i);
          return (
            <span
              key={d}
              className="relative flex h-8 min-w-[3.6rem] items-center justify-center gap-1 rounded-full px-2 text-[12px] font-extrabold transition-colors duration-300"
              style={{
                background: on ? RED : "rgba(255,255,255,0.08)",
                color: on ? "#fff" : r ? "#CFCFCF" : "#6B6B6B",
              }}
            >
              {r && <r.icon size={12} className="flex-none" />}
              {d}
            </span>
          );
        })}
      </div>

      <div className="hidden lg:block">
        <ul className="grid gap-2">
          {WEEKDAYS.map((d, i) => {
            const on = i === day;
            const r = RHYTHM.find((x) => x.day === i);
            return (
              <motion.li
                key={d}
                variants={item}
                className="flex items-center gap-4 rounded-[10px] px-4 py-3 transition-colors duration-300"
                style={{
                  background: on
                    ? "rgba(226,35,26,0.16)"
                    : "rgba(255,255,255,0.04)",
                  border: `1px solid ${on ? "rgba(226,35,26,0.55)" : "#262626"}`,
                }}
              >
                <span
                  className="w-24 flex-none text-[12px] uppercase tracking-[0.14em]"
                  style={{
                    fontFamily: MONO,
                    color: on ? "#FF4B42" : "#8A8A8A",
                  }}
                >
                  {DAY_NAMES[i]}
                </span>
                {r ? (
                  <span className="flex items-center gap-2 text-[18px] font-extrabold">
                    <r.icon size={18} style={{ color: "#FF4B42" }} />
                    {r.label}
                  </span>
                ) : (
                  <span className="text-[16px] text-[#5E5E5E]">—</span>
                )}
              </motion.li>
            );
          })}
        </ul>
        <motion.p
          variants={item}
          className="mt-4 flex items-center gap-2 text-[16px] font-bold text-[#CFCFCF]"
        >
          <CalendarDays size={18} style={{ color: "#FF4B42" }} />
          {EVERY_MONTH}
        </motion.p>
      </div>
    </>
  );
}

/* The slide's state lives inside <Slide>, where it knows it is on screen. */
function GroupBody() {
  const { shown, run, day } = useChat();
  return (
    <>
      <div className="grid items-center gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-14">
        <div className="text-center lg:text-left">
          <div className="lg:max-w-[540px]">
            <Headline size="xl">
              Vi odobrite plan. [[Ostalo radimo mi.]]
            </Headline>
          </div>
          <div className="mt-3 lg:mt-8">
            <Week day={day} />
          </div>
        </div>
        <motion.div variants={item}>
          <Phone reserve="[--ph-r:262px] md:[--ph-r:320px] lg:[--ph-r:200px]">
            <Chat shown={shown} run={run} />
          </Phone>
        </motion.div>
      </div>
    </>
  );
}

export function Group() {
  return (
    <Slide id="saradnja" theme="dark">
      <GroupBody />
    </Slide>
  );
}
