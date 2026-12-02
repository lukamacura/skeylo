import {
  BarChart3,
  CalendarCheck,
  CheckCheck,
  Film,
  Filter,
  Gift,
  PenLine,
  Scissors,
  Search,
  Target,
  Upload,
  Users,
  Video,
  type LucideIcon,
} from "lucide-react";

/* ------------------------------------------------------------------------
   The Neto onboarding (/neto/onboarding). Rebuilt on 2026-12-02 from
   Filip's brief ("Neto Filip Claude Baza Znanja.md"): the call where
   Skeylo shares its screen with Jovana, Darko and Peđa and walks them
   through the whole 3-month pilot, month by month. Everything a person
   might want to change by hand is in this file: the pilot, who is who,
   the months, the stores, the marketing, the app and the ERP, what we need
   from Neto, the decisions, next steps and the speaker notes.

   Luka, 2026-12-02: the brief's proposals ("[predlog]") go on the slides;
   the Apple / Google Play accounts are left out; the kick-off slots are
   gone (this deck IS the call); his technical slides (sketches, data
   model, four steps) live in an appendix for Peđa and the IT team.
   No prices, no promises, savings only against Neto's own regular price.
   ------------------------------------------------------------------------ */

export const GATE = {
  title: "Onboarding: Neto Marketi.",
  note: "Pripremljeno za Jovanu, Darka i Peđu. Unesite lozinku koju ste dobili.",
  pass: "netostart",
};
export const STORAGE_KEY = "neto-onboarding-open";

/* ------------------------------------------------------------------------ */
/* The pilot                                                                 */
/* ------------------------------------------------------------------------ */

/* First day of the pilot and the first day after it (UTC dates). */
export const PILOT_START = "2026-12-01";
export const PILOT_END = "2027-03-01";

/* Where today falls in the pilot, 0..1 (clamped), for the "danas" marks. */
export function pilotShare(now = new Date()) {
  const a = Date.parse(PILOT_START);
  const b = Date.parse(PILOT_END);
  return Math.min(1, Math.max(0, (now.getTime() - a) / (b - a)));
}

export const DEAL = {
  headline: "Pilot od 3 meseca. [[Start 1. 12.]]",
  facts: [
    "Decembar 2026 – februar 2027",
    "Mesečni ciklusi, od 1. u mesecu",
    "Sve je stalni razvoj, ništa nije jednokratno",
  ],
  after: {
    name: "Standard ciklus",
    lines: [
      "3 talasa sadržaja i oglasa po ciklusu",
      "Aplikacija i ERP u stalnom razvoju",
    ],
  },
};

export const GOALS: { title: string; text: string }[] = [
  {
    title: "Uređene pilot radnje",
    text: "Tri radnje u Novom Sadu, radovi do Nove godine.",
  },
  {
    title: "Novi Sad čuje „Svaki dinar je bitan“",
    text: "Dve Meta kampanje i 40 + 40 videa.",
  },
  {
    title: "Temelj aplikacije i ERP-a",
    text: "Sistem koji meri prodaju, od prvog koda na kasi.",
  },
];
export const NOT_A_PROMISE = "Prvih 90 dana je test, a ne obećanje.";

/* ------------------------------------------------------------------------ */
/* The three months (Filip's list; the grouping is only for the slides)      */
/* ------------------------------------------------------------------------ */

export type MonthGroup = {
  name: string;
  items: string[];
  /* the content block: 20 paid + 20 organic, script → shoot → edit */
  content?: { paid: number; organic: number; fresh?: boolean };
  /* a campaign going live, with a line under it */
  launch?: boolean;
  note?: string;
};

export type Month = {
  id: "decembar" | "januar" | "februar";
  name: string;
  year: number;
  title: string;
  /* three lines for the one-slide overview */
  short: string[];
  groups: MonthGroup[];
};

