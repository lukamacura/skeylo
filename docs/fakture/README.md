# Fakture: delimično korišćenje avansa

Plaćen predračun može da se koristi na više faktura, svaka sa svojim iznosom, dok se ne potroši.

- Veza sa iznosom je `os.faktura_avansi`. Ostatak se uvek računa: uplaćeno minus veze faktura koje nisu stornirane. Nacrt rezerviše iznos.
- `os.fakture.avansi` je snimak za dokument. `os.predracuni.faktura_id` se više ne koristi.
- Iznose proverava forma (`public/os-app/fakture.js`), a konačno baza (`os.fak_avansi`, uz zaključavanje predračuna).

## Migracija

`avans-iznos.sql` je puštena u produkciju 29. 12. 2026. kao `os_fakture_avans_iznos`. **Ne puštati ponovo.** Rezervne kopije su `backup.fak_avans_*`.

Vraćanje: prvo vrati stari kod u `public/os-app`, pa pusti `avans-iznos-rollback.sql`. Skripta staje i ništa ne menja ako je neki avans već podeljen.

## Testovi (lokalna baza, bez produkcije)

`PGLITE_DIR` je folder u kom je instaliran `@electric-sql/pglite`.

```
PGLITE_DIR=… npm run test:fakture
PGLITE_DIR=… node tests/fakture/forma.mjs [folder za slike i PDF]
```
