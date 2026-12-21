/* Lažni Supabase za OS: sesija, os.docs iz fixture-a, upisi u memoriju. Ništa ne ide u pravu bazu.
   probe.js (addInitScript) prepisuje Selection/focus/scroll metode na prototipu i beleži
   svaki poziv sa stekom u window.__seldbg, plus selectionchange, skrol i touch događaje.
   Dev server: pnpm dev (OS_URL menja adresu). Chromium: ugrađeni (npx playwright install
   chromium webkit) ili CHROMIUM_BIN=/putanja/do/chromium-browsera. */
import { webkit, chromium, devices } from "playwright";
import { fileURLToPath } from "node:url";

const PROBE = fileURLToPath(new URL("./probe.js", import.meta.url));

export const BASE = process.env.OS_URL || "http://localhost:3000";
const UID = "00000000-0000-4000-8000-000000000001";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const JWT =
  b64({ alg: "HS256", typ: "JWT" }) +
  "." +
  b64({ sub: UID, role: "authenticated", exp: 4102444800, aud: "authenticated" }) +
  ".x";

export const PAGE_MD = [
  "Prvi pasus ima nekoliko reči za selekciju ovde.",
  "",
  "Drugi pasus je takođe dovoljno dugačak da bude u dva reda na telefonu, sa još malo teksta.",
  "",
  "Treći pasus pre liste, kratak.",
  "",
  "- Prva stavka liste",
  "- Druga stavka liste",
  "- Treća stavka liste",
  "",
  "Pasus posle liste sa rečima.",
  "",
  "Peti pasus za kraj dokumenta.",
  "",
  "| Kolona A | Kolona B |",
  "| --- | --- |",
  "| jedan | dva |",
  "",
  "- [ ] Zadatak jedan",
  "",
  "```",
  "kod()",
  "```",
  "",
  "Poslednji pasus.",
].join("\n");

function sig(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36) + "." + s.length;
}
export function fixtures() {
  return {
    scripts: [
      { id: "tscript1", v: 1, data: { title: "Test skripta", client: "ils", status: "write", body: "<p>x</p>", md: PAGE_MD, mdSig: sig("<p>x</p>"), order: 1 } },
    ],
    notes: [
      { id: "tnote1", v: 1, data: { title: "Test selekcije", icon: "", md: PAGE_MD, order: 1 } },
    ],
  };
}

export async function launch(bt) {
  return bt.launch(bt === chromium && process.env.CHROMIUM_BIN ? { executablePath: process.env.CHROMIUM_BIN } : {});
}
export async function open({ mobile = true, engine, path = "/os#g-tnote1", browser } = {}) {
  const bt = engine || (mobile ? webkit : chromium);
  browser = browser || (await launch(bt));
  const ctx = await browser.newContext(
    mobile ? { ...devices["iPhone 15"] } : { viewport: { width: 1280, height: 900 } },
  );
  const writes = [];
  const data = fixtures();
  let v = 100;
  await ctx.routeWebSocket(/supabase\.co/, () => {}); // realtime: tišina
  await ctx.route(/supabase\.co/, async (route) => {
    const r = route.request(),
      u = new URL(r.url());
    const json = (body, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (u.pathname.startsWith("/auth/v1/user"))
      return json({ id: UID, aud: "authenticated", role: "authenticated", email: "test@example.com" });
    if (u.pathname.startsWith("/auth/v1/")) return json({});
    if (u.pathname === "/rest/v1/rpc/my_slug") return json("filip");
    if (u.pathname.startsWith("/rest/v1/rpc/doc_")) {
      writes.push({ fn: u.pathname.split("/").pop(), body: r.postDataJSON() });
      return json(u.pathname.endsWith("doc_update_if") ? { v: ++v } : ++v);
    }
    if (u.pathname === "/rest/v1/docs") {
      const col = (u.searchParams.get("col") || "").replace(/^eq\./, "");
      const id = (u.searchParams.get("id") || "").replace(/^eq\./, "");
      let rows = data[col] || [];
      if (id) rows = rows.filter((x) => x.id === id);
      if (u.searchParams.get("v")) rows = [];
      return json(id ? rows[0] || null : rows);
    }
    if (u.pathname.startsWith("/storage/")) return json([]);
    return json([]);
  });
  await ctx.addInitScript(
    ([UID, JWT]) => {
      const user = { id: UID, aud: "authenticated", role: "authenticated", email: "test@example.com" };
      localStorage.setItem(
        "skeylo-os-auth",
        JSON.stringify({
          access_token: JWT,
          refresh_token: "r",
          token_type: "bearer",
          expires_in: 3600,
          expires_at: 4102444800,
          user,
        }),
      );
      localStorage.setItem("skeylo-os-me", JSON.stringify({ uid: UID, slug: "filip" }));
      sessionStorage.setItem("seldebug", "1");
    },
    [UID, JWT],
  );
  await ctx.addInitScript({ path: PROBE });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE + path);
  return { browser, ctx, page, writes, errors, data };
}
