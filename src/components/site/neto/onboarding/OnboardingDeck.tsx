"use client";

import Deck from "../Deck";
import { WHATSAPP } from "../redizajn/data";
import { GATE, STORAGE_KEY } from "./data";
import { SLIDES } from "./slides";

/* The bar's button on the last slide: the appendix ends with the four
   steps to the till, so it books the meeting with IT. */
const CONTACT =
  `${WHATSAPP}?text=` +
  encodeURIComponent(
    "Zdravo Luka, hajde da zakažemo sastanak o kasi i bazi. Predlažemo termin: ",
  );

/* Same shell as the offers, its own gate: the whole Neto team gets this
   one, so it does not open the offer with its price. N opens the speaker
   notes in their own window. */
export default function OnboardingDeck({
  fontClass = "",
}: {
  fontClass?: string;
}) {
  return (
    <Deck
      fontClass={fontClass}
      slides={SLIDES}
      storageKey={STORAGE_KEY}
      contact={CONTACT}
      eyebrows={false}
      gate={GATE}
    />
  );
}
