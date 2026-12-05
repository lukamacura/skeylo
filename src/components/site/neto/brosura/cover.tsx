"use client";

import {
  ArrowRight,
  BadgePercent,
  Boxes,
  Check,
  LayoutDashboard,
  MapPin,
  ReceiptText,
  Search,
  Store,
  BookOpen,
  X,
} from "lucide-react";
import { NetoLogo } from "../visuals";
import { Bar, C, Foot, Sheet, Win } from "./parts";
import s from "./brosura.module.css";

/* ------------------------------------------------------------------------
   Sheet 1: what Neto OS is, in one look. The promise on Neto red, the
   dashboard as it could look on a Monday morning (invented numbers, the
   same ones the deck's windows use, so the window says "primer"), what
   changes, and the same system already running for Infinity Laser Studio.
   ------------------------------------------------------------------------ */

const RAIL = [
  { icon: LayoutDashboard, label: "Početna", on: true },
  { icon: Store, label: "Prodavnice" },
  { icon: Boxes, label: "Magacin" },
  { icon: ReceiptText, label: "Fakture" },
  { icon: BadgePercent, label: "Akcije" },
  { icon: BookOpen, label: "Baza znanja" },
];

function Dashboard() {
  return (
    <Win className={s.heroWin}>
      <div className={s.dash}>
        <nav className={s.rail}>
          {RAIL.map(({ icon: Icon, label, on }) => (
            <span key={label} className={`${s.railItem} ${on ? s.railOn : ""}`}>
              <Icon size={11} />
              {label}
            </span>
          ))}
        </nav>
        <div className={s.dashMain}>
          <div className={s.hello}>
            <b>Dobro jutro, Bojane.</b>
            <span
              className={s.tag}
              style={{ color: C.muted, background: "#6B6B6B1A" }}
            >
              Sve prodavnice
            </span>
          </div>
          <div className={s.search}>
            <Search size={10} color={C.red} />
            Gde su projektni planovi?
            <em>· pitajte bazu znanja</em>
          </div>
          <div className={s.kpis}>
            <div className={s.kpi}>
              <span className={s.kpiHead}>
                <Store size={8} /> Fruškogorska
              </span>
              <b className={s.kpiVal}>
                12/12 <small>checklista</small>
              </b>
              <span className={s.kpiSub}>Otvoreno u 07:02</span>
              <Bar value={1} color={C.green} />
            </div>
            <div className={s.kpi}>
              <span className={s.kpiHead}>
                <Boxes size={8} /> Magacin
              </span>
              <b className={s.kpiVal} style={{ color: C.red }}>
                2 <small>ispod minimuma</small>
              </b>
              <span className={s.kpiSub}>Mleko 2,8%: 12 od 30</span>
              <Bar value={0.4} color={C.red} />
            </div>
            <div className={s.kpi}>
              <span className={s.kpiHead}>
                <ReceiptText size={8} /> Novembar
              </span>
              <b className={s.kpiVal}>
                2.184.000 <small>RSD</small>
              </b>
              <span className={s.kpiSub}>Fakture, plaćeno 78%</span>
              <Bar value={0.78} color={C.green} />
            </div>
            <div className={s.kpi}>
              <span className={s.kpiHead}>
                <BadgePercent size={8} /> Akcija
              </span>
              <b className={s.kpiVal}>
                −15% <small>kafa</small>
              </b>
              <span className={s.kpiSub}>Poslato 1.240 kupaca</span>
              <Bar value={0.62} color={C.amber} />
            </div>
          </div>
        </div>
      </div>
    </Win>
  );
}

const WAS = [
  "Papiri i sveske na kasi",
  "Poruke i pozivi za svaku sitnicu",
  "Fakture po mejlovima i fasciklama",
  "Dokumenti koje niko ne može da nađe",
];

const NOW = [
  "Checklista i zadaci za svaku smenu",
  "Sistem sam javi šta je bitno, na telefon",
  "Fakture, ugovori i rokovi na jednom mestu",
  "Svaki dokument, za sekund",
];

export function CoverSheet() {
  return (
    <Sheet>
      <div className={s.top}>
        <div className={s.brands}>
          <NetoLogo animate={false} />
          <span className={s.times}>×</span>
          {/* eslint-disable-next-line @next/next/no-img-element -- print */}
          <img src="/brand/logo-dark.webp" alt="Skeylo" />
        </div>
        <p className={s.meta}>
          <b>Ponuda · Neto OS</b>
          <br />
          Za Bojana i Jovanu
          <br />
          Novembar 2026
        </p>
      </div>

      <div className={s.hero}>
        <p className={s.heroEyebrow}>Neto OS · operativni sistem firme (ERP)</p>
        <h1 className={s.h1}>
          Ceo Neto.
          <br />
          <span>Jedan sistem.</span>
        </h1>
        <p className={s.heroLead}>
          Prodavnice, magacin, fakture, akcije i svi dokumenti firme na jednom
          mestu. Na računaru u kancelariji i na vašem telefonu.
        </p>
        <Dashboard />
      </div>

      <div className={s.contrast}>
        <div className={s.was}>
          <p className={s.label}>Danas</p>
          <p className={s.cTitle}>Razbacano.</p>
          <ul className={s.cList}>
            {WAS.map((t) => (
              <li key={t}>
                <span
                  className={s.cIcon}
                  style={{ background: "#E4E1D8", color: "#8A867C" }}
                >
                  <X size={9} strokeWidth={3} />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </div>
        <span className={s.cArrow}>
          <ArrowRight size={13} strokeWidth={2.6} />
        </span>
        <div className={s.now}>
          <p className={`${s.label} ${s.labelRed}`}>Sa Neto OS</p>
          <p className={s.cTitle}>Na jednom mestu.</p>
          <ul className={s.cList}>
            {NOW.map((t) => (
              <li key={t}>
                <span
                  className={s.cIcon}
                  style={{ background: C.red, color: "#fff" }}
                >
                  <Check size={9} strokeWidth={3.4} />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className={s.proof}>
        <div>
          <p className={`${s.label} ${s.labelRed}`}>Dokaz</p>
          <p className={s.proofH}>
            Isti sistem. <span className={s.hl}>Već radi.</span>
          </p>
          <p className={s.proofWho}>Infinity Laser Studio</p>
          <p className={s.proofBig}>±3.900.000</p>
          <p className={s.proofWhere}>
            <MapPin size={9} color={C.red} />
            RSD u mesecu · Novi Sad + Sombor
          </p>
        </div>
        <div>
          <div className={s.laptop}>
            <div className={s.laptopScreen}>
              {/* eslint-disable-next-line @next/next/no-img-element -- print */}
              <img
                src="/clients/neto/infinity-os.webp"
                alt="Infinity Laser Studio, kontrolni centar"
              />
            </div>
            <div className={s.laptopBase} />
          </div>
          <p className={s.caption}>Pravi ekran · imena zamućena</p>
        </div>
      </div>

      <Foot n={1} />
    </Sheet>
  );
}
