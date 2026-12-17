# Skeylo OS · Kalendar

Lične obaveze za svakog člana tima, snimanja u istom kalendaru, Ninin pregled ekipe u Cockpitu, konflikti sa pravilom „snimanje ima prednost“ (upozorava, nikad ne blokira) i 11 MCP alata. Specifikacija je Mihajlov prompt od 17. 12. 2026. Odluka o modelu je u [ADR 0001](../adr/0001-kalendar.md), a otvorena pitanja u [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md).

## Gde je šta

| Fajl                                        | Šta                                                                                                                                                                                                 |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public/os-app/calcore.js`                  | Domenski sloj za OS i MCP: zone i DST, RRULE, instance, zauzetost, konflikti, predlog termina, privatnost, izmene serije                                                                            |
| `public/os-app/kalendar.js`, `kalendar.css` | Stranica Kalendar (Dan / Nedelja / Mesec / Agenda), editor obaveze, podešavanja, Cockpit (free-busy mreža, status ekipe, predlog termina, otvoreni konflikti, heatmap meseca), ekipa u planeru dana |
| `public/os-app/app.js`, `index.html`        | Povezivanje: nove kolekcije, rute `#cal` / `#cal~datum`, ekipa u planeru dana, izbor vremena i čuvanje entiteta više ne blokiraju kad je ekipa zauzeta                                              |
| `docs/kalendar/kalendar.sql`                | Migracija `os_kalendar` (RLS, čuvar, projekcija, konflikti, `cal_ack`, `cal_tick` + pg_cron, `mcp_write2` sa kolekcijom `cal`)                                                                      |
| `src/lib/os-mcp2/calendar.ts`               | 11 alata `calendar_*` u MCP v2 (`tools.ts` ih uključuje, uputstvo servera ima deo CALENDAR)                                                                                                         |
| `tests/kalendar/`                           | `core.test.mjs` (domen), `sql.test.mjs` (migracija u PGlite-u, JS = SQL), `mcp.spec.mjs` + `fake-db.mjs` (MCP nad lažnom bazom sa demo podacima)                                                    |

## Puštanje

Redosled nije bitan za ispravnost: migracija samo dodaje, a OS bez nje ne nudi upis obaveza. Preporuka je ovaj redosled:

1. **Migracija.** Pregledaj `docs/kalendar/kalendar.sql` i primeni je kao `os_kalendar` na projektu `genqnvmmykoztpkzrkbo`. Na kraju sama radi `os.cal_resync()` i upisuje `calCfg/team`.
2. **Kod.** Push na `main` (Vercel). Posle deploy-a treba osvežiti otvorene OS tabove.
3. **Podešavanja.** Svako u Kalendar > Podešavanja upisuje radno vreme, podrazumevanu privatnost i tihe sate. Ko želi da Claude piše u njegov kalendar, uključuje „AI agent sme da upisuje i menja moj kalendar“. Nina u podešavanjima tima (zupčanik u Cockpitu) proverava podrazumevanu ekipu, buffer i dan snimanja.
4. **Claude.** Novi chat dobija 11 novih alata. Ako se ne pojave, osveži Skeylo OS konektor u Claude podešavanjima.

Gašenje u hitnom slučaju:

- `OS_MCP_WRITE=0` na Vercelu gasi sve MCP upise, i kalendarske.
- `update tg.cfg set v = 'off' where k = 'cal_dm'` gasi lične Telegram poruke.
- `select cron.unschedule('cal-tick')` gasi sva kalendarska obaveštenja.

## Telegram

Lične poruke (konflikt sa snimanjem, „konflikt rešen“, podsetnici, Nini „upisao obavezu tokom snimanja“ kad je hard i manje od 48 h) idu kroz postojeći `tg.out` sa `segment = 'dm'` i `chat_id` = Telegram id osobe. **Isključene su** (`tg.cfg cal_dm = 'off'`), jer n8n danas sve što nije `skeylo` šalje u ILS grupu. Da se uključe:

1. **n8n.** U workflow-u Webhook → If → Telegram, pre postojećeg If-a, dodaj If `{{ $json.body.segment }}` **is equal to** `dm`:
   - **true**: Telegram node (bot Sluga) sa Chat ID `{{ $json.body.chat_id }}`, Text `{{ $json.body.text }}`, Parse Mode HTML.
   - **false**: postojeći If (skeylo / ILS) kao do sada.

   Posle izmene pošalji probnu poruku sa `segment` `dm` sebi, pa sa `skeylo` i `ils`, kao u `docs/telegram/README.md`.

2. **Ljudi.** Svako u timskoj grupi pošalje `/ja ime` (puni `os.people.tg_user_id`) i jednom pritisne Start u privatnom chatu sa botom. Bez toga Telegram ne pušta botu da prvi piše.
3. **Uključivanje.** `update tg.cfg set v = 'on' where k = 'cal_dm';`

Poruke se šalju 2 minuta posle Ninine poslednje izmene dana, po jedna po osobi i danu. U tihim satima (podrazumevano 22–08) čekaju, osim ako je snimanje za manje od 12 h. Uz poruku ide i Ninina „Poruka pogođenima“ iz planera dana. Mihajlo u svojoj poruci vidi svoj naslov obaveze; treća osoba nikad ne dobije tuđ naslov.

## MCP

