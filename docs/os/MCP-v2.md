# Skeylo OS MCP v2

Specifikacija: Filipov dokument "Skeylo OS MCP v2: prompt za Lukin Claude" (16. 12. 2026).
Ovaj spisak je napravljen iz koda (`src/lib/os-mcp`, `docs/os/mcp.sql`, `public/os-app`, `public/crm-app`)
i iz stvarnih polja u `os.docs` 17. 12. 2026. Broj u zagradi je broj zapisa u bazi.

Kalendar (lične obaveze, free-busy, konflikti sa snimanjem) ima posebnih 11 alata `calendar_*` (`src/lib/os-mcp2/calendar.ts`); opis je u `docs/kalendar/README.md`.

Oznake: **W** upisivo, **R** samo čitanje, **H** skriveno (nijedan alat ga ne vraća), **K** klijent vidi u CRM-u.
General klijenta (nav_v2, 21. 12. 2026): `page`, `page_folder` i `file` imaju izveden `client`
(iz prostora: `k:<klijent>` ili period klijenta) i `month` = efektivni mesec 'YYYY-MM': ručni `month` >
mesec prostora > `createdAt` (Europe/Belgrade); podstranica ide sa glavnom stranom, a stavka u kvartalu,
ciklusu ili projektu nema mesec. `where {client, month: "current" | "YYYY-MM", pinned}`; podrazumevano od
najnovijeg (`createdAt`). `os_create page {client, title}` bez `space` pravi stranicu u Generalu klijenta
sa `month` = tekući mesec. Upis `month` ne menja prostor, pa ni ono što klijent vidi u portalu.
Isto računa OS u `public/os-app/general.js`.

Sistemska polja su svuda R: `id`, `createdAt`, `createdBy`, `updatedAt`, `updatedBy`, `v`.

| Entitet                   | Kolekcija                                | W                                                                                                       | R                                          | H                                         | K                           | Pravi / briše                                                  |
| ------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ----------------------------------------- | --------------------------- | -------------------------------------------------------------- |
| `client`                  | `clients` (4)                            | name, color, order                                                                                      | kind, logo                                 |                                           | ime                         | pravi (uz "Client Platform" i tekući mesec, kao OS) / ne briše |
| `period`                  | `items` (17)                             | title, year, month, order; type samo pri pravljenju                                                     | clientId, fcFolders                        |                                           | naziv                       | pravi / ne briše                                               |
| `script`                  | `scripts` (199)                          | title, status, format, angle, location, props, models (imena), text (Markdown ↔ `body`), period, order | modelNames (puni se sam), md, mdSig        |                                           | title, status, text, format | da / da, sa komentarima                                        |
| `comment`                 | `comments` (14) + `creativeComments` (4) | resolved                                                                                                | text, authorName, quote, before, after, at | authorUid                                 | sve                         | ne / ne                                                        |
| `creative`                | `creatives` (51)                         | title, order, folderId, v (verzija), period                                                             | kind, files, poster                        |                                           | sve                         | ne (fajlovi kroz OS) / da, sa komentarima i beleškama          |
| `creative_note`           | `creativeNotes` (0)                      | text                                                                                                    |                                            |                                           | nikad                       | da / da                                                        |
| `shoot` (scena)           | `entities` (21)                          | name, date, start, duration, location, models, props, color, scriptId, shot                             | blocks, blockTexts, shotAt, shotBy         |                                           | kroz raspored               | da / da                                                        |
| `shoot_item` (pauza, put) | `dayItems` (5)                           | date, start, duration, label, kind                                                                      |                                            |                                           | kroz raspored               | da / da                                                        |
| `shoot_day`               | `days` (3)                               | orgDone (okida Telegram i kalendar)                                                                     | orgDoneAt, orgDoneBy                       |                                           |                             | ne / ne                                                        |
| `schedule`                | `schedules` (4)                          | ništa: server ga preračunava posle izmene scena                                                         | sve                                        |                                           | raspored u CRM-u            | sam                                                            |
| `report`                  | `reports` (18) + `reportChunks` (26)     | title, loom, href, html (deli se na delove), period                                                     | size, chunks                               |                                           | sve                         | da / da, sa delovima                                           |
| `task`                    | `tasks` (90)                             | title, due ili start/end, assignees, done, client, project                                              | kind (sam), doneAt, doneBy                 | call (kontakt sa /sastanak)               |                             | da / da                                                        |
| `page`                    | `notes` (112)                            | title, icon, md, folderId, parentId, space, privateTo (samo `me`), month, pinned (+pinnedAt)            | client i month (izvedeni, nav_v2)          |                                           | ne                          | da / da                                                        |
| `page_folder`             | `noteFolders` (18)                       | name, color, parent, space, privateTo, month, pinned (+pinnedAt), kind (default, invoices)              | client i month (izvedeni, nav_v2)          | share (javni link)                        | u mesecima od 12/2026       | da / da                                                        |
| `file`                    | `files` (120)                            | name, folderId, space, privateTo, month, pinned (+pinnedAt)                                             | url, size, type, w, h, dur, client         | blob, thumbBlob                           | u mesecima od 12/2026       | ne (upload kroz OS) / da                                       |
| `finance`                 | `ledger` (24)                            | kind, amount, cur, date, year, month, period, client, note, who                                         | invoiceId, invoiceNo, fkKlijent            |                                           |                             | da / da                                                        |
| `finance_old`             | `finances` (4), `expenses` (0)           |                                                                                                         | sve                                        |                                           |                             | ne / ne                                                        |
| `angle`                   | `angles` (20)                            | name, pain, sell, order                                                                                 | clientId                                   |                                           |                             | da / da                                                        |
| `goal`                    | `goals` (3)                              | title, current, target, deadline, done                                                                  |                                            |                                           |                             | da / da                                                        |
| `client_page`             | `cpages` (7)                             | title, icon, body                                                                                       | clientId                                   |                                           |                             | da / da                                                        |
| `lead`                    | `leads` (23)                             | name, stage, nextStep, nextDate, owner, notes, companyWall                                              | log, stageAt, closedAt                     | phone, email, instagram, tiktok (predlog) |                             | da / da                                                        |
| `model`                   | `models` (16)                            |                                                                                                         | name                                       | phone, instagram, photo                   | ime u rasporedu             | ne / ne                                                        |
| `team`                    | `os.people`                              |                                                                                                         | slug, name, role                           | user_id                                   |                             | ne / ne                                                        |
| `log`                     | `os.mcp_log`                             |                                                                                                         | sve                                        |                                           |                             | ne / ne                                                        |

