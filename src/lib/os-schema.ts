// Jedan izvor istine za Skeylo OS, CRM i MCP server (skeylo.com/mcp).
// OS i CRM ga dobijaju kao window.OS_SCHEMA kroz /os/env.js, MCP ga uvozi direktno.
// Nova faza, format ili tip perioda se dodaje samo ovde: pojavi se u OS-u, u CRM-u i u
// Claude-u (os_info), bez izmene MCP alata.
//
// version: verzija baze za koju je ovaj kod pisan. Svaka migracija koja menja kolekcije,
// polja ili os.mcp_* funkcije podiže i os.schema_version() u bazi i ovaj broj, u istom
// commitu. Ako je baza novija od koda, MCP odbija upis dok se ne ažurira (docs/os/MCP.md).

export const OS_SCHEMA = {
  version: 1,

  /* faze skripte (scripts.status), redom kroz pipeline.
     name = naziv u OS-u, client = naziv za klijenta u CRM-u, color = boja oznake u OS-u,
     hint = ko radi (engleski, za uputstvo MCP v2) */
  statuses: [
    {
      id: "write",
      name: "To Write",
      client: "Pisanje",
      color: "#a39a90",
      hint: "Filip writes",
    },
    {
      id: "schedule",
      name: "To Schedule",
      client: "Zakazivanje",
      color: "#e0679a",
      hint: "Nina plans",
    },
    {
      id: "record",
      name: "To Record",
      client: "Snimanje",
      color: "#5b9cf0",
      hint: "Mihajlo shoots",
    },
    {
      id: "edit",
      name: "To Edit",
      client: "Montaža",
      color: "#e3b341",
      hint: "Mihajlo edits",
    },
    {
      id: "upload",
      name: "To Meta Upload",
      client: "Za objavu",
      color: "#a98bff",
    },
    {
      id: "uploaded",
      name: "Meta Uploaded",
      client: "Objavljeno",
      color: "#4fbf7f",
      hint: "Filip uploaded to Ads",
    },
  ],

  /* Otkazana skripta (scripts.status = "canceled"). Nije faza i nije kolona: stoji van
     `statuses`, pa ne ulazi ni u jedan brojač faza. Uz status se čuvaju canceledFrom (faza),
     canceledOrder (mesto u koloni), canceledBy i canceledAt; vraćanje ih prazni.
     Klijent je ne vidi (docs/os/otkazane-skripte.sql). */
  canceled: { id: "canceled", name: "Otkazano", color: "#c98a80" },

  /* format skripte (scripts.format) */
  formats: [
    { name: "Sales Video", color: "#d08a55" },
    { name: "Skit", color: "#4fbf7f" },
    { name: "Static Image", color: "#4fb5bf" },
    { name: "Carousel", color: "#5b9cf0" },
    { name: "Montage", color: "#8a8ff0" },
    { name: "Short Movie", color: "#e0675b" },
    { name: "POV", color: "#e0679a" },
  ],

  /* tipovi perioda klijenta (items.type). quarter (od 2027, ILS) grupiše mesece: mesec ima
     parentId = kvartal (public/os-app/quarters.js) */
  periodTypes: ["month", "quarter", "cycle", "platform", "project"],

  /* fiksni kurs za sabiranje EUR i RSD u Skeylo Finance */
  eurToRsd: 117.2,
} as const;

export type OsStatus = (typeof OS_SCHEMA.statuses)[number];
export type OsStatusId = OsStatus["id"];

/* Kolekcije u os.docs (col). MCP čita i piše samo kroz ova imena. */
export const OS_COLS = {
  clients: "clients",
  items: "items", // periodi: meseci, kvartali, ciklusi, platforma, projekti
  scripts: "scripts",
  comments: "comments", // komentari klijenta na skripte
  creatives: "creatives",
  creativeComments: "creativeComments", // komentari klijenta na kreative
  creativeNotes: "creativeNotes", // beleške tima, klijent ih ne vidi
  schedules: "schedules", // rasporedi snimanja (samo imena modela)
  reports: "reports",
  reportChunks: "reportChunks",
  tasks: "tasks",
  notes: "notes", // stranice General-a (glavni, projekta ili meseca)
  ledger: "ledger", // Skeylo Finance
  finances: "finances", // stara podela meseca (čita se uživo)
  expenses: "expenses", // stari troškovi (čita se uživo)
  models: "models", // samo ime ide kroz MCP, nikad telefon ni Instagram
  entities: "entities", // scene dana snimanja (Cockpit)
  dayItems: "dayItems", // pauze i prevoz na danu snimanja
  days: "days", // dan snimanja (id = datum): orgDone
  noteFolders: "noteFolders", // folderi u General-u
  files: "files", // fajlovi u General-u (os-assets)
  angles: "angles", // uglovi skripti po klijentu
  goals: "goals", // Top Goals (bez clientId = timski; sa clientId + periodId = cilj kvartala klijenta)
  cpages: "cpages", // stranice o klijentu (Client Platform)
  leads: "leads", // prodajni leadovi Skeylo-a (kontakti ne idu kroz MCP)
  meetings: "meetings", // sastanci sa klijentom (ILS: utorkom u 18h); klijent ih ne vidi
  meetingNotes: "meetingNotes", // note-ovi za sastanak (autor: član tima ili "karter")
  orgTasks: "orgTasks", // Daily/Weekly Organisation: lični taskovi, vidi ih samo vlasnik (privateTo)
} as const;

/* Ove kolekcije MCP nikad ne čita ni piše. */
export const OS_NEVER = ["vault"] as const;

/* Veličina dela HTML izveštaja (reportChunks), ista kao u OS-u (app.js CHUNK). */
export const REPORT_CHUNK = 80000;
