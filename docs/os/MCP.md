# Skeylo OS MCP

Claude čita i piše u Skeylo OS preko alata, kao prijavljena osoba iz tima.
Adresa konektora: **https://www.skeylo.com/mcp** (sa `www`: `skeylo.com` vraća 307, a POST
preko preusmerenja nije pouzdan).

## Odgovori na "Pre početka"

- **Baza:** Supabase (projekat `genqnvmmykoztpkzrkbo`), ne Firebase. Isti projekat drži i ILS sajt (šema `public`).
- **Tabele:** OS i CRM su jedna tabela `os.docs (col, id, data jsonb, v)`; "tabele" iz specifikacije su kolekcije (`col`):
  `clients`, `items` (periodi: `month`, `cycle`, `platform`, `project`), `scripts`, `comments`, `creatives`,
  `creativeComments`, `creativeNotes`, `schedules`, `reports` + `reportChunks`, `vault`, `models`.
  Ostalo: taskovi = `tasks`; projekti = `items` sa `type: "project"`, a njihove stranice su `notes` sa `spaceId` = id projekta
  (stranice imaju i meseci, a glavni General je `spaceId: null`); finansije = `ledger` (Skeylo Finance) + stare `finances` i `expenses`.
  Fakture su prave tabele (`os.fakture` …) i MCP ih za sada ne vidi.
- **RLS:** uključen. Tim = red u `os.people` (Filip, Luka, Mihajlo, Nina) vidi sve osim tuđih privatnih stranica;
  klijent (`os.client_users`) vidi samo svoje i nikad `creativeNotes`. MCP ne dodaje nijedno pravilo za čitanje.
- **Hosting:** ruta `/mcp` u ovom Next.js projektu (Vercel), bez Edge Function-a.

## Delovi

| Šta                                                                                       | Gde                                                                                    |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Faze, formati, tipovi perioda, kurs, `version`                                            | `src/lib/os-schema.ts` (OS i CRM ga dobijaju kao `window.OS_SCHEMA` kroz `/os/env.js`) |
| MCP server v2 (stateless Streamable HTTP, `@modelcontextprotocol/sdk`)                    | `src/app/mcp/route.ts` → `src/lib/os-mcp2/server.ts`                                   |
| 9 alata, registar, upis                                                                   | `src/lib/os-mcp2/` (detalji u `docs/os/MCP-v2.md`)                                     |
| Prijava (token → osoba iz tima), čitanje                                                  | `src/lib/os-mcp/os.ts`                                                                 |
| Markdown skripte ↔ HTML za CRM                                                           | `src/lib/os-mcp/markdown.ts`                                                           |
| RFC 9728 metapodaci                                                                       | `src/app/.well-known/oauth-protected-resource/(mcp/)route.ts`                          |
| Prijava i "Dozvoli / Odbij"                                                               | `src/app/os/oauth/consent` (deli sesiju sa `/os`)                                      |
| Baza: `os.schema_version()`, `os.mcp_log`, `os.mcp_undo`, `os.mcp_write`, `os.mcp_undo()` | `docs/os/mcp.sql` (migracija `os_mcp`, primenjena 2026-12-03)                          |

Server radi samo sa tokenom osobe (proveren preko JWKS, ES256), nikad sa service-role ključem.
Svaki upis ide kroz `os.mcp_write2` (`docs/os/mcp-v2.sql`): jedna transakcija, `updatedBy` = "Ime (Claude)", red u `os.mcp_log`
i `undo_token` (24 sata). Vault nema alat, a od modela se iz baze čita samo ime.

## Uključivanje (ručno, jednom)

1. **Supabase → Authentication → OAuth Server:** uključi OAuth 2.1 server i _Dynamic client registration_.
   _Authorization Path_ = `/os/oauth/consent`.
2. **Supabase → Authentication → URL Configuration:** putanja iz koraka 1 se nadovezuje na _Site URL_,
   pa Site URL mora biti `https://www.skeylo.com`. Pre promene pogledaj šta je sada upisano (isti projekat koristi ILS).
3. Push na `main` (Vercel deploy). Provera: `https://www.skeylo.com/.well-known/oauth-protected-resource/mcp`
   i `https://genqnvmmykoztpkzrkbo.supabase.co/.well-known/oauth-authorization-server/auth/v1` vraćaju JSON.
4. **Claude:** Customize → Connectors → Add custom connector → ime "Skeylo OS", URL `https://www.skeylo.com/mcp`.
   Svako od četvoro se poveže svojim nalogom.