Van registra: `vault` (ceo), fakture i predračuni (prave tabele `os.fakture` …).

## Gde se kod ne slaže sa specifikacijom (odluke)

- **Brisanje.** OS, CRM i Telegram ne znaju za `deletedAt`, pa bi meko obrisan zapis i dalje bio vidljiv
  (i klijentu). v2 zato stvarno briše, kao v1, a ceo zapis sa decom čuva u `os.mcp_undo`: `os_undo` ga vraća
  24 sata, posle toga se vraća ručno iz `ops[].before`.
- **Upis svega traži migraciju.** `os.mcp_write` dozvoljava samo 8 kolekcija i koristi ga v1. v2 zove novu
  funkciju `os.mcp_write2` (`docs/os/mcp-v2.sql`, migracija `os_mcp_v2`), pa v1 radi bez prekida, a
  `os.schema_version()` ostaje 1.
- **"Novo polje bez izmene MCP koda."** Zapisi su jsonb bez definicije tabela, pa registar živi u kodu
  (`src/lib/os-mcp2/registry.ts`). Faze, formati i tipovi perioda dolaze iz `src/lib/os-schema.ts` i pojave se
  sami; novo polje je jedan red u registru.
- **Raspored snimanja.** Ono što spec zove `schedule` su scene (`entities`), pauze (`dayItems`) i dani (`days`).
  `schedules` je izveden zapis za CRM: v2 ga preračunava na serveru u istom upisu
  (`src/lib/os-mcp2/schedule.ts`, isti algoritam kao `schSyncOne` u OS-u).
- **Kontakti.** Telefoni i mejlovi leadova i modela ne idu kroz MCP (modeli: samo ime).
- **Indeksi.** Cela baza ima oko 1.300 zapisa, pa indeksi za filtere ne trebaju.

## Sporedni efekti koji ostaju sami od sebe

Telegram okidači su u bazi (`docs_tg`, `creatives_tg`, `days_tg`), a `docs_cascade` briše komentare skripte,
komentare i beleške kreative i delove izveštaja. Važe za svaki upis, pa i za v2.

