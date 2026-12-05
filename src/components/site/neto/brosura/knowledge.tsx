"use client";

import {
  ArrowRight,
  Check,
  ClipboardList,
  DatabaseBackup,
  FileSignature,
  FileText,
  Lock,
  Map,
  ReceiptText,
  ScanLine,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  UserCheck,
  X,
} from "lucide-react";
import { Fascikla, FileDoc } from "../redizajn/files";
import { C, Foot, Run, Sheet, Win } from "./parts";
import s from "./brosura.module.css";

/* ------------------------------------------------------------------------
   Sheet 3: the knowledge base, and how it finds things (RAG) in four
   steps a store owner can follow: collect, read, find by meaning, answer
   with the source. Then the deck's first search, frozen with its answer,
   RAG in one plain sentence, and what goes in and how it stays safe (the
   same four guards the deck showed).
   ------------------------------------------------------------------------ */

/* Step 1: everything the office has, on screen and on paper. */
function CollectArt() {
  return (
    <div
      style={{
        position: "relative",
        width: "36mm",
        height: "23mm",
        fontSize: "4mm",
      }}
    >
      <FileDoc
        kind="xlsx"
        size={2.2}
        style={{
          position: "absolute",
          left: "0mm",
          top: "2mm",
          transform: "rotate(-9deg)",
        }}
      />
      <FileDoc
        kind="pdf"
        art="plan"
        size={2.4}
        style={{
          position: "absolute",
          left: "7.5mm",
          top: "0mm",
          transform: "rotate(-2deg)",
        }}
      />
      <FileDoc
        kind="docx"
        size={2.2}
        style={{
          position: "absolute",
          left: "15mm",
          top: "1.5mm",
          transform: "rotate(7deg)",
        }}
      />
      <span
        style={{
          position: "absolute",
          right: "0",
          bottom: "0",
          fontSize: "3.6mm",
        }}
      >
        <Fascikla label="Ugovori" tone="kraft" size={3.4} />
      </span>
    </div>
  );
}

/* Step 2: one document cut into short pieces, each with its meaning
   noted (the coloured marks). */