| Alat                            | Šta                                                                                                       |
| ------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `calendar_list_events`          | Događaji u opsegu (moji, nečiji ili `team`); tuđe privatno je „Zauzet“, `private_hidden` se ne vraća      |
| `calendar_get_event`            | Jedan događaj sa pozvanima, ponavljanjem, `version` i konfliktima; snimanje je `shoot_YYYY-MM-DD`         |
| `calendar_create_event`         | Lična obaveza, ili sastanak kad ima `attendees`; konflikt sa snimanjem ne blokira, vraća se u `conflicts` |
| `calendar_update_event`         | Izmena svoje obaveze ili sastanka; serija: `this` / `this_and_following` / `all`; `version`               |
| `calendar_delete_event`         | Brisanje (undo 24 h)                                                                                      |
| `calendar_freebusy`             | Zauzetost bez detalja, `summary` po osobi, `allFree`                                                      |
| `calendar_suggest_time`         | Predlog termina (snimanje ili sastanak)                                                                   |
| `calendar_respond_to_event`     | Odgovor na poziv                                                                                          |
| `calendar_list_conflicts`       | Konflikti (moji ili tima)                                                                                 |
| `calendar_acknowledge_conflict` | „Video sam“ / „ostavljam“                                                                                 |
| `calendar_day_overview`         | Ninin Cockpit u jednom pozivu                                                                             |

Svi upisi imaju `dryRun`, vraćaju `undo_token` (alat `os_undo`) i traže dozvolu iz podešavanja. Stvarni pozivi i odgovori za svaki alat su u [MCP-primeri.md](MCP-primeri.md).

## Testovi

```sh
# domen + migracija (PGlite; PGLITE_DIR = folder čiji node_modules ima @electric-sql/pglite) + MCP
PGLITE_DIR=/putanja/do/foldera npm run test:kalendar
```

- `core.test.mjs` (32): preklapanje, RRULE, DST (mart i oktobar), celodnevni, privatnost, rang predloga.
- `sql.test.mjs` (10): migracija u PGlite-u (`pg-stubs.sql` glumi Supabase), RLS i čuvar, tok Nina → konflikt → pomeranje → rešeno, `cal_tick` (debounce, grupisanje, DM, poruka pogođenima, rešeno), `mcp_write2`, i SQL = JS na nasumičnim pravilima.
- `mcp.spec.mjs` (17): svih 11 alata nad lažnom bazom. Pokriva privatnost (Luka ne vidi Mihajlov naslov ni preko `query`), `dryRun` = pravi upis, `version`, undo, serije, dozvole i postojeće alate.

Ništa od ovoga ne dira produkciju. Telegram se nikad ne testira na produkciji.

## Kriterijumi prihvatanja (§12)

| AC                                                                 | Stanje                                                                                                |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| 1 Obaveza u ≤ 3 klika, podrazumevano „Zauzet“                      | ✅ prevlačenje ili klik u nedelji, ili „+ Obaveza“; Enter čuva                                        |
| 2 Celodnevna 24.12. svima 24.12.                                   | ✅ datumi bez zone                                                                                    |
| 3 Serija sa izuzecima, „ovaj i sledeći“ deli seriju                | ✅                                                                                                    |
| 4 „Zauzet“ / `private_hidden` ne vidi i ne blokira                 | ✅ RLS + `calBusy`                                                                                    |
| 5 Teretana 19:00 posle promene vremena                             | ✅ test                                                                                               |
| 6 Status ekipe odmah                                               | ✅ računa se u pregledaču nad učitanim podacima (za 10 ljudi nije posebno mereno)                     |
| 7 Predloži termine za 6 h, klik otvara snimanje                    | ✅ do 5 predloga sa objašnjenjem; „Napravi snimanje“ upisuje ekipu i početak, pa otvara planer dana   |
| 8 Nina vidi naslov samo za `team`                                  | ✅                                                                                                    |
| 9 Snimanje preko obaveze se čuva bez blokade, uz spisak konflikata | ✅                                                                                                    |
| 10 Jedna Telegram poruka, „Video sam“ → acknowledged               | ⚠️ jedna poruka (test). „Video sam“ je u OS-u; dugme u Telegramu nije urađeno (vidi otvorena pitanja) |
| 11 Obaveza se ne menja sama                                        | ✅                                                                                                    |
| 12 Pomereno snimanje → `resolved_shoot_changed` + poruka           | ✅ test                                                                                               |
| 13 Dodir granica i `free` nisu konflikt                            | ✅ test                                                                                               |
| 14 Alati, imena, parametri                                         | ✅ opisi na engleskom (kao ceo MCP v2); `notifyAttendees` izostavljen                                 |
| 15 Luka ne menja tuđe i ne vidi tuđ naslov                         | ✅ test                                                                                               |
| 16 Undo 24 h, odbija posle tuđe izmene                             | ✅ test                                                                                               |
| 17 Audit                                                           | ⚠️ `os.mcp_log` + `os.mcp_undo` (pre) + `via`/`agent` na zapisu; nema ekrana za audit                 |
| 18 `dryRun` = isti konflikti, bez upisa                            | ✅ test                                                                                               |
| 19 Bez dozvole → `forbidden`                                       | ✅ dozvola je lično podešavanje, ne scope tokena                                                      |
| 20 Postojeći alati rade                                            | ✅ `os_*` nepromenjeni; definicije 10.764 znaka                                                       |
| 21, 22 Google                                                      | ❌ faza 5, nije rađena                                                                                |
| 23 Unit testovi                                                    | ✅                                                                                                    |
| 24 Tok Nina → konflikt → Telegram → pomeranje → rešeno             | ✅ u PGlite-u; pravi Telegram tek posle n8n grane                                                     |
| 25 Demo podaci                                                     | ✅ `tests/kalendar/fake-db.mjs` (dva snimanja u konfliktu); u produkcionu bazu se ne upisuje          |