## os_get u delovima (v2.1, 18. 12. 2026.)

Problem: dug tekst se tiho sekao. Limit je bio u našem kodu, ne na platformi: `fit()` u
`src/lib/os-mcp2/tools.ts` je ceo JSON odgovora jednog zapisa sekao na 20.000 znakova
(`s.slice(0, 20000)`, bez oznake i sa nezatvorenim JSON-om), a kod više zapisa svaki dug tekst
na 4.000. U `os.mcp_log` je 5 od 118 `os_get` poziva za stranice stalo tačno na 20.000.

Sada (`src/lib/os-mcp2/parts.ts`, testovi `npm run test:delovi`):

- `part` (od 1, podrazumevano 1), `max_chars` (2.000–60.000, podrazumevano 20.000),
  `outline` (true = samo naslovi sa veličinom i delom). Važi za svako dugo tekstualno polje.
- Tekst do `max_chars` izlazi kao ranije, bez footera. Duži se deli na delove; deo zajedno sa
  footerom nikad ne prelazi `max_chars`. Granice: ispred naslova, posle `---`, posle praznog
  reda, kraj rečenice, kraj reda; nikad u reči, linku/slici, `**boldu**`, HTML tagu ili redu
  tabele. Izveštaj (HTML): ispred `<h1>`–`<h3>`, posle `<hr>`, `</p>`, `</div>`, `</li>`.
- Footer: `[part 1/3 · chars 1–19500 of 47312 · next: os_get(entity="page", ids=["abc12345"], part=2) · sections: "USPs" (p1), "Web Page" (p3)]`,
  posle poslednjeg dela `next: end`. Preko 12 naslova: samo naslovi iz tog dela i
  `+N more, outline=true for all`.
- `section`: prvo naslov (bez dijakritika, i deo naslova; podnaslov unutar pogođene sekcije
  ne pravi dvosmislenost), pa fraza kao ranije. Više naslova → greška sa kandidatima.
  Footer: `[section "Customer Avatar" · 12450 chars · prev: "Irresistible Offer" · next: "Web Page"]`;
  duga sekcija se lista sa `part`.
- Više zapisa: zajedno najviše ~60.000 znakova; ako treba, `max_chars` se smanji za sve
  (najmanje 2.000) i upiše u `next` poziv svakog polja.
- Odgovor `os_get` se više nikad ne seče; preko 200.000 znakova (npr. ogroman `include`) je
  greška sa uputstvom.
- `os.mcp_log.args` (migracija `docs/os/mcp-log-args.sql`) beleži part/outline/section/max_chars.

## Kod

| Deo                                  | Fajl                                                                                             |
| ------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Ruta                                 | `src/app/mcp/route.ts`, metapodaci `src/app/.well-known/oauth-protected-resource/(mcp/)route.ts` |
| Server, uputstvo, merenje            | `src/lib/os-mcp2/server.ts` (nizak nivo SDK-a: šeme tačno kako su napisane, bez `$schema`)       |
| 9 alata, `os_overview`, `os_files`   | `src/lib/os-mcp2/tools.ts`                                                                       |
| Registar (23 entiteta)               | `src/lib/os-mcp2/registry.ts`                                                                    |
| find/get/create/update/delete        | `src/lib/os-mcp2/engine.ts`                                                                      |
| Imena umesto id-jeva, keš 60 s       | `src/lib/os-mcp2/ctx.ts`                                                                         |
| Deo teksta (`text_edits`, `section`) | `src/lib/os-mcp2/text.ts`                                                                        |
| Baza                                 | `docs/os/mcp-v2.sql`                                                                             |

Migracija `os_mcp_v2` je primenjena 17. 12. 2026.

Upis: sve izmene jednog poziva idu u jedan `os.mcp_write2` (jedna transakcija, jedan undo token). Svaka izmena
postojećeg zapisa nosi `expect_v`: ako je neko u OS-u u međuvremenu menjao isti zapis, MCP ponovo pročita i
ponovi (do 3 puta), pa izmena iz OS-a ne nestaje. Svaki poziv alata ostavlja red `call` u `os.mcp_log` sa
trajanjem (`ms`) i veličinom odgovora (`chars`).

## Povezivanje

