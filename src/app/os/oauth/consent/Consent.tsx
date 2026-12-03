"use client";
// Ekran saglasnosti za Skeylo OS MCP: prijava (ista kao u OS-u), pa "Claude traži pristup
// tvom Skeylo OS nalogu" sa Dozvoli / Odbij. Samo članovi tima (os.people) mogu da dozvole;
// ostali nalozi (npr. klijent iz CRM-a) dobijaju "Nema pristupa" i zahtev se odbija.
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@supabase/supabase-js";

type View =
  | { k: "load" }
  | { k: "login"; err?: string }
  | { k: "ask"; name: string; client: string; email: string }
  | { k: "nomember"; email: string }
  | { k: "go" }
  | { k: "err"; msg: string };

/* jedan klijent po stranici (StrictMode bi inače napravio dva nad istom sesijom) */
let sbOne: ReturnType<typeof makeClient> | null = null;
function makeClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL as string,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string,
    {
      db: { schema: "os" },
      auth: {
        storageKey: "skeylo-os-auth", // ista sesija kao /os
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    },
  );
}
const client = () => (sbOne ??= makeClient());

const btn =
  "h-12 rounded-2xl px-5 text-[15px] font-semibold transition-[opacity,transform] active:scale-[0.98] disabled:opacity-50";
const primary = `${btn} bg-[linear-gradient(100deg,#f3b04c,#e1802c_75%)] text-[#1a0e04]`;
const ghost = `${btn} border border-[rgba(255,200,150,0.14)] text-[#f4ebdc] hover:bg-white/5`;
const field =
  "h-12 w-full rounded-2xl border border-[rgba(255,200,150,0.14)] bg-[#16110d] px-4 text-[16px] text-[#f4ebdc] outline-none focus:border-[#e1802c]";

export default function Consent() {
  const id = useSearchParams().get("authorization_id") || "";
  const sb = useMemo(client, []);
  const [v, setV] = useState<View>({ k: "load" });
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");

  async function check() {
    if (!id)
      return setV({
        k: "err",
        msg: "Link nije potpun. Pokreni povezivanje ponovo iz Claude-a.",
      });
    const { data: s } = await sb.auth.getSession();
    const user = s.session?.user;
    if (!user) return setV({ k: "login" });
    const { data: me, error: e1 } = await sb
      .from("people")
      .select("name,slug")
      .eq("user_id", user.id)
      .maybeSingle();
    if (e1)
      return setV({ k: "err", msg: "OS trenutno ne odgovara. Probaj ponovo." });
    if (!me) return setV({ k: "nomember", email: user.email || "" });
    const { data, error } = await sb.auth.oauth.getAuthorizationDetails(id);
    if (error || !data)
      return setV({
        k: "err",
        msg: "Zahtev je istekao ili ne važi. Pokreni povezivanje ponovo iz Claude-a.",
      });
    if (!("authorization_id" in data)) {
      setV({ k: "go" });
      return location.assign(data.redirect_url);
    }
    setV({
      k: "ask",
      name: me.name || me.slug,
      client: data.client?.name || "Claude",
      email: user.email || "",
    });
  }

  useEffect(() => {
    check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await sb.auth.signInWithPassword({
      email: email.trim(),
      password: pw,
    });
    setBusy(false);
    if (error)
      return setV({
        k: "login",
        err:
          error.code === "invalid_credentials"
            ? "Pogrešan email ili lozinka."
            : "Prijava nije uspela. Probaj ponovo.",
      });
    setPw("");
    setV({ k: "load" });
    check();
  }

  async function decide(ok: boolean, signOut = false) {
    setBusy(true);
    const r = ok
      ? await sb.auth.oauth.approveAuthorization(id, {
          skipBrowserRedirect: true,
        })
      : await sb.auth.oauth.denyAuthorization(id, {
          skipBrowserRedirect: true,
        });
    if (signOut) await sb.auth.signOut({ scope: "local" });
    if (r.error || !r.data) {
      setBusy(false);
      return setV({
        k: "err",
        msg: "Zahtev je istekao. Pokreni povezivanje ponovo iz Claude-a.",
      });
    }
    setV({ k: "go" });
    location.assign(r.data.redirect_url);
  }

  async function other() {
    await sb.auth.signOut({ scope: "local" });
    setV({ k: "login" });
  }

  return (
    <div className="w-full max-w-[400px] rounded-[28px] border border-[rgba(255,200,150,0.09)] bg-[#16110d] p-7 shadow-[0_30px_80px_rgba(0,0,0,0.5)]">
      <p className="mb-6 text-center text-[13px] font-semibold tracking-[0.08em] text-[#e1802c] uppercase">
        Skeylo OS
      </p>

      {v.k === "load" || v.k === "go" ? (
        <div className="mx-auto my-8 h-7 w-7 animate-spin rounded-full border-2 border-[#e1802c] border-t-transparent" />
      ) : null}

      {v.k === "login" ? (
        <form onSubmit={login} className="grid gap-3">
          <h1 className="mb-2 text-center font-[family-name:var(--font-display)] text-[26px] leading-tight font-bold">
            Prijavi se
          </h1>
          <input
            className={field}
            type="email"
            autoComplete="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            className={field}
            type="password"
            autoComplete="current-password"
            placeholder="Lozinka"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            required
          />
          {v.err ? (
            <p className="px-1 text-[14px] text-[#ff7a6b]">{v.err}</p>
          ) : null}
          <button className={`${primary} mt-2`} disabled={busy}>
            {busy ? "Prijavljujem…" : "Prijavi se"}
          </button>
        </form>
      ) : null}

      {v.k === "ask" ? (
        <div className="grid gap-5">
          <h1 className="text-center font-[family-name:var(--font-display)] text-[26px] leading-tight font-bold">
            {v.client} traži pristup tvom Skeylo OS nalogu
          </h1>
          <ul className="grid gap-2 text-[15px] leading-snug text-[#a89a88]">
            <li>
              Čita i menja ono što i ti možeš u OS-u, kao{" "}
              <b className="font-semibold text-[#f4ebdc]">{v.name}</b>.
            </li>
            <li>Šifre naloga iz Vault-a i kontakti modela nisu dostupni.</li>
            <li>Svaka izmena se beleži kao „{v.name} (Claude)“.</li>
          </ul>
          <div className="grid grid-cols-2 gap-3">
            <button
              className={ghost}
              disabled={busy}
              onClick={() => decide(false)}
            >
              Odbij
            </button>
            <button
              className={primary}
              disabled={busy}
              onClick={() => decide(true)}
            >
              Dozvoli
            </button>
          </div>
          <button
            className="text-[14px] text-[#a89a88] underline-offset-4 hover:underline"
            onClick={other}
            disabled={busy}
          >
            Nisi {v.name}? Drugi nalog
          </button>
        </div>
      ) : null}

      {v.k === "nomember" ? (
        <div className="grid gap-5 text-center">
          <h1 className="font-[family-name:var(--font-display)] text-[26px] leading-tight font-bold">
            Nema pristupa
          </h1>
          <p className="text-[15px] text-[#a89a88]">
            Nalog {v.email} nije član Skeylo tima.
          </p>
          <button
            className={ghost}
            disabled={busy}
            onClick={() => decide(false, true)}
          >
            Nazad
          </button>
        </div>
      ) : null}

      {v.k === "err" ? (
        <p className="text-center text-[15px] text-[#a89a88]">{v.msg}</p>
      ) : null}
    </div>
  );
}
