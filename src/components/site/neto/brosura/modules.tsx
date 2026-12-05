"use client";

import type { ReactNode } from "react";
import {
  BadgePercent,
  Boxes,
  Check,
  Globe,
  Instagram,
  LayoutDashboard,
  ReceiptText,
  Send,
  ShoppingCart,
  Store,
  Users,
} from "lucide-react";
import { PRODUCTS, off } from "../visuals";
import { fmt } from "../primitives";
import { Bar, C, Foot, Run, Sheet, Tag } from "./parts";
import s from "./brosura.module.css";

/* ------------------------------------------------------------------------
   Sheet 2: the four modules, each with the screen the deck's OsWindow
   plays (frozen at its last frame), the alerts on the phone and one
   customer's way from an Instagram ad into the system. All names and
   numbers are the deck's invented ones.
   ------------------------------------------------------------------------ */

const [MILK, BREAD, , , COFFEE] = PRODUCTS;

function ProductArt({ p, mm }: { p: (typeof PRODUCTS)[number]; mm: number }) {
  return (
    <span
      className={s.art}
      style={{ width: `${mm}mm`, height: `${mm}mm`, background: p.tint }}
    >
      <span style={{ width: `${mm * 0.78}mm`, height: `${mm * 0.78}mm` }}>
        <p.Icon />
      </span>
    </span>
  );
}

function Tick({ on }: { on: boolean }) {
  return (
    <span className={`${s.check} ${on ? s.checkOn : ""}`}>
      {on && <Check size={7} strokeWidth={4} />}
    </span>
  );
}

/* --- the four screens ------------------------------------------------------ */

