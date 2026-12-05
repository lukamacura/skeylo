"use client";

import {
  Bell,
  Clapperboard,
  Compass,
  Megaphone,
  PenLine,
  Scissors,
  CreditCard,
  Globe,
  Heart,
  LayoutDashboard,
  MessageCircle,
  Play,
  QrCode,
  Smartphone,
  Store,
  Tag as TagIcon,
  Target,
  Timer,
  TrendingUp,
  Video,
  BadgePercent,
  Boxes,
  ReceiptText,
  BookOpen,
  Send,
} from "lucide-react";
import { fmt } from "../primitives";
import {
  AGENCY_FEE,
  FIRST_BUY_OFF,
  FULL_PACK_TEAM,
  MONTHS,
  QR_DOOR,
  SPOTS,
  WHATSAPP,
} from "../redizajn/data";
import { C, Foot, Run, Sheet } from "./parts";
import { QR_PATH, QR_SIZE, QR_URL } from "./qr";
import s from "./brosura.module.css";

/* ------------------------------------------------------------------------
   Sheet 4: the whole offer. The new parts as pictures (the app first, it
   is the main part), the first offer's parts as a short list, and the
   deck's till receipt with the total. Then the results and the meeting
   where the decision gets made, with a QR code to the interactive deck.
   Rows, total and terms follow the deck's price slide (price.tsx).
   ------------------------------------------------------------------------ */

const SAME = AGENCY_FEE / MONTHS === FULL_PACK_TEAM;
const ULAZ = SPOTS[0];

type Row = { icon: React.ElementType; label: string; tag?: string };

const FROM_FIRST: Row[] = [
  { icon: Globe, label: "Sajt + Interaktivni katalog" },
  { icon: Clapperboard, label: "Organski sadržaj: početak snimanja" },
  { icon: Target, label: "1–2 cele Meta kampanje" },
];

const ADDED: Row[] = [
  { icon: Smartphone, label: "Plan izgradnje aplikacije", tag: "Glavni deo" },
  { icon: Store, label: "Plan sređivanja lokala" },
  { icon: LayoutDashboard, label: "Neto OS (ERP) + baza znanja" },
  { icon: QrCode, label: "QR kod na svakom koraku" },
  { icon: Video, label: "Video cele promene", tag: "Bonus" },
];

const TEETH = 40;
const TORN =
  `M0 0H${TEETH * 2}V1` +
  Array.from({ length: TEETH }, () => "l-1 3-1-3").join("") +
  "z";

/* "https://wa.me/381631012474" → "+381 63 101 2474" */
const PHONE = (() => {
  const n = WHATSAPP.split("/").pop() ?? "";
  return `+${n.slice(0, 3)} ${n.slice(3, 5)} ${n.slice(5, 8)} ${n.slice(8)}`;
})();

/* A made-up barcode for the Neto card. */
const BARS = Array.from(
  { length: 34 },
  (_, i) => 1 + ((i * 7 + 3) % 5 === 0 ? 2 : (i * 5) % 3 === 0 ? 1 : 0),
);

function Barcode() {
  let x = 0;
  const rects = BARS.map((w, i) => {
    const r =
      i % 2 === 0 ? <rect key={i} x={x} y={0} width={w} height={20} /> : null;
    x += w;
    return r;
  });
  return (
    <span className={s.barcode}>
      <svg
        viewBox={`0 0 ${x} 20`}
        preserveAspectRatio="none"
        fill="#111"
        aria-hidden
      >
        {rects}
      </svg>
    </span>
  );
}

function AppTile() {
  return (
    <div className={`${s.tile} ${s.tileWide} ${s.tileApp}`}>
      <div className={s.appArt}>
        <div className={s.appPhone}>
          <div className={s.appScreen}>
            <span
              style={{
                alignSelf: "flex-start",
                transform: "rotate(-2deg)",
                background: C.red,
                color: "#fff",
                borderRadius: "0.6mm 1.8mm 0.6mm 0.6mm",
                padding: "0 1.2mm",
                fontSize: "6pt",
                fontStyle: "italic",
                fontWeight: 900,
              }}
            >
              Neto
            </span>
            <div className={s.netoCard}>
              <b>Neto kartica</b>
              <span style={{ fontSize: "4.6pt", opacity: 0.9 }}>
                −{FIRST_BUY_OFF}% na prvu kupovinu
              </span>
              <Barcode />
            </div>
            <div className={s.appRows}>
              <span>
                <TagIcon size={6} /> Akcije nedelje
              </span>
              <span>
                <Bell size={6} /> Obaveštenja
              </span>
            </div>
          </div>
        </div>
      </div>
      <div className={s.tileBody}>
        <span
          className={s.tag}
          style={{
            alignSelf: "flex-start",
            background: "#000",
            color: "#fff",
            marginBottom: "1.6mm",
          }}
        >
          Glavni deo
        </span>
        <p className={s.tileTitle}>Plan izgradnje Neto aplikacije</p>
        <p className={s.tileText}>
          Kupac skenira QR na vratima, skine aplikaciju i dobije −
          {FIRST_BUY_OFF}% na prvu kupovinu. Posle toga Neto kartica na kasi,
          akcije nedelje i obaveštenja, a svaki kupac postaje vaš kontakt.
        </p>
        <div className={s.flowSteps}>
          <span>
            <QrCode size={8} /> Skenira QR
          </span>
          <span>
            <Smartphone size={8} /> Skine aplikaciju
          </span>
          <span>
            <CreditCard size={8} /> Pokaže karticu
          </span>
          <span>
            <BadgePercent size={8} /> −{FIRST_BUY_OFF}% na računu
          </span>
        </div>
      </div>
    </div>
  );
}