export const MONTHS: Month[] = [
  {
    id: "decembar",
    name: "Decembar",
    year: 2026,
    title: "Temelj",
    short: [
      "Aplikacija i ERP, prva verzija",
      "Plan i radovi u pilot radnjama",
      "Istraživanje i strategija",
    ],
    groups: [
      {
        name: "Tehnika",
        items: ["Prva verzija mobilne aplikacije", "Prva verzija ERP-a"],
      },
      {
        name: "Radnje",
        items: [
          "Prvi konkretan plan za redizajn radnji",
          "Radovi do Nove godine",
        ],
      },
      {
        name: "Strategija",
        items: [
          "Istraživanje: tržište, konkurencija, psihologija kupaca",
          "Marketinški uglovi",
          "Avatari kupaca",
          "Kompletan marketinški levak",
          "Neodoljiva ponuda ili ponude",
        ],
      },
    ],
  },
  {
    id: "januar",
    name: "Januar",
    year: 2027,
    title: "Proizvodnja i prva kampanja",
    short: [
      "20 plaćenih + 20 organskih videa",
      "Prva Meta kampanja",
      "Web aplikacija",
    ],
    groups: [
      {
        name: "Tehnika",
        items: [
          "Razvoj mobilne aplikacije",
          "Razvoj ERP-a",
          "Kreiranje web aplikacije",
        ],
      },
      { name: "Sadržaj", items: [], content: { paid: 20, organic: 20 } },
      {
        name: "Kampanja",
        items: ["Lansiranje prve Meta Ads kampanje"],
        launch: true,
        note: "Interaktivni Katalog, za ceo Novi Sad",
      },
    ],
  },
  {
    id: "februar",
    name: "Februar",
    year: 2027,
    title: "Drugi talas",
    short: [
      "Novih 20 + 20 videa",
      "Druga Meta kampanja",
      "Aplikacija i ERP rastu",
    ],
    groups: [
      {
        name: "Tehnika",
        items: [
          "Nastavak razvoja mobilne aplikacije",
          "Nastavak razvoja ERP-a",
        ],
      },
      {
        name: "Sadržaj",
        items: [],
        content: { paid: 20, organic: 20, fresh: true },
      },
      {
        name: "Kampanja",
        items: ["Lansiranje druge Meta Ads kampanje"],
        launch: true,
        note: "Sa novih 20 kreativa",
      },
    ],
  },
];

/* The content block's three stages. */
export const CONTENT_STAGES = ["Skripte", "Snimanje", "Montaža"];

/* ------------------------------------------------------------------------ */
/* People                                                                    */
/* ------------------------------------------------------------------------ */

export type NetoId = "darko" | "bojan" | "jovana" | "bogdan" | "pedja";
export type SkeyloId =
  | "luka"
  | "mihajlo"
  | "filip"
  | "nina"
  | "stefan"
  | "kuzma";

/* Left to right on the team map: the owners, Jovana in the middle, the
   technical side on the right, next to Luka. An empty `does` shows "U
   grupi". */
export const NETO: {
  id: NetoId;
  name: string;
  role: string;
  does?: string[];
}[] = [
  {
    id: "darko",
    name: "Darko",
    role: "Suvlasnik i direktor",
    does: ["Odluke"],
  },
  {
    id: "bojan",
    name: "Bojan",
    role: "Suvlasnik i direktor",
    does: ["Odluke"],
  },
  {
    id: "jovana",
    name: "Jovana",
    role: "Glavni kontakt",
    does: ["Svakodnevna pitanja", "Pilot radnje"],
  },
  {
    id: "bogdan",
    name: "Bogdan",
    role: "IT tim",
    does: ["Sistem kase", "Baza"],
  },
  {
    id: "pedja",
    name: "Peđa",
    role: "ERP i sistemi",
    does: ["Tehnički kontakt", "Kasa i aplikacija"],
  },
];

/* Filip, Mihajlo and Luka are equal partners: nobody is shown as the lead.
   The order is the one Filip uses. */
