"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  BadgePercent,
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  Check,
  Crown,
  ListChecks,
  Search,
  Store,
  UserCog,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import {
  Count,
  Headline,
  MONO,
  RED,
  Slide,
  Visual,
  item,
  useSlideActive,
} from "../primitives";
import { Chrome } from "../redizajn/os";
import { PRODUCTS } from "../visuals";
import { CATALOG_EXTRA, ERP, ERP_STORES } from "./data";
import { Face, SPRING } from "./parts";

/* ------------------------------------------------------------------------
   What the ERP looks like, on one screen. The menu follows the road on
   the slide before (V1 → V2 → V3): it opens on V1, the customers and the
   codes, then the promotions that feed the Katalog, and walks through the
   later sectors on its own until someone taps one. The sector list and the
   one-line explanations are in data.ts (ERP); the rows inside are
   examples ("primer"), kept small on purpose: no promises in made-up
   numbers.
   ------------------------------------------------------------------------ */

const ICON: Record<string, LucideIcon> = {
  kupci: Users,
  akcije: BadgePercent,
  artikli: Boxes,
  zadaci: ListChecks,
  radnje: Store,
  bi: BarChart3,
  znanje: BookOpen,
};

const GREEN = "#16A34A";
const SOFT = "#F2F0EA";

function Card({
  title,
  children,
  className = "",
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-[10px] bg-[#F7F6F2] p-2 md:p-3 ${className}`}>
      <p
        className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#8A8A8A] md:text-[11px]"
        style={{ fontFamily: MONO }}
      >
        {title}
      </p>
      {children}
    </div>
  );
}

/* A bar that grows in. */
function Fill({
  share,
  color,
  delay = 0,
}: {
  share: number;
  color: string;
  delay?: number;
}) {
  return (
    <span className="block h-[7px] overflow-hidden rounded-full bg-[#E4E2DC] md:h-[9px]">
      <motion.span
        className="block h-full origin-left rounded-full"
        style={{ background: color }}
        initial={{ scaleX: 0 }}
        animate={{ scaleX: share }}
        transition={{ ...SPRING, visualDuration: 0.7, delay }}
      />
    </span>
  );
}

/* ------------------------------------------------------------------------ */
/* The sectors                                                               */
/* ------------------------------------------------------------------------ */

/* V1: every customer, which codes they used, when and where. */
function Customers() {
  const rows: [string, number, string, string][] = [
    ["#2041", 6, ERP_STORES[0], "danas, 14:32"],
    ["#1877", 3, ERP_STORES[1], "pre 2 dana"],
    ["#2764", 4, ERP_STORES[0], "pre 3 dana"],
    ["#3310", 1, ERP_STORES[2], "pre 9 dana"],
  ];
  return (
    <div className="flex h-full flex-col gap-1.5 md:gap-2">
      <div
        className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] gap-x-2.5 px-2.5 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#8A8A8A] md:px-3.5 md:text-[11px]"
        style={{ fontFamily: MONO }}
      >
        <span>Kupac</span>
        <span>Kodovi</span>
        <span>Radnja</span>
        <span>Poslednji</span>
      </div>
      {rows.map(([id, codes, store, last], i) => (
        <motion.div
          key={id}
          className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-[8px] bg-[#F7F6F2] px-2.5 py-2 md:px-3.5 md:py-2.5"
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ ...SPRING, delay: 0.08 + i * 0.07 }}
        >
          <b
            className="text-[12px] md:text-[14px]"
            style={{ fontFamily: MONO }}
          >
            {id}
          </b>
          <b
            className="w-[3.2em] text-[12px] md:text-[14px]"
            style={{ color: RED }}
          >
            {codes}×
          </b>
          <span className="truncate text-[11.5px] font-bold md:text-[13.5px]">
            {store}
          </span>
          <span className="text-[10.5px] text-[#6B6B6B] md:text-[12px]">
            {last}
          </span>
        </motion.div>
      ))}
      <div className="mt-auto flex items-center justify-between gap-2 rounded-[10px] bg-black px-2.5 py-2 text-white md:px-3.5 md:py-2.5">
        <span className="text-[11.5px] leading-tight md:text-[13.5px]">
          #2041, poslednji račun: <b>mleko, hleb, kafa</b>
        </span>
        <span
          className="flex-none rounded-full px-2.5 py-1 text-[11px] font-extrabold md:text-[12.5px]"
          style={{ background: RED }}
        >
          Ceo istorijat
        </span>
      </div>
    </div>
  );
}

