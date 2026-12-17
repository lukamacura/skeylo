# ADR 0001 · Kalendar: lične obaveze, snimanja i konflikti u postojećem `os.docs`

Datum: 17. 12. 2026 · Status: predloženo (migracija `os_kalendar` još nije primenjena) · Specifikacija: Mihajlov prompt „Skeylo OS kalendar“ (17. 12. 2026)

## Kontekst

Specifikacija predlaže nove tabele (`calendar_events`, `calendar_event_attendees`, `calendar_conflicts`, `user_calendar_settings`, `schedule_crew`). Skeylo OS danas ima jednu tabelu `os.docs(col, id, data jsonb, v)`. Kroz nju idu svi upisi (RPC `doc_set`/`doc_update`/`doc_delete`), realtime, keš u IndexedDB-u, `privateTo` privatnost, MCP v2 (`os.mcp_write2`, undo 24 h, `os.mcp_log`) i Telegram okidači. Već postoje i:

- **sastanci**: `tasks` sa `kind: "event"`, `start`/`end`, `assignees`;
- **snimanje**: snimajući dan je skup `entities` (scene) istog datuma, uz `dayItems` (prevoz, pauze) i `days/{datum}` (`orgDone` kad Nina završi organizaciju);
- **Cockpit**: Ninin ekran, koji već ima mesečni kalendar i planer dana.

## Odluka

1. **Nema novih tabela.** Kalendar dobija četiri kolekcije u `os.docs`:
   - `cal/{id}`: lična obaveza. Vidi je samo vlasnik (RLS `docs_read` uz `privateTo = owner`), a upisuje samo vlasnik (okidač `os.cal_guard`).
   - `calBusy/{id}`: projekcija iste obaveze za tim. Kod `busy_only` je bez naslova, opisa i lokacije (`masked: true`). Kod `team` ima detalje. `private_hidden` i otkazane obaveze nemaju red. Pravi je samo okidač `os.cal_on_doc`.
   - `calConflicts/{osoba.datum.događaj.instanca}`: materijalizovani konflikti. Pravi ih `os.cal_sync` u istoj transakciji kao izmena; vlasnik ih potvrđuje kroz `os.cal_ack`.
   - `calCfg/team` i `calCfg/{slug}`: podešavanja tima (podrazumevana ekipa, buffer, dan snimanja, dani snimanja, organizator) i lična podešavanja (radno vreme, podrazumevana privatnost, tihi sati, dozvola za AI upis).
2. **Sastanak ostaje task** (`kind: "event"`), uz dodato polje `rsvp: {slug: {r, at, via, comment}}`. Pozvani su `assignees`, a organizator je `createdBy`. Postojeći Telegram poziv (`tg.on_task`) radi kao i do sada.
3. **Snimanje ostaje u rasporedu.** Kalendar ga samo projektuje: interval je od početka prve stavke sa vremenom (scena, prevoz, pauza) do kraja poslednje. `schedule_crew` je `days/{datum}.crew`, a bez njega važi podrazumevana ekipa tima. Konflikte i obaveštenja pravi samo završen dan (`orgDone`). Dan u pripremi se u Cockpitu vidi kao nacrt.
4. **Jedan domenski sloj**: `public/os-app/calcore.js` (UMD). Pokriva zone i DST, RRULE (podskup RFC 5545), instance, zauzetost, konflikte, predlog termina, privatnost i izmene serije. Koriste ga i OS (`window.SKCalCore`) i MCP (`src/lib/os-mcp2/calendar.ts`). SQL u migraciji ponavlja samo ono što baza mora sama da radi: ponavljanja, snimanja i konflikte (`os.cal_*`). `tests/kalendar` proverava da JS i SQL daju iste rezultate na nasumičnim pravilima i istim podacima.
5. **Vreme**: lične obaveze čuvaju zidno vreme (`YYYY-MM-DDTHH:MM`) i IANA zonu, a celodnevne čuvaju datume (`endDate` ekskluzivan). Ponavljanja se računaju u zoni događaja, pa teretana u 19:00 ostaje u 19:00 posle promene vremena. Sat koji ne postoji pomera se na prvi validan, a od dva ista sata uzima se prvi.
6. **Obaveštenja**: `os.cal_tick()` (pg_cron, svaki minut) radi debounce od 2 minuta, grupiše poruke po osobi i danu i poštuje tihe sate (osim kad je snimanje za manje od 12 h). Poruke idu u postojeći `tg.out` sa segmentom `dm`. Lične Telegram poruke su isključene (`tg.cfg cal_dm = 'off'`) dok n8n nema granu za `dm`; do tada se sve vidi u OS-u.
7. **MCP**: 11 alata `calendar_*` u MCP v2. Upisi idu kroz `os.mcp_write2`, koji migracija proširuje kolekcijom `cal`, pa undo i log rade kao za sve ostalo. Supabase OAuth tokeni nemaju sopstvene scope-ove, pa ulogu `calendar:write` igra lično podešavanje `calCfg/{slug}.mcpWrite`, podrazumevano isključeno. Čitanje i free-busy su uvek dozvoljeni.

## Posledice

- OS, keš, realtime, undo, MCP log i Telegram rade bez ikakvih izmena u infrastrukturi.
- Migracija samo dodaje. `os.schema_version()` ostaje 1, pa OS i MCP ne moraju zajedno na deploy. Stari kod ne zna za `cal` i ništa ne gubi.
- Privatnost drže baza (RLS i čuvar) i projekcija. UI i MCP nikad ne dobiju tuđ naslov `busy_only` obaveze, jer im ga baza ne šalje.
- Zauzetost se računa u JS-u nad `calBusy` (ceo tim čita). Za 4 do 10 ljudi to je trenutno; za stotine ljudi trebala bi indeksirana tabela.
- Pre migracije OS ne nudi upis obaveza: `calCfg/team` postoji tek posle nje. Bez toga bi `cal` zapis bio vidljiv celom timu, jer stari `docs_read` ne štiti kolekciju `cal`.

## Razmotreno i odbačeno

- **Nove relacione tabele iz specifikacije**: zahtevale bi drugi put za realtime, keš, undo, MCP i Telegram, a dobili bismo samo SQL upite koji nam za ovaj obim ne trebaju.
- **Snimanje kao red u `calendar_events`**: to bi bio dupli izvor istine. Projekcija iz rasporeda se ne može razići sa rasporedom.
- **Konflikti samo kao upit (view)**: badge, Cockpit, Telegram i status „video sam“ traže zapis sa stanjem, pa se konflikti materijalizuju.
