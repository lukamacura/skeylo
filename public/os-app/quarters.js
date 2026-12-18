/* Skeylo OS · Kvartali: pravila veze mesec → kvartal. Jedan fajl za sve: OS ga učitava kao
   window.SKQuarters, MCP server (src/lib/os-mcp2) ga uvozi kao modul.

   Zapisi (os.docs, kolekcija items):
     kvartal  { clientId, type: "quarter", title: "Kvartal 1 2027", year, month (prvi mesec
                kvartala: 1, 4, 7 ili 10), order }   kvartal nema roditelja
     mesec    { clientId, type: "month", title, year, month, parentId? (id kvartala) }

   Mesec pripada kvartalu istog klijenta, iste godine i istog rednog broja (1-3 → K1, 4-6 → K2…).
   Roditelj se dodeljuje sam kad se mesec napravi (ako taj kvartal postoji), a novi kvartal
   preuzima mesece iz svog opsega koji nemaju roditelja. Roditelj koji ne postoji ili nije
   kvartal tog klijenta se ne računa: takav mesec se prikazuje kao da nema kvartal.
   Objekti su ravni ({id, type, clientId, year, month, parentId}); MCP ih pravi iz {id, d}. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SKQuarters = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* redni broj kvartala meseca (1-12 → 1-4) */
  const qOf = (m) => Math.floor((+m - 1) / 3) + 1;
  const startOf = (q) => (q - 1) * 3 + 1;
  const label = (q, y) => `Kvartal ${q} ${y}`;
  const ym = (p) => +p.year * 12 + (+p.month - 1);
  const isQ = (p) =>
    !!p && p.type === "quarter" && +p.year > 0 && +p.month >= 1;
  const isM = (p) =>
    !!p && p.type === "month" && +p.year > 0 && +p.month >= 1 && +p.month <= 12;
  /* redni broj kvartala zapisa (kvartal: iz prvog meseca) */
  const nOf = (q) => qOf(q.month);

  /* "Kvartal 1 2027", "kvartal 1", "K1 2027", "Q1 2027", "2027-Q1", "1. kvartal 2027", "Q1/2027"
     → { q, year } (year null kad nije dat); sve ostalo → null */
  function parse(s) {
    const t = String(s == null ? "" : s)
      .trim()
      .toLowerCase();
    let m =
      /^(?:kvartal|quarter)\s*([1-4])(?:\s*[./-]?\s*(\d{4}))?$/.exec(t) ||
      /^[kq]\s*([1-4])(?:\s*[./-]?\s*(\d{4}))?$/.exec(t) ||
      /^([1-4])\s*\.?\s*(?:kvartal|quarter)(?:\s+(\d{4}))?$/.exec(t);
    if (m) return { q: +m[1], year: m[2] ? +m[2] : null };
    m = /^(\d{4})\s*[-/ ]\s*[kq]\s*([1-4])$/.exec(t);
    if (m) return { q: +m[2], year: +m[1] };
    return null;
  }

  /* kvartal klijenta u koji spada mesec (year, month), ili null */
  function quarterFor(items, clientId, year, month) {
    if (!(+year > 0 && +month >= 1 && +month <= 12)) return null;
    const n = qOf(month);
    return (
      items.find(
        (p) =>
          isQ(p) &&
          p.clientId === clientId &&
          +p.year === +year &&
          nOf(p) === n,
      ) || null
    );
  }
  /* mesec spada u kvartal (isti klijent se proverava posebno) */
  const contains = (q, m) =>
    isQ(q) && isM(m) && +q.year === +m.year && nOf(q) === qOf(m.month);

  /* važeći roditelj meseca: postoji, kvartal je i istog je klijenta */
  function parentOf(items, it) {
    if (!it || !it.parentId) return null;
    const p = items.find((x) => x.id === it.parentId);
    return isQ(p) && p.clientId === it.clientId ? p : null;
  }
  /* meseci kvartala, hronološki */
  function monthsOf(items, q) {
    return items
      .filter((p) => isM(p) && p.parentId === q.id && p.clientId === q.clientId)
      .sort((a, b) => ym(a) - ym(b));
  }
  /* opseg kvartala kao ključevi meseca (year·12 + month − 1), za finansije bez monthId */
  function range(q) {
    const a = +q.year * 12 + (startOf(nOf(q)) - 1);
    return { from: a, to: a + 2 };
  }

  return {
    qOf,
    nOf,
    startOf,
    label,
    parse,
    ym,
    isQ,
    isM,
    quarterFor,
    contains,
    parentOf,
    monthsOf,
    range,
  };
});
