"use client";

import { motion } from "framer-motion";
import { ArrowRight, Flag } from "lucide-react";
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
} from "../primitives";
import {
  CONTENT_STAGES,
  DEAL,
  MONTHS,
  type Month,
  type MonthGroup,
} from "./data";

/* ------------------------------------------------------------------------
   The plan, month by month (Filip's list, the spine of the call). One
   overview slide with the three months side by side (a month opens its
   own slide), then one slide per month: its items in groups, the content
   block as 20 paid + 20 organic through script, shoot and edit, and a flag
   where a campaign goes live.
   ------------------------------------------------------------------------ */

/* 0, 1, 2 for December, January, February; -1 before, 3 after. */
function currentMonth(now = new Date()) {
  const i = (now.getUTCFullYear() - 2026) * 12 + now.getUTCMonth() - 11;
  return Math.max(-1, Math.min(3, i));
}

function TodayTag({ dark = false }: { dark?: boolean }) {
  return (
    <span
      className="rounded-full px-2 py-[1px] text-[10px] font-extrabold uppercase tracking-[0.1em] md:text-[11px]"
      style={{
        fontFamily: MONO,
        background: dark ? "#fff" : RED,
        color: dark ? "#000" : "#fff",
      }}
    >
      Danas
    </span>
  );
}

const hasLaunch = (m: Month) => m.groups.some((g) => g.launch);

/* Overview --------------------------------------------------------------- */

