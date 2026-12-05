"use client";

import { motion } from "framer-motion";
import type { DeckSlide } from "./kit";
import { Headline, Phone, Slide, pop } from "./kit";
import { CatalogDemo } from "./shop";
import { Cover, Journey } from "./story";
import { Speed } from "./speed";
import { Admin } from "./admin";
import { Pro, Stats } from "./pro";
import { Care } from "./care";
import { Price, Start } from "./price";

/* The catalogue in his hand: search, categories, a product, its QC photos
   (tap to zoom), "Kupi preko agenta". */
function Try() {
  return (
    <Slide fit={false} className="!py-4 md:!py-8">
      <div className="grid grid-cols-1 items-center gap-4 md:grid-cols-[1fr_auto] md:gap-14">
        <div className="text-center md:text-left">
          <Headline>{"Probaj [[svoj\u00a0katalog.]]"}</Headline>
        </div>
        <motion.div variants={pop}>
          <Phone
            label="Probni katalog"
            reserve="[--ph-r:235px] md:[--ph-r:150px]"
            max={680}
          >
            <CatalogDemo />
          </Phone>
        </motion.div>
      </div>
    </Slide>
  );
}

export const SLIDES: DeckSlide[] = [
  { id: "naslovna", label: "Tvoj katalog", theme: "dark", Component: Cover },
  {
    id: "put-kupca",
    label: "Od videa do provizije",
    theme: "dark",
    Component: Journey,
  },
  { id: "demo", label: "Probaj katalog", theme: "light", Component: Try },
  { id: "brzina", label: "Brzina", theme: "dark", Component: Speed },
  { id: "admin", label: "Admin panel", theme: "light", Component: Admin },
  {
    id: "konverter",
    label: "Pro: link konverter",
    theme: "dark",
    Component: Pro,
  },
  {
    id: "statistika",
    label: "Pro: statistika",
    theme: "light",
    Component: Stats,
  },
  { id: "odrzavanje", label: "Održavanje", theme: "dark", Component: Care },
  { id: "cena", label: "Cena", theme: "light", Component: Price },
  {
    id: "start",
    label: "Od potvrde do lansiranja",
    theme: "dark",
    Component: Start,
  },
];