export const SKEYLO: {
  id: SkeyloId;
  name: string;
  full: string;
  img: string;
  role: string;
  does: string[];
}[] = [
  {
    id: "luka",
    name: "Luka",
    full: "Luka Macura",
    img: "/people/luka.webp",
    role: "Suosnivač · web i CRO",
    does: [
      "Mobilna aplikacija",
      "ERP",
      "Web aplikacija",
      "Interaktivni Katalog",
      "Veza sa kasom",
    ],
  },
  {
    id: "mihajlo",
    name: "Mihajlo",
    full: "Mihajlo Obradović",
    img: "/people/mihac.webp",
    role: "Suosnivač · video produkcija",
    does: ["Snimanje po skriptama", "Montaža do finalne verzije"],
  },
  {
    id: "filip",
    name: "Filip",
    full: "Filip Ruvčeski",
    img: "/people/filip.webp",
    role: "Suosnivač · strategija i oglasi",
    does: [
      "Istraživanje i uglovi",
      "Skripte",
      "Meta kampanje",
      "Nedeljni izveštaj",
    ],
  },
  {
    id: "nina",
    name: "Nina",
    full: "Nina Kostić",
    img: "/people/nina.webp",
    role: "Organizacija snimanja",
    does: ["Termini sa poslovođama", "Modeli i rekviziti", "Lokacije"],
  },
  {
    id: "stefan",
    name: "Stefan",
    full: "Stefan Stojanović",
    img: "/people/stefan.webp",
    role: "Video editor",
    does: ["Montaža", "Dizajn i grafike"],
  },
  {
    id: "kuzma",
    name: "Luka K.",
    full: "Luka Kuzmanović",
    img: "/people/kuzma.webp",
    role: "Video editor",
    does: ["Montaža", "Dizajn i grafike"],
  },
];

/* The one direct line on the team map: the technical side talks to Luka
   directly. Everyone else talks through the shared group. */
export const DIRECT: [NetoId, SkeyloId, string] = ["pedja", "luka", "Tehnika"];

/* ------------------------------------------------------------------------ */
/* How we work together                                                      */
/* ------------------------------------------------------------------------ */

export const WEEKDAYS = ["Pon", "Uto", "Sre", "Čet", "Pet"] as const;

/* The rhythm beside the chat on a wide screen, one line per day. */
export const RHYTHM: { day: number; label: string; icon: LucideIcon }[] = [
  { day: 0, label: "Plan nedelje", icon: CalendarCheck },
  { day: 1, label: "Vi odobrite plan", icon: CheckCheck },
  { day: 2, label: "Snimanje", icon: Video },
  { day: 4, label: "Izveštaj sa objašnjenjem", icon: BarChart3 },
];
export const EVERY_MONTH = "Kraj meseca: zajedno gledamo rezultate";

export type ChatMsg = {
  day: number;
  at: string;
  who: SkeyloId | NetoId;
  text: string;
  kind?: "video" | "photo" | "report" | "ask";
};

export const CHAT: ChatMsg[] = [
  {
    day: 0,
    at: "09:00",
    who: "filip",
    text: "📋 Plan nedelje: 5 skripti, snimanje u sredu u Fruškogorskoj. Odobravate?",
    kind: "ask",
  },
  { day: 1, at: "10:20", who: "jovana", text: "✅ Odobreno, može." },
  {
    day: 2,
    at: "10:12",
    who: "mihajlo",
    text: "🎬 Stigli smo u Fruškogorsku. Snimamo do 12h.",
    kind: "photo",
  },
  {
    day: 3,
    at: "16:40",
    who: "luka",
    text: "📱 Nova verzija aplikacije je na testu.",
  },
  {
    day: 4,
    at: "15:00",
    who: "filip",
    text: "📊 Izveštaj nedelje, sa objašnjenjem",
    kind: "report",
  },
];

/* One video, from the script to the report. Neto's one yes is the plan of
   the week. The stages follow the production board: za pisanje → za
   zakazivanje → za snimanje → za montažu → za upload na Metu →
   uploadovano. */
