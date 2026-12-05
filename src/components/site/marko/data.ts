/* Everything the deck says that Marko or Luka may want to change: the
   catalogue's name, the products in the demo, the packages and the terms.

   The brand is a stand-in until Marko sends his own name and logo: change
   BRAND and every phone, link and QC note in the deck follows. */
export const BRAND = {
  name: "MR FINDS",
  domain: "mrfinds.com",
  code: "MRFINDS",
  handle: "@mr.finds",
};

/* Yuan per euro, for the "¥" line under each price. */
export const CNY = 7.7;

export type ArtKind = "hoodie" | "sneaker" | "puffer" | "cargo" | "bag" | "tee";

export type Product = {
  id: string;
  name: string;
  cat: string;
  eur: number;
  art: ArtKind;
  /* Main colour, and a second one for soles, linings and prints. */
  color: string;
  trim: string;
  /* The tile behind the product on the dark catalogue. */
  tile: string;
  seller: string;
  sizes: string;
  hot?: boolean;
};

/* Invented products, no brands: the deck shows the catalogue, not what is
   in it. Prices are illustrative. */
export const PRODUCTS: Product[] = [
  {
    id: "hoodie",
    name: "Boxy Hoodie",
    cat: "Duksevi",
    eur: 23.14,
    art: "hoodie",
    color: "#2B2B2E",
    trim: "#CCFF00",
    tile: "#1E1F1B",
    seller: "studio-7f",
    sizes: "S · M · L · XL",
    hot: true,
  },
  {
    id: "runner",
    name: "Retro Runner",
    cat: "Obuća",
    eur: 41.6,
    art: "sneaker",
    color: "#EDEDE6",
    trim: "#3D6BFF",
    tile: "#1B1D22",
    seller: "kicks-lab",
    sizes: "40 – 46",
    hot: true,
  },
  {
    id: "puffer",
    name: "Puffer Jakna",
    cat: "Jakne",
    eur: 49.4,
    art: "puffer",
    color: "#121212",
    trim: "#3A3A3A",
    tile: "#1C1C1C",
    seller: "north-wh",
    sizes: "M · L · XL",
  },
  {
    id: "cargo",
    name: "Cargo Pantalone",
    cat: "Pantalone",
    eur: 19.5,
    art: "cargo",
    color: "#59604A",
    trim: "#3F4535",
    tile: "#1C1E19",
    seller: "studio-7f",
    sizes: "S · M · L",
  },
  {
    id: "bag",
    name: "Crossbody Torba",
    cat: "Torbe",
    eur: 15.6,
    art: "bag",
    color: "#17171A",
    trim: "#CFCFC6",
    tile: "#1D1D20",
    seller: "carry-co",
    sizes: "Jedna veličina",
  },
  {
    id: "tee",
    name: "Washed Majica",
    cat: "Majice",
    eur: 9.75,
    art: "tee",
    color: "#D8D3C6",
    trim: "#2B2B2B",
    tile: "#20201D",
    seller: "basic-wh",
    sizes: "S – XXL",
  },
  {
    id: "low",
    name: "Court Low",
    cat: "Obuća",
    eur: 33.8,
    art: "sneaker",
    color: "#F4F4EE",
    trim: "#1A1A1A",
    tile: "#1E1E1E",
    seller: "kicks-lab",
    sizes: "39 – 45",
  },
  {
    id: "zip",
    name: "Zip Duks",
    cat: "Duksevi",
    eur: 21.4,
    art: "hoodie",
    color: "#8E8E88",
    trim: "#1A1A1A",
    tile: "#1F1F1D",
    seller: "basic-wh",
    sizes: "S · M · L · XL",
  },
];

export const CATEGORIES = [
  "Sve",
  "Obuća",
  "Duksevi",
  "Jakne",
  "Majice",
  "Torbe",
];

export const eur = (n: number) =>
  n.toLocaleString("de-DE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) + " €";

export const cny = (n: number) => `${Math.round(n * CNY)} ¥`;

/* --- The offer -------------------------------------------------------------
   Two packages, cheapest first, and one monthly fee for both. */
export type Pack = {
  id: "standard" | "pro";
  name: string;
  price: number;
  days: string;
  pick?: boolean;
  /* Stripe Payment Link (Macura Solutions LLC) */
  pay: string;
  lines: string[];
};

export const PACKS: Pack[] = [
  {
    id: "standard",
    name: "Standard",
    price: 650,
    days: "7–10 radnih dana",
    pay: "https://buy.stripe.com/28E3cu76jdL350PcMcao801",
    lines: [
      "Dizajn sa tvojim brendom",
      "Katalog, pretraga, filteri",
      "QC galerija sa zumom",
      "Admin panel",
      "Tvoj kod na svakom linku",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    price: 1100,
    days: "10–14 radnih dana",
    pick: true,
    pay: "https://buy.stripe.com/dRmaEWgGT36p64TcMcao802",
    lines: [
      "Sve iz Standarda",
      "Link konverter",
      "Slike i cena se povuku same",
      "Statistika klikova",
      "Napredni filteri",
    ],
  },
];

export const MONTHLY = {
  price: 150,
  lines: [
    "Server + CDN",
    "Viralni skokovi",
    "Dnevni backup",
    "Izmene i podrška",
  ],
};

export const WHATSAPP = "https://wa.me/381631012474";

/* For questions: the small icon next to the payment buttons. */
export const CONTACT =
  `${WHATSAPP}?text=` +
  encodeURIComponent("Zdravo Luka, imam pitanje u vezi ponude za katalog: ");