/* V1: the week's promotions, with the regular and the promotional price;
   they go to the Katalog and to the till. */
function Promo() {
  const active = useSlideActive();
  const [sent, setSent] = useState(false);
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => setSent(true), 1300);
    return () => clearTimeout(t);
  }, [active]);
  return (
    <div className="flex h-full flex-col gap-1.5 md:gap-2">
      <p
        className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#8A8A8A] md:text-[11px]"
        style={{ fontFamily: MONO }}
      >
        Akcije ove nedelje
      </p>
      {PRODUCTS.slice(0, 4).map((p, i) => (
        <motion.div
          key={p.name}
          className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-[8px] bg-[#F7F6F2] px-2.5 py-1.5 md:px-3.5 md:py-2"
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ ...SPRING, delay: 0.08 + i * 0.07 }}
        >
          <b className="truncate text-[12px] font-bold md:text-[14.5px]">
            {p.name}{" "}
            <span className="font-normal text-[#8A8A8A]">{p.size}</span>
          </b>
          <span
            className="text-[11px] md:text-[13px]"
            style={{ fontFamily: MONO }}
          >
            <s className="text-[#8A8A8A]">{p.was}</s>{" "}
            <b style={{ color: RED }}>{p.now}</b>
          </span>
          <span
            className="rounded-full px-1.5 py-[2px] text-[9.5px] font-bold transition-colors duration-500 md:px-2 md:text-[11.5px]"
            style={{
              color: sent ? GREEN : "#8A8A8A",
              background: sent ? `${GREEN}18` : SOFT,
            }}
          >
            {sent ? "U Katalogu" : "Čeka"}
          </span>
        </motion.div>
      ))}
      <div className="mt-auto flex items-center justify-between gap-2 rounded-[10px] bg-black px-2.5 py-2 text-white md:px-3.5 md:py-2.5">
        <span className="leading-tight">
          <b className="block text-[12.5px] md:text-[14.5px]">
            Kod −{CATALOG_EXTRA}% na kasi
          </b>
          <span className="text-[10.5px] text-[#B5B5B5] md:text-[12px]">
            jednom po kupcu
          </span>
        </span>
        <span
          className="relative block h-[18px] w-[32px] flex-none rounded-full"
          style={{ background: GREEN }}
        >
          <span className="absolute right-[2px] top-[2px] block h-[14px] w-[14px] rounded-full bg-white" />
        </span>
      </div>
    </div>
  );
}

/* V3: the owners' screen. */
function Bi() {
  const stores: [string, number][] = [
    [ERP_STORES[0], 34],
    [ERP_STORES[1], 27],
    [ERP_STORES[2], 22],
    [ERP_STORES[3], 9],
  ];
  /* two weeks-long lines, the campaign's stores and the others, no scale */
  const test = "0,30 14,28 28,26 42,22 56,20 70,15 84,12";
  const control = "0,30 14,29 28,30 42,28 56,29 70,28 84,28";
  return (
    <div className="grid h-full grid-rows-[auto_1fr] gap-1.5 md:gap-2.5">
      <div className="flex flex-wrap items-baseline gap-x-3 rounded-[10px] bg-black px-2.5 py-1.5 text-white md:px-3.5 md:py-2.5">
        <span
          className="text-[9.5px] uppercase tracking-[0.1em] text-[#8A8A8A] md:text-[11px]"
          style={{ fontFamily: MONO }}
        >
          Iskorišćeni kodovi, ovaj mesec
        </span>
        <b className="text-[17px] font-black italic md:text-[24px]">
          <Count to={2180} duration={1.4} />
        </b>
      </div>
      <div className="grid min-h-0 grid-cols-2 gap-1.5 md:gap-2.5">
        <Card title="Kodovi po radnji">
          <div className="mt-1 grid gap-[3px] md:mt-2 md:gap-1.5">
            {stores.map(([name, p], i) => (
              <div
                key={name}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1.5"
              >
                <span className="truncate text-[10px] font-bold md:text-[12.5px]">
                  {name}
                </span>
                <span
                  className="text-[10px] font-semibold text-[#555] md:text-[12px]"
                  style={{ fontFamily: MONO }}
                >
                  {p}%
                </span>
                <span className="col-span-2">
                  <Fill
                    share={p / 34}
                    color={i ? "#111" : RED}
                    delay={0.2 + i * 0.08}
                  />
                </span>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Promet: 24 naspram 13">
          <svg
            viewBox="0 0 84 34"
            className="mt-1 h-[52px] w-full md:mt-2 md:h-[78px]"
            preserveAspectRatio="none"
            aria-hidden
          >
            <motion.polyline
              points={control}
              fill="none"
              stroke="#B5B0A3"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.9, delay: 0.2 }}
            />
            <motion.polyline
              points={test}
              fill="none"
              stroke={RED}
              strokeWidth="2.5"
              vectorEffect="non-scaling-stroke"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.9, delay: 0.35 }}
            />
          </svg>
          <p className="mt-0.5 flex gap-2 text-[9.5px] font-bold md:text-[11.5px]">
            <span style={{ color: RED }}>Novi Sad</span>
            <span className="text-[#8A8A8A]">Van Novog Sada</span>
          </p>
        </Card>
        <Card title="Najbolja akcija">
          <b
            className="mt-1 block text-[15px] font-black italic leading-none md:mt-2 md:text-[21px]"
            style={{ color: RED }}
          >
            Kafa −20%
          </b>
          <p className="mt-0.5 text-[10.5px] font-bold md:text-[13px]">
            312 kupovina sa kodom
          </p>
        </Card>
        <Card title="Kupci">
          <p className="mt-1 text-[12px] font-extrabold md:mt-2 md:text-[16px]">
            86 novih
          </p>
          <p className="mt-0.5 text-[10.5px] font-bold md:text-[13px]">
            41 nije dolazio 21 dan
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-[9.5px] text-[#6B6B6B] md:text-[12px]">
            <Bell className="h-3 w-3 flex-none" style={{ color: RED }} />
            Predlog: kupon za povratak
          </p>
        </Card>
      </div>
    </div>
  );
}