export const PIPELINE: {
  label: string;
  icon: LucideIcon;
  who: (SkeyloId | NetoId)[];
  note: string;
  /* the label on the track, when the full one is too long for it */
  short?: string;
  photo?: { src: string; pos?: string };
  yours?: boolean;
}[] = [
  {
    label: "Pisanje",
    icon: PenLine,
    who: ["filip"],
    note: "Skripte iz strategije: hook, kadrovi, poziv na kupovinu.",
    photo: { src: "/podcast/korak1.webp", pos: "40% 50%" },
  },
  {
    label: "Vaše odobrenje",
    icon: CheckCheck,
    who: ["jovana", "darko"],
    note: "Jednom nedeljno odobrite plan. Ništa ne snimamo bez Vašeg „da“.",
    yours: true,
  },
  {
    label: "Zakazivanje",
    icon: CalendarCheck,
    who: ["nina"],
    note: "Termini sa poslovođama, modeli, rekviziti i lokacije.",
    photo: { src: "/site/teren.webp", pos: "50% 35%" },
  },
  {
    label: "Snimanje",
    icon: Video,
    who: ["mihajlo", "nina"],
    note: "Po skripti, u radnjama i po Novom Sadu, sa modelom.",
    photo: { src: "/podcast/korak3.webp", pos: "50% 40%" },
  },
  {
    label: "Montaža",
    icon: Scissors,
    who: ["stefan", "kuzma"],
    note: "Montaža, titlovi, dizajn i grafike.",
    photo: { src: "/podcast/korak4.webp", pos: "62% 50%" },
  },
  {
    label: "Finalna verzija",
    short: "Finalno",
    icon: Film,
    who: ["mihajlo"],
    note: "Mihajlo prati montažu do finalne verzije.",
    photo: { src: "/site/scale.webp", pos: "50% 40%" },
  },
  {
    label: "Upload na Metu",
    short: "Na Metu",
    icon: Upload,
    who: ["filip"],
    note: "Plaćeni u kampanju, organski na mreže.",
    photo: { src: "/site/meta.webp", pos: "35% 50%" },
  },
  {
    label: "Izveštaj",
    icon: BarChart3,
    who: ["filip"],
    note: "Svake nedelje: šta radi, šta menjamo, i zašto.",
    photo: { src: "/site/webdev.webp", pos: "65% 50%" },
  },
];

/* ------------------------------------------------------------------------ */
/* The pilot stores                                                          */
/* ------------------------------------------------------------------------ */

/* Chosen by Jovana. `done` is what already happened in the store. */
export const PILOT_STORES: { addr: string; done?: string }[] = [
  { addr: "Fruškogorska 18", done: "Obiđena i snimljena" },
  { addr: "Novosadskog sajma 18" },
  { addr: "Bulevar Patrijarha Pavla 49a" },
];
export const STORE_FIXES = [
  "Izlog",
  "Signalizacija",
  "Cene na policama",
  "Boje",
  "Uniforme",
];
export const STORE_WHO: { who: string; does: string }[] = [
  { who: "Neto", does: "Materijal i radovi" },
  { who: "Skeylo", does: "Izgled, majstori, arhitekta, raspored" },
];

/* ------------------------------------------------------------------------ */
/* Marketing                                                                 */
/* ------------------------------------------------------------------------ */

export const STRATEGY: { name: string; says: string; icon: LucideIcon }[] = [
  {
    name: "Istraživanje",
    says: "Tržište, konkurencija i psihologija kupaca.",
    icon: Search,
  },
  { name: "Avatari", says: "Ko kupuje u Netu i šta mu je bitno.", icon: Users },
  { name: "Uglovi", says: "Koja poruka pogađa kog kupca.", icon: Target },
  {
    name: "Levak",
    says: "Put od prvog videa do kupovine na kasi.",
    icon: Filter,
  },
  {
    name: "Ponuda",
    says: "Neodoljiva ponuda ili ponude za kampanju.",
    icon: Gift,
  },
];

/* The customer's path through the Interaktivni Katalog. `screen` is the
   demo phone's screen that shows the step. */