function ReadArt() {
  const pieces = [
    { fill: "#FDE3E1", dot: C.red },
    { fill: "#FDF0D5", dot: C.amber },
    { fill: "#DCEFE2", dot: C.green },
  ];
  return (
    <svg viewBox="0 0 150 96" width="38mm" height="24mm" aria-hidden>
      {/* the page */}
      <path
        d="M8 8h40l10 10v70H8z"
        fill="#fff"
        stroke="#CFCBC0"
        strokeWidth="1.4"
      />
      <path d="M48 8v10h10" fill="none" stroke="#CFCBC0" strokeWidth="1.4" />
      {pieces.map((p, i) => (
        <g key={i}>
          <rect
            x="13"
            y={24 + i * 21}
            width="40"
            height="17"
            rx="2"
            fill={p.fill}
          />
          <rect
            x="16"
            y={28 + i * 21}
            width="30"
            height="2.6"
            rx="1.3"
            fill="#B9B4A8"
          />
          <rect
            x="16"
            y={33 + i * 21}
            width="24"
            height="2.6"
            rx="1.3"
            fill="#B9B4A8"
          />
        </g>
      ))}
      {/* the pieces, out on their own, each with its meaning */}
      {pieces.map((p, i) => (
        <g key={`o${i}`}>
          <path
            d={`M58 ${32 + i * 21} C70 ${32 + i * 21} 72 ${20 + i * 28} 84 ${20 + i * 28}`}
            fill="none"
            stroke="#CFCBC0"
            strokeWidth="1.2"
            strokeDasharray="2.5 2.5"
          />
          <rect
            x="86"
            y={11 + i * 28}
            width="58"
            height="18"
            rx="3"
            fill={p.fill}
          />
          <rect
            x="91"
            y={16 + i * 28}
            width="24"
            height="2.6"
            rx="1.3"
            fill="#9A968C"
          />
          <rect
            x="91"
            y={21.5 + i * 28}
            width="18"
            height="2.6"
            rx="1.3"
            fill="#B9B4A8"
          />
          {[0, 1, 2, 3].map((k) => (
            <circle
              key={k}
              cx={122 + k * 5.4}
              cy={20 + i * 28}
              r={1.9}
              fill={p.dot}
              opacity={1 - ((k + i) % 3) * 0.28}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}

/* Step 3: a question, and the two pieces that mean the same thing lit up
   among all the others. */
function FindArt() {
  return (
    <div style={{ width: "36mm" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "1.2mm",
          border: "0.3mm solid #E4E2DC",
          borderRadius: "6mm",
          background: "#F7F6F2",
          padding: "0.9mm 2mm",
          fontSize: "6.4pt",
          fontWeight: 700,
          whiteSpace: "nowrap",
        }}
      >
        <Search size={8} color={C.red} />
        Gde su planovi?
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(6, 1fr)",
          gap: "0.9mm",
          marginTop: "2mm",
        }}
      >
        {Array.from({ length: 18 }, (_, i) => {
          const hit = i === 4 || i === 13;
          return (
            <span
              key={i}
              style={{
                height: "3.4mm",
                borderRadius: "0.7mm",
                background: hit ? C.red : "#ECE9E1",
                boxShadow: hit ? "0 0 0 0.5mm rgba(226,35,26,0.25)" : "none",
              }}
            />
          );
        })}
      </div>
      <div
        className={s.mono}
        style={{
          marginTop: "1.6mm",
          fontSize: "5.2pt",
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: "#8A8A8A",
          textAlign: "center",
        }}
      >
        „plan lokala” · „rafovi”
      </div>
    </div>
  );
}

/* Step 4: the answer, with where it came from. */
function AnswerArt() {
  return (
    <div style={{ width: "36mm", color: "#111" }}>
      <div style={{ display: "flex", gap: "1.4mm", alignItems: "flex-start" }}>
        <span className={s.spark} style={{ width: "4.4mm", height: "4.4mm" }}>
          <Sparkles size={7} />
        </span>
        <span
          style={{
            display: "grid",
            gap: "0.9mm",
            flex: 1,
            paddingTop: "0.6mm",
          }}
        >
          <i
            style={{
              display: "block",
              height: "1.3mm",
              borderRadius: "1mm",
              background: "#3a3a3a",
            }}
          />
          <i
            style={{
              display: "block",
              height: "1.3mm",
              borderRadius: "1mm",
              background: "#3a3a3a",
              width: "86%",
            }}
          />
          <i
            style={{
              display: "block",
              height: "1.3mm",
              borderRadius: "1mm",
              background: "#3a3a3a",
              width: "60%",
            }}
          />
        </span>
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "1.2mm",
          marginTop: "2.4mm",
          marginLeft: "5.8mm",
          borderRadius: "1.2mm",
          background: "#F2F0EA",
          padding: "0.9mm 1.4mm 0.9mm 0.6mm",
          fontSize: "2.7mm",
        }}
      >
        <FileDoc kind="pdf" art="plan" size={1.35} />
        <span style={{ lineHeight: 1.15 }}>
          <b style={{ display: "block", fontSize: "5.8pt" }}>
            Plan lokala v2.pdf
          </b>
          <span
            className={s.mono}
            style={{
              fontSize: "4.8pt",
              color: "#8A8A8A",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
            }}
          >
            str. 2
          </span>
        </span>
      </div>
    </div>
  );
}

const STEPS = [
  {
    title: "Sakupimo sve",
    text: "PDF, Excel, Word, mejlovi i papirne fascikle. Papir skeniramo, ništa se ne prepisuje ručno.",
    Art: CollectArt,
  },
  {
    title: "Sistem pročita",
    text: "Svaki dokument podeli na kratke delove i za svaki zapamti šta znači, ne samo koje reči ima.",
    Art: ReadArt,
  },
  {
    title: "Pronađe po smislu",
    text: "Na vaše pitanje nađe delove koji odgovaraju po smislu, i kad su napisani drugim rečima.",
    Art: FindArt,
  },
  {
    title: "Odgovori, sa izvorom",
    text: "Odgovor piše samo iz pronađenih delova i pokaže dokument i stranu. Kad nečega nema, kaže da nema.",
    Art: AnswerArt,
  },
];

const VS: [string, boolean | string, boolean | string][] = [
  ["Zna šta piše u Neto dokumentima", false, true],
  ["Pokaže dokument i stranu", false, true],
  ["Kad ne zna", "nagađa", "kaže da nema"],
  ["Pretražuje i skenirani papir", false, true],
];

function Mark({ v }: { v: boolean | string }) {
  if (typeof v === "string") return <>{v}</>;
  return v ? (
    <span className={s.yes}>
      <Check size={9} strokeWidth={3.4} />
    </span>
  ) : (
    <span className={s.no}>
      <X size={9} strokeWidth={3} />
    </span>
  );
}

/* Questions a store owner would really ask, answered from documents. */
const ASKS = [
  "Kada ističe zakup lokala u Fruškogorskoj?",
  "Ko servisira frižidere i koji mu je broj?",
  "Gde je garancija za novi zamrzivač?",
  "Koliko smo platili Mlekari u oktobru?",
  "Kako ide reklamacija kupca, korak po korak?",
  "Koje cene važe od ponedeljka?",
];

const DOCS: [React.ElementType, string][] = [
  [FileText, "Dokumentacija"],
  [Map, "Planovi lokala"],
  [FileSignature, "Ugovori"],
  [ReceiptText, "Fakture"],
  [ClipboardList, "Procedure"],
  [Tag, "Cenovnici"],
  [ScanLine, "Skenirani papiri"],
];

const GUARDS: [React.ElementType, string][] = [
  [Lock, "Šifrovani podaci"],
  [UserCheck, "Pristup po ulogama"],
  [DatabaseBackup, "Rezervne kopije"],
  [ShieldCheck, "Samo za Neto tim"],
];

export function KnowledgeSheet() {
  return (
    <Sheet>
      <Run n={3}>Neto OS · baza znanja</Run>
      <h2 className={s.h2}>
        Baza znanja. <span className={s.hl}>Pitate, sistem pronađe.</span>
      </h2>
      <p className={s.lead}>
        Pomoći ćemo Vam da sve digitalne, pa i fizičke podatke firme{" "}
        <b style={{ color: "#111" }}>bezbedno skladištimo u jednu bazu</b>, gde
        ćete u sekundi moći da ih pretražite.
      </p>

      <p className={`${s.label} ${s.labelRed}`} style={{ marginTop: "6mm" }}>
        Kako radi · RAG u četiri koraka
      </p>
      <div className={s.rag}>
        {STEPS.map(({ title, text, Art }, i) => {
          const last = i === STEPS.length - 1;
          return (
            <div key={title} className={`${s.step} ${last ? s.stepRed : ""}`}>
              <p className={s.stepNum}>0{i + 1}</p>
              <div className={s.stepArt}>
                <Art />
              </div>
              <p className={s.stepTitle}>{title}</p>
              <p className={s.stepText}>{text}</p>
              {!last && (
                <span className={s.stepArrow}>
                  <ArrowRight size={9} strokeWidth={3} />
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className={s.ragDuo}>
        <Win title="Neto OS · baza znanja · primer">
          <div className={s.ask}>
            <div className={s.askQ}>
              <Search size={12} color={C.red} />
              Gde su projektni planovi?
            </div>
            <div className={s.askA}>
              <span className={s.spark}>
                <Sparkles size={10} />
              </span>
              <p>
                Poslednja verzija je od arhitekte, sa rasporedom rafova i
                rasvetom. Ponude majstora su skenirane iz fascikle.
              </p>
            </div>
            <div className={s.sources}>
              <span className={s.source}>
                <FileDoc kind="pdf" art="plan" size={1.6} />
                <span>
                  <b>Plan lokala v2.pdf</b>
                  <small>str. 2</small>
                </span>
              </span>
              <span className={s.source}>
                <Fascikla label="Ponude" tone="kraft" size={2.4} />
                <span>
                  <b>Ponude majstora</b>
                  <small>skenirano · str. 5</small>
                </span>
              </span>
            </div>
            <ul className={s.more}>
              {[
                "Koji ugovori ističu ovog meseca?",
                "Kako se radi popis na kraju meseca?",
              ].map((q) => (
                <li key={q}>
                  <Search size={10} style={{ opacity: 0.6 }} />
                  {q}
                </li>
              ))}
            </ul>
          </div>
        </Win>

        <div>
          <div className={s.explain}>
            <p className={`${s.label} ${s.labelRed}`}>RAG, prostim rečima</p>
            <p className={s.explainBody}>
              <b>RAG</b> (Retrieval-Augmented Generation) znači:{" "}
              <b>prvo pronađi, pa odgovori.</b> Kao dobar arhivar: ne odgovara
              napamet, nego izvuče pravu fasciklu, otvori pravu stranu i tek
              onda vam kaže odgovor.
            </p>
          </div>
          <table className={s.vs}>
            <thead>
              <tr>
                <th />
                <th>Običan AI chat</th>
                <th>Neto baza znanja</th>
              </tr>
            </thead>
            <tbody>
              {VS.map(([what, a, b]) => (
                <tr key={what}>
                  <td>{what}</td>
                  <td style={{ color: "#8A8A8A" }}>
                    <Mark v={a} />
                  </td>
                  <td style={{ color: C.red, fontWeight: 800 }}>
                    <Mark v={b} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <p className={s.label} style={{ marginTop: "5mm" }}>
        Šta možete da pitate
      </p>
      <div className={s.asks}>
        {ASKS.map((q) => (
          <span key={q}>
            <Search size={10} />
            {q}
          </span>
        ))}
      </div>

      <div className={s.bottomRow}>
        <div>
          <p className={s.label}>Šta ide u bazu</p>
          <div className={s.chips}>
            {DOCS.map(([Icon, label]) => (
              <span key={label} className={s.chip}>
                <Icon size={10} />
                {label}
              </span>
            ))}
          </div>
        </div>
        <div>
          <p className={s.label}>Bezbedno</p>
          <div className={s.chips}>
            {GUARDS.map(([Icon, label]) => (
              <span key={label} className={`${s.chip} ${s.chipDark}`}>
                <Icon size={10} />
                {label}
              </span>
            ))}
          </div>
        </div>
      </div>

      <Foot n={3} />
    </Sheet>
  );
}