function Roles() {
  const roles: [LucideIcon, string, string][] = [
    [Crown, "Vlasnik", "Sve radnje, novac i izveštaji"],
    [UserCog, "Poslovođa", "Svoja radnja, radnici i lager"],
    [UserRound, "Radnik", "Svoji zadaci i obaveštenja"],
  ];
  return (
    <div className="flex h-full flex-col gap-1.5 md:gap-2.5">
      {roles.map(([Icon, role, sees], i) => (
        <motion.div
          key={role}
          className="flex items-center gap-2.5 rounded-[10px] bg-[#F7F6F2] px-2.5 py-2 md:px-3.5 md:py-3"
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ ...SPRING, delay: 0.1 + i * 0.08 }}
        >
          <span
            className="grid h-7 w-7 flex-none place-items-center rounded-full text-white md:h-9 md:w-9"
            style={{ background: i ? "#111" : RED }}
          >
            <Icon className="h-4 w-4 md:h-[18px] md:w-[18px]" />
          </span>
          <span className="min-w-0">
            <b className="block text-[12.5px] font-extrabold md:text-[15px]">
              {role}
            </b>
            <span className="block text-[11px] text-[#555] md:text-[13px]">
              vidi: {sees}
            </span>
          </span>
        </motion.div>
      ))}
      <div className="mt-auto flex flex-wrap gap-1">
        {ERP_STORES.map((s) => (
          <span
            key={s}
            className="rounded-full px-2 py-[3px] text-[10.5px] font-bold md:text-[12.5px]"
            style={{ background: SOFT }}
          >
            {s}
          </span>
        ))}
      </div>
    </div>
  );
}