export const CATALOG_STEPS: { text: string; screens: number[] }[] = [
  { text: "Oglas: „Pronađi najbliži Neto“", screens: [0] },
  { text: "Podeli lokaciju ili izabere mesto sa liste", screens: [1, 2] },
  { text: "Vidi najbližu radnju i akcije nedelje", screens: [3] },
  { text: "Bira proizvode i uživo vidi cenu i uštedu", screens: [3] },
  { text: "Dobija kod za dodatnih 5% na kasi", screens: [4] },
  { text: "Jednim klikom ulazi u Viber zajednicu", screens: [4] },
];
export const CATALOG_EXTRA = 5;
export const CATALOG_RULES = [
  "Jedna kampanja za ceo Novi Sad",
  "Ušteda samo u odnosu na Vašu redovnu cenu",
  "Akcije stižu iz ERP-a",
];
/* The demo phone's stores: Novi Sad's is a pilot store. */
export const CATALOG_STORES: [string, string][] = [
  ["Fruškogorska 18, Novi Sad", "650 m od tebe"],
  ["Neto Petrovaradin", "u tvom kraju"],
  ["Neto Futog", "u tvom kraju"],
  ["Neto Kać", "u tvom kraju"],
];

export const CONTENT_FORMATS: { name: string; says: string }[] = [
  { name: "Korpa od 2.000 dinara", says: "Koliko toga stane u korpu u Netu" },
  { name: "Ulične ankete", says: "Po Novom Sadu" },
  { name: "Serijal sa zaposlenima", says: "Poznata lica, „naša radnja“" },
  { name: "Akcija nedelje", says: "Stalni format" },
  { name: "Praznični paketi", says: "Paket i kampanja za svaki praznik" },
];
export const PRODUCTION =
  "Profesionalno snimanje u radnjama i po Novom Sadu, sa modelima i voditeljem. Oprema preko 10.000 € i sopstveni studio.";

/* ------------------------------------------------------------------------ */
/* The app and the ERP                                                       */
/* ------------------------------------------------------------------------ */

export const APP_V1: { name: string; says: string }[] = [
  { name: "Nalozi kupaca", says: "Kupac ima svoj nalog u aplikaciji" },
  { name: "Barkod bez interneta", says: "Radi i kad nema signala" },
  { name: "Kasa pita sistem", says: "Da li popust važi i koliki je" },
  { name: "Popust se sam obračuna", says: "Kasir ništa ne ukucava" },
  { name: "Svaki kupac u CRM-u", says: "Proizvodi, kodovi i vreme korišćenja" },
];
export const APP_GETS = {
  kupac:
    "Pokaže barkod na kasi i popust se sam obračuna. Nema ukucavanja koda, radi i bez interneta.",
  neto: "Znate ko kupuje, šta, kada i u kojoj radnji, i koliko kodova je iskorišćeno.",
};
export const APP_LATER = [
  "Loyalty cena uz svaku cenu",
  "Personalizovane notifikacije",
  "Kartica lojalnosti sa barkodom",
  "SMS za kupce bez aplikacije",
];

export type ErpVersion = "V1" | "V2" | "V3";

export const ERP_VERSIONS: {
  v: ErpVersion;
  when?: string;
  items: string[];
  says?: string;
}[] = [
  {
    v: "V1",
    when: "Decembar",
    items: ["Kupci i CRM: ko je iskoristio koji kod", "Akcije i ponude"],
    says: "Temelj koji odmah služi marketingu: kodovi i akcije.",
  },
  { v: "V2", items: ["Artikli i lager", "Zadaci", "Radnje i tim"] },
  {
    v: "V3",
    items: [
      "BI pregled",
      "AI analize",
      "Baza znanja",
      "Pametni sistemi: ponude i poručivanje",
    ],
  },
];
export const ERP_IDEAS = [
  "Klijentski portal",
  "Task liste sa podsetnicima",
  "Upitnici zaposlenima",
  "Leaderboard",
  "AI chatbot nad bazom",
  "Automatsko poručivanje",
];

/* The ERP window's sectors, in the order of the versions. Every worker sees
   only the sectors their role allows. */