5. **Faza 2 (upis):** uključena 2026-12-11 (upis je podrazumevano dozvoljen). Za hitno gašenje na Vercelu
   `OS_MCP_WRITE=0` pa redeploy: alati za upis se tada uopšte ne prikazuju Claude-u.

## v2

Od 17. 12. 2026 `/mcp` služi v2: 9 alata nad jednim registrom (`docs/os/MCP-v2.md`). Stari alati (v1, 28 alata)
su obrisani; liste provere i razlike ispod su iz vremena v1. Upis za v1 (`os.mcp_write`) ostaje u bazi dok se ne obriše.

## Pravilo za commit

Svaka migracija koja menja kolekcije, polja ili `os.mcp_*` u istom commitu:

1. podiže `os.schema_version()` (SQL) i `OS_SCHEMA.version` (`src/lib/os-schema.ts`) na isti broj;
2. ispravlja alate kojih se tiče i prolazi listu provere ispod.

Ako je baza novija od koda, `os.mcp_write` odbija upis sa porukom na srpskom; čitanje radi i dalje.
Nova faza ili format se dodaje samo u `os-schema.ts` (bez promene verzije): pojavi se u OS-u, CRM-u i `os_info`.

## Lista provere

Provereno 2026-12-03 (lokalno, sa pravom sesijom za čitanje; upis u transakciji koja se poništava i nad lažnom bazom):

- [x] "Koje ILS skripte su u To Edit?" (`list_scripts` ILS, decembar, To Edit) = 16, isto kao u bazi.
- [x] `get_creative_download` za ILS novembar: 25 fajlova, imena kao Export All (`Dizajnovi/01 Sertifikovan tim/01.png`), veličina preuzetog = original (137.245.824 B), link sa lošim tokenom vraća 400.
- [x] Brisanje skripte sa 3 komentara pa `undo` vraća skriptu i sva 3 komentara; drugi `undo` istog tokena se odbija.
- [x] Novi task pa `undo` ga briše; brisanje taska pa `undo` ga vraća.
- [x] `vault` se ne može ni pročitati ni upisati kroz MCP; nijedan odgovor nema telefon ni Instagram modela.
- [x] Svaki upis ima red u `os.mcp_log`; klijentski nalog ne može da upisuje ni da čita log.
- [x] Pogrešna faza: "Faza 'review' ne postoji. Dozvoljene: write, schedule, record, edit, upload, uploaded."
- [x] Pogrešna verzija šeme: upis odbijen.
- [ ] Povezivanje u Claude-u otvara Skeylo prijavu, posle "Dozvoli" konektor je aktivan (posle koraka 1–4).
- [ ] Ana (klijentski nalog) ne može da poveže konektor (stranica prikazuje "Nema pristupa" i odbija; server vraća 403).
- [ ] Link posle 1 sata više ne radi (potpisani link ističe; vidi napomenu o bucketu).
- [ ] "Upiši skriptu X u ILS decembar, To Write" se vidi u OS-u sa `updatedBy` "Filip (Claude)" (upis uključen 2026-12-11).
- [ ] Nova faza u pipeline-u je vidljiva i Ani u CRM-u.
- [ ] Nova faza dodata u `os-schema.ts` se pojavi u `os_info` bez izmene MCP-a.

## Razlike od specifikacije

- **Brisanje:** `delete_*` stvarno briše zapis (i decu koju briše `docs_cascade`), a ceo zapis ostaje sačuvan u `os.mcp_undo`.
  `undo` ga vraća 24 sata; posle toga Luka može da ga vrati ručno iz `ops[].before`. Sa `deletedAt` bi OS, CRM,
  Telegram jutarnji pregled i komentari morali da nauče da sakrivaju takve zapise, a starija verzija na sajtu bi ih prikazivala.
- **`undo` važi i za izmene:** vraća samo ako niko posle toga nije menjao isti zapis.
- **`create_task`:** OS taskovi nemaju polje za beleške, pa `notes` nije parametar. Umesto toga: `due` (rok), ili `start`/`end` (sastanak).
- **`updatedBy`:** OS je do sada tu čuvao slug; prikaz u General-u sada razume i "Ime (Claude)".
- **Bucket `creatives` je javan** (OS i CRM prikazuju kreative preko javnog URL-a). Potpisani link iz MCP-a ističe za sat vremena,
  ali isti fajl ima i stalni javni URL. Da bi bucket bio privatan, OS i CRM moraju da pređu na potpisane linkove: poseban posao.
- **Vidljivo klijentu** (Claude pita pre izvršavanja): `delete_script`, `resolve_comment`, `add_report`. Za `create_script`,
  `update_script` i `update_script_status` opis kaže da klijent promenu vidi, ali ne traži potvrdu.
