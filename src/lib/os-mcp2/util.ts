// Sitnice za Skeylo OS MCP v2: vreme po Beogradu, kratki id-jevi, poređenje imena.
import { OsError } from "@/lib/os-mcp/os";

export const TZ = "Europe/Belgrade";

export const str = (v: unknown) => (typeof v === "string" ? v : "");
export const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
export const arr = <T = unknown>(v: unknown): T[] =>
  Array.isArray(v) ? (v as T[]) : [];

/* poređenje bez velikih slova i dijakritika (đ = dj) */
export const fold = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/đ/g, "dj")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

export const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
export const addDays = (d: string, n: number) =>
  new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

const DT = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
/* ms → "2026-12-16 14:30" po beogradskom vremenu */
export function stamp(ms: unknown): string {
  if (typeof ms !== "number" || !(ms > 0)) return "";
  const p = Object.fromEntries(
    DT.formatToParts(new Date(ms)).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

export const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;

/* kratki id: prvih 8 znakova (id-jevi OS-a imaju 20). Uplata, troškovi i isplate iste fakture
   (fk-{faktura}…) počinju isto, pa idu celi. */
export const sid = (id: string) =>
  id.length > 8 && !id.startsWith("fk-") ? id.slice(0, 8) : id;

export class ToolError extends OsError {}
export function bad(msg: string): never {
  throw new ToolError(msg);
}

export const MONTHS = [
  "Januar",
  "Februar",
  "Mart",
  "April",
  "Maj",
  "Jun",
  "Jul",
  "Avgust",
  "Septembar",
  "Oktobar",
  "Novembar",
  "Decembar",
];

/* JSON bez praznih vrednosti: null, "", [], {}, false i 0 se ne šalju (pravilo 1) */
export function compact<T>(v: T): T {
  if (Array.isArray(v)) return v.map(compact) as T;
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      const c = compact(x);
      if (
        c === null ||
        c === undefined ||
        c === "" ||
        c === false ||
        c === 0 ||
        (Array.isArray(c) && !c.length) ||
        (c &&
          typeof c === "object" &&
          !Array.isArray(c) &&
          !Object.keys(c).length)
      )
        continue;
      o[k] = c;
    }
    return o as T;
  }
  return v;
}

export const plural = (n: number, w: string) =>
  `${n} ${w}${n === 1 ? "" : "s"}`;