export const ERP: { id: string; name: string; v: ErpVersion; says: string }[] =
  [
    {
      id: "kupci",
      name: "Kupci i CRM",
      v: "V1",
      says: "Ko je iskoristio koji kod, kada i u kojoj radnji.",
    },
    {
      id: "akcije",
      name: "Akcije i ponude",
      v: "V1",
      says: "Akcije nedelje idu odavde u Katalog i na kasu.",
    },
    {
      id: "artikli",
      name: "Artikli i lager",
      v: "V2",
      says: "Cene i stanje iz Vašeg sistema: šta nestaje, šta je izuzeto iz popusta.",
    },
    {
      id: "zadaci",
      name: "Zadaci",
      v: "V2",
      says: "Zadatak svim radnjama, štiklirano sa slikom kao dokazom.",
    },
    {
      id: "radnje",
      name: "Radnje i tim",
      v: "V2",
      says: "Vlasnik vidi sve, poslovođa svoju radnju, radnik svoje zadatke.",
    },
    {
      id: "bi",
      name: "BI pregled",
      v: "V3",
      says: "Za vlasnike: šta radi, a šta ne, na jednom ekranu.",
    },
    {
      id: "znanje",
      name: "Baza znanja",
      v: "V3",
      says: "Svi dokumenti firme, nađeni za sekund.",
    },
  ];

/* Store names inside the ERP examples: the pilot stores, then towns where
   Neto has stores. */
export const ERP_STORES = [
  "Fruškogorska",
  "Novosadskog sajma",
  "Patrijarha Pavla",
  "Petrovaradin",
  "Futog",
];

/* ------------------------------------------------------------------------ */
/* Measuring                                                                 */
/* ------------------------------------------------------------------------ */

export const MEASURE = {
  test: { n: 24, name: "Novi Sad i okolina", says: "Ovde ide kampanja" },
  control: { n: 13, name: "Van Novog Sada", says: "Za poređenje" },
  how: "Promet poredimo preko Vaših kasa, ne preko Meta izveštaja.",
  end: "Kraj februara: prvi signali. Druga kampanja tada tek kreće.",
};
export const KPIS = [
  "Iskorišćeni kodovi po radnji",
  "Posete Interaktivnom Katalogu",
  "Članovi Viber zajednice",
  "Prodaja artikala sa akcije",
  "Doseg i pregledi videa u Novom Sadu",
];

/* ------------------------------------------------------------------------ */
/* What we need, what we decide, what happens this week                      */
/* ------------------------------------------------------------------------ */

/* Luka, 2026-12-02: the Apple / Google Play accounts stay off this list.
   `done` turns "Čeka" into "Stiglo" (it can also be tapped on the call). */
export const NEEDS: { label: string; detail: string; done?: boolean }[] = [
  {
    label: "Pristupi",
    detail:
      "Instagram, Facebook stranica, Meta Business Manager (Skeylo kao partner), sajt neto.rs i domen",
  },
  { label: "Originalni logo", detail: "I brend smernice, ako postoje" },
  {
    label: "Lista akcija svake nedelje",
    detail: "Sa redovnom i akcijskom cenom",
  },
  {
    label: "Promet po radnji iz kasa",
    detail: "I za oktobar–decembar, kao osnova za poređenje",
  },
  {
    label: "Termini za snimanje",
    detail: "I saglasnost zaposlenih za snimanje",
  },
  { label: "Kontakt IT tima", detail: "Bogdan, i sastanak o kasi i bazi" },
];

export const DECISIONS: { q: string; proposal?: string }[] = [
  {
    q: "Pravila za kod od 5%",
    proposal:
      "Jednom po kupcu ili uz minimalnu korpu (npr. 2.000 din), da popust ne pojede maržu.",
  },
  { q: "Ko šalje nedeljnu listu akcija, i do kog dana?" },
  { q: "Da li Viber zajednica već postoji, i ko je administrator?" },
  { q: "Tačan rok radova u pilot radnjama" },
  {
    q: "Šta radimo dok traje prelaz kase",
    proposal:
      "Kasir ručno unosi lični kod, a podaci stižu iz dnevnog izveštaja kase.",
  },
];

/* `who` are faces; `team` names a whole side instead. */
export const NEXT: {
  what: string;
  who: (NetoId | SkeyloId)[];
  team?: string;
  with?: string;
}[] = [
  { what: "Pristupi za Metu, Instagram i sajt", who: ["jovana"] },
  {
    what: "Sastanak sa IT-jem o kasi i bazi",
    who: ["pedja", "bogdan", "luka"],
  },
  { what: "Plan redizajna radnji", who: [], team: "Skeylo" },
  {
    what: "Termini za obilazak i snimanje pilot radnji",
    who: ["nina"],
    with: "sa poslovođama",
  },
];