function Tasks() {
  const active = useSlideActive();
  const reduce = useReducedMotion();
  const stores = ERP_STORES;
  const [done, setDone] = useState(reduce ? 4 : 1);
  useEffect(() => {
    if (!active || reduce || done >= 4) return;
    const t = setTimeout(() => setDone((d) => d + 1), 550);
    return () => clearTimeout(t);
  }, [active, reduce, done]);
  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)_auto] gap-2.5 md:gap-4">
      <div className="min-w-0">
        <b className="block text-[13px] font-extrabold leading-tight md:text-[16px]">
          Postaviti nove cene za vikend akciju
        </b>
        <p
          className="mt-0.5 text-[11px] font-bold md:text-[13px]"
          style={{ color: RED }}
        >
          Sve radnje · do petka u 08:00
        </p>
        <ul className="mt-2 grid gap-1 md:mt-3 md:gap-1.5">
          {stores.map((s, i) => {
            const ok = i < done;
            return (
              <li
                key={s}
                className="flex items-center gap-2 text-[12px] font-bold md:text-[14px]"
              >
                <motion.span
                  className="grid h-4 w-4 flex-none place-items-center rounded-[5px] border-2 md:h-5 md:w-5"
                  initial={false}
                  animate={{
                    background: ok ? GREEN : "#FFFFFF",
                    borderColor: ok ? GREEN : "#C9C5BA",
                  }}
                  transition={{ duration: 0.25 }}
                >
                  {ok && (
                    <Check className="h-3 w-3 text-white" strokeWidth={3.4} />
                  )}
                </motion.span>
                <span style={{ color: ok ? "#111" : "#8A8A8A" }}>{s}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="flex w-[84px] flex-col md:w-[120px]">
        <span className="relative block aspect-[3/4] w-full overflow-hidden rounded-[8px] bg-[#ddd]">
          <Image
            src="/clients/neto/posle-cene.webp"
            alt=""
            fill
            sizes="120px"
            className="object-cover"
          />
        </span>
        <span className="mt-1 text-center text-[10px] font-bold text-[#6B6B6B] md:text-[11.5px]">
          Slika kao dokaz
        </span>
      </div>
    </div>
  );
}

function Items() {
  const rows: [string, string, string, string][] = [
    ["Mleko 1 l", "12 / 30", "Nestaje", RED],
    ["Mlevena kafa", "64 / 40", "Na akciji −20%", GREEN],
    ["Cigarete", "210 / 150", "Izuzeto iz popusta", "#6B6B6B"],
    ["Štampa", "35 / 20", "Izuzeto iz popusta", "#6B6B6B"],
  ];
  return (
    <div className="flex h-full flex-col">
      <div className="grid gap-1 md:gap-1.5">
        {rows.map(([name, stock, tag, color], i) => (
          <motion.div
            key={name}
            className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-[8px] bg-[#F7F6F2] px-2.5 py-2 md:px-3.5 md:py-2.5"
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ ...SPRING, delay: 0.08 + i * 0.07 }}
          >
            <b className="truncate text-[12.5px] font-bold md:text-[15px]">
              {name}
            </b>
            <span
              className="text-[11px] text-[#555] md:text-[13px]"
              style={{ fontFamily: MONO }}
            >
              {stock}
            </span>
            <span
              className="rounded-full px-1.5 py-[2px] text-[9.5px] font-bold md:px-2 md:text-[11.5px]"
              style={{ color, background: `${color}18` }}
            >
              {tag}
            </span>
          </motion.div>
        ))}
      </div>
      <p
        className="mt-auto text-[10px] uppercase tracking-[0.1em] text-[#8A8A8A] md:text-[11px]"
        style={{ fontFamily: MONO }}
      >
        Cene i stanje čitamo iz Vašeg sistema
      </p>
    </div>
  );
}

function Knowledge() {
  return (
    <div className="flex h-full flex-col gap-2 md:gap-3">
      <div className="flex items-center gap-2 rounded-full bg-[#F7F6F2] px-3 py-2 text-[12.5px] font-bold md:text-[15px]">
        <Search className="h-4 w-4 flex-none" style={{ color: RED }} />
        Gde su projektni planovi za Fruškogorsku?
      </div>
      <motion.div
        className="rounded-[10px] px-3 py-2.5 md:px-4 md:py-3"
        style={{ boxShadow: "inset 0 0 0 1.5px #E4E2DC" }}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...SPRING, delay: 0.5 }}
      >
        <p className="text-[12.5px] leading-snug md:text-[15px]">
          U fascikli <b>Lokal / Fruškogorska</b>: projekat enterijera i plan
          sređivanja.
        </p>
        <p
          className="mt-1.5 text-[10.5px] font-semibold text-[#8A8A8A] md:text-[12px]"
          style={{ fontFamily: MONO }}
        >
          Izvor: Projektni plan.pdf · str. 2
        </p>
      </motion.div>
    </div>
  );
}

const PANELS: Record<string, () => ReactNode> = {
  kupci: Customers,
  akcije: Promo,
  artikli: Items,
  zadaci: Tasks,
  radnje: Roles,
  bi: Bi,
  znanje: Knowledge,
};

/* ------------------------------------------------------------------------ */

