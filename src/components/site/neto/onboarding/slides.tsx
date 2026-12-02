"use client";

import type { DeckSlide } from "../Deck";
import { NOTES } from "./data";
import { Agenda, Cover, Deal, Goals } from "./intro";
import { Team } from "./team";
import { Group } from "./group";
import { December, February, January, ThreeMonths } from "./months";
import { STORE_PRELOAD, Stores } from "./stores";
import { Catalog, Content, Strategy } from "./marketing";
import { Pipeline } from "./pipeline";
import { AppV1, ErpRoadmap } from "./tech";
import { Kartica } from "./kartica";
import { Erp } from "./erp";
import { SystemMap } from "./systemMap";
import { Appendix, Decisions, Measure, Needs, NextSteps } from "./close";
import { Skice } from "./skice";
import { DataModel } from "./dataModel";
import { OsSteps } from "./steps";

/* ------------------------------------------------------------------------
   The onboarding call, in the order of Filip's brief (2026-12-02): the
   deal and the goal, who is who and how we work, the three months, the
   pilot stores, marketing (strategy, Katalog, content, one video's path),
   the technical part kept short (the app, the barcode, the ERP's road and
   screen, how the system works), how we measure, what we need, today's
   decisions and, on red, next steps. After it, the appendix for Peđa and
   the IT team: Luka's sketches, the data model and the four steps to the
   till. No social proof, no prices.
   ------------------------------------------------------------------------ */

const SKETCH_SIZES = "(min-width: 768px) 70vw, 90vw";
const SPOT_SIZES = "(min-width: 1024px) 60vw, 92vw";

const slides: DeckSlide[] = [
  { id: "cover", label: "Neto × Skeylo", theme: "red", Component: Cover },
  { id: "agenda", label: "Danas", theme: "paper", Component: Agenda },
  { id: "dogovor", label: "Dogovor", theme: "dark", Component: Deal },
  { id: "cilj", label: "Cilj pilota", theme: "paper", Component: Goals },
  { id: "tim", label: "Ko je ko", theme: "paper", Component: Team },
  {
    id: "saradnja",
    label: "Kako radimo zajedno",
    theme: "dark",
    Component: Group,
  },
  {
    id: "tri-meseca",
    label: "3 meseca",
    theme: "dark",
    Component: ThreeMonths,
  },
  {
    id: "decembar",
    label: "Decembar: temelj",
    theme: "paper",
    Component: December,
  },
  {
    id: "januar",
    label: "Januar: prva kampanja",
    theme: "paper",
    Component: January,
  },
  {
    id: "februar",
    label: "Februar: drugi talas",
    theme: "paper",
    Component: February,
  },
  {
    id: "radnje",
    label: "Pilot radnje",
    theme: "dark",
    Component: Stores,
    preload: STORE_PRELOAD.map((src) => ({ src, sizes: SPOT_SIZES })),
  },
  {
    id: "strategija",
    label: "Strategija",
    theme: "paper",
    Component: Strategy,
  },
  {
    id: "katalog",
    label: "Interaktivni Katalog",
    theme: "paper",
    Component: Catalog,
  },
  { id: "sadrzaj", label: "Sadržaj", theme: "dark", Component: Content },
  {
    id: "put-videa",
    label: "Put jednog videa",
    theme: "paper",
    Component: Pipeline,
    preload: [
      "/podcast/korak1.webp",
      "/site/teren.webp",
      "/podcast/korak3.webp",
    ].map((src) => ({
      src,
      sizes: "(min-width: 768px) 164px, 112px",
    })),
  },
  {
    id: "aplikacija",
    label: "Aplikacija: prva verzija",
    theme: "paper",
    Component: AppV1,
  },
  { id: "kartica", label: "Barkod na kasi", theme: "dark", Component: Kartica },
  {
    id: "erp-mapa",
    label: "ERP: mapa puta",
    theme: "paper",
    Component: ErpRoadmap,
  },
  { id: "erp", label: "ERP: kako izgleda", theme: "dark", Component: Erp },
  {
    id: "sistem",
    label: "Kako sistem radi",
    theme: "dark",
    Component: SystemMap,
  },
  { id: "merenje", label: "Kako merimo", theme: "paper", Component: Measure },
  { id: "treba", label: "Šta nam treba", theme: "paper", Component: Needs },
  {
    id: "odluke",
    label: "Odluke za danas",
    theme: "dark",
    Component: Decisions,
  },
  { id: "koraci", label: "Sledeći koraci", theme: "red", Component: NextSteps },
  {
    id: "dodatak",
    label: "Dodatak: Peđa i IT",
    theme: "dark",
    Component: Appendix,
  },
  {
    id: "skice",
    label: "Dodatak: skice",
    theme: "paper",
    Component: Skice,
    preload: [
      "/clients/neto/skica-kako-radi.webp",
      "/clients/neto/skica-temelj-sistema.webp",
      "/clients/neto/skica-bar-kod.webp",
    ].map((src) => ({ src, sizes: SKETCH_SIZES })),
  },
  {
    id: "temelj",
    label: "Dodatak: model podataka",
    theme: "paper",
    Component: DataModel,
  },
  {
    id: "os-koraci",
    label: "Dodatak: četiri koraka",
    theme: "dark",
    Component: OsSteps,
  },
];

export const SLIDES: DeckSlide[] = slides.map((s) => ({
  ...s,
  notes: NOTES[s.id],
}));