function PhotoTile({
  art,
  badge,
  title,
  text,
}: {
  art: React.ReactNode;
  badge?: { label: string; bg: string };
  title: string;
  text: string;
}) {
  return (
    <div className={s.tile}>
      <div className={s.tileArt}>
        {badge && (
          <span className={s.badge} style={{ background: badge.bg }}>
            {badge.label}
          </span>
        )}
        {art}
      </div>
      <div className={s.tileBody}>
        <p className={s.tileTitle}>{title}</p>
        <p className={s.tileText}>{text}</p>
      </div>
    </div>
  );
}

/* eslint-disable @next/next/no-img-element -- print: plain img tags load
   before the print dialog opens; next/image may still be waiting */
const LOKAL = (
  <div className={s.split}>
    <div>
      <img
        src={ULAZ.pre}
        alt="Ulaz danas"
        style={{ objectPosition: "50% 35%" }}
      />
      <em>Pre</em>
    </div>
    <div>
      <img
        src={ULAZ.posle}
        alt="Ulaz posle redizajna"
        style={{ objectPosition: "50% 35%" }}
      />
      <em>Posle</em>
    </div>
  </div>
);

const OS_ART = (
  <div className={s.osArt}>
    {(
      [
        [Store, "Prodavnice"],
        [Boxes, "Magacin"],
        [ReceiptText, "Fakture"],
        [BadgePercent, "Akcije"],
        [BookOpen, "Baza znanja"],
        [Send, "Telefon"],
      ] as const
    ).map(([Icon, label]) => (
      <span key={label}>
        <Icon size={10} />
        {label}
      </span>
    ))}
  </div>
);

const QR_ART = (
  <img
    src={QR_DOOR.posle}
    alt="Vrata sa Neto QR nalepnicom"
    style={{ objectPosition: "50% 62%" }}
  />
);

const VIDEO_ART = (
  <>
    <img
      src="/clients/neto/video_2.webp"
      alt="Kadar iz snimanja"
      style={{ objectPosition: "50% 40%" }}
    />
    <span className={s.play}>
      <Play size={13} fill="currentColor" />
    </span>
  </>
);
/* eslint-enable @next/next/no-img-element */

function Line({ row, fresh }: { row: Row; fresh: boolean }) {
  const Icon = row.icon;
  return (
    <li className={`${s.rLine} ${fresh ? s.rFresh : ""}`}>
      <span className={s.rIcon}>
        <Icon size={8} strokeWidth={2.4} />
      </span>
      <span>{row.label}</span>
      {row.tag ? (
        <span
          className={s.rTag}
          style={{ background: row.tag === "Bonus" ? C.green : "#000" }}
        >
          {row.tag}
        </span>
      ) : (
        fresh && <b className={s.rPlus}>+</b>
      )}
    </li>
  );
}

function Receipt() {
  return (
    <div className={s.till}>
      <div className={s.slot} />
      <div className={s.receipt}>
        <div className={s.rHead}>
          <span className={s.mini} style={{ fontSize: "9pt" }}>
            Neto
          </span>
          <span>Ponuda · {MONTHS} meseca</span>
        </div>
        <div className={s.rRule} />
        <p className={s.rSection}>Iz prve ponude</p>
        <ul>
          {FROM_FIRST.map((r) => (
            <Line key={r.label} row={r} fresh={false} />
          ))}
        </ul>
        <p className={`${s.rSection} ${s.rSectionNew}`}>
          {SAME ? "Novo, bez doplate" : "Novo"}
        </p>
        <ul>
          {ADDED.map((r) => (
            <Line key={r.label} row={r} fresh />
          ))}
        </ul>
        <p className={s.total}>
          <span>Ukupno</span>
          <strong>
            {fmt(AGENCY_FEE)} <small>€</small>
          </strong>
        </p>
      </div>
      <svg
        aria-hidden
        className={s.torn}
        preserveAspectRatio="none"
        viewBox={`0 0 ${TEETH * 2} 4`}
      >
        <path d={TORN} fill="#fff" />
      </svg>
      <p className={s.terms}>
        U ceni su sve naše usluge. Građevinske radove na marketu i budžet za
        oglase plaća Neto.
      </p>
    </div>
  );
}

