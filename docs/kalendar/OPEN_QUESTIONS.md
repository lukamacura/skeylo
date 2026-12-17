# Kalendar · otvorena pitanja i odluke

Gde specifikacija nije bila jasna ili se nije uklapala u OS, izabrao sam razumnu podrazumevanu vrednost. Sve ispod može da se promeni.

## Pitanja iz specifikacije (§15)

| #   | Pitanje                                        | Šta radi sada                                                                                                             |
| --- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1   | Da li Nina vidi detalje `team` obaveza i opis? | Da: naslov, lokaciju i opis. `busy_only` je i za nju samo „Zauzet“.                                                       |
| 2   | Buffer oko snimanja?                           | 30 min pre i posle, kao soft konflikt. Menja se u Kalendar > Podešavanja tima (`calCfg/team.bufferMin`).                  |
| 3   | Podrazumevana ekipa?                           | Mihajlo + Nina (`calCfg/team.defaultCrew`). Ekipa konkretnog dana je `days/{datum}.crew` (dugmad „Ekipa“ u planeru dana). |
| 4   | Radno vreme za snimanje?                       | 08:00–20:00, ponedeljak–subota.                                                                                           |
| 5   | Unos obaveza preko Telegram bota u fazi 2?     | **Nije urađeno.** Treba komanda u `os.tg_in` (npr. `/zauzet sutra 14-16 zubar`) i grana u n8n-u.                          |
| 6   | Google sinhro?                                 | **Nije urađeno** (faza 5, opciono). Predlog je ostao: prvo samo uvoz zauzetosti.                                          |

## Odluke koje sam doneo sam

**Model i uloge**

- **Nema novih tabela.** Sve je u `os.docs` (vidi [ADR 0001](../adr/0001-kalendar.md)).
- **Uloge.** OS nema polje za ulogu. Po specifikaciji je Nina organizator, a Mihajlo, Filip i Luka admini, pa svi vide Cockpit i konflikte celog tima. Organizator za obaveštenja je `calCfg/team.organizer` (`nina`).
- **Ekipa samo za deo dana** (`schedule_crew.from/to`) nije podržana: ko je u ekipi, zauzet je celo snimanje.
- **Dva snimanja iste osobe** (pravilo 7) ne mogu da se dese: u OS-u su svi entiteti jednog datuma jedno snimanje.
- **Dve lične obaveze koje se preklapaju** (pravilo 6) u nedeljnom prikazu stoje jedna pored druge, bez posebne oznake i bez obaveštenja.
- **Dan u pripremi** (`orgDone` nije postavljen) se vidi u Cockpitu i predlogu termina kao nacrt. Konflikte i poruke pravi tek „Završi organizaciju“, da Nina ne bi uznemiravala ekipu dok slaže dan.
- **Sastanci** su taskovi: nemaju ponavljanje ni celodnevni oblik. Vreme se čuva u beogradskoj zoni.

**Telegram**

- **Lične poruke su isključene** (`tg.cfg cal_dm = 'off'`). n8n danas sve što nije segment `skeylo` šalje u ILS grupu, pa bi lična poruka završila u grupi. Uputstvo za n8n je u [README](README.md#telegram). Do tada su obaveštenja samo u OS-u (badge, lista konflikata, Cockpit).
- **Poruka o konfliktu nema dugmad** [Pomeri] [Otkaži] [Video sam]. Ima link na `#cal`, gde je isto u jednom kliku. Za dugmad treba callback u `os.tg_in` (kao ✅/⏰ za taskove) i ista n8n grana.
- **Poziv na sastanak** koristi postojeću poruku za task. Dugmad [Prihvati] [Možda] [Odbij] su u OS-u i u MCP-u, ne u Telegramu.
- **Podsetnici** postoje samo kao Telegram (kad je `cal_dm` uključen). Podsetnik u OS-u (zvonce) i dnevni pregled u 08:00 nisu urađeni.

**MCP**

- **Opisi alata su na engleskom**, a specifikacija traži srpski. Ceo MCP v2 server je na engleskom od 16. 12. (Filipova specifikacija), pa sam pratio njega. Ako treba srpski, to su samo stringovi u `src/lib/os-mcp2/calendar.ts`.
- **Scope-ovi** `calendar:read/write/freebusy` ne postoje u Supabase OAuth tokenima. Ulogu `write` igra „AI agent sme da upisuje i menja moj kalendar“ u Kalendar > Podešavanja (`calCfg/{slug}.mcpWrite`, podrazumevano isključeno). Čitanje i free-busy su uvek dozvoljeni. Postojeći prekidač `OS_MCP_WRITE=0` gasi i kalendarske upise.
- **Brisanje** je pravo brisanje sa snimkom za undo (24 h), kao u celom MCP v2, a ne `deleted_at`.
- **`audit_id`** nije posebno polje. Svaki upis je red u `os.mcp_log` sa istim `undo_token`-om, a zapis nosi `via: "mcp"` i `agent: "Claude"`. Snimak „pre“ je u `os.mcp_undo`, „posle“ je sam zapis.
- **`version`** je `os.docs.v`: globalni brojač, ne 1, 2, 3. Ponaša se isto (`conflict_version` ako se ne slaže).
- **`notifyAttendees`** je izostavljen jer OS nema poruku o otkazanom sastanku. Brisanje sastanka ga samo briše.
- **Ograničenje broja poziva** (60 upisa/min) nije urađeno; MCP v2 ga nema ni za ostale alate.
- **`calendar_list_conflicts` sa `status: "open"`** vraća sve nerešene (open, acknowledged, dismissed), sa stvarnim statusom u svakom redu. Tako agent vidi i one koje je osoba već videla.
- **Konflikt nastao preko MCP-a** odmah dobija status `acknowledged` (`ackVia: "mcp"`), kao „Upiši svejedno“ u OS-u. Osoba je obavezu upisala svesno, a agent joj kaže da snimanje ima prednost.
- **Definicije alata** su sada 10.764 znaka za 20 alata (MCP v2 cilj je bio < 11.000 za 9 alata).

**Ostalo**

- **Audit u UI-u** (pregled istorije izmena) nije urađen. Podaci su u `os.mcp_log` i `os.mcp_undo` (MCP) i u `updated_by` / `via` na zapisu (OS).
- **Snimanje uvek nosi zonu `Europe/Belgrade`.** Ako jednom bude snimanja u drugoj zoni, treba polje zone na `days`.
- **Odlazak iz tima**: obaveze ostaju u bazi; free-busy prikazuje samo ljude iz `os.people`.