function useSector() {
  const active = useSlideActive();
  const reduce = useReducedMotion();
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!active || held || reduce) return;
    const t = setTimeout(
      () => setAt((a) => (a + 1) % ERP.length),
      at === 0 ? 6500 : 3800,
    );
    return () => clearTimeout(t);
  }, [active, held, reduce, at]);
  return {
    at,
    pick: (i: number) => {
      setHeld(true);
      setAt(i);
    },
  };
}

function ErpBody() {
  const { at, pick } = useSector();
  const s = ERP[at];
  const Panel = PANELS[s.id];
  return (
    <>
      <Headline size="xl">ERP. [[Kako izgleda.]]</Headline>
      <Visual className="!mt-4 md:!mt-7">
        <Chrome title="Neto ERP · primer" className="mx-auto max-w-[980px]">
          <div className="md:grid md:grid-cols-[200px_minmax(0,1fr)]">
            {/* the menu: icons on a phone, the full list on a wide screen */}
            <nav className="grid grid-cols-7 gap-0.5 border-b border-[#E4E2DC] p-1.5 md:grid-cols-1 md:content-start md:gap-1 md:border-b-0 md:border-r md:p-2.5">
              {ERP.map((e, i) => {
                const Icon = ICON[e.id];
                const on = i === at;
                const first = i === 0 || ERP[i - 1].v !== e.v;
                return (
                  <Fragment key={e.id}>
                    {first && (
                      <span
                        className={`hidden px-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] md:block ${i ? "mt-2" : ""}`}
                        style={{
                          fontFamily: MONO,
                          color: e.v === "V1" ? RED : "#8A8A8A",
                        }}
                      >
                        {e.v}
                        {e.v === "V1" ? " · decembar" : ""}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => pick(i)}
                      aria-pressed={on}
                      aria-label={e.name}
                      className="flex cursor-pointer items-center justify-center gap-2.5 rounded-[8px] py-2 text-[14px] font-extrabold transition-colors duration-300 md:justify-start md:px-2.5"
                      style={{
                        background: on ? "rgba(226,35,26,0.1)" : "transparent",
                        color: on ? RED : "#6B6B6B",
                      }}
                    >
                      <Icon className="h-[18px] w-[18px] flex-none" />
                      <span className="hidden md:inline">{e.name}</span>
                    </button>
                  </Fragment>
                );
              })}
            </nav>
            <div className="p-2.5 md:p-4">
              <div className="mb-2 flex items-center justify-between gap-2 md:mb-3">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.b
                    key={s.id}
                    className="text-[15px] font-extrabold md:text-[19px]"
                    initial={{ opacity: 0, x: 8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -6, transition: { duration: 0.1 } }}
                    transition={{ duration: 0.2 }}
                  >
                    {s.name}
                    <span
                      className="ml-2 rounded-full px-1.5 py-[1px] align-middle text-[10px] font-semibold md:text-[11px]"
                      style={{
                        fontFamily: MONO,
                        background: s.v === "V1" ? RED : "#E4E2DC",
                        color: s.v === "V1" ? "#fff" : "#555",
                      }}
                    >
                      {s.v}
                    </span>
                  </motion.b>
                </AnimatePresence>
                <span className="flex items-center gap-1.5 rounded-full bg-[#F2F0EA] py-[3px] pl-[3px] pr-2.5 text-[11px] font-bold md:text-[12.5px]">
                  <Face id="darko" className="h-5 w-5" ring="#F2F0EA" />
                  Darko · vlasnik
                </span>
              </div>
              <div className="relative h-[286px] md:h-[370px]">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={s.id}
                    className="absolute inset-0"
                    initial={{ opacity: 0, x: 18 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{
                      opacity: 0,
                      x: -12,
                      transition: { duration: 0.12 },
                    }}
                    transition={SPRING}
                  >
                    <Panel />
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </Chrome>
        {/* what the sector is for, under the window */}
        <motion.div
          variants={item}
          className="relative mx-auto mt-3 h-[40px] max-w-[980px] md:mt-4 md:h-[30px]"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={s.id}
              className="absolute inset-0 text-center text-[13.5px] font-bold leading-snug text-[#CFCFCF] md:text-[16px]"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4, transition: { duration: 0.1 } }}
              transition={{ duration: 0.2 }}
            >
              {s.says}
            </motion.p>
          </AnimatePresence>
        </motion.div>
      </Visual>
    </>
  );
}

export function Erp() {
  return (
    <Slide id="erp" theme="dark">
      <ErpBody />
    </Slide>
  );
}
