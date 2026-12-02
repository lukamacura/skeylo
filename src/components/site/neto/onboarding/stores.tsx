"use client";

import { motion } from "framer-motion";
import { Box, Check, MapPin } from "lucide-react";
import {
  Headline,
  MONO,
  NETO_RADIUS,
  RED,
  Slide,
  Visual,
  item,
  stagger,
} from "../primitives";
import { Compare } from "../redizajn/compare";
import { SPOTS } from "../redizajn/data";
import { PILOT_STORES, STORE_FIXES, STORE_WHO } from "./data";

/* ------------------------------------------------------------------------
   The three pilot stores (chosen by Jovana), what gets redone, who does
   what, and the deadline: before New Year. The photo is Fruškogorska's
   entrance from the redesign offer, today and as the AI render of it
   after the redesign: the kind of 3D preview every store gets.
   ------------------------------------------------------------------------ */

const ENTRANCE = SPOTS.find((s) => s.id === "ulaz")!;

/* Room around the photo: on a phone it sits beside the addresses, on a
   wide screen it takes the full height beside everything else. */
const RESERVE =
  "[--maxw:40vw] [--reserve:360px] md:[--maxw:36vw] md:[--reserve:330px] lg:[--reserve:170px] lg:[--maxw:calc(min(100vw_-_120px,72rem)_-_560px)]";

function Addresses() {
  return (
    <motion.ol variants={stagger} className="grid gap-1.5 md:gap-2.5">
      {PILOT_STORES.map((s, i) => (
        <motion.li
          key={s.addr}
          variants={item}
          className="flex items-start gap-2 md:gap-3"
        >
          <span
            className="grid h-6 w-6 flex-none place-items-center rounded-full text-[12px] font-black italic md:h-8 md:w-8 md:text-[15px]"
            style={{ background: s.done ? RED : "#1F1F1F", color: "#fff" }}
          >
            {s.done ? <Check size={14} strokeWidth={3} /> : i + 1}
          </span>
          <span className="min-w-0 leading-tight">
            <b className="block text-[14px] font-extrabold md:text-[20px]">
              {s.addr}
            </b>
            <span className="text-[11px] text-[#8A8A8A] md:text-[13px]">
              Novi Sad{s.done ? ` · ${s.done}` : ""}
            </span>
          </span>
        </motion.li>
      ))}
    </motion.ol>
  );
}

function Fixes() {
  return (
    <motion.div variants={item}>
      <p
        className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A8A8A] md:mb-2 md:text-[11px]"
        style={{ fontFamily: MONO }}
      >
        Šta uređujemo
      </p>
      <div className="flex flex-wrap gap-1 md:gap-1.5">
        {STORE_FIXES.map((f) => (
          <span
            key={f}
            className="rounded-full px-2.5 py-1 text-[12px] font-bold md:px-3 md:py-1.5 md:text-[15px]"
            style={{
              background: "rgba(255,255,255,0.08)",
              border: "1px solid #2A2A2A",
            }}
          >
            {f}
          </span>
        ))}
      </div>
    </motion.div>
  );
}

function Who() {
  return (
    <motion.div variants={item} className="grid grid-cols-2 gap-1.5 md:gap-2.5">
      {STORE_WHO.map((w, i) => (
        <div
          key={w.who}
          className="px-3 py-2 md:px-4 md:py-3"
          style={{
            background: i ? "rgba(226,35,26,0.14)" : "#141414",
            border: `1px solid ${i ? "rgba(226,35,26,0.55)" : "#2A2A2A"}`,
            borderRadius: i ? NETO_RADIUS : 4,
          }}
        >
          <span
            className="block text-[10px] font-semibold uppercase tracking-[0.12em] md:text-[11px]"
            style={{ fontFamily: MONO, color: i ? "#FF4B42" : "#8A8A8A" }}
          >
            {w.who}
          </span>
          <b className="mt-0.5 block text-[12.5px] font-extrabold leading-snug md:text-[16px]">
            {w.does}
          </b>
        </div>
      ))}
    </motion.div>
  );
}

function StoresBody() {
  const photo = (
    <div className="flex flex-col items-center">
      <Compare
        pre={ENTRANCE.pre}
        posle={ENTRANCE.posle}
        alt="Ulaz u radnju u Fruškogorskoj"
        w={ENTRANCE.w}
        h={ENTRANCE.h}
        reserve={RESERVE}
      />
      <p
        className="mt-1.5 flex items-center gap-1.5 text-[9.5px] uppercase tracking-[0.1em] text-[#8A8A8A] md:mt-2.5 md:text-[11px]"
        style={{ fontFamily: MONO }}
      >
        <Box
          size={12}
          className="hidden flex-none md:block"
          style={{ color: "#FF4B42" }}
        />
        Fruškogorska · AI prikaz posle
      </p>
    </div>
  );
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-x-14">
      <div className="min-w-0">
        <Headline size="xl">Pilot radnje. [[Do Nove godine.]]</Headline>
        <motion.p
          variants={item}
          className="mt-2 hidden max-w-[34ch] text-[17px] leading-snug text-[#B5B5B5] lg:block"
        >
          Uređene radnje se vide u svakom videu i oglasu. Zato idu prve.
        </motion.p>

        <Visual className="!mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-3 lg:!mt-8 lg:block">
          {/* on a phone the photo sits beside the addresses */}
          <div className="lg:hidden">{photo}</div>
          <div className="grid content-start gap-3.5 lg:gap-6">
            <Addresses />
            <Fixes />
          </div>
        </Visual>

        <div className="mt-3 grid gap-2 lg:mt-6 lg:gap-3">
          <Who />
          <motion.p
            variants={item}
            className="flex items-start gap-2 text-[12.5px] leading-snug text-[#B5B5B5] md:text-[15px]"
          >
            <MapPin
              size={15}
              className="mt-[2px] flex-none"
              style={{ color: "#FF4B42" }}
            />
            Za svaku radnju pravimo AI 3D prikaz od pravih snimaka: kako će
            izgledati posle.
          </motion.p>
        </div>
      </div>
      <motion.div variants={item} className="hidden lg:flex lg:items-center">
        {photo}
      </motion.div>
    </div>
  );
}

export function Stores() {
  return (
    <Slide id="radnje" theme="dark">
      <StoresBody />
    </Slide>
  );
}

export const STORE_PRELOAD = [ENTRANCE.pre, ENTRANCE.posle!];