function OverviewBody() {
  const go = useDeckGo();
  const now = currentMonth();
  return (
    <>
      <Headline size="xl">3 meseca. [[Jedan plan.]]</Headline>
      <Visual className="!mt-5 md:!mt-10">
        <motion.ol
          variants={stagger}
          className="grid gap-2 md:grid-cols-3 md:gap-4"
        >
          {MONTHS.map((m, i) => {
            const on = i === now;
            return (
              <motion.li key={m.id} variants={pop} custom={0}>
                <button
                  type="button"
                  onClick={() => go?.(m.id)}
                  className="group flex h-full w-full cursor-pointer flex-col px-4 py-3 text-left transition-colors md:px-6 md:py-6"
                  style={{
                    background: on ? "rgba(226,35,26,0.14)" : "#141414",
                    border: `1px solid ${on ? "rgba(226,35,26,0.6)" : "#2A2A2A"}`,
                    borderRadius: NETO_RADIUS,
                  }}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span
                      className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#8A8A8A] md:text-[12px]"
                      style={{ fontFamily: MONO }}
                    >
                      Mesec {i + 1} · {m.year}
                    </span>
                    {on && <TodayTag dark />}
                  </span>
                  <span className="mt-1 flex items-baseline gap-2 md:mt-2 md:block">
                    <b className="block text-[22px] font-black italic leading-none md:text-[38px]">
                      {m.name}
                    </b>
                    <span
                      className="block text-[13.5px] font-extrabold leading-tight md:mt-2 md:text-[18px]"
                      style={{ color: "#FF4B42" }}
                    >
                      {m.title}
                    </span>
                  </span>
                  <ul className="mt-2 grid gap-1 md:mt-5 md:gap-2">
                    {m.short.map((l) => {
                      const flag = /kampanj/i.test(l);
                      return (
                        <li
                          key={l}
                          className="flex items-start gap-2 text-[13px] leading-snug text-[#D5D5D5] md:text-[16px]"
                        >
                          {flag ? (
                            <Flag
                              size={14}
                              className="mt-[3px] flex-none"
                              style={{ color: "#FF4B42" }}
                              strokeWidth={2.6}
                            />
                          ) : (
                            <span className="mt-[7px] block h-[6px] w-[6px] flex-none rounded-full bg-[#6B6B6B] md:mt-[9px]" />
                          )}
                          <span className={flag ? "font-bold text-white" : ""}>
                            {l}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  <span
                    className="mt-auto hidden items-center gap-1 pt-5 text-[12px] font-semibold uppercase tracking-[0.12em] text-[#8A8A8A] transition-colors group-hover:text-white md:flex"
                    style={{ fontFamily: MONO }}
                  >
                    Detalji <ArrowRight size={13} />
                  </span>
                </button>
              </motion.li>
            );
          })}
        </motion.ol>
        <motion.p
          variants={item}
          className="mt-3 flex items-center gap-2 text-[13px] font-bold text-[#B5B5B5] md:mt-6 md:text-[16px]"
        >
          <ArrowRight size={15} style={{ color: "#FF4B42" }} />
          Posle februara: {DEAL.after.name}. {DEAL.after.lines[0]}.
        </motion.p>
      </Visual>
    </>
  );
}

export function ThreeMonths() {
  return (
    <Slide id="tri-meseca" theme="dark">
      <OverviewBody />
    </Slide>
  );
}

/* One month --------------------------------------------------------------- */

function Switch({ at }: { at: number }) {
  const go = useDeckGo();
  return (
    <motion.div variants={item} className="flex gap-1">
      {MONTHS.map((m, i) => (
        <button
          key={m.id}
          type="button"
          onClick={() => go?.(m.id)}
          aria-current={i === at ? "page" : undefined}
          className="cursor-pointer rounded-full px-2.5 py-1 text-[11.5px] font-extrabold transition-colors md:px-3.5 md:py-1.5 md:text-[14px]"
          style={{
            background: i === at ? "#000" : "transparent",
            color: i === at ? "#fff" : "#8A8A8A",
            border: `1px solid ${i === at ? "#000" : "#D9D6CE"}`,
          }}
        >
          {m.name}
        </button>
      ))}
    </motion.div>
  );
}

function GroupHead({ g }: { g: MonthGroup }) {
  return (
    <p
      className="mb-1.5 flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] md:mb-3 md:text-[12px]"
      style={{ fontFamily: MONO, color: RED }}
    >
      {g.name}
      <span className="h-px flex-1 bg-[#E4E2DC]" />
    </p>
  );
}

function Items({ items }: { items: string[] }) {
  return (
    <ul className="grid gap-1 md:gap-2.5">
      {items.map((t) => (
        <li
          key={t}
          className="flex items-start gap-2 text-[13.5px] font-bold leading-snug md:gap-2.5 md:text-[17px] lg:text-[19px]"
        >
          <span className="mt-[3px] block h-[13px] w-[13px] flex-none rounded-full border-2 border-[#B5B0A3] md:mt-[4px] md:h-[15px] md:w-[15px]" />
          {t}
        </li>
      ))}
    </ul>
  );
}

/* 20 paid + 20 organic, script → shoot → edit. */
function ContentGrid({ c }: { c: NonNullable<MonthGroup["content"]> }) {
  const rows: [string, string, number][] = [
    ["Plaćeni", "Meta oglasi", c.paid],
    ["Organski", "Mreže", c.organic],
  ];
  return (
    <div
      className="bg-white p-2.5 md:p-4"
      style={{ border: "2px solid #000", borderRadius: NETO_RADIUS }}
    >
      <div className="grid grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(0,1fr))] items-center gap-x-1 gap-y-1.5 md:gap-y-2.5">
        <span />
        {CONTENT_STAGES.map((st, i) => (
          <span
            key={st}
            className="flex items-center justify-center gap-1 text-center text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6B6B6B] md:text-[12px]"
            style={{ fontFamily: MONO }}
          >
            {i > 0 && (
              <ArrowRight
                size={11}
                className="hidden flex-none text-[#B5B0A3] sm:block"
              />
            )}
            {st}
          </span>
        ))}
        {rows.map(([name, sub, n], r) => (
          <div key={name} className="contents">
            <span className="leading-tight">
              <b className="block text-[13.5px] font-extrabold md:text-[17px]">
                {name}
              </b>
              <span className="block text-[10.5px] text-[#8A8A8A] md:text-[12.5px]">
                {sub}
              </span>
            </span>
            {CONTENT_STAGES.map((st, i) => (
              <motion.span
                key={st}
                className="grid place-items-center rounded-[6px] py-1 text-[19px] font-black italic md:py-2 md:text-[28px]"
                style={{
                  background: r === 0 ? "rgba(226,35,26,0.1)" : "#F2F0EA",
                  color: r === 0 ? RED : "#111",
                }}
                variants={pop}
                custom={0}
                transition={{ delay: 0.2 + i * 0.08 }}
              >
                {n}
              </motion.span>
            ))}
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11.5px] leading-snug text-[#6B6B6B] md:mt-3 md:text-[14px]">
        {c.fresh ? "Novih" : "Prvih"} {c.paid} skripti, snimanja i montaža za
        oglase, i {c.organic} za mreže.
      </p>
    </div>
  );
}

function Launch({ g }: { g: MonthGroup }) {
  return (
    <div
      className="flex items-start gap-3 bg-black px-3.5 py-3 text-white md:block md:px-5 md:py-5"
      style={{ borderRadius: NETO_RADIUS }}
    >
      <span
        className="grid h-8 w-8 flex-none place-items-center rounded-full md:h-11 md:w-11"
        style={{ background: RED, boxShadow: "0 0 0 4px rgba(226,35,26,0.25)" }}
      >
        <Flag className="h-4 w-4 md:h-5 md:w-5" strokeWidth={2.6} />
      </span>
      <span className="block md:mt-4">
        <b className="block text-[15px] font-extrabold leading-tight md:text-[20px]">
          {g.items[0]}
        </b>
        {g.note && (
          <span className="mt-1 block text-[12.5px] leading-snug text-[#B5B5B5] md:text-[15px]">
            {g.note}
          </span>
        )}
      </span>
    </div>
  );
}

function MonthBody({ at }: { at: number }) {
  const m = MONTHS[at];
  const now = currentMonth();
  /* how wide each group's column is on a wide screen */
  const cols = m.groups
    .map((g) =>
      g.content
        ? "minmax(0,1.55fr)"
        : g.items.length > 3
          ? "minmax(0,1.4fr)"
          : "minmax(0,1fr)",
    )
    .join(" ");
  return (
    <>
      <div className="flex flex-col gap-3 md:flex-row-reverse md:items-start md:justify-between md:gap-8">
        <div className="flex items-center gap-2 md:pt-2">
          {at === now && <TodayTag />}
          <Switch at={at} />
        </div>
        <Headline size="xl">{`${m.name}. [[${m.title}.]]`}</Headline>
      </div>
      <Visual className="!mt-4 md:!mt-10">
        <motion.div
          variants={stagger}
          className="grid gap-3.5 md:grid-cols-[var(--cols)] md:gap-8"
          style={{ "--cols": cols } as React.CSSProperties}
        >
          {m.groups.map((g) => (
            <motion.section key={g.name} variants={item} className="min-w-0">
              <GroupHead g={g} />
              {g.content ? (
                <ContentGrid c={g.content} />
              ) : g.launch ? (
                <Launch g={g} />
              ) : (
                <Items items={g.items} />
              )}
            </motion.section>
          ))}
        </motion.div>
        {hasLaunch(m) || (
          <motion.p
            variants={item}
            className="mt-4 text-[12.5px] font-bold text-[#6B6B6B] md:mt-10 md:text-[15px]"
          >
            Lista se dopunjava. Prioritete za aplikaciju i ERP po mesecima
            usaglašavamo.
          </motion.p>
        )}
      </Visual>
    </>
  );
}

function monthSlide(at: number) {
  const id = MONTHS[at].id;
  function MonthSlide() {
    return (
      <Slide id={id} theme="paper">
        <MonthBody at={at} />
      </Slide>
    );
  }
  return MonthSlide;
}

export const December = monthSlide(0);
export const January = monthSlide(1);
export const February = monthSlide(2);
