"use client";

import { Deck } from "./kit";
import { SLIDES } from "./slides";
import { CONTACT, PACKS } from "./data";

/* The tap ring the em-sized phones use. Global, but
   prefixed so they meet nothing else on the site. */
const CSS = `
@keyframes mr-ping { 0% { transform: translate(-50%,-50%) scale(.6); opacity: .9 } 100% { transform: translate(-50%,-50%) scale(1.9); opacity: 0 } }
@media (prefers-reduced-motion: reduce) { [data-mr-anim], [style*="mr-ping"] { animation: none !important } }
`;

export default function MarkoDeck({ fontClass = "" }: { fontClass?: string }) {
  return (
    <>
      <style>{CSS}</style>
      <Deck
        slides={SLIDES}
        fontClass={fontClass}
        contact={CONTACT}
        actions={PACKS.map((p) => ({
          prefix: p.pick ? undefined : p.name,
          label: p.pick
            ? `${p.name} · ${p.price.toLocaleString("de-DE")} €`
            : `${p.price.toLocaleString("de-DE")} €`,
          href: p.pay,
          primary: p.pick,
        }))}
      />
    </>
  );
}