function StoresScreen() {
  return (
    <>
      <div className={s.sHead}>
        <Store size={10} color={C.red} />
        Fruškogorska
        <Tag color={C.green}>Otvoreno 07:02</Tag>
      </div>
      <div className={s.sBox}>
        <div className={s.sRow}>
          Checklista otvaranja
          <span className={s.who} style={{ color: "#111" }}>
            12/12
          </span>
        </div>
        <div style={{ marginTop: "1.4mm" }}>
          <Bar value={1} color={C.green} />
        </div>
      </div>
      <div className={s.sList}>
        {(
          [
            ["Popuniti raf sa kafom", "Ana", true],
            ["Prijem robe u 10:00", "Marko", true],
            ["Nove cene za akciju", "Ana", false],
          ] as const
        ).map(([task, who, done]) => (
          <div key={task} className={s.sRow}>
            <Tick on={done} />
            <span style={{ color: done ? "#8A8A8A" : "#111" }}>{task}</span>
            <span className={s.who}>{who}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function StockScreen() {
  const rows = [
    { p: MILK, have: 12, min: 30 },
    { p: BREAD, have: 40, min: 25 },
    { p: COFFEE, have: 18, min: 20 },
  ];
  return (
    <>
      <div className={s.sList} style={{ marginTop: 0, gap: "1.6mm" }}>
        {rows.map(({ p, have, min }) => {
          const low = have < min;
          const color = !low ? C.green : have >= min * 0.8 ? C.amber : C.red;
          return (
            <div key={p.name} className={s.sRow}>
              <ProductArt p={p} mm={4.4} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span
                  className={s.sRow}
                  style={{ justifyContent: "space-between" }}
                >
                  {p.name}
                  <span className={s.mono} style={{ color, fontSize: "6pt" }}>
                    {have}/{min}
                  </span>
                </span>
                <span style={{ display: "block", marginTop: "0.6mm" }}>
                  <Bar value={Math.min(1, have / (min * 2))} color={color} />
                </span>
              </span>
            </div>
          );
        })}
      </div>
      <div
        className={`${s.sBox} ${s.sRow}`}
        style={{ marginTop: "2mm", padding: "1.4mm 2.2mm" }}
      >
        <span style={{ flex: 1, lineHeight: 1.25 }}>
          <b style={{ display: "block", fontWeight: 800 }}>
            Narudžbina · Mlekara
          </b>
          <span style={{ color: C.muted, fontWeight: 500 }}>
            {MILK.name} {MILK.size} × 48
          </span>
        </span>
        <span className={s.btn} style={{ background: C.green }}>
          <Check size={7} strokeWidth={3.4} /> Poslato
        </span>
      </div>
    </>
  );
}

function BillsScreen() {
  const bills: [string, string, string, string][] = [
    ["Mlekara", "184.500 RSD", "Sutra", C.amber],
    ["Pekara", "62.300 RSD", "Plaćeno", C.green],
    ["Ugovor · dobavljač kafe", "", "Ističe 30.11.", C.red],
  ];
  return (
    <>
      <div className={s.sBox}>
        <div className={s.sRow} style={{ justifyContent: "space-between" }}>
          <span
            className={s.mono}
            style={{
              fontSize: "5.6pt",
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: C.muted,
              fontWeight: 400,
            }}
          >
            Ulazne fakture · novembar
          </span>
          <Tag color={C.green}>Plaćeno 78%</Tag>
        </div>
        <b
          style={{
            display: "block",
            margin: "1mm 0 1.4mm",
            fontSize: "13pt",
            fontStyle: "italic",
            fontWeight: 900,
            lineHeight: 1,
          }}
        >
          2.184.000{" "}
          <span
            style={{ fontSize: "7pt", fontStyle: "normal", color: C.muted }}
          >
            RSD
          </span>
        </b>
        <Bar value={0.78} color={C.green} />
      </div>
      <div className={s.sList}>
        {bills.map(([who, amount, when, color]) => (
          <div key={who} className={s.sRow}>
            <span style={{ flex: 1 }}>{who}</span>
            {amount && (
              <span
                className={s.mono}
                style={{ fontSize: "6pt", color: C.muted }}
              >
                {amount}
              </span>
            )}
            <Tag color={color}>{when}</Tag>
          </div>
        ))}
      </div>
    </>
  );
}

function PromoScreen() {
  return (
    <>
      <div className={`${s.sBox} ${s.sRow}`} style={{ gap: "2mm" }}>
        <ProductArt p={COFFEE} mm={7} />
        <span style={{ flex: 1, lineHeight: 1.25 }}>
          <b style={{ display: "block", fontWeight: 800, fontSize: "8pt" }}>
            {COFFEE.name} {COFFEE.size}
          </b>
          <s style={{ color: "#8A8A8A", fontWeight: 500 }}>{fmt(COFFEE.was)}</s>{" "}
          <b style={{ color: C.red }}>{fmt(COFFEE.now)} RSD</b>
        </span>
        <span
          style={{
            background: C.red,
            color: "#fff",
            borderRadius: "1mm",
            padding: "0.8mm 1.2mm",
            fontSize: "8pt",
            fontStyle: "italic",
            fontWeight: 900,
          }}
        >
          −{off(COFFEE)}%
        </span>
      </div>
      <div className={s.sRow} style={{ marginTop: "1.8mm", gap: "1.4mm" }}>
        <span className={s.btn} style={{ background: C.green }}>
          <Check size={7} strokeWidth={3.4} /> U aplikaciji
        </span>
        <Tag color={C.muted}>Sve prodavnice</Tag>
      </div>
      {/* the push customers get */}
      <div
        className={s.sRow}
        style={{
          marginTop: "1.8mm",
          border: "0.3mm solid #E4E2DC",
          borderRadius: "1.6mm",
          padding: "1.4mm 1.8mm",
          boxShadow: "0 1mm 2.4mm -1mm rgba(0,0,0,0.2)",
        }}
      >
        <span
          className={s.art}
          style={{
            width: "4.6mm",
            height: "4.6mm",
            background: C.red,
            color: "#fff",
            fontStyle: "italic",
            fontWeight: 900,
            fontSize: "7pt",
          }}
        >
          N
        </span>
        <span style={{ flex: 1, lineHeight: 1.2 }}>
          <b style={{ display: "block" }}>Neto</b>
          <span style={{ color: C.muted, fontWeight: 500 }}>
            {COFFEE.name} −{off(COFFEE)}% ove nedelje
          </span>
        </span>
        <span
          className={s.mono}
          style={{ fontSize: "6pt", color: C.muted, textAlign: "right" }}
        >
          <Users size={8} style={{ display: "block", marginLeft: "auto" }} />
          1.240
        </span>
      </div>
    </>
  );
}

const MODULES: {
  icon: React.ElementType;
  title: string;
  Screen: () => ReactNode;
  ticks: string[];
}[] = [
  {
    icon: Store,
    title: "Prodavnice i zadaci",
    Screen: StoresScreen,
    ticks: [
      "Checklista otvaranja i zatvaranja",
      "Zadaci po radniku, sa rokom",
      "Smene: ko radi, gde i kada",
    ],
  },
  {
    icon: Boxes,
    title: "Magacin i narudžbine",
    Screen: StockScreen,
    ticks: [
      "Zalihe svake prodavnice, uživo",
      "Upozorenje kad artikal padne ispod minimuma",
      "Narudžbina dobavljaču jednim klikom",
    ],
  },
  {
    icon: ReceiptText,
    title: "Fakture, ugovori, finansije",
    Screen: BillsScreen,
    ticks: [
      "Sve ulazne fakture na jednom mestu",
      "Podsetnik pre nego što faktura dospe",
      "Ugovori i njihovi rokovi pod kontrolom",
    ],
  },
  {
    icon: BadgePercent,
    title: "Akcije i kupci",
    Screen: PromoScreen,
    ticks: [
      "Jedna akcija za sve prodavnice odjednom",
      "Odmah u Neto aplikaciji, sa obaveštenjem",
      "Kupci iz aplikacije na jednom mestu",
    ],
  },
];

/* --- the phone ------------------------------------------------------------- */

const MSGS: { at: string; text: string; ask?: boolean }[] = [
  {
    at: "07:00",
    text: "☀️ Dobro jutro! Danas: 2 isporuke, 1 faktura dospeva, počinje akcija na kafu.",
  },
  { at: "07:02", text: "✅ Fruškogorska otvorena. Checklista 12/12." },
  {
    at: "09:14",
    text: `📦 ${MILK.name} ispod minimuma (12/30). Narudžbina za Mlekaru je spremna.`,
    ask: true,
  },
  { at: "10:00", text: "🧾 Mlekara: 184.500 RSD dospeva sutra." },
];

function AlertsPhone() {
  return (
    <div className={s.phone}>
      <div className={s.tg}>
        <div className={s.tgBar}>
          <span className={s.tgAvatar}>N</span>
          <span>
            <b>Neto OS</b>
            <small>bot</small>
          </span>
        </div>
        <div className={s.tgFeed}>
          {MSGS.map((m) => (
            <div key={m.at}>
              <div className={s.bub}>
                {m.text}
                <time>{m.at}</time>
              </div>
              {m.ask && (
                <div className={s.tgBtns}>
                  <span>✅ Pošalji</span>
                  <span>⏰ Kasnije</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* --- from the ad into the system ------------------------------------------ */

const IG_GRAD =
  "linear-gradient(45deg,#FEDA75 0%,#FA7E1E 30%,#D62976 60%,#962FBF 85%,#4F5BD5 100%)";

function CustomerPath() {
  return (
    <div className={s.path}>
      <p className={s.h3}>
        Od oglasa
        <br />
        <span>do vašeg sistema.</span>
      </p>
      <div className={s.pathList}>
        <div className={s.pathStep}>
          <span
            className={s.pathDot}
            style={{ background: IG_GRAD, color: "#fff", border: 0 }}
          >
            <Instagram size={11} />
          </span>
          <span>
            <b className={s.pathT}>Reklama na Instagramu</b>
            <span className={s.pathS}>Video iz vašeg lokala: „Kafa −15%”.</span>
          </span>
        </div>
        <div className={s.pathStep}>
          <span className={s.pathDot}>
            <Globe size={11} />
          </span>
          <span>
            <b className={s.pathT}>Klik na dugme, otvara se sajt</b>
            <span className={s.pathS}>Mlevena kafa × 2 · 678 RSD</span>
          </span>
        </div>
        <div className={s.pathStep}>
          <span className={s.pathDot}>
            <ShoppingCart size={11} />
          </span>
          <span>
            <b className={s.pathT}>Poručuje</b>
            <span className={s.pathS}>Jedan dodir na „Poruči”.</span>
          </span>
        </div>
        <div className={s.pathStep}>
          <span
            className={s.pathDot}
            style={{ background: C.red, color: "#fff", border: 0 }}
          >
            <LayoutDashboard size={11} />
          </span>
          <span className={s.pathLast}>
            <b className={s.pathT}>Stiže u Neto OS</b>
            <span className={s.order}>
              #1042
              <Tag color={C.red}>Novo</Tag>
              <span
                className={s.tag}
                style={{ background: IG_GRAD, color: "#fff" }}
              >
                Instagram oglas
              </span>
            </span>
            <span
              className={s.order}
              style={{ fontWeight: 600, color: "#555" }}
            >
              <Boxes size={9} /> Magacin: kafa 18 → 16
            </span>
            <span
              className={s.order}
              style={{ fontWeight: 600, color: "#555" }}
            >
              <Send size={8} /> Javljeno na telefon
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}

export function ModulesSheet() {
  return (
    <Sheet>
      <Run n={2}>Neto OS · moduli</Run>
      <h2 className={s.h2}>
        Četiri modula. <span className={s.hl}>Jedan ekran.</span>
      </h2>
      <p className={s.lead}>
        Sve prodavnice odjednom. Vi vidite celu firmu, radnik svoje zadatke.
      </p>

      <div className={s.modules}>
        {MODULES.map(({ icon: Icon, title, Screen, ticks }, i) => (
          <div key={title} className={s.mod}>
            <div className={s.modHead}>
              <span className={s.modIcon}>
                <Icon size={13} />
              </span>
              <span className={s.modTitle}>{title}</span>
              <span className={s.modNum}>0{i + 1}</span>
            </div>
            <div className={s.screen}>
              <Screen />
            </div>
            <ul className={s.ticks}>
              {ticks.map((t) => (
                <li key={t}>
                  <Check size={11} strokeWidth={3} />
                  {t}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className={s.duo}>
        <div className={s.dark}>
          <div>
            <p className={s.h3}>
              Sve bitno.
              <br />
              <span>Na vaš telefon.</span>
            </p>
            <p className={s.small}>
              Sistem sam javi šta je važno: jutarnji pregled, zalihe, fakture
              koje dospevaju. Na pitanje odgovorite jednim dodirom, a narudžbina
              ode dobavljaču.
            </p>
          </div>
          <AlertsPhone />
        </div>
        <CustomerPath />
      </div>

      <Foot n={2} />
    </Sheet>
  );
}