/* The deck's "Od strategije do sajta." reel, as a list. */
const HOW: [React.ElementType, string][] = [
  [Compass, "Strategija"],
  [PenLine, "Skripte"],
  [Video, "Snimanje"],
  [Scissors, "Montaža"],
  [Megaphone, "Meta i Google oglasi"],
  [Globe, "Kompletan sajt"],
];

const STATS: [React.ElementType, string, string][] = [
  [TrendingUp, "4.2x", "prosečan povrat na uloženo"],
  [Target, "133.000 €", "generisano Skeylo kreativama"],
  [Timer, "1 mesec", "prosečan period potreban za profit"],
  [Heart, "97%", "klijenata ostane duže od godinu dana"],
];

export function OfferSheet() {
  return (
    <Sheet>
      <Run n={4}>Cela ponuda</Run>
      <div>
        <span className={s.pill}>
          <MessageCircle size={11} />
          Pominjali ste test od {MONTHS} meseca.
        </span>
      </div>
      <h2 className={s.h2}>
        {SAME ? (
          <>
            Ista cena. <span className={s.hl}>Plan na duže staze.</span>
          </>
        ) : (
          <>
            Novi Neto. <span className={s.hl}>Za {MONTHS * 30} dana.</span>
          </>
        )}
      </h2>

      <div className={s.offer}>
        <div>
          <p className={`${s.label} ${s.labelRed} ${s.groupLabel}`}>
            {SAME ? "Novo, bez doplate" : "Novo"}
          </p>
          <div className={s.tiles}>
            <AppTile />
            <PhotoTile
              art={LOKAL}
              title="Plan sređivanja lokala"
              text="Sedam mesta, od ulaza do kase: šta se menja i kojim redom."
            />
            <PhotoTile
              art={OS_ART}
              title="Neto OS (ERP) + baza znanja"
              text="Sve sa strana 1–3: moduli, obaveštenja i baza znanja."
            />
            <PhotoTile
              art={QR_ART}
              title="QR kod na svakom koraku"
              text="Izlog, vrata, akcije, rafovi, frižideri i kasa."
            />
            <PhotoTile
              art={VIDEO_ART}
              badge={{ label: "Bonus", bg: C.green }}
              title="Video cele promene"
              text="Od prvog dana radova do otvaranja, za vaše mreže."
            />
          </div>
        </div>
        <div className={s.offerSide}>
          <Receipt />
          <div className={s.how}>
            <p className={s.label}>Kako radimo</p>
            <div className={s.howList}>
              {HOW.map(([Icon, label]) => (
                <span key={label}>
                  <Icon size={10} />
                  {label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className={s.stats}>
        {STATS.map(([Icon, value, label]) => (
          <div key={label} className={s.stat}>
            <Icon size={12} color={C.red} style={{ marginBottom: "1.4mm" }} />
            <strong>{value}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>

      <div className={s.cta}>
        <div>
          <p className={s.ctaH}>
            Jedan sastanak. <span>Jedna odluka.</span>
          </p>
          <p className={s.ctaText}>
            Sednemo zajedno, Bojan, Jovana i mi, prođemo kroz plan i dogovorimo
            sve.
          </p>
          <div className={s.contact}>
            {/* eslint-disable-next-line @next/next/no-img-element -- print */}
            <img src="/brand/logo.webp" alt="Skeylo" />
            <span>
              <MessageCircle size={10} />
              WhatsApp {PHONE}
            </span>
            <span>
              <Globe size={10} />
              skeylo.com
            </span>
          </div>
        </div>
        <div className={s.qr}>
          <div className={s.qrBox}>
            <svg
              viewBox={`-0.5 -0.5 ${QR_SIZE + 1} ${QR_SIZE + 1}`}
              aria-label={QR_URL}
            >
              <path d={QR_PATH} fill="#000" />
            </svg>
          </div>
          <p className={s.qrCap}>
            <b>Interaktivna prezentacija</b>
            {QR_URL}
          </p>
        </div>
      </div>

      <Foot n={4} />
    </Sheet>
  );
}