/* ------------------------------------------------------------------------ */
/* Appendix: for Peđa and the IT team                                        */
/* ------------------------------------------------------------------------ */

export const STACK = ["React / Next.js", "Supabase", "Web + iOS + Android"];
export const IT_QUESTIONS = [
  "Koji sistem kase koristite danas, i može li da se poveže?",
  "Može li kasa da šalje ceo račun, ne samo da pita za popust?",
  "Plan B, ako prelaz kase ne dozvoljava poziv u realnom vremenu",
  "Radnja u svakoj transakciji već u V1, zbog poređenja 24 i 13 radnji",
  "Akcije u V1: naziv, slika, redovna i akcijska cena artikla",
  "Privatnost: saglasnost, politika privatnosti, brisanje naloga",
];

/* The four steps from Luka's second sketch, and when each one happens. */
export const OS_STEP_WHEN = [
  "Ove nedelje",
  "Decembar",
  "Posle IT sastanka",
  "V1 → V2 → V3",
];

/* Luka's sketches, cleaned up from the phone photos. */
export const SKETCHES = {
  mapa: {
    src: "/clients/neto/skica-kako-radi.webp",
    w: 1224,
    h: 1700,
    label: "Mapa: kako radi u praksi",
  },
  temelj: {
    src: "/clients/neto/skica-temelj-sistema.webp",
    w: 1509,
    h: 1700,
    label: "Temelj sistema i sledeći koraci",
  },
  kartica: {
    src: "/clients/neto/skica-bar-kod.webp",
    w: 1477,
    h: 867,
    label: "Bar kod: ID kupca + vreme → Code 128 → kasa → API",
  },
};
export type SketchInfo = (typeof SKETCHES)["mapa"];

/* ------------------------------------------------------------------------ */
/* Speaker notes, per slide id: N (or the bar's notes button) opens them in  */
/* a separate window that follows the deck. One line per point.              */
/* ------------------------------------------------------------------------ */

