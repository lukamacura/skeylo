"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Printer } from "lucide-react";
import Gate from "../Gate";
import { CoverSheet } from "./cover";
import { ModulesSheet } from "./modules";
import { KnowledgeSheet } from "./knowledge";
import { OfferSheet } from "./offer";
import s from "./brosura.module.css";

/* The decks' "unlocked" key: whoever opened the offer in this tab walks
   straight in, and the same password opens it. */
const STORAGE_KEY = "neto-deck-open";

/* A4 at 96 dpi, plus a little air on both sides. */
const SHEET_PX = 794;

/* The page itself prints on A4 with no margins: each sheet carries its
   own. The site's body colour stays off the paper. */
const PRINT_CSS = `
@page { size: A4; margin: 0; }
@media print {
  html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; }
}
`;

export default function Brosura({ fontClass = "" }: { fontClass?: string }) {
  const [open, setOpen] = useState<boolean | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let stored = false;
    try {
      stored = sessionStorage.getItem(STORAGE_KEY) === "1";
    } catch {
      stored = false;
    }
    setOpen(stored);
  }, []);

  const unlock = useCallback(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, "1");
    } catch {
      /* private mode: it still opens for this view */
    }
    setOpen(true);
  }, []);

  /* On a narrow screen the sheets shrink to fit; on paper they don't. */
  useEffect(() => {
    if (!open) return;
    const fit = () => {
      const z = Math.min(1, (window.innerWidth - 24) / SHEET_PX);
      root.current?.style.setProperty("--z", z.toFixed(3));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [open]);

  if (open === null)
    return <div className={`fixed inset-0 bg-black ${fontClass}`} />;

  if (!open)
    return (
      <div lang="sr-Latn" className={`min-h-screen bg-black ${fontClass}`}>
        <Gate onUnlock={unlock} />
      </div>
    );

  return (
    <div ref={root} lang="sr-Latn" className={`${s.root} ${fontClass}`}>
      <style>{PRINT_CSS}</style>
      <div className={s.toolbar}>
        <span>Neto OS · brošura · 4 × A4</span>
        <button
          type="button"
          className={s.printBtn}
          onClick={() => window.print()}
        >
          <Printer size={16} />
          Štampaj / PDF
        </button>
      </div>
      <CoverSheet />
      <ModulesSheet />
      <KnowledgeSheet />
      <OfferSheet />
    </div>
  );
}