v2 je od 17. 12. 2026 na glavnoj adresi `https://www.skeylo.com/mcp` (konektor "Skeylo OS"); stari alati su
obrisani, a postojeći konektori rade bez ponovnog povezivanja (novi chat dobija nove alate). Adresa `/mcp-v2` iz
vremena provere je uklonjena, pa konektor "Skeylo OS v2" treba obrisati u Claude-u.

Posle Filipove provere u Claude-u (17. 12.): uputstvo servera navodi duga tekstualna polja (tekst skripte je
`text`, ne `body`), a `os_undo` kaže šta je uradio: `removed` za poništeno pravljenje, `restored` za vraćeno
obrisano ili izmenjeno.

## Merenje (17. 12. 2026)

Čitanje na pravim podacima (Lukin nalog, iz Novog Sada, sa proverom prijave). Upis na kopiji baze u memoriji
(nijedan test nije pisao u produkciju).

| Zadatak                                 | v1                                                 | v2                                      | Cilj       |
| --------------------------------------- | -------------------------------------------------- | --------------------------------------- | ---------- |
| Definicije na početku svakog chata      | 21.280 znakova (28 alata, sa `$schema`)            | 6.794 (9 alata)                         | < 11.000   |
| "Šta je danas na redu?"                 | 1 poziv, 2.866                                     | 1 poziv, 810                            | < 1.200    |
| "Koje ILS skripte su u To Meta Upload?" | 1 poziv, 10.865                                    | 1 poziv, 812                            | < 900      |
| "Koliko skripti po fazama?"             | 3 poziva, 15.295 (ILS odsečen na 50)               | 1 poziv, 97                             | < 300      |
| 5 skripti                               | 5 poziva                                           | 1 poziv                                 | 1          |
| "3 skripte u To Record"                 | 1 poziv                                            | 1 poziv, odgovor 82                     | < 150      |
| "Termometar hook"                       | 3 poziva, 6.007 pročitano + ceo tekst poslat nazad | 3 poziva, 520                           | 3, < 1.500 |
| Task za Mihajla                         | 1 poziv                                            | 1 poziv                                 | 1          |
| Otvori januar 2027 za ILS               | nema alata                                         | 1 poziv                                 | 1          |
| Snimanje četvrtak → petak               | nema alata                                         | 2 poziva (raspored za CRM se preračuna) | 2          |
| Undo brisanja                           | 1 poziv                                            | 1 poziv                                 | 1          |

Brzina: `os_find` i `os_get` 0,25–0,40 s sa topla keš memorijom (cilj 0,5 s), `os_overview` 0,7 s.
Upis 50 skripti u bazi: 54 ms (`os.mcp_write2`), undo tih 50: 27 ms. Zastareo `expect_v` se odbija, vault i
models se ne mogu upisati (proveravano u transakciji koja se poništava, posle migracije).
`text_edits` na 30 pravih skripti: svih 30 menja samo traženi deo i u `md` (OS) i u `body` (CRM), boje i
formatiranje ostaju, č ć š ž đ ostaju, `mdSig` odgovara.

## Lista provere

- [x] Klijentski nalog ne može da se poveže (isti `authenticate` kao v1: nije u `os.people` → 403; bez tokena 401 sa metapodacima za `/mcp`).
- [x] Vault i kontakti modela ne izlaze ni kroz `fields`, `include`, `q` ni `where` (greška ili samo ime).
- [x] Upis polja koje nije upisivo daje grešku sa listom upisivih.
- [x] 50 skripti sa jednim lošim redom ne upisuje ništa i kaže "Row 38: …".
- [x] Brisanje skripte pa undo vraća skriptu sa komentarima; drugi undo se odbija.
- [x] `updatedBy` je "Luka (Claude)" i postoji red u `os.mcp_log` (kopija baze).
- [x] Task napravljen kroz `os.mcp_write2` ide na Telegram (`tg.out` +1, vrsta task; proveravano u transakciji koja se poništava).
- [x] Promena faze se vidi u CRM-u (faza se čuva kao id, CRM čita isti `os.docs`).
- [x] Nova faza ili polje iz `os-schema.ts` se pojavi u `os_schema` bez izmene MCP koda.
- [ ] U Claude-u: da li `os_update` i `os_undo` (destructiveHint) traže potvrdu svaki put. Ako tim to ne želi,
      staviti `destructiveHint: false` u `src/lib/os-mcp2/tools.ts`.