export const NOTES: Record<string, string> = {
  cover:
    "Dobrodošlica. Danas prolazimo ceo plan za 3 meseca, mesec po mesec.\nCena nije tema, dogovorena je sa Bojanom.",
  agenda:
    "Redosled: dogovor i cilj, tim i saradnja, plan po mesecima, radnje, marketing, tehnika, merenje, šta nam treba, sledeći koraci.\nTehniku danas kratko. Detalje prolazimo posebno sa Peđom i IT timom (dodatak na kraju).",
  dogovor:
    "Pilot je počeo 1. 12. Ciklusi idu od 1. u mesecu.\nPosle pilota: Standard ciklus, 3 talasa sadržaja i oglasa po ciklusu.\nAplikacija i ERP nisu projekat koji se završi: stalno se razvijaju.",
  cilj: "Tri cilja, ništa više.\nNe obećavamo brojke: prvih 90 dana je test.",
  tim: "Filip, Mihajlo i Luka su ravnopravni partneri.\nMihajlo snima po skriptama i vodi montažu do finalne verzije; reklame ne osmišljava, voditelj je model.\nPeđa: predlažemo ga za tehnički kontakt (kasa, sistem, aplikacija). Bogdan: potvrditi ulogu.",
  saradnja:
    "Sve ide kroz jednu WhatsApp grupu.\nNjihov posao: jednom nedeljno odobre plan. Sve ostalo radimo mi.\nIzveštaj svake nedelje, sa objašnjenjem, ne samo tabela. Kraj meseca: zajedno gledamo rezultate.",
  "tri-meseca":
    "Decembar temelj, januar proizvodnja i prva kampanja, februar drugi talas.\nKlik na mesec vodi na detalje.\nAko pitaju za Božić: prva Meta kampanja je u januaru (otvoreno pitanje, ne obećavati).",
  decembar:
    "Lista je Filipova, grupisanje je samo radi preglednosti.\nRadnje prvo: bez boljeg izgleda nema dobrog marketinga. Radovi do Nove godine.\nStrategija u decembru, da sadržaj u januaru ne kreće iz glave.",
  januar:
    "20 plaćenih + 20 organskih: skripta, snimanje, montaža.\nSnimamo u uređenim radnjama.\nWeb aplikacija: šta tačno ulazi još usaglašavamo (otvoreno pitanje).",
  februar:
    "Isti ritam, novih 20 + 20 i druga kampanja.\nU pilotu ukupno 40 kreativa za oglase, 40 organskih videa i 2 kampanje.",
  radnje:
    "Tri pilot radnje izabrala je Jovana. Fruškogorska je već obiđena i snimljena.\nNeto plaća materijal i radove, mi vodimo proces.\nZa svaku radnju pravimo AI 3D prikaz kako će izgledati posle, od pravih snimaka.",
  strategija:
    "Sadržaj u januaru izlazi iz istraživanja, ne iz glave.\nRedosled: istraživanje, avatari, uglovi, levak, ponuda.",
  katalog:
    "Jedna kampanja za ceo Novi Sad, ne radijus oko svake radnje.\nUšteda samo u odnosu na Netovu redovnu cenu, nikad u odnosu na druge lance.\nAkcije za Katalog dolaze iz ERP-a (V1). Lični barkod rešava deljenje jednog koda po grupama.",
  sadrzaj:
    "Formati iz prethodne strategije. Snimamo profesionalno, sa modelima i voditeljem.\nIdeje sa sastanka (Neto Bulk Paket, dostava) nisu potvrđene, ne pominjati kao plan.",
  "put-videa":
    "Jedno odobrenje nedeljno: plan i skripte. Posle toga sve ide kod nas.\nStatusi: za pisanje, zakazivanje, snimanje, montažu, upload na Metu, uploadovano.",
  aplikacija:
    "Prva verzija: nalozi, barkod bez interneta, kasa pita sistem, popust se sam obračuna, kupci u CRM-u.\nIdeje za kasnije: loyalty cena, notifikacije, kartica lojalnosti, SMS.",
  kartica:
    "Kod se menja na svakih 30 sekundi i pravi se na telefonu, zato radi bez interneta.\nKasa samo pita sistem da li kod važi i koliki je popust.",
  "erp-mapa":
    "V1 je u decembru: kupci, kodovi i akcije. Odmah služi marketingu.\nV2 i V3: koji mesec, još usaglašavamo.\nDarku se na sastanku 27. 11. najviše svideo ERP.",
  erp: "Primer ekrana, brojevi su izmišljeni.\nSvako vidi samo ono što njegova uloga dozvoljava.",
  sistem:
    "U centru je Neto sistem: web i aplikacija.\nMagacin i knjige sistem samo čita, u njihovoj bazi ništa ne menja.\nUslov: sastanak sa IT-jem, koji sistem koriste i da li može da se poveže.",
  merenje:
    "24 radnje gde ide kampanja naspram 13 van Novog Sada.\nPromet poredimo preko njihovih kasa, ne preko Meta izveštaja.\nKraj februara: prvi signali, ne konačan rezultat.",
  treba:
    "Najhitnije: pristupi i kontakt IT tima.\nPromet po radnji za oktobar–decembar je osnova za poređenje.",
  odluke:
    "Kod od 5%: bruto marža u diskontu je oko 20%, zato predlažemo pravilo (jednom po kupcu ili minimalna korpa).\nDodirom na odluku označiš je kao dogovorenu.",
  koraci: "Ko radi šta ove nedelje. Potvrditi zaduženja na pozivu.",
  dodatak: "Za Peđu i IT tim. Ovo prolazimo na posebnom sastanku.",
  skice: "Lukine skice, od kojih je sve krenulo.",
  temelj:
    "Model podataka: radnje, zaposleni, zadaci, kupci, lager, transakcije.",
  "os-koraci":
    "Lukin predlog koraka: sastanak sa IT-jem, temelj, veza sa kasom, ERP.\nNajbolje je poziv u realnom vremenu; ako ne može, čitanje ili izvoz.",
};
