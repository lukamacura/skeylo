"use client";

import { motion } from "framer-motion";
import {
  ArrowLeftRight,
  ArrowRight,
  BadgePercent,
  Store,
  UserRound,
  Users,
  WifiOff,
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
  pop,
  stagger,
} from "../primitives";
import { APP_GETS, APP_LATER, APP_V1, ERP_IDEAS, ERP_VERSIONS } from "./data";

/* ------------------------------------------------------------------------
   The technical part, short and plain for Jovana and Darko: the app's
   first version (five things, what the customer gets, what Neto gets) and
   the ERP as a road, V1 → V2 → V3, never as a one-off project.
   ------------------------------------------------------------------------ */

const APP_ICONS: LucideIcon[] = [
  UserRound,
  WifiOff,
  ArrowLeftRight,
  BadgePercent,
  Users,
];

function Later({
  label,
  items,
  dark = false,
}: {
  label: string;
  items: string[];
  dark?: boolean;
}) {
  return (
    <motion.div
      variants={item}
      className="flex flex-wrap items-center gap-1 md:gap-1.5"
    >
      <span
        className="mr-1 w-full text-[10px] font-semibold uppercase tracking-[0.14em] md:w-auto md:text-[11px]"
        style={{ fontFamily: MONO, color: dark ? "#8A8A8A" : "#8A8A8A" }}
      >
        {label}
      </span>
      {items.map((t) => (
        <span
          key={t}
          className="rounded-full px-2.5 py-[3px] text-[11.5px] font-bold md:px-3 md:py-1 md:text-[14px]"
          style={{ border: "1px dashed #B5B0A3", color: "#555" }}
        >
          {t}
        </span>
      ))}
    </motion.div>
  );
}

/* The app ------------------------------------------------------------------ */

export function AppV1() {
  return (
    <Slide id="aplikacija" theme="paper">
      <Headline size="xl">Aplikacija. [[Prva verzija.]]</Headline>
      <Visual className="!mt-4 grid gap-3 md:!mt-9 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-10">
        <motion.ol variants={stagger} className="grid gap-1.5 md:gap-2.5">
          {APP_V1.map((f, i) => {
            const Icon = APP_ICONS[i];
            return (
              <motion.li
                key={f.name}
                variants={item}
                className="flex items-center gap-3 bg-white px-3 py-2 md:gap-4 md:px-4 md:py-3"
                style={{
                  border: "1.5px solid #E4E2DC",
                  borderRadius: i === 0 ? NETO_RADIUS : 4,
                }}
              >
                <span
                  className="grid h-8 w-8 flex-none place-items-center rounded-full text-white md:h-10 md:w-10"
                  style={{ background: RED }}
                >
                  <Icon className="h-4 w-4 md:h-5 md:w-5" />
                </span>
                <span className="min-w-0 leading-tight">
                  <b className="block text-[14.5px] font-extrabold md:text-[18px]">
                    {f.name}
                  </b>
                  <span className="text-[12px] text-[#6B6B6B] md:text-[14.5px]">
                    {f.says}
                  </span>
                </span>
              </motion.li>
            );
          })}
        </motion.ol>

        <div className="grid content-start gap-2 md:gap-3">
          <motion.div
            variants={pop}
            custom={-1}
            className="bg-white px-4 py-3 md:px-6 md:py-5"
            style={{ border: "2px solid #000", borderRadius: NETO_RADIUS }}
          >
            <span
              className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] md:text-[12px]"
              style={{ fontFamily: MONO, color: RED }}
            >
              <UserRound size={14} /> Kupac dobija
            </span>
            <p className="mt-1 text-[14px] font-bold leading-snug md:mt-2 md:text-[18px]">
              {APP_GETS.kupac}
            </p>
          </motion.div>
          <motion.div
            variants={pop}
            custom={1}
            className="bg-black px-4 py-3 text-white md:px-6 md:py-5"
            style={{ borderRadius: NETO_RADIUS }}
          >
            <span
              className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] md:text-[12px]"
              style={{ fontFamily: MONO, color: "#FF4B42" }}
            >
              <Store size={14} /> Neto dobija
            </span>
            <p className="mt-1 text-[14px] font-bold leading-snug md:mt-2 md:text-[18px]">
              {APP_GETS.neto}
            </p>
          </motion.div>
          <div className="mt-1 hidden md:block">
            <Later label="Posle, na listi" items={APP_LATER} />
          </div>
        </div>
      </Visual>
    </Slide>
  );
}

/* The ERP's road ------------------------------------------------------------ */

export function ErpRoadmap() {
  return (
    <Slide id="erp-mapa" theme="paper">
      <Headline size="xl">ERP. [[Korak po korak.]]</Headline>
      <Visual className="!mt-4 md:!mt-10">
        <motion.ol
          variants={stagger}
          className="grid gap-2 md:grid-cols-[repeat(3,minmax(0,1fr))_auto] md:items-stretch md:gap-3"
        >
          {ERP_VERSIONS.map((v, i) => {
            const first = i === 0;
            return (
              <motion.li
                key={v.v}
                variants={pop}
                custom={0}
                className="flex items-stretch gap-2 md:gap-3"
              >
                <div
                  className="flex-1 px-3.5 py-2.5 md:px-5 md:py-5"
                  style={{
                    background: first ? "#fff" : "transparent",
                    border: first ? `2px solid ${RED}` : "1.5px solid #D9D6CE",
                    borderRadius: first ? NETO_RADIUS : 4,
                  }}
                >
                  <span className="flex items-center justify-between gap-2">
                    <b
                      className="text-[22px] font-black italic leading-none md:text-[40px]"
                      style={{ color: first ? RED : "#111" }}
                    >
                      {v.v}
                    </b>
                    {v.when && (
                      <span
                        className="rounded-full px-2 py-[2px] text-[10px] font-extrabold uppercase tracking-[0.1em] text-white md:text-[11px]"
                        style={{ fontFamily: MONO, background: RED }}
                      >
                        {v.when}
                      </span>
                    )}
                  </span>
                  <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 md:mt-4 md:grid md:gap-2">
                    {v.items.map((t) => (
                      <li
                        key={t}
                        className="flex items-start gap-1.5 text-[13px] font-bold leading-snug md:gap-2 md:text-[16.5px]"
                      >
                        <span
                          className="mt-[7px] block h-[5px] w-[5px] flex-none rounded-full md:mt-[9px] md:h-[6px] md:w-[6px]"
                          style={{ background: first ? RED : "#8A8A8A" }}
                        />
                        {t}
                      </li>
                    ))}
                  </ul>
                  {v.says && (
                    <p
                      className="mt-2 text-[12.5px] font-extrabold italic leading-snug md:mt-4 md:text-[15.5px]"
                      style={{ color: RED }}
                    >
                      {v.says}
                    </p>
                  )}
                </div>
                <ArrowRight className="hidden h-5 w-5 flex-none self-center text-[#B5B0A3] md:block" />
              </motion.li>
            );
          })}
          <motion.li variants={item} className="hidden items-center md:flex">
            <span
              className="text-[11px] font-semibold uppercase leading-[1.5] tracking-[0.14em] text-[#8A8A8A] [writing-mode:vertical-rl]"
              style={{ fontFamily: MONO }}
            >
              Stalni razvoj
            </span>
          </motion.li>
        </motion.ol>
        <div className="mt-4 md:mt-8">
          <Later label="Ideje sa sastanka 27. 11." items={ERP_IDEAS} />
        </div>
      </Visual>
    </Slide>
  );
}
