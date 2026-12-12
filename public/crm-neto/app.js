/* =====================================================================
   Neto CRM · Skeylo
   Klijentska platforma za Neto Diskont: izveštaji, skripte sa komentarima,
   Final Creatives, raspored snimanja i šifre naloga.

   Podaci su isti kao u Skeylo OS-u (Supabase, tabela os.docs), samo za ovog
   klijenta. Šta klijent sme da čita i piše čuvaju RLS pravila i os.crm_doc u
   bazi, ne ovaj fajl. Klijent piše samo komentare i svoje naloge (šifre).

   Rute (location.hash) su iste kao u /crm, pa linkovi iz OS-a rade i ovde:
     #reporting[.{period}[.pisani|loom.{izveštaj}]]
     #creative[.{period}[.{skripta}]]
     #creatives[.{period}[.~{folder}][.{kreativa}]]
     #organisation[.{raspored}]
     #privacy
     #raspored.{id}    gost (model): samo taj raspored, bez prijave

   Brzina: posle prve prijave ekran se crta odmah iz keša (localStorage, bez
   šifara), a baza ga dopuni. Svaki ekran ima delove (data-r) koji se
   ponovo crtaju samo kad im se sadržaj zaista promeni.
   ===================================================================== */
(() => {
  "use strict";

  const CLIENT = {
    id: "QYyfu7IsBDDw5UHvHvxE", // klijent u Skeylo OS-u
    key: "neto", // za /crm/login i /crm/privacy (env CRM_PASSWORD_NETO, CRM_PRIVACY_PASSWORD_NETO)
    name: "Neto Diskont",
    short: "Neto",
  };
  const K = {
    auth: "skeylo-crm-neto-auth",
    cache: "skeylo-crm-neto-cache",
    name: "skeylo-crm-neto-name",
    priv: "skeylo-crm-neto-priv",
  };
  const CACHE_VER = 1;
  const COLS = [
    "items",
    "reports",
    "scripts",
    "comments",
    "creatives",
    "creativeComments",
    "schedules",
    "vault",
  ];
  const E = window.OS_ENV || {};
  /* faze skripte: iste kao u OS-u (src/lib/os-schema.ts preko /os/env.js) */
  const STAGES = (
    (window.OS_SCHEMA && window.OS_SCHEMA.statuses) || [
      { id: "write", client: "Pisanje", color: "#a39a90" },
      { id: "schedule", client: "Zakazivanje", color: "#e0679a" },
      { id: "record", client: "Snimanje", color: "#5b9cf0" },
      { id: "edit", client: "Montaža", color: "#e3b341" },
      { id: "upload", client: "Za objavu", color: "#a98bff" },
      { id: "uploaded", client: "Objavljeno", color: "#4fbf7f" },
    ]
  ).map((s) => ({ id: s.id, n: s.client || s.name, c: s.color || "#999" }));
  const LAST = STAGES.length - 1;
  const stageIx = (s) => {
    const i = STAGES.findIndex((x) => x.id === (s.status || "write"));
    return i < 0 ? 0 : i;
  };

  /* ---------- sitnice ---------- */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const root = document.documentElement;
  const main = $("#main");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(hover:hover) and (pointer:fine)").matches;
  const WIDE = matchMedia("(min-width: 900px)");
  const esc = (s) =>
    String(s == null ? "" : s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const MON = [
    "januar",
    "februar",
    "mart",
    "april",
    "maj",
    "jun",
    "jul",
    "avgust",
    "septembar",
    "oktobar",
    "novembar",
    "decembar",
  ];
  const pl = (n, a, b, c) => {
    const x = n % 10,
      y = n % 100;
    return x === 1 && y !== 11
      ? a
      : x >= 2 && x <= 4 && (y < 12 || y > 14)
        ? b
        : c;
  };
  const pad2 = (n) => String(n).padStart(2, "0");
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  const first = (n) =>
    String(n || "")
      .trim()
      .split(/\s+/)[0] || "";
  const yr = () => new Date().getFullYear();
  function fmtD(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    return `${d.getDate()}. ${MON[d.getMonth()]}${d.getFullYear() !== yr() ? " " + d.getFullYear() : ""}`;
  }
  function ago(ts) {
    if (!ts) return "";
    const m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return "upravo";
    if (m < 60) return `pre ${m} min`;
    const h = Math.round(m / 60);
    if (h < 24) return `pre ${h} h`;
    const a = new Date(ts),
      y = new Date();
    y.setDate(y.getDate() - 1);
    if (a.toDateString() === y.toDateString()) return "juče";
    return fmtD(ts);
  }
  const fmtWD = new Intl.DateTimeFormat("sr-Latn-RS", { weekday: "long" });
  const newId = () => {
    const a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    return Array.from(
      crypto.getRandomValues(new Uint8Array(20)),
      (n) => a[n % a.length],
    ).join("");
  };
  const fresh72 = (ts) => ts && Date.now() - ts < 72 * 36e5;

  /* ikonice */
  const SV = (p, w) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w || 2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const I = {
    doc: SV(
      '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
    ),
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
    pen: SV(
      '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    ),
    film: SV(
      '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
    ),
    cal: SV(
      '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    ),
    calp: SV(
      '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/>',
    ),
    lock: SV(
      '<rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    ),
    arr: SV('<path d="M5 12h14M13 6l6 6-6 6"/>', 2.2),
    back: SV('<path d="M19 12H5M11 18l-6-6 6-6"/>', 2.2),
    msg: SV(
      '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5.1A8 8 0 1 1 21 12z"/>',
    ),
    check: SV('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 2.6),
    trash: SV('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>'),
    ext: SV('<path d="M7 17L17 7M9 7h8v8"/>', 2.2),
    copy: SV(
      '<rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    ),
    eye: SV(
      '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    ),
    eyex: SV(
      '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    ),
    plus: SV('<path d="M12 5v14M5 12h14"/>', 2.4),
    search: SV('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
    pin: SV(
      '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    ),
    clk: SV('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    box: SV(
      '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
    ),
    cup: SV(
      '<path d="M4 8h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6z"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 2v3M12 2v3"/>',
    ),
    car: SV(
      '<path d="M5 17h14M6 17v2M18 17v2M4 13l2-5a2 2 0 0 1 2-1h8a2 2 0 0 1 2 1l2 5v4H4z"/><circle cx="8" cy="14" r="1"/><circle cx="16" cy="14" r="1"/>',
    ),
    dl: SV('<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>', 2.2),
    x: SV('<path d="M6 6l12 12M18 6L6 18"/>', 2.4),
    l: SV('<path d="M15 18l-6-6 6-6"/>', 2.4),
    r: SV('<path d="M9 18l6-6-6-6"/>', 2.4),
    down: SV('<path d="m6 9 6 6 6-6"/>', 2.4),
    stack: SV(
      '<rect x="7" y="7" width="13" height="13" rx="2.5"/><path d="M4 16V6.5A2.5 2.5 0 0 1 6.5 4H16"/>',
      2.2,
    ),
    out: SV(
      '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>',
    ),
    folder: SV(
      '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    ),
  };

  /* ---------- tekst skripte: ponovo se čisti, prolaze samo bezbedni tagovi (isto kao /crm) ---------- */
  const OK_TAGS = new Set(
    "H1 H2 H3 P DIV BR B STRONG I EM U S STRIKE SPAN UL OL LI IMG A HR BLOCKQUOTE TABLE THEAD TBODY TR TH TD".split(
      " ",
    ),
  );
  const DROP = new Set(
    "SCRIPT STYLE IFRAME OBJECT EMBED SVG MATH TEMPLATE LINK META FORM INPUT BUTTON TEXTAREA SELECT VIDEO AUDIO CANVAS".split(
      " ",
    ),
  );
  const TCV = /^(gray|brown|orange|yellow|green|blue|purple|pink|red)(-bg)?$/;
  function clean(html) {
    const t = document.createElement("template");
    t.innerHTML = html || "";
    const walk = (node) => {
      [...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) return;
        if (n.nodeType !== 1) {
          n.remove();
          return;
        }
        const tag = n.tagName;
        if (DROP.has(tag)) {
          n.remove();
          return;
        }
        walk(n);
        if (!OK_TAGS.has(tag)) {
          n.replaceWith(...n.childNodes);
          return;
        }
        const grey = tag === "SPAN" && n.classList.contains("grey");
        const tc =
          tag === "SPAN" && TCV.test(n.getAttribute("data-c") || "")
            ? n.getAttribute("data-c")
            : "";
        if (tag === "SPAN" && !grey && !tc) {
          n.replaceWith(...n.childNodes);
          return;
        }
        const keep = {};
        if (tag === "OL") {
          const st = parseInt(n.getAttribute("start"), 10);
          if (st >= 0 && st !== 1) keep.start = st;
        }
        if (tag === "IMG") {
          const src = n.getAttribute("src") || "";
          const drawing =
            n.getAttribute("alt") === "excalidraw" &&
            /^\/_blob\/[A-Za-z0-9]+$/.test(src);
          if (
            !drawing &&
            !/^(https:\/\/|data:image\/(png|jpe?g|gif|webp);)/i.test(src)
          ) {
            n.remove();
            return;
          }
          Object.assign(keep, {
            src,
            alt: "",
            loading: "lazy",
            referrerpolicy: "no-referrer",
          });
          if (drawing) keep["data-draw"] = "1";
        }
        if (tag === "A") {
          const href = n.getAttribute("href") || "",
            name = (
              n.getAttribute("data-name") ||
              n.textContent ||
              "Fajl"
            ).trim();
          if (!/^https:\/\//i.test(href)) {
            const sp = document.createElement("span");
            sp.className = "pfile off";
            sp.textContent = name;
            n.replaceWith(sp);
            return;
          }
          n.textContent = name;
          Object.assign(keep, {
            href,
            target: "_blank",
            rel: "noopener noreferrer",
            class: "pfile",
          });
        }
        if (grey) keep.class = "grey";
        if (tc) keep["data-c"] = tc;
        [...n.attributes].forEach((a) => n.removeAttribute(a.name));
        for (const k in keep) n.setAttribute(k, keep[k]);
      });
    };
    walk(t.content);
    return t.innerHTML;
  }
  const plain = (h) => {
    const t = document.createElement("template");
    t.innerHTML = h || "";
    return (t.content.textContent || "").trim();
  };
  const bodyCache = new Map();
  const bodyOf = (s) => {
    const raw = s.body || "";
    if (bodyCache.has(raw)) return bodyCache.get(raw);
    const h = clean(raw),
      out = plain(h) || /<img/i.test(h) ? h : "";
    if (bodyCache.size > 300) bodyCache.clear();
    bodyCache.set(raw, out);
    return out;
  };
  const visibleScript = (s) =>
    !!((s.title || "").trim() || plain(s.body || ""));

  /* =====================================================================
     PODACI: dokumenti klijenta iz os.docs + realtime, upis odmah lokalno
     ===================================================================== */
  const sb =
    window.supabase && E.url
      ? window.supabase.createClient(E.url, E.key, {
          db: { schema: "os" },
          auth: {
            storageKey: K.auth,
            persistSession: true,
            autoRefreshToken: true,
          },
        })
      : null;
  const RAW = Object.fromEntries(COLS.map((c) => [c, null])); // null = još nije stiglo
  const ERR = {};
  const store = new Map(COLS.map((c) => [c, new Map()])); // col → id → {data, v}
  const pendingW = new Map(); // "col/id" → broj upisa u toku
  const kk = (c, id) => c + "/" + id;
  let netReady = false,
    dirty = new Set(),
    ch = null;

  function emit(col) {
    dirty.add(col);
    if (dirty.size > 1) return;
    queueMicrotask(() => {
      dirty.forEach((c) => {
        RAW[c] = [...store.get(c)].map(([id, r]) => ({ id, ...r.data }));
        delete ERR[c];
      });
      dirty = new Set();
      refresh();
      saveCacheSoon();
    });
  }
  async function loadAll() {
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb
        .from("docs")
        .select("col,id,data,v")
        .in("col", COLS)
        .eq("client_id", CLIENT.id)
        .range(from, from + 999);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 1000) break;
    }
    const seen = new Set();
    for (const r of rows) {
      const m = store.get(r.col);
      if (!m) continue;
      seen.add(kk(r.col, r.id));
      if (pendingW.get(kk(r.col, r.id))) continue;
      const cur = m.get(r.id);
      if (!cur || cur.v <= r.v) m.set(r.id, { data: r.data || {}, v: r.v });
    }
    for (const c of COLS)
      for (const id of [...store.get(c).keys()])
        if (!seen.has(kk(c, id)) && !pendingW.get(kk(c, id)))
          store.get(c).delete(id);
    netReady = true;
    COLS.forEach(emit);
  }
  function onRow(r) {
    const m = r && store.get(r.col);
    if (!m || pendingW.get(kk(r.col, r.id))) return;
    if (r.client_id && r.client_id !== CLIENT.id) return;
    const cur = m.get(r.id);
    if (cur && cur.v >= r.v) return;
    m.set(r.id, { data: r.data || {}, v: r.v });
    emit(r.col);
  }
  function onDel(o) {
    const m = o && store.get(o.col);
    if (!m || pendingW.get(kk(o.col, o.id))) return;
    if (m.delete(o.id)) emit(o.col);
  }
  function startLive() {
    (async function first(wait) {
      try {
        await loadAll();
      } catch (e) {
        console.warn("[crm] učitavanje", e);
        if (wait > 8000) {
          COLS.forEach((c) => {
            if (!RAW[c]) ERR[c] = e || { code: "error" };
          });
          refresh();
        }
        setTimeout(() => first(Math.min(wait * 2, 15000)), wait);
      }
    })(800);
    let wasUp = false;
    ch = sb
      .channel("crm-neto")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "os", table: "docs" },
        (p) => onRow(p.new),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "os", table: "docs" },
        (p) => onRow(p.new),
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "os", table: "docs" },
        (p) => onDel(p.old),
      )
      .subscribe((status) => {
        // posle prekida veze povuci sve iznova da ništa ne promakne
        if (status === "SUBSCRIBED" && wasUp) loadAll().catch(() => {});
        if (status === "SUBSCRIBED") wasUp = true;
      });
  }
  /* upis: odmah lokalno, pa u bazu; ako baza odbije, vrati staro */
  async function write(col, id, data, rpc, args) {
    const m = store.get(col),
      key = kk(col, id),
      prev = m.get(id);
    pendingW.set(key, (pendingW.get(key) || 0) + 1);
    if (data) m.set(id, { data, v: prev ? prev.v : 0 });
    else m.delete(id);
    emit(col);
    try {
      const { data: v, error } = await sb.rpc(rpc, args);
      if (error) throw error;
      if (data && typeof v === "number") m.set(id, { data, v });
    } catch (e) {
      if (pendingW.get(key) === 1) {
        prev ? m.set(id, prev) : m.delete(id);
        emit(col);
      }
      throw e;
    } finally {
      const n = pendingW.get(key) - 1;
      n ? pendingW.set(key, n) : pendingW.delete(key);
    }
  }
  const putDoc = (col, id, data) =>
    write(col, id, data, "doc_set", { p_col: col, p_id: id, p_data: data });
  const delDoc = (col, id) =>
    write(col, id, null, "doc_delete", { p_col: col, p_id: id });
  async function reportHTML(r) {
    const n = Math.max(1, r.chunks || 1),
      ids = Array.from({ length: n }, (_, i) => `${r.id}_${i}`);
    const { data, error } = await sb
      .from("docs")
      .select("id,data")
      .eq("col", "reportChunks")
      .in("id", ids);
    if (error) throw error;
    const by = new Map(data.map((d) => [d.id, d.data]));
    return ids
      .map((id) => {
        if (!by.has(id)) throw new Error("missing");
        return by.get(id).data || "";
      })
      .join("");
  }

  /* keš za trenutni prikaz pri sledećem otvaranju (bez šifara i bez md kopije skripti) */
  let cacheTm = 0;
  function saveCacheSoon() {
    if (GUEST || !ME || !netReady) return;
    clearTimeout(cacheTm);
    cacheTm = setTimeout(() => {
      try {
        const cols = {};
        for (const c of COLS) {
          if (c === "vault") continue;
          cols[c] = [...store.get(c)].map(([id, r]) => {
            let d = r.data;
            if (c === "scripts" && d && ("md" in d || "mdSig" in d)) {
              d = { ...d };
              delete d.md;
              delete d.mdSig;
            }
            return [id, d, r.v];
          });
        }
        localStorage.setItem(
          K.cache,
          JSON.stringify({ ver: CACHE_VER, uid: ME.uid, name: ME.name, cols }),
        );
      } catch (e) {
        try {
          localStorage.removeItem(K.cache);
        } catch (x) {}
      }
    }, 900);
  }
  function readCache(uid) {
    try {
      const c = JSON.parse(localStorage.getItem(K.cache) || "null");
      return c && c.ver === CACHE_VER && c.uid === uid ? c : null;
    } catch (e) {
      return null;
    }
  }
  function seedCache(c) {
    for (const col in c.cols) {
      const m = store.get(col);
      if (!m) continue;
      for (const [id, data, v] of c.cols[col]) m.set(id, { data, v });
      RAW[col] = [...m].map(([id, r]) => ({ id, ...r.data }));
    }
  }
  function savedUid() {
    try {
      const s = JSON.parse(localStorage.getItem(K.auth) || "null");
      return (s && s.user && s.user.id) || null;
    } catch (e) {
      return null;
    }
  }

  /* =====================================================================
     IZVEDENO STANJE: periodi i šta je u kom periodu
     ===================================================================== */
  let D = null;
  const has = (...cs) => cs.every((c) => RAW[c] || ERR[c]);
  const okLink = (u) => /^https:\/\/\S+$/i.test(u || "");
  const hasLoom = (r) => okLink(r.loom);
  const hasDoc = (r) => (r.chunks || 0) > 0;
  const pageOf = (r) =>
    /^\/[a-z0-9_\/-]+$/i.test(r.href || "") ? r.href : null;
  const srcOf = (x) => (x ? x.url || (x.asset ? "/_blob/" + x.asset : "") : "");
  const kindOf = (c) => {
    const fs = c.files || [];
    return (
      c.kind ||
      (fs.length > 1
        ? "carousel"
        : /^video\//.test((fs[0] || {}).type || "")
          ? "video"
          : "image")
    );
  };
  const posterOf = (c) =>
    srcOf(c.poster) || (kindOf(c) !== "video" ? srcOf((c.files || [])[0]) : "");
  const filesSig = (c) =>
    (c.files || []).map(srcOf).join("|") + "#" + srcOf(c.poster);
  const byOrder = (a, b) =>
    (a.order || 0) - (b.order || 0) || String(a.id).localeCompare(String(b.id));

  /* aktuelni period = kalendarski mesec (meseci otvoreni unapred ga ne preuzimaju); ciklusi: poslednji po redosledu */
  function curPeriod(ps) {
    const d = new Date(),
      now = d.getFullYear() * 12 + d.getMonth(),
      ix = (i) => i.year * 12 + (i.month - 1),
      ms = ps.filter((i) => i.type === "month" && i.year && i.month),
      past = ms.filter((i) => ix(i) <= now);
    if (past.length) return past.reduce((a, b) => (ix(b) >= ix(a) ? b : a));
    if (ms.length) return ms.reduce((a, b) => (ix(b) < ix(a) ? b : a));
    return ps.reduce(
      (a, b) => (!a || (b.order || 0) >= (a.order || 0) ? b : a),
      null,
    );
  }
  function derive() {
    const cid = CLIENT.id,
      desc = (a, b) =>
        (b.createdAt || 0) - (a.createdAt || 0) ||
        (b.order || 0) - (a.order || 0);
    const periods = (RAW.items || [])
      .filter(
        (i) =>
          i && i.clientId === cid && (i.type === "cycle" || i.type === "month"),
      )
      .sort(byOrder);
    const P = new Map(),
      Rm = new Map(),
      S = new Map(),
      byS = new Map(),
      CR = new Map(),
      ccBy = new Map(),
      O = new Map();
    periods.forEach((it, i) =>
      P.set(it.id, { it, i, reports: [], scripts: [], creatives: [] }),
    );
    for (const r of RAW.reports || []) {
      const p = r && r.clientId === cid && P.get(r.monthId);
      if (!p || !(hasLoom(r) || hasDoc(r))) continue;
      Rm.set(r.id, r);
      p.reports.push(r);
    }
    for (const s of RAW.scripts || []) {
      const p = s && s.clientId === cid && P.get(s.monthId);
      if (!p || !visibleScript(s)) continue;
      S.set(s.id, s);
      p.scripts.push(s);
    }
    for (const c of RAW.creatives || []) {
      const p = c && c.clientId === cid && P.get(c.monthId);
      if (!p || !(c.files || []).some((f) => srcOf(f))) continue;
      CR.set(c.id, c);
      p.creatives.push(c);
    }
    P.forEach((p) => {
      p.reports.sort(desc);
      p.scripts.sort((a, b) => stageIx(a) - stageIx(b) || byOrder(a, b));
      p.creatives.sort(
        (a, b) =>
          (a.order || 0) - (b.order || 0) ||
          (a.createdAt || 0) - (b.createdAt || 0) ||
          String(a.id).localeCompare(String(b.id)),
      );
    });
    const add = (map, k, x) => {
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(x);
    };
    for (const c of RAW.comments || [])
      if (
        c &&
        c.clientId === cid &&
        S.has(c.scriptId) &&
        String(c.text || "").trim()
      )
        add(byS, c.scriptId, c);
    for (const c of RAW.creativeComments || [])
      if (
        c &&
        c.clientId === cid &&
        CR.has(c.creativeId) &&
        String(c.text || "").trim()
      )
        add(ccBy, c.creativeId, c);
    const cSort = (l) =>
      l.sort(
        (a, b) =>
          (a.resolved ? 1 : 0) - (b.resolved ? 1 : 0) ||
          (b.createdAt || 0) - (a.createdAt || 0),
      );
    byS.forEach(cSort);
    ccBy.forEach(cSort);
    for (const o of RAW.schedules || [])
      if (
        o &&
        o.clientId === cid &&
        /^\d{4}-\d{2}-\d{2}$/.test(o.date || "") &&
        (o.items || []).some((x) => x && x.k === "scene")
      )
        O.set(o.id, o);
    const oList = [...O.values()].sort((a, b) =>
      a.date < b.date
        ? -1
        : a.date > b.date
          ? 1
          : String(a.start || "").localeCompare(String(b.start || "")),
    );
    const V = (RAW.vault || [])
      .filter((x) => x && x.clientId === cid)
      .sort((a, b) => platIx(a) - platIx(b) || (a.order || 0) - (b.order || 0));
    return {
      periods,
      P,
      R: Rm,
      S,
      byS,
      CR,
      ccBy,
      O,
      oList,
      V,
      latest: curPeriod(periods),
    };
  }
  const openOf = (L) => (L || []).filter((c) => !c.resolved).length;

  /* nova stvar stigla dok je stranica otvorena: kratka poruka sa linkom */
  let KNOWN = null;
  function notice() {
    if (
      !netReady ||
      !(RAW.items && RAW.reports && RAW.creatives && RAW.schedules)
    )
      return;
    const now = {
      r: new Set(D.R.keys()),
      c: new Map([...D.CR].map(([id, c]) => [id, filesSig(c)])),
      o: new Map(D.oList.map((o) => [o.id, oSig(o)])),
    };
    const was = KNOWN;
    KNOWN = now;
    if (!was || GUEST) return;
    const nr = [...now.r].filter((id) => !was.r.has(id));
    const nc = [...now.c.keys()].filter((id) => !was.c.has(id));
    const vc = [...now.c.keys()].filter(
      (id) => was.c.has(id) && was.c.get(id) !== now.c.get(id),
    );
    const no = D.oList.filter(
      (o) =>
        oEnd(o) >= new Date() &&
        (!was.o.has(o.id) || was.o.get(o.id) !== now.o.get(o.id)),
    );
    if (nr.length) {
      const r = D.R.get(nr[0]);
      toast(
        nr.length > 1
          ? `${nr.length} ${pl(nr.length, "nov izveštaj", "nova izveštaja", "novih izveštaja")}`
          : `Nov izveštaj · ${r.title || "Izveštaj"}`,
        { label: "Pogledaj", href: "#" + repHash(r) },
      );
    } else if (nc.length || vc.length) {
      const L = nc.length ? nc : vc,
        c = D.CR.get(L[0]);
      toast(
        nc.length
          ? nc.length > 1
            ? `${nc.length} ${pl(nc.length, "nova kreativa", "nove kreative", "novih kreativa")}`
            : `Nova kreativa · ${c.title || "Kreativa"}`
          : `Nova verzija · ${c.title || "Kreativa"}`,
        { label: "Pogledaj", href: "#" + crHash(c) },
      );
    } else if (no.length) {
      const o = no[0];
      toast(
        `${was.o.has(o.id) ? "Raspored je promenjen" : "Nov raspored snimanja"} · ${dayLabel(o)}`,
        { label: "Pogledaj", href: "#organisation." + o.id },
      );
    }
  }

  /* =====================================================================
     RUTE (samo location.hash)
     ===================================================================== */
  const GUEST = (/^#raspored\.(.+)$/.exec(location.hash) || [])[1] || null;
  const hOf = () => location.hash.replace(/^#/, "");
  let RT = { v: "home" },
    HIST = [hOf()], // naše kretanje kroz hash rute, da "nazad" zna odakle smo došli
    wentBack = false,
    replacing = false;
  const dec = (s) => {
    try {
      return decodeURIComponent(s);
    } catch (e) {
      return s;
    }
  };
  function parse() {
    if (GUEST) return { v: "day", oid: GUEST, guest: true };
    const p = location.hash.replace(/^#/, "").split(".").map(dec);
    switch (p[0]) {
      case "reporting":
        return {
          v: "rep",
          pid: p[1] || null,
          type: p[2] === "pisani" ? "pisani" : p[2] === "loom" ? "loom" : null,
          rid: p[3] || null,
        };
      case "creative":
        return p[2]
          ? { v: "script", pid: p[1], sid: p.slice(2).join(".") }
          : { v: "scr", pid: p[1] || null };
      case "creatives": {
        const f = p[2] && p[2][0] === "~" ? p[2].slice(1) || null : null;
        return {
          v: "cr",
          pid: p[1] || null,
          fid: f,
          cid: (f ? p[3] : p[2]) || null,
        };
      }
      case "organisation":
        return p[1] ? { v: "day", oid: p.slice(1).join(".") } : { v: "org" };
      case "privacy":
        return { v: "pv" };
      case "raspored": // link za gosta otvoren dok je neko već prijavljen
        return p[1] ? { v: "day", oid: p.slice(1).join(".") } : { v: "org" };
      default:
        return { v: "home" };
    }
  }
  const repHash = (r) =>
    `reporting.${r.monthId}.${hasDoc(r) ? "pisani" : "loom"}.${r.id}`;
  const fidOf = (P, c) =>
    c && c.folderId && folderOf(P, c.folderId) ? c.folderId : null;
  const crHash = (c) => {
    const f = fidOf(D.P.get(c.monthId), c);
    return `creatives.${c.monthId}${f ? ".~" + f : ""}.${c.id}`;
  };
  function keyOf(r) {
    switch (r.v) {
      case "rep":
        return r.rid && r.type === "pisani" ? "doc:" + r.rid : "rep";
      case "script":
        return "script:" + r.sid;
      case "day":
        return "day:" + r.oid;
      case "pv":
        return "pv:" + (UNLOCKED ? 1 : 0);
      default:
        return r.v;
    }
  }
  /* nazad: ako smo baš odande došli, korak nazad u istoriji pregledača (vrati se i skrol), inače link */
  function goBack(to) {
    to = String(to || "").replace(/^#/, "");
    if (HIST.length > 1 && HIST[HIST.length - 2] === to) history.back();
    else location.hash = to;
  }
  function goReplace(href) {
    replacing = true;
    location.replace(href);
  }
  addEventListener("hashchange", () => {
    const h = hOf();
    wentBack = false;
    if (replacing) HIST[HIST.length - 1] = h;
    else if (HIST.length > 1 && HIST[HIST.length - 2] === h) {
      HIST.pop();
      wentBack = true;
    } else HIST.push(h);
    replacing = false;
    route();
  });

  /* =====================================================================
     CRTANJE: ekran = okvir (jednom) + delovi data-r (samo kad se promene)
     ===================================================================== */
  let VKEY = null,
    pendingY = null;
  const scrollMem = new Map();
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  function setR(scope, name, html) {
    const el = scope && scope.querySelector(`[data-r="${name}"]`);
    if (!el || el.__h === html) return null;
    el.__h = html;
    el.innerHTML = html;
    return el;
  }
  const skel = (n, cls) =>
    `<div class="sk ${cls || ""}" aria-hidden="true">${"<i></i>".repeat(n || 3)}</div>`;
  const empty = (icon, t, sub) =>
    `<div class="empty"><span class="ei">${icon}</span><b>${esc(t)}</b>${sub ? `<span>${esc(sub)}</span>` : ""}</div>`;
  const failed = () =>
    `<div class="empty"><span class="ei">${I.x}</span><b>Podaci trenutno nisu dostupni</b><button class="btn line sm" type="button" data-retry>Probaj ponovo</button></div>`;
  const head = (title, to, label, extra) =>
    `<div class="shd">${to != null && !GUEST ? `<a class="back" href="#${esc(to)}" data-back>${I.back}<span>${esc(label || "Početna")}</span></a>` : ""}<div class="sht"><h1>${title}</h1>${extra || ""}</div></div>`;

  function route() {
    if (GUEST && location.hash !== "#raspored." + GUEST) {
      goReplace("#raspored." + GUEST);
      return;
    }
    RT = parse();
    if (!ME && !GUEST) return;
    const key = keyOf(RT);
    if (key !== VKEY) mount(key);
    refresh();
    // skrol se vraća tek kad je lista nacrtana (okvir je kratak)
    if (pendingY != null) {
      scrollTo(0, pendingY);
      pendingY = null;
    }
  }
  function mount(key) {
    if (VKEY) scrollMem.set(VKEY, scrollY);
    hideSel();
    root.classList.remove("composing");
    CQ = null;
    deferBody = false;
    VKEY = key;
    const v = VIEWS[key.split(":")[0]];
    main.innerHTML = `<div class="view${reduce ? "" : " in"}" data-v="${key.split(":")[0]}">${v.shell(RT)}</div>`;
    scrollTo(0, 0);
    pendingY = wentBack ? scrollMem.get(key) || 0 : null;
    if (
      document.activeElement &&
      document.activeElement !== document.body &&
      !main.contains(document.activeElement)
    )
      document.activeElement.blur();
  }
  let painting = false;
  function refresh() {
    if (painting || (!ME && !GUEST) || !VKEY) return;
    painting = true;
    try {
      D = derive();
      const v = VIEWS[VKEY.split(":")[0]];
      v.fill(main.firstElementChild, RT);
      overlays();
      notice();
    } finally {
      painting = false;
    }
  }

  /* ---------- periodi (čipovi) ---------- */
  const plabel = (it) =>
    it.type === "month" &&
    it.year &&
    it.year !== yr() &&
    !/\d{4}$/.test(it.title || "")
      ? `${it.title} ${it.year}`
      : it.title || "Period";
  const plabelFull = (it) =>
    it.type === "month" && it.year && !/\d{4}$/.test(it.title || "")
      ? `${it.title} ${it.year}`
      : it.title || "Period";
  /* bez perioda u adresi: aktuelni, ili poslednji raniji koji nešto ima */
  function pickPid(pid, cnt) {
    if (pid && D.P.has(pid)) return pid;
    const L = D.latest;
    if (!L) return null;
    for (let i = D.periods.indexOf(L); i >= 0; i--)
      if (cnt(D.P.get(D.periods[i].id))) return D.periods[i].id;
    return L.id;
  }
  function chips(scope, sec, pid, cnt) {
    const cur = D.latest && D.latest.id;
    const el = setR(
      scope,
      "chips",
      `<nav class="chips" aria-label="Period">${D.periods
        .map((it) => {
          const n = cnt(D.P.get(it.id)),
            on = it.id === pid;
          return `<a class="chip${on ? " on" : ""}${n ? "" : " zero"}" href="#${sec}.${esc(it.id)}"${on ? ' aria-current="page"' : ""}>${esc(plabel(it))}${it.id === cur ? '<i class="now" title="Aktuelni period"></i>' : ""}${n ? `<b>${n}</b>` : ""}</a>`;
        })
        .join("")}</nav>`,
    );
    const nav = scope.querySelector(".chips");
    if (nav && (el || nav.__pid !== pid)) {
      nav.__pid = pid;
      const on = nav.querySelector(".on");
      // izabran period se pomeri u vidno polje samo ako je van njega
      if (
        on &&
        (on.offsetLeft < nav.scrollLeft + 16 ||
          on.offsetLeft + on.offsetWidth >
            nav.scrollLeft + nav.clientWidth - 16)
      )
        nav.scrollLeft = Math.max(
          0,
          on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2,
        );
    }
  }

  const VIEWS = {};

  /* ---------- POČETNA ---------- */
  VIEWS.home = {
    shell: () => `<section class="home">
      <div class="hello"><p class="eyebrow" data-r="per"></p><h1>Zdravo<span data-r="nm"></span></h1></div>
      <div class="tiles" data-r="tiles">${skel(5, "tiles")}</div>
    </section>`,
    fill(s) {
      setR(s, "nm", ME && ME.name ? ", " + esc(first(ME.name)) + "." : ".");
      if (!RAW.items) return;
      const L = D.latest,
        P = L && D.P.get(L.id);
      setR(
        s,
        "per",
        `${L ? esc(plabelFull(L)) + " · " : ""}${esc(CLIENT.name)}`,
      );
      const tile = (href, cls, icon, t, sub, extra, badge) =>
        `<a class="tile ${cls}" href="#${href}"><span class="ti">${icon}</span><span class="tb"><span class="tt">${t}${badge ? `<em class="new">${badge}</em>` : ""}</span><span class="ts">${sub}</span>${extra || ""}</span><span class="tg">${I.arr}</span></a>`;
      const ready = (...c) => has(...c);
      // izveštaji
      let rep;
      if (!ready("reports")) rep = "…";
      else {
        const n = P ? P.reports.length : 0,
          all = D.R.size;
        rep = n
          ? `${n} ${pl(n, "izveštaj", "izveštaja", "izveštaja")} · poslednji ${fmtD(P.reports[0].createdAt)}`
          : all
            ? `${all} ${pl(all, "izveštaj", "izveštaja", "izveštaja")} ukupno`
            : "Još nema izveštaja";
      }
      const repNew =
        ready("reports") && [...D.R.values()].some((r) => fresh72(r.createdAt));
      // skripte
      let scr = "…",
        bar = "";
      if (ready("scripts")) {
        const L2 = P ? P.scripts : [],
          n = L2.length;
        if (n) {
          const cnt = STAGES.map(() => 0);
          L2.forEach((x) => cnt[stageIx(x)]++);
          const done = cnt[LAST],
            open = L2.reduce((a, x) => a + openOf(D.byS.get(x.id)), 0);
          scr = `${n} ${pl(n, "skripta", "skripte", "skripti")}${done ? ` · ${done} ${pl(done, "objavljena", "objavljene", "objavljeno")}` : ""}${open ? ` · ${open} ${pl(open, "otvoren komentar", "otvorena komentara", "otvorenih komentara")}` : ""}`;
          bar = `<span class="pbar" aria-hidden="true">${STAGES.map((st, k) => (cnt[k] ? `<i style="flex:${cnt[k]};--c:${st.c}"></i>` : "")).join("")}</span>`;
        } else scr = "Još nema skripti za ovaj period";
      }
      // kreative
      let cr = "…",
        thumbs = "";
      if (ready("creatives")) {
        const L3 = P ? P.creatives : [],
          n = L3.length;
        cr = n
          ? `${n} ${pl(n, "kreativa", "kreative", "kreativa")}`
          : D.CR.size
            ? `${D.CR.size} ${pl(D.CR.size, "kreativa", "kreative", "kreativa")} ukupno`
            : "Kreative stižu uskoro";
        const src = (n ? L3 : [...D.CR.values()])
          .slice(-4)
          .reverse()
          .map(posterOf)
          .filter(Boolean)
          .slice(0, 4);
        if (src.length)
          thumbs = `<span class="thumbs" aria-hidden="true">${src.map((u) => `<img src="${esc(u)}" alt="" loading="lazy" decoding="async">`).join("")}</span>`;
      }
      const crNew =
        ready("creatives") &&
        [...D.CR.values()].some((c) => fresh72(c.createdAt));
      // raspored
      let org = "…";
      if (ready("schedules")) {
        const nx = D.oList.find((o) => oEnd(o) >= new Date());
        org = !nx
          ? "Nema zakazanih snimanja"
          : oWhen(nx).live
            ? `Snimanje je u toku${nx.end ? " · do " + esc(nx.end) : ""}`
            : `Sledeće: ${esc(dayLabel(nx))}${nx.start ? " · " + esc(nx.start) : ""}`;
      }
      // šifre
      let pv = "…";
      if (ready("vault")) {
        const n = D.V.length;
        pv = n
          ? `${n} ${pl(n, "nalog", "naloga", "naloga")}${UNLOCKED ? "" : " · zaključano"}`
          : "Još nema sačuvanih naloga";
      }
      setR(
        s,
        "tiles",
        tile(
          "reporting",
          "t-rep",
          I.doc,
          "Izveštaji",
          rep,
          "",
          repNew ? "Novo" : "",
        ) +
          tile("creative", "t-scr", I.pen, "Skripte", scr, bar) +
          tile(
            "creatives",
            "t-cr",
            I.film,
            "Kreative",
            cr,
            thumbs,
            crNew ? "Novo" : "",
          ) +
          tile("organisation", "t-org", I.cal, "Raspored snimanja", org) +
          tile("privacy", "t-pv", I.lock, "Šifre naloga", pv),
      );
    },
  };

  /* ---------- IZVEŠTAJI ---------- */
  VIEWS.rep = {
    shell: () =>
      `<section class="sec">${head("Izveštaji", "")}<div data-r="chips"></div><div data-r="list">${skel(3)}</div></section>`,
    fill(s, r) {
      if (ERR.items || ERR.reports) return void setR(s, "list", failed());
      if (!has("items", "reports")) return;
      const cnt = (P) => P.reports.length,
        pid = pickPid(r.pid, cnt),
        P = pid && D.P.get(pid);
      chips(s, "reporting", pid, cnt);
      if (!P || !P.reports.length)
        return void setR(
          s,
          "list",
          empty(I.doc, "Još nema izveštaja", P ? plabelFull(P.it) : ""),
        );
      setR(
        s,
        "list",
        `<ol class="rows">${P.reports
          .map((x) => {
            const lo = hasLoom(x),
              dc = hasDoc(x),
              to = `reporting.${pid}.${dc ? "pisani" : "loom"}.${x.id}`;
            return `<li class="rw"><a class="row" href="#${esc(to)}"><span class="ric${dc ? "" : " vid"}">${dc ? I.doc : I.play}</span><span class="rtx"><b>${esc(x.title || "Izveštaj")}</b><small>${fmtD(x.createdAt)}${lo && dc ? " · video i pisani" : lo ? " · video" : ""}</small></span>${fresh72(x.createdAt) ? '<em class="new">Novo</em>' : ""}<span class="go">${I.arr}</span></a>${lo && dc ? `<a class="mini" href="#reporting.${esc(pid)}.loom.${esc(x.id)}">${I.play}<span>Video</span></a>` : ""}</li>`;
          })
          .join("")}</ol>`,
      );
    },
  };
  /* pisani izveštaj (ili stranica sa sajta) preko celog ekrana */
  const htmlCache = new Map();
  VIEWS.doc = {
    shell: (r) =>
      `<section class="docv">${head('<span data-r="t">Izveštaj</span>', "reporting." + (r.pid || ""), "Izveštaji", '<span class="acts" data-r="acts"></span>')}<div class="frame" id="dframe"><div class="ld"><i></i></div></div></section>`,
    fill(s, r) {
      if (ERR.items || ERR.reports) return void setR(s, "acts", "");
      if (!has("items", "reports")) return;
      const x = D.R.get(r.rid),
        box = $("#dframe", s);
      if (!x || !hasDoc(x)) {
        if (box && !box.__gone) {
          box.__gone = true;
          box.innerHTML = empty(I.doc, "Izveštaj više ne postoji");
        }
        return;
      }
      setR(s, "t", esc(x.title || "Izveštaj"));
      const page = pageOf(x);
      setR(
        s,
        "acts",
        (hasLoom(x)
          ? `<a class="btn line sm" href="#reporting.${esc(x.monthId)}.loom.${esc(x.id)}">${I.play}<span>Video</span></a>`
          : "") +
          (page
            ? `<a class="btn line sm" href="${esc(page)}" target="_blank" rel="noopener"><span>Novi prozor</span>${I.ext}</a>`
            : ""),
      );
      if (box && box.__rid !== x.id) {
        box.__rid = x.id;
        loadDoc(x, box);
      }
    },
  };
  function loadDoc(x, box) {
    const page = pageOf(x);
    const put = (f) => {
      f.addEventListener("load", () => box.classList.add("ok"), { once: true });
      box.querySelectorAll("iframe").forEach((o) => o.remove());
      box.appendChild(f);
    };
    if (page) {
      const f = document.createElement("iframe");
      f.title = x.title || "Stranica";
      f.src = page;
      put(f);
      return;
    }
    const got = htmlCache.has(x.id)
      ? Promise.resolve(htmlCache.get(x.id))
      : reportHTML(x).then((h) => (htmlCache.set(x.id, h), h));
    got
      .then((html) => {
        if (box.__rid !== x.id || !box.isConnected) return;
        const f = document.createElement("iframe");
        f.setAttribute(
          "sandbox",
          "allow-scripts allow-popups allow-popups-to-escape-sandbox",
        );
        f.title = x.title || "Pisani izveštaj";
        f.setAttribute("referrerpolicy", "no-referrer");
        f.srcdoc =
          html ||
          '<p style="font-family:sans-serif;padding:40px">Izveštaj je prazan.</p>';
        put(f);
      })
      .catch(() => {
        if (box.__rid !== x.id || !box.isConnected) return;
        box.__rid = null;
        box.innerHTML = `<div class="empty"><b>Izveštaj nije mogao da se učita</b><button class="btn line sm" type="button" data-redoc>Probaj ponovo</button></div>`;
      });
  }

  /* ---------- SKRIPTE ---------- */
  VIEWS.scr = {
    shell: () =>
      `<section class="sec">${head("Skripte", "")}<div data-r="chips"></div><div data-r="sum"></div><div data-r="list">${skel(4)}</div></section>`,
    fill(s, r) {
      if (ERR.items || ERR.scripts) return void setR(s, "list", failed());
      if (!has("items", "scripts", "comments")) return;
      const cnt = (P) => P.scripts.length,
        pid = pickPid(r.pid, cnt),
        P = pid && D.P.get(pid);
      chips(s, "creative", pid, cnt);
      const L = P ? P.scripts : [];
      if (!L.length) {
        setR(s, "sum", "");
        return void setR(
          s,
          "list",
          empty(I.pen, "Još nema skripti", P ? plabelFull(P.it) : ""),
        );
      }
      const c = STAGES.map(() => 0);
      L.forEach((x) => c[stageIx(x)]++);
      setR(
        s,
        "sum",
        `<div class="phase"><span class="pbar big" aria-hidden="true">${STAGES.map((st, k) => (c[k] ? `<i style="flex:${c[k]};--c:${st.c}"></i>` : "")).join("")}</span><ul class="legend">${STAGES.map((st, k) => `<li class="${c[k] ? "" : "z"}" style="--c:${st.c}"><i></i>${esc(st.n)}<b>${c[k]}</b></li>`).join("")}</ul></div>`,
      );
      let i = 0;
      const groups = STAGES.map((st, k) => {
        const G = L.filter((x) => stageIx(x) === k);
        if (!G.length) return "";
        return `<h2 class="gh" style="--c:${st.c}"><i></i>${esc(st.n)}<span>${G.length}</span></h2><ol class="rows">${G.map(
          (x) => {
            const n = ++i,
              op = openOf(D.byS.get(x.id)),
              meta = [x.format, x.location].filter(Boolean).join(" · ");
            return `<li><a class="row" href="#creative.${esc(pid)}.${esc(x.id)}"><span class="sn">${pad2(n)}</span><span class="rtx"><b>${esc(x.title || "Skripta")}</b>${meta ? `<small>${esc(meta)}</small>` : ""}</span>${op ? `<span class="cmn" title="Otvoreni komentari">${I.msg}${op}</span>` : ""}${dots(k)}<span class="go">${I.arr}</span></a></li>`;
          },
        ).join("")}</ol>`;
      }).join("");
      setR(s, "list", groups);
    },
  };
  const dots = (ix) =>
    `<span class="dots" aria-hidden="true">${STAGES.map((st, k) => `<i class="${k < ix ? "d" : k === ix ? "c" : ""}" style="--c:${STAGES[ix].c}"></i>`).join("")}</span>`;

  /* jedna skripta: tekst + komentari (označi tekst → Komentariši) */
  VIEWS.script = {
    shell: (r) => `<section class="scv">
      ${head('<span data-r="t">Skripta</span>', "creative." + r.pid, "Skripte", '<span class="snav" data-r="nav"></span>')}
      <p class="smeta" data-r="meta"></p>
      <ol class="steps" data-r="steps"></ol>
      <div class="sgrid">
        <article class="paper"><div class="pbody" id="pbody">${skel(6, "lines")}</div></article>
        <aside class="crail">
          <div class="chd"><h2>Komentari</h2><span data-r="cc"></span><button class="btn solid sm cnew" type="button" data-cnew>${I.plus}<span>Komentar</span></button></div>
          ${composer("cform")}
          <ol class="clist" data-r="clist"></ol>
        </aside>
      </div>
      <div class="scrim" data-ccancel></div>
    </section>`,
    fill(s, r) {
      if (ERR.items || ERR.scripts) return void setBody(s, null, failed());
      if (!has("items", "scripts", "comments")) return;
      const x = D.S.get(r.sid);
      if (x && x.monthId !== r.pid)
        return void goReplace(`#creative.${x.monthId}.${x.id}`);
      if (!x) {
        setR(s, "t", "Skripta ne postoji");
        setBody(s, null, empty(I.pen, "Ova skripta više ne postoji"));
        setR(s, "clist", "");
        return;
      }
      const P = D.P.get(r.pid),
        L = P.scripts,
        i = L.indexOf(x),
        ix = stageIx(x);
      setR(s, "t", esc(x.title || "Skripta"));
      setR(
        s,
        "nav",
        `<a class="ib${i > 0 ? "" : " off"}" href="#creative.${esc(r.pid)}.${esc((L[i - 1] || x).id)}" aria-label="Prethodna skripta">${I.l}</a><span>${i + 1} / ${L.length}</span><a class="ib${i < L.length - 1 ? "" : " off"}" href="#creative.${esc(r.pid)}.${esc((L[i + 1] || x).id)}" aria-label="Sledeća skripta">${I.r}</a>`,
      );
      setR(
        s,
        "meta",
        esc(
          [plabelFull(P.it), x.format, x.location].filter(Boolean).join(" · "),
        ),
      );
      setR(
        s,
        "steps",
        STAGES.map(
          (st, k) =>
            `<li class="${k < ix || (k === ix && ix === LAST) ? "d" : k === ix ? "c" : ""}" style="--c:${STAGES[ix].c}"><i>${k < ix || (k === ix && ix === LAST) ? I.check : ""}</i><span>${esc(st.n)}</span></li>`,
        ).join(""),
      );
      const C = D.byS.get(x.id) || [],
        op = openOf(C);
      setR(
        s,
        "cc",
        C.length
          ? `${op ? `${op} ${pl(op, "otvoren", "otvorena", "otvorenih")}` : "sve rešeno"}`
          : "",
      );
      setBody(s, x);
      setR(
        s,
        "clist",
        C.length
          ? C.map((c) => cCard(c, "comments")).join("")
          : `<li class="cnone">Još nema komentara.</li>`,
      );
    },
  };
  /* tekst skripte se ne crta ponovo dok je tekst označen ili se piše komentar na citat */
  let ANCH = new Map(),
    deferBody = false;
  function setBody(s, x, html) {
    const b = $("#pbody", s);
    if (!b) return;
    if (!x) {
      if (b.__sig !== html) {
        b.__sig = html;
        b.innerHTML = html;
      }
      return;
    }
    const C = (D.byS.get(x.id) || []).filter((c) => !c.resolved && c.quote);
    const sig =
      bodyOf(x) +
      "\u0001" +
      C.map((c) =>
        [c.id, c.quote, c.before || "", c.after || ""].join("\u0002"),
      ).join("\u0003");
    if (b.__sig === sig) return;
    if (SEL || CQ) {
      deferBody = true;
      return;
    }
    deferBody = false;
    b.__sig = sig;
    b.innerHTML =
      bodyOf(x) ||
      `<div class="empty"><span class="ei">${I.pen}</span><b>Tekst stiže uskoro</b></div>`;
    ANCH = new Map();
    C.slice()
      .reverse()
      .forEach((c) => {
        const rg = findRange(b, c.quote, c.before, c.after);
        if (!rg) return;
        const ms = wrapRange(rg, b, c.id, "hl");
        if (ms.length) ANCH.set(c.id, ms);
      });
    // kartice komentara znaju da li im citat postoji u tekstu
    const cl = s.querySelector('[data-r="clist"]');
    if (cl) cl.__h = null;
  }
  /* citat se traži bez razmaka, pa ga ne kvare prelomi redova; tekst oko citata razrešava ponavljanja */
  const squash = (t) => String(t || "").replace(/\s+/g, "");
  function findRange(rootEl, quote, before, after) {
    const q = squash(quote);
    if (!q) return null;
    const map = [];
    let hay = "";
    const w = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      const d = n.data;
      for (let i = 0; i < d.length; i++) {
        if (/\s/.test(d[i])) continue;
        hay += d[i];
        map.push([n, i]);
      }
    }
    const b = squash(before).slice(-24),
      a = squash(after).slice(0, 24);
    let at = -1,
      k;
    if (b && a && (k = hay.indexOf(b + q + a)) >= 0) at = k + b.length;
    if (at < 0 && b && (k = hay.indexOf(b + q)) >= 0) at = k + b.length;
    if (at < 0 && a && (k = hay.indexOf(q + a)) >= 0) at = k;
    if (at < 0) at = hay.indexOf(q);
    if (at < 0) return null;
    const st = map[at],
      en = map[at + q.length - 1],
      rg = document.createRange();
    rg.setStart(st[0], st[1]);
    rg.setEnd(en[0], en[1] + 1);
    return rg;
  }
  function wrapRange(rg, rootEl, cid, cls) {
    const sc = rg.startContainer,
      so = rg.startOffset,
      ec = rg.endContainer,
      eo = rg.endOffset,
      list = [],
      out = [];
    const w = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) if (rg.intersectsNode(n)) list.push(n);
    list.forEach((t) => {
      const a = t === sc ? so : 0,
        b = t === ec ? eo : t.data.length;
      if (b <= a) return;
      let mid = t;
      if (a > 0) mid = t.splitText(a);
      if (b - a < mid.data.length) mid.splitText(b - a);
      if (!mid.data.trim()) return;
      const m = document.createElement("mark");
      m.className = cls;
      if (cid) m.dataset.cid = cid;
      mid.parentNode.insertBefore(m, mid);
      m.appendChild(mid);
      out.push(m);
    });
    return out;
  }
  function unwrap(sel) {
    $$(sel).forEach((m) => {
      const p = m.parentNode;
      while (m.firstChild) p.insertBefore(m.firstChild, m);
      m.remove();
      p.normalize();
    });
  }

  /* kartica komentara (skripta ili kreativa) */
  const isMine = (c) =>
    c.author === "client" && !!ME && !!c.authorUid && c.authorUid === ME.uid;
  function cCard(c, col) {
    const res = !!c.resolved,
      mine = isMine(c),
      cr = col === "creativeComments";
    const chip = cr
      ? c.at != null
        ? `<button type="button" class="tchip" data-seek="${Number(c.at)}">${I.play}${fmtT(c.at)}</button>`
        : c.slide != null
          ? `<button type="button" class="tchip" data-slide="${Number(c.slide)}">Slajd ${Number(c.slide) + 1}</button>`
          : ""
      : "";
    const quote =
      !cr && c.quote
        ? `<button type="button" class="cqb" data-jump="${esc(c.id)}"${ANCH.has(c.id) ? "" : " disabled"}>${esc(c.quote)}</button>`
        : "";
    return `<li class="cc${res ? " res" : ""}${mine ? " mine" : ""}" data-cid="${esc(c.id)}">${quote}${chip}<p>${esc(c.text)}</p><div class="cmt"><b>${esc(c.authorName || CLIENT.short)}</b><time datetime="${new Date(c.createdAt || 0).toISOString()}">${ago(c.createdAt)}</time>${res ? `<span class="ok">${I.check}Rešeno</span>` : ""}${!res && mine ? `<button type="button" class="cdel" data-cdel="${esc(c.id)}" data-col="${col}" aria-label="Obriši komentar">${I.trash}</button>` : ""}</div></li>`;
  }
  const composer = (id) =>
    `<form class="cform" id="${id}" novalidate><div class="cq" hidden><span class="cqt"></span><button type="button" class="cqx" aria-label="Ukloni">${I.x}</button></div><textarea rows="2" maxlength="2000" placeholder="Napiši komentar…" aria-label="Komentar"></textarea><div class="cft"><button type="button" class="btn ghost sm" data-ccancel>Otkaži</button><button type="submit" class="btn solid sm" data-csend disabled>Pošalji</button></div></form>`;

  /* ---------- komentar na skriptu: označi tekst → Komentariši ---------- */
  let SEL = null,
    CQ = null,
    selTm = 0,
    sending = false;
  const selbtn = document.createElement("button");
  selbtn.type = "button";
  selbtn.className = "selbtn";
  selbtn.hidden = true;
  selbtn.innerHTML = `${I.msg}<span>Komentariši</span>`;
  document.body.appendChild(selbtn);
  function selInfo() {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const b = $("#pbody");
    if (!b) return null;
    const r = sel.getRangeAt(0);
    if (!b.contains(r.startContainer) || !b.contains(r.endContainer))
      return null;
    const quote = r.toString().replace(/\s+/g, " ").trim();
    if (squash(quote).length < 2) return null;
    const pre = document.createRange();
    pre.selectNodeContents(b);
    pre.setEnd(r.startContainer, r.startOffset);
    const post = document.createRange();
    post.selectNodeContents(b);
    post.setStart(r.endContainer, r.endOffset);
    return {
      quote: quote.slice(0, 600),
      before: pre.toString().replace(/\s+/g, " ").slice(-40),
      after: post.toString().replace(/\s+/g, " ").slice(0, 40),
      rect: r.getBoundingClientRect(),
    };
  }
  function updSel() {
    SEL = VKEY && VKEY.startsWith("script:") && ME ? selInfo() : null;
    if (!SEL) {
      hideSel();
      if (deferBody && !CQ) refresh();
      return;
    }
    const r = SEL.rect,
      w = 150,
      top = fine ? r.top - 48 : r.bottom + 12;
    selbtn.style.left =
      Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) +
      "px";
    selbtn.style.top = Math.max(68, Math.min(innerHeight - 56, top)) + "px";
    selbtn.hidden = false;
  }
  function hideSel() {
    selbtn.hidden = true;
  }
  document.addEventListener("selectionchange", () => {
    clearTimeout(selTm);
    selTm = setTimeout(updSel, 120);
  });
  addEventListener("scroll", () => !selbtn.hidden && updSel(), {
    passive: true,
  });
  selbtn.addEventListener("pointerdown", (e) => e.preventDefault());
  selbtn.addEventListener("click", () => {
    const info = SEL || selInfo();
    if (!info) return;
    CQ = { quote: info.quote, before: info.before, after: info.after };
    getSelection().removeAllRanges();
    SEL = null;
    hideSel();
    markPending();
    openComposer();
  });
  function markPending() {
    unwrap("mark.pend");
    const b = $("#pbody");
    if (!b || !CQ) return;
    const rg = findRange(b, CQ.quote, CQ.before, CQ.after);
    if (rg) wrapRange(rg, b, null, "pend");
  }
  const activeForm = () =>
    VKEY && VKEY.startsWith("script:") ? $("#cform") : $("#vform");
  function syncForm(f) {
    f = f || activeForm();
    if (!f) return;
    const q = f.querySelector(".cq"),
      t = f.querySelector(".cqt"),
      isV = f.id === "vform";
    const label = isV ? cxLabel() : CQ ? CQ.quote : "";
    q.hidden = !label;
    t.textContent = label;
    q.classList.toggle("ctx", isV);
    f.classList.toggle(
      "has",
      !!label || !!f.querySelector("textarea").value.trim(),
    );
    f.querySelector("[data-csend]").disabled =
      sending || !f.querySelector("textarea").value.trim();
  }
  function autoGrow(t) {
    t.style.height = "auto";
    t.style.height = Math.min(t.scrollHeight, 220) + "px";
  }
  function openComposer() {
    const f = $("#cform");
    if (!f) return;
    root.classList.add("composing");
    syncForm(f);
    const t = f.querySelector("textarea");
    setTimeout(
      () => t.focus({ preventScroll: WIDE.matches }),
      WIDE.matches ? 0 : 60,
    );
    if (WIDE.matches)
      f.scrollIntoView({
        block: "nearest",
        behavior: reduce ? "auto" : "smooth",
      });
  }
  function closeComposer(clear) {
    root.classList.remove("composing");
    if (clear) {
      CQ = null;
      CX = null;
      unwrap("mark.pend");
      const f = activeForm();
      if (f) {
        const t = f.querySelector("textarea");
        t.value = "";
        autoGrow(t);
        t.blur();
        syncForm(f);
      }
      if (deferBody) refresh();
    }
  }
  async function sendScript(f) {
    const x = D && D.S.get(RT.sid),
      t = f.querySelector("textarea"),
      text = t.value.trim();
    if (!x || !text || sending) return;
    const now = Date.now(),
      q = CQ;
    const data = {
      clientId: CLIENT.id,
      scriptId: x.id,
      monthId: x.monthId,
      text: text.slice(0, 2000),
      quote: q ? q.quote : "",
      before: q ? q.before : "",
      after: q ? q.after : "",
      author: "client",
      authorName: ME.name || CLIENT.short,
      authorUid: ME.uid,
      createdAt: now,
      order: now,
      resolved: false,
    };
    sending = true;
    t.value = "";
    autoGrow(t);
    CQ = null;
    unwrap("mark.pend");
    syncForm(f);
    root.classList.remove("composing");
    t.blur();
    try {
      await putDoc("comments", newId(), data);
      toast("Komentar je poslat");
    } catch (e) {
      t.value = text;
      autoGrow(t);
      CQ = q;
      markPending();
      toast("Komentar nije poslat. Probaj ponovo.");
      if (!WIDE.matches) root.classList.add("composing");
    } finally {
      sending = false;
      syncForm(f);
      if (deferBody && !CQ) refresh();
    }
  }
  async function delComment(id, col) {
    const L = col === "comments" ? RAW.comments : RAW.creativeComments,
      c = (L || []).find((x) => x.id === id);
    if (!c) return;
    const { id: _, ...data } = c;
    try {
      await delDoc(col, id);
      toast("Komentar je obrisan", {
        label: "Vrati",
        fn: () =>
          putDoc(col, id, data).catch(() => toast("Komentar nije vraćen.")),
      });
    } catch (e) {
      toast("Komentar nije obrisan.");
    }
  }
  function flash(el) {
    if (!el) return;
    el.classList.remove("lit");
    void el.offsetWidth;
    el.classList.add("lit");
    setTimeout(() => el.classList.remove("lit"), 1400);
  }

  /* ---------- KREATIVE ---------- */
  const foldersOf = (P) =>
    ((P && P.it.fcFolders) || [])
      .filter((f) => f && f.id)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
  const folderOf = (P, fid) =>
    (fid && foldersOf(P).find((f) => f.id === fid)) || null;
  const crIn = (P, fid) =>
    P.creatives.filter((c) => fidOf(P, c) === (fid || null));
  const fmtT = (t) => {
    t = Math.max(0, Math.floor(Number(t) || 0));
    return Math.floor(t / 60) + ":" + pad2(t % 60);
  };
  VIEWS.cr = {
    shell: () =>
      `<section class="sec">${head("Kreative", "")}<div data-r="chips"></div><div data-r="crumb"></div><div data-r="gal">${skel(6, "grid")}</div></section>`,
    fill(s, r) {
      if (ERR.items || ERR.creatives) return void setR(s, "gal", failed());
      if (!has("items", "creatives", "creativeComments")) return;
      const cnt = (P) => P.creatives.length,
        pid = pickPid(r.pid, cnt),
        P = pid && D.P.get(pid);
      chips(s, "creatives", pid, cnt);
      if (!P)
        return void setR(s, "gal", empty(I.film, "Kreative stižu uskoro"));
      const F = folderOf(P, r.fid);
      setR(
        s,
        "crumb",
        F
          ? `<div class="crumb" style="--fc:${esc(F.color || "#e2231a")}"><a href="#creatives.${esc(pid)}" data-back>${esc(plabelFull(P.it))}</a>${I.r}<b><i></i>${esc(F.name || "Folder")}</b></div>`
          : "",
      );
      const L = crIn(P, F ? F.id : null),
        FS = F
          ? []
          : foldersOf(P)
              .map((f) => ({ f, L: crIn(P, f.id) }))
              .filter((x) => x.L.length);
      if (!L.length && !FS.length)
        return void setR(
          s,
          "gal",
          empty(
            I.film,
            F ? "Folder je prazan" : "Kreative stižu uskoro",
            F ? "" : plabelFull(P.it),
          ),
        );
      const folds = FS.length
        ? `<ol class="folds">${FS.map(({ f, L: FL }) => {
            const th = FL.map(posterOf).filter(Boolean).slice(0, 3),
              cm = FL.reduce((a, c) => a + openOf(D.ccBy.get(c.id)), 0);
            return `<li><a class="fold" href="#creatives.${esc(pid)}.~${esc(f.id)}" style="--fc:${esc(f.color || "#e2231a")}"><span class="fth">${th.map((u) => `<img src="${esc(u)}" alt="" loading="lazy" decoding="async">`).join("") || I.folder}</span><span class="ftx"><b>${esc(f.name || "Folder")}</b><small>${FL.length} ${pl(FL.length, "kreativa", "kreative", "kreativa")}${cm ? ` · ${cm} ${pl(cm, "komentar", "komentara", "komentara")}` : ""}</small></span><span class="go">${I.arr}</span></a></li>`;
          }).join("")}</ol>`
        : "";
      const cards = L.length
        ? `${FS.length ? '<h2 class="gh plain">Ostale kreative</h2>' : ""}<ol class="grid">${L.map(
            (c, i) => {
              const k = kindOf(c),
                p = posterOf(c),
                op = openOf(D.ccBy.get(c.id)),
                f = (c.files || [])[0];
              return `<li><a class="gc" href="#creatives.${esc(pid)}${F ? ".~" + esc(F.id) : ""}.${esc(c.id)}"><span class="gf">${p ? `<img src="${esc(p)}" alt="" decoding="async"${i > 7 ? ' loading="lazy"' : ""}>` : k === "video" && f ? `<video src="${esc(srcOf(f))}#t=0.5" muted playsinline preload="metadata"></video>` : `<span class="gn">${I.film}</span>`}${k !== "image" ? `<span class="gk">${k === "video" ? I.play : I.stack}</span>` : ""}${fresh72(c.createdAt) ? '<em class="new">Novo</em>' : ""}</span><span class="gt"><b>${esc(c.title || "Kreativa")}</b>${op ? `<span class="cmn">${I.msg}${op}</span>` : ""}</span></a></li>`;
            },
          ).join("")}</ol>`
        : "";
      setR(s, "gal", folds + cards);
    },
  };

  /* ---------- prekrivači: Loom video i kreativa preko celog ekrana ---------- */
  let OV = null; // {kind, el}
  function overlays() {
    const want =
      RT.v === "rep" && RT.type === "loom" && RT.rid
        ? "loom:" + RT.rid
        : RT.v === "cr" && RT.cid
          ? "cr"
          : null;
    if (OV && OV.kind !== want) closeOv();
    if (!want) return;
    if (!OV) openOv(want);
    if (OV.kind === "cr") fillViewer(OV.el);
    else fillLoom(OV.el);
  }
  function openOv(kind) {
    const el = document.createElement("div");
    el.className = "ov" + (kind === "cr" ? " vw" : " lo");
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.innerHTML =
      kind === "cr"
        ? `<div class="vwin" tabindex="-1">
          <header class="vwh"><button class="ib" type="button" data-close aria-label="Zatvori">${I.x}</button><div class="vwt"><b data-r="vt"></b><small data-r="vn"></small></div><span class="vwa" data-r="va"></span></header>
          <div class="vwb"><div class="stage" data-r="media"></div>
            <aside class="vside"><div class="chd"><h2>Komentari</h2><span data-r="vcc"></span></div>${composer("vform")}<ol class="clist" data-r="vlist"></ol></aside>
          </div></div>`
        : `<div class="ovs" data-close></div><div class="lbox2" tabindex="-1"><header class="vwh"><div class="vwt"><b data-r="lt"></b><small data-r="ld"></small></div><button class="ib" type="button" data-close aria-label="Zatvori">${I.x}</button></header><div class="lscr" data-r="lv"></div><div class="lft" data-r="la"></div></div>`;
    document.body.appendChild(el);
    root.classList.add("noscroll");
    OV = { kind, el, cid: null };
    requestAnimationFrame(() => el.classList.add("on"));
    // fokus u dijalog (Esc i strelice rade odmah), bez okvira oko dugmeta
    setTimeout(() => {
      const b = el.querySelector(".vwin,.lbox2");
      if (b) b.focus({ preventScroll: true });
    }, 30);
  }
  function closeOv() {
    if (!OV) return;
    const el = OV.el;
    el.querySelectorAll("video").forEach((v) => v.pause());
    OV = null;
    CX = null;
    root.classList.remove("noscroll", "composing");
    el.classList.remove("on");
    setTimeout(() => el.remove(), reduce ? 0 : 160);
  }
  function closeOvRoute() {
    if (RT.v === "rep") goBack(`reporting.${RT.pid || ""}`);
    else if (RT.v === "cr")
      goBack(`creatives.${RT.pid || ""}${RT.fid ? ".~" + RT.fid : ""}`);
  }
  const loomEmbed = (u) => {
    const m = /loom\.com\/(?:share|embed)\/([0-9a-z]{10,})/i.exec(u || "");
    return m ? `https://www.loom.com/embed/${m[1]}` : null;
  };
  function fillLoom(el) {
    if (!has("reports")) return;
    const x = D.R.get(RT.rid);
    if (!x || !hasLoom(x)) {
      if (netReady) {
        toast("Video više ne postoji");
        closeOvRoute();
      }
      return;
    }
    const emb = loomEmbed(x.loom);
    setR(el, "lt", esc(x.title || "Izveštaj"));
    setR(el, "ld", esc(fmtD(x.createdAt)));
    setR(
      el,
      "lv",
      emb
        ? `<iframe src="${esc(emb)}" title="${esc(x.title || "Loom video")}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`
        : `<a class="lfall" href="${esc(x.loom)}" target="_blank" rel="noopener">${I.play}<span>Pusti na Loom-u</span></a>`,
    );
    setR(
      el,
      "la",
      `<a class="btn line sm" href="${esc(x.loom)}" target="_blank" rel="noopener"><span>Otvori na Loom-u</span>${I.ext}</a>${hasDoc(x) ? `<a class="btn solid sm" href="#reporting.${esc(x.monthId)}.pisani.${esc(x.id)}">${I.doc}<span>Pisani izveštaj</span></a>` : ""}`,
    );
  }

  /* kreativa: slika, video ili karusel + komentari (video: u sekundi, karusel: na slajdu) */
  let CX = null; // {at} ili {slide}: na šta se odnosi komentar koji se piše
  const cxLabel = () =>
    CX
      ? CX.at != null
        ? "u " + fmtT(CX.at)
        : CX.slide != null
          ? `Slajd ${CX.slide + 1}`
          : ""
      : "";
  function fillViewer(el) {
    if (ERR.creatives) return;
    if (!has("items", "creatives", "creativeComments")) return;
    const c = D.CR.get(RT.cid),
      P = c && D.P.get(c.monthId);
    if (c && c.monthId !== RT.pid) return void goReplace("#" + crHash(c));
    if (!c) {
      if (netReady) {
        toast("Kreativa više ne postoji");
        closeOvRoute();
      }
      return;
    }
    const L = crIn(P, fidOf(P, c)),
      i = L.indexOf(c),
      base = `creatives.${esc(c.monthId)}${fidOf(P, c) ? ".~" + esc(fidOf(P, c)) : ""}.`;
    if (OV.cid !== c.id) {
      OV.cid = c.id;
      CX = null;
      syncForm($("#vform"));
    }
    setR(el, "vt", esc(c.title || "Kreativa"));
    setR(el, "vn", `${i + 1} / ${L.length} · ${esc(plabelFull(P.it))}`);
    const f0 = (c.files || [])[0];
    setR(
      el,
      "va",
      `${kindOf(c) !== "carousel" && f0 ? `<a class="ib" href="${esc(srcOf(f0))}" download="${esc((c.title || "kreativa").replace(/[\\/:*?"<>|]+/g, " ").trim())}" target="_blank" rel="noopener" aria-label="Preuzmi" title="Preuzmi">${I.dl}</a>` : ""}<a class="ib${i > 0 ? "" : " off"}" href="#${base}${esc((L[i - 1] || c).id)}" data-rep aria-label="Prethodna">${I.l}</a><a class="ib${i < L.length - 1 ? "" : " off"}" href="#${base}${esc((L[i + 1] || c).id)}" data-rep aria-label="Sledeća">${I.r}</a>`,
    );
    const m = setR(el, "media", mediaHTML(c));
    if (m) wireMedia(m);
    const C = D.ccBy.get(c.id) || [],
      op = openOf(C);
    setR(
      el,
      "vcc",
      C.length
        ? op
          ? `${op} ${pl(op, "otvoren", "otvorena", "otvorenih")}`
          : "sve rešeno"
        : "",
    );
    setR(
      el,
      "vlist",
      C.length
        ? C.map((x) => cCard(x, "creativeComments")).join("")
        : `<li class="cnone">Još nema komentara.</li>`,
    );
  }
  function mediaHTML(c) {
    const k = kindOf(c),
      fs = c.files || [],
      f = fs[0] || {};
    if (k === "video")
      return `<video class="md" src="${esc(srcOf(f))}"${c.poster ? ` poster="${esc(srcOf(c.poster))}"` : ""} controls playsinline preload="metadata"></video>`;
    if (k === "carousel")
      return `<div class="car" data-car><div class="ctr">${fs.map((x, i) => `<img src="${esc(srcOf(x))}" alt="Slajd ${i + 1}" draggable="false"${i > 1 ? ' loading="lazy"' : ""}>`).join("")}</div><button class="ib cpv" type="button" data-csd="-1" aria-label="Prethodni slajd">${I.l}</button><button class="ib cnx" type="button" data-csd="1" aria-label="Sledeći slajd">${I.r}</button><div class="cdots">${fs.map((x, i) => `<i${i ? "" : ' class="on"'}></i>`).join("")}</div></div>`;
    return `<img class="md" src="${esc(srcOf(f))}" alt="${esc(c.title || "Kreativa")}" draggable="false">`;
  }
  const slideOf = (car) => {
    const t = car.querySelector(".ctr");
    return t ? Math.round(t.scrollLeft / Math.max(1, t.clientWidth)) : 0;
  };
  function wireMedia(m) {
    const car = m.querySelector("[data-car]");
    if (!car) return;
    const t = car.querySelector(".ctr"),
      dots = [...car.querySelectorAll(".cdots i")];
    let raf = 0;
    const upd = () => {
      raf = 0;
      const i = slideOf(car);
      dots.forEach((d, k) => d.classList.toggle("on", k === i));
      car.querySelector(".cpv").classList.toggle("off", i <= 0);
      car.querySelector(".cnx").classList.toggle("off", i >= dots.length - 1);
    };
    t.addEventListener(
      "scroll",
      () => raf || (raf = requestAnimationFrame(upd)),
      { passive: true },
    );
    upd();
  }
  function goSlide(i) {
    const car = OV && OV.el.querySelector("[data-car]");
    if (!car) return;
    const t = car.querySelector(".ctr");
    t.scrollTo({
      left: i * t.clientWidth,
      behavior: reduce ? "auto" : "smooth",
    });
  }
  function captureCX() {
    if (!OV || OV.kind !== "cr" || CX) return;
    const v = OV.el.querySelector("video.md"),
      car = OV.el.querySelector("[data-car]");
    if (v && v.currentTime > 0.2) {
      v.pause();
      CX = { at: Math.round(v.currentTime * 10) / 10 };
    } else if (car) CX = { slide: slideOf(car) };
    syncForm($("#vform"));
  }
  async function sendCreative(f) {
    const c = D && D.CR.get(RT.cid),
      t = f.querySelector("textarea"),
      text = t.value.trim();
    if (!c || !text || sending) return;
    const now = Date.now(),
      x = CX;
    const data = {
      clientId: CLIENT.id,
      creativeId: c.id,
      monthId: c.monthId,
      text: text.slice(0, 2000),
      at: x && x.at != null ? x.at : null,
      slide: x && x.slide != null ? x.slide : null,
      author: "client",
      authorName: ME.name || CLIENT.short,
      authorUid: ME.uid,
      createdAt: now,
      order: now,
      resolved: false,
    };
    sending = true;
    t.value = "";
    autoGrow(t);
    CX = null;
    syncForm(f);
    t.blur();
    try {
      await putDoc("creativeComments", newId(), data);
      toast("Komentar je poslat");
    } catch (e) {
      t.value = text;
      autoGrow(t);
      CX = x;
      toast("Komentar nije poslat. Probaj ponovo.");
    } finally {
      sending = false;
      syncForm(f);
    }
  }

  /* ---------- RASPORED SNIMANJA ---------- */
  const fmtDM = new Intl.DateTimeFormat("sr-Latn-RS", {
    day: "numeric",
    month: "long",
  });
  const odate = (d) => {
    const [y, m, dd] = String(d || "")
      .split("-")
      .map(Number);
    return new Date(y || 1970, (m || 1) - 1, dd || 1);
  };
  const omin = (t) => {
    if (!t) return null;
    const [h, m] = String(t).split(":").map(Number);
    return isFinite(h) ? h * 60 + (m || 0) : null;
  };
  const oAt = (d, t) => {
    const x = odate(d),
      m = omin(t);
    if (m != null) x.setMinutes(m);
    return x;
  };
  const oStart = (o) => oAt(o.date, o.start || "00:00");
  const oEnd = (o) => {
    if (o.end) return oAt(o.date, o.end);
    const x = odate(o.date);
    x.setHours(23, 59);
    return x;
  };
  const oSig = (o) =>
    JSON.stringify([o.date, o.start, o.end, o.items, o.models, o.locations]);
  const oDur = (m) => {
    m = Math.max(0, Math.round(m || 0));
    const h = Math.floor(m / 60),
      r = m % 60;
    return h ? `${h} h${r ? ` ${r} min` : ""}` : `${r} min`;
  };
  const dayLabel = (o) => {
    const d = odate(o.date);
    return `${cap(fmtWD.format(d))}, ${fmtDM.format(d)}${d.getFullYear() !== yr() ? " " + d.getFullYear() : ""}`;
  };
  function oWhen(o) {
    const now = new Date(),
      s = oStart(o),
      e = oEnd(o);
    if (now >= s && now <= e) return { t: "U toku", live: true };
    if (now > e) return { t: "Završeno", past: true };
    const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()),
      days = Math.round((odate(o.date) - d0) / 864e5);
    if (days <= 0) {
      const m = Math.round((s - now) / 6e4);
      return {
        t:
          m < 60
            ? `Za ${Math.max(1, m)} min`
            : `Danas · za ${Math.floor(m / 60)} h`,
        soon: true,
      };
    }
    if (days === 1) return { t: "Sutra", soon: true };
    return { t: `Za ${days} ${pl(days, "dan", "dana", "dana")}` };
  }
  const initials = (n) =>
    String(n || "?")
      .trim()
      .split(/\s+/)
      .filter((w) => !/^dr\.?$/i.test(w))
      .slice(0, 2)
      .map((w) => w.charAt(0).toUpperCase())
      .join("") || "?";
  const avs = (names, max) =>
    `<span class="avs">${(names || [])
      .slice(0, max)
      .map((n) => `<i title="${esc(n)}">${esc(initials(n))}</i>`)
      .join(
        "",
      )}${(names || []).length > max ? `<i class="more">+${names.length - max}</i>` : ""}</span>`;
  const mapsURL = (q) =>
    "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
  function gcalURL(o) {
    const f = (x) =>
      `${x.getFullYear()}${pad2(x.getMonth() + 1)}${pad2(x.getDate())}T${pad2(x.getHours())}${pad2(x.getMinutes())}00`;
    const sc = (o.items || [])
      .filter((x) => x.k === "scene")
      .map(
        (x) =>
          `${x.start || "–"} ${x.title || "Scena"}${(x.models || []).length ? " · " + x.models.join(", ") : ""}`,
      )
      .join("\n");
    return (
      "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" +
      encodeURIComponent(`Snimanje · ${CLIENT.short}`) +
      "&dates=" +
      f(oStart(o)) +
      "/" +
      f(oEnd(o)) +
      "&ctz=Europe/Belgrade" +
      ((o.locations || []).length
        ? "&location=" + encodeURIComponent(o.locations.join(" · "))
        : "") +
      "&details=" +
      encodeURIComponent(sc)
    );
  }
  VIEWS.org = {
    shell: () =>
      `<section class="sec">${head("Raspored snimanja", "")}<div data-r="org">${skel(3)}</div></section>`,
    fill(s) {
      if (ERR.schedules) return void setR(s, "org", failed());
      if (!has("schedules")) return;
      if (!D.oList.length)
        return void setR(s, "org", empty(I.cal, "Još nema rasporeda"));
      const now = new Date(),
        up = D.oList.filter((o) => oEnd(o) >= now),
        past = D.oList.filter((o) => oEnd(o) < now).reverse(),
        nx = up[0];
      const row = (o) => {
        const w = oWhen(o),
          d = odate(o.date);
        return `<li><a class="row" href="#organisation.${esc(o.id)}"><span class="dn">${pad2(d.getDate())}</span><span class="rtx"><b>${esc(dayLabel(o))}</b><small>${esc(o.start || "")}${o.end ? " – " + esc(o.end) : ""}${w.past ? "" : ` · ${esc(w.t)}`}</small></span><span class="go">${I.arr}</span></a></li>`;
      };
      let h = "";
      if (nx) {
        const d = odate(nx.date),
          w = oWhen(nx),
          sc = (nx.items || []).filter((x) => x.k === "scene").length;
        h += `<a class="hero${w.live ? " live" : ""}" href="#organisation.${esc(nx.id)}"><span class="hd"><b>${d.getDate()}</b><small>${esc(MON[d.getMonth()].slice(0, 3))}</small></span><span class="hb"><span class="when${w.live ? " live" : w.soon ? " soon" : ""}">${w.live ? "U toku" : "Sledeće snimanje · " + esc(w.t)}</span><b class="hn">${esc(dayLabel(nx))}</b><span class="hm">${I.clk}${esc(nx.start || "–")}${nx.end ? " – " + esc(nx.end) : ""}${(nx.locations || []).length ? `<span>${I.pin}${esc(nx.locations.join(" · "))}</span>` : ""}<span>${sc} ${pl(sc, "scena", "scene", "scena")}</span></span>${(nx.models || []).length ? avs(nx.models, 6) : ""}</span><span class="go">${I.arr}</span></a>`;
      }
      if (up.length > 1)
        h += `<h2 class="gh plain">Zakazano</h2><ol class="rows">${up.slice(1).map(row).join("")}</ol>`;
      if (past.length)
        h += `<h2 class="gh plain">Ranija snimanja</h2><ol class="rows past">${past.map(row).join("")}</ol>`;
      setR(s, "org", h);
    },
  };
  /* jedan dan snimanja: šta se snima, gde, sa kim; tekuća scena je označena */
  const OPEN = new Set();
  VIEWS.day = {
    shell: (r) =>
      `<section class="sec dayv">${head('<span data-r="t">Snimanje</span>', r.guest ? null : "organisation", "Raspored")}<div data-r="day">${skel(4)}</div></section>`,
    fill(s, r) {
      if (ERR.schedules) return void setR(s, "day", failed());
      if (!has("schedules")) return;
      const o = D.O.get(r.oid);
      if (!o)
        return void setR(
          s,
          "day",
          empty(I.cal, "Ovaj raspored više ne postoji"),
        );
      const d = odate(o.date),
        w = oWhen(o),
        now = new Date(),
        today = d.toDateString() === now.toDateString(),
        nm = now.getHours() * 60 + now.getMinutes(),
        past = now > oEnd(o),
        locs = o.locations || [],
        ms = o.models || [];
      setR(s, "t", esc(dayLabel(o)));
      const items = (o.items || [])
        .map((x, i) => {
          const a = omin(x.start),
            b = omin(x.end),
            done = past || (today && b != null && nm >= b),
            live = today && a != null && b != null && nm >= a && nm < b,
            tm = `<div class="ot"><b>${esc(x.start || "–")}</b>${x.end ? `<span>${esc(x.end)}</span>` : ""}</div>`,
            cls = `${done ? " done" : ""}${live ? " now" : ""}`;
          if (x.k !== "scene")
            return `<li class="oi brk${cls}">${tm}<div class="oc"><span class="ob">${x.k === "pause" ? I.cup : I.car}${x.k === "pause" ? "Pauza" : "Prevoz"}<em>${oDur(x.dur)}</em></span></div></li>`;
          const lines = (x.lines || []).filter((t) => String(t || "").trim()),
            key = i + "|" + (x.title || ""),
            op = OPEN.has(key);
          return `<li class="oi${cls}">${tm}<div class="oc"><h3>${live ? '<em class="livec">Sada</em>' : ""}${esc(x.title || "Scena")}</h3><div class="om">${(x.models || []).length ? `<span>${avs(x.models, 4)}${esc(x.models.join(", "))}</span>` : ""}${x.location ? `<span>${I.pin}${esc(x.location)}</span>` : ""}${x.dur ? `<span>${I.clk}${oDur(x.dur)}</span>` : ""}</div>${x.props ? `<p class="op">${I.box}<span>${esc(x.props)}</span></p>` : ""}${lines.length ? `<button class="ox" type="button" data-olines="${esc(key)}" aria-expanded="${op}"><span>Tekst za snimanje</span>${I.down}</button><div class="ol"${op ? "" : " hidden"}>${lines.map((t) => `<p>${esc(t)}</p>`).join("")}</div>` : ""}</div></li>`;
        })
        .join("");
      setR(
        s,
        "day",
        `<div class="dsum"><div class="dtime">${I.clk}<b>${esc(o.start || "–")}</b>${o.end ? `<span>–</span><b>${esc(o.end)}</b>` : ""}</div><span class="when${w.live ? " live" : w.soon ? " soon" : ""}">${esc(w.t)}</span>${w.past ? "" : `<a class="btn line sm" href="${esc(gcalURL(o))}" target="_blank" rel="noopener">${I.calp}<span>Dodaj u kalendar</span></a>`}</div>
        ${locs.length || ms.length ? `<div class="facts">${locs.map((l) => `<a class="fact" href="${esc(mapsURL(l))}" target="_blank" rel="noopener">${I.pin}<span>${esc(l)}</span><em>Mapa</em></a>`).join("")}${ms.length ? `<div class="fact">${avs(ms, 8)}<span>${esc(ms.join(", "))}</span></div>` : ""}</div>` : ""}
        <ol class="otl">${items}</ol>`,
      );
    },
  };
  setInterval(() => {
    if (VKEY === "org" || (VKEY && VKEY.startsWith("day:")) || VKEY === "home")
      refresh();
  }, 30000);

  /* ---------- ŠIFRE NALOGA (iza druge šifre; zaključa se posle 10 min bez aktivnosti) ---------- */
  const PLAT = [
    ["instagram", "Instagram"],
    ["facebook", "Facebook"],
    ["meta", "Meta Business"],
    ["tiktok", "TikTok"],
    ["google", "Google"],
    ["youtube", "YouTube"],
    ["linkedin", "LinkedIn"],
    ["x", "X (Twitter)"],
    ["mail", "Email"],
    ["web", "Sajt"],
    ["other", "Drugo"],
  ];
  const platName = (x) =>
    x.platform === "other" && x.platformName
      ? x.platformName
      : (PLAT.find((p) => p[0] === x.platform) || [
          0,
          x.platformName || "Nalog",
        ])[1];
  function platIx(x) {
    const i = PLAT.findIndex((p) => p[0] === x.platform);
    return i < 0 ? 99 : i;
  }
  let UNLOCKED = false;
  try {
    UNLOCKED = sessionStorage.getItem(K.priv) === "1";
  } catch (e) {}
  let pvQ = "",
    pvF = "all",
    pvEdit = null;
  const pvShow = new Set();
  VIEWS.pv = {
    shell: () =>
      UNLOCKED
        ? `<section class="sec pv">${head("Šifre naloga", "", "Početna", `<span class="acts"><button class="btn solid sm" type="button" data-pvadd>${I.plus}<span>Dodaj nalog</span></button><button class="ib line" type="button" data-pvlock aria-label="Zaključaj" title="Zaključaj">${I.lock}</button></span>`)}
          <label class="srch">${I.search}<input id="pvQ" type="search" placeholder="Traži" autocomplete="off" spellcheck="false" aria-label="Traži nalog" value="${esc(pvQ)}"></label>
          <div data-r="pvf"></div><div data-r="pvg">${skel(3, "grid")}</div></section>`
        : `<section class="sec pv">${head("Šifre naloga", "")}<form class="lockf" id="pvUnlock" novalidate><span class="lk">${I.lock}</span><input id="pvPass" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Šifra" aria-label="Šifra"><p class="lerr" id="pvErr" aria-live="polite"></p><button class="btn solid wide" type="submit">Otključaj</button></form></section>`,
    fill(s) {
      if (!UNLOCKED) {
        if (fine && !s.__f) {
          s.__f = 1;
          const p = $("#pvPass", s);
          p && p.focus({ preventScroll: true });
        }
        return;
      }
      if (ERR.vault) return void setR(s, "pvg", failed());
      if (!has("vault")) return;
      const all = D.V;
      const plats = [...new Set(all.map((x) => x.platform))].sort(
        (a, b) =>
          PLAT.findIndex((p) => p[0] === a) - PLAT.findIndex((p) => p[0] === b),
      );
      if (pvF !== "all" && !plats.includes(pvF)) pvF = "all";
      setR(
        s,
        "pvf",
        plats.length > 1
          ? `<nav class="chips" aria-label="Platforma"><button type="button" class="chip${pvF === "all" ? " on" : ""}" data-pvf="all">Sve</button>${plats.map((p) => `<button type="button" class="chip${pvF === p ? " on" : ""}" data-pvf="${esc(p)}">${esc(platName({ platform: p }))}</button>`).join("")}</nav>`
          : "",
      );
      if (!all.length)
        return void setR(s, "pvg", empty(I.lock, "Još nema sačuvanih naloga"));
      const q = pvQ.trim().toLowerCase(),
        L = all.filter(
          (x) =>
            (pvF === "all" || x.platform === pvF) &&
            (!q ||
              [platName(x), x.label, x.login, x.note].some((t) =>
                String(t || "")
                  .toLowerCase()
                  .includes(q),
              )),
        );
      setR(
        s,
        "pvg",
        L.length
          ? `<ol class="pvg">${L.map((x) => {
              const sh = pvShow.has(x.id),
                pn = platName(x);
              return `<li class="pvc" data-vid="${esc(x.id)}"><div class="pvh"><span class="pvm">${esc(pn.charAt(0))}</span><span class="pvt"><b>${esc(pn)}</b>${x.label ? `<small>${esc(x.label)}</small>` : ""}</span><button class="ib" type="button" data-pvedit="${esc(x.id)}" aria-label="Izmeni">${I.pen}</button></div>${x.login ? `<div class="pvr"><span class="pvk">Mejl / korisničko ime</span><span class="pvv">${esc(x.login)}</span><button class="ib sm" type="button" data-pvcp="login" aria-label="Kopiraj">${I.copy}</button></div>` : ""}${x.password ? `<div class="pvr"><span class="pvk">Šifra</span><span class="pvv${sh ? "" : " hid"}">${sh ? esc(x.password) : "•".repeat(Math.min(14, Math.max(8, String(x.password).length)))}</span><button class="ib sm" type="button" data-pveye aria-label="${sh ? "Sakrij" : "Prikaži"} šifru">${sh ? I.eyex : I.eye}</button><button class="ib sm" type="button" data-pvcp="password" aria-label="Kopiraj šifru">${I.copy}</button></div>` : ""}${x.note ? `<p class="pvn">${esc(x.note)}</p>` : ""}</li>`;
            }).join("")}</ol>`
          : `<p class="none">Ništa ne odgovara pretrazi.</p>`,
      );
    },
  };
  async function pvUnlock(f) {
    const p = $("#pvPass"),
      err = $("#pvErr"),
      btn = f.querySelector("button[type=submit]");
    if (!p.value) return p.focus();
    btn.disabled = true;
    let ok = false;
    try {
      const r = await fetch("/crm/privacy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ client: CLIENT.key, password: p.value }),
      });
      ok = r.ok;
    } catch (e) {}
    btn.disabled = false;
    if (!ok) {
      err.textContent = "Pogrešna šifra.";
      p.select();
      f.classList.remove("bad");
      void f.offsetWidth;
      f.classList.add("bad");
      return;
    }
    UNLOCKED = true;
    try {
      sessionStorage.setItem(K.priv, "1");
    } catch (e) {}
    route();
  }
  function pvLock(silent) {
    UNLOCKED = false;
    pvShow.clear();
    try {
      sessionStorage.removeItem(K.priv);
    } catch (e) {}
    if (VKEY && VKEY.startsWith("pv:")) route();
    if (!silent) toast("Šifre su zaključane");
  }
  let pvIdle = 0;
  const pvWake = () => {
    clearTimeout(pvIdle);
    if (UNLOCKED)
      pvIdle = setTimeout(() => {
        if (!document.querySelector(".sheet")) pvLock();
      }, 600000);
  };
  ["pointerdown", "keydown"].forEach((ev) =>
    addEventListener(ev, pvWake, { passive: true }),
  );
  async function copyText(txt, what) {
    let ok = false;
    try {
      await navigator.clipboard.writeText(txt);
      ok = true;
    } catch (e) {
      try {
        const t = document.createElement("textarea");
        t.value = txt;
        t.style.cssText = "position:fixed;left:-9999px;top:0";
        document.body.appendChild(t);
        t.select();
        ok = document.execCommand("copy");
        t.remove();
      } catch (x) {}
    }
    toast(
      ok
        ? what === "password"
          ? "Šifra je kopirana"
          : "Kopirano"
        : "Kopiranje nije uspelo",
    );
  }
  function pvForm(x) {
    pvEdit = x ? x.id : null;
    const pl0 = x ? x.platform : "instagram";
    const sh = document.createElement("div");
    sh.className = "sheet";
    sh.setAttribute("role", "dialog");
    sh.setAttribute("aria-modal", "true");
    sh.setAttribute("aria-label", x ? "Izmeni nalog" : "Novi nalog");
    sh.dataset.pl = pl0;
    sh.innerHTML = `<div class="shs" data-pvx></div><form class="shb" novalidate>
      <h3>${x ? "Izmeni nalog" : "Novi nalog"}</h3>
      <div class="plats" role="radiogroup" aria-label="Platforma">${PLAT.map((p) => `<button type="button" role="radio" data-pvp="${p[0]}" aria-checked="${p[0] === pl0}">${esc(p[1])}</button>`).join("")}</div>
      <label class="fld pvo"${pl0 === "other" ? "" : " hidden"}><span>Naziv platforme</span><input data-pvi="platformName" maxlength="40" value="${esc((x && x.platformName) || "")}" autocomplete="off"></label>
      <label class="fld"><span>Naziv naloga <em>nije obavezno</em></span><input data-pvi="label" maxlength="60" placeholder="npr. @neto.diskont" value="${esc((x && x.label) || "")}" autocomplete="off"></label>
      <label class="fld"><span>Mejl / korisničko ime</span><input data-pvi="login" maxlength="200" value="${esc((x && x.login) || "")}" autocomplete="off" spellcheck="false" autocapitalize="off"></label>
      <label class="fld"><span>Šifra</span><span class="pw"><input data-pvi="password" type="password" maxlength="200" value="${esc((x && x.password) || "")}" autocomplete="new-password" spellcheck="false" autocapitalize="off"><button type="button" class="ib sm" data-pvpw aria-label="Prikaži šifru">${I.eye}</button></span></label>
      <label class="fld"><span>Napomena <em>nije obavezno</em></span><input data-pvi="note" maxlength="300" value="${esc((x && x.note) || "")}" autocomplete="off"></label>
      <div class="sha">${x ? `<button type="button" class="btn ghost sm danger" data-pvdel>Obriši</button>` : ""}<span></span><button type="button" class="btn line sm" data-pvx>Otkaži</button><button type="submit" class="btn solid sm">Sačuvaj</button></div>
    </form>`;
    document.body.appendChild(sh);
    root.classList.add("noscroll");
    requestAnimationFrame(() => sh.classList.add("on"));
    setTimeout(() => {
      const f = sh.querySelector(
        x ? '[data-pvi="password"]' : '[data-pvi="login"]',
      );
      f && f.focus();
    }, 80);
    sh.addEventListener("click", (e) => {
      const t = e.target.closest("button,[data-pvx]");
      if (!t) return;
      if (t.hasAttribute("data-pvx")) return pvClose();
      if (t.dataset.pvp) {
        sh.dataset.pl = t.dataset.pvp;
        sh.querySelectorAll("[data-pvp]").forEach((b) =>
          b.setAttribute("aria-checked", String(b === t)),
        );
        sh.querySelector(".pvo").hidden = t.dataset.pvp !== "other";
        return;
      }
      if (t.hasAttribute("data-pvpw")) {
        const i = sh.querySelector('[data-pvi="password"]'),
          show = i.type === "password";
        i.type = show ? "text" : "password";
        t.innerHTML = show ? I.eyex : I.eye;
        return;
      }
      if (t.hasAttribute("data-pvdel")) {
        if (t.dataset.arm) {
          pvDel(pvEdit);
          pvClose();
          return;
        }
        t.dataset.arm = "1";
        t.textContent = "Sigurno? Klikni opet";
        setTimeout(() => {
          if (t.isConnected) {
            delete t.dataset.arm;
            t.textContent = "Obriši";
          }
        }, 3000);
      }
    });
    sh.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      pvSave(sh);
    });
  }
  function pvClose() {
    const sh = document.querySelector(".sheet");
    if (!sh) return;
    sh.classList.remove("on");
    if (!OV) root.classList.remove("noscroll");
    setTimeout(() => sh.remove(), reduce ? 0 : 160);
    pvEdit = null;
  }
  async function pvSave(sh) {
    const v = (k) => sh.querySelector(`[data-pvi="${k}"]`).value.trim(),
      pl0 = sh.dataset.pl || "other",
      btn = sh.querySelector("button[type=submit]");
    const login = v("login"),
      password = sh.querySelector('[data-pvi="password"]').value;
    if (!login && !password) {
      toast("Upiši mejl ili šifru");
      sh.querySelector('[data-pvi="login"]').focus();
      return;
    }
    const old = pvEdit && D.V.find((x) => x.id === pvEdit),
      now = Date.now();
    const data = {
      clientId: CLIENT.id,
      platform: pl0,
      platformName: pl0 === "other" ? v("platformName").slice(0, 40) : "",
      label: v("label").slice(0, 60),
      login: login.slice(0, 200),
      password: password.slice(0, 200),
      note: v("note").slice(0, 300),
      order: old ? old.order || now : now,
      createdAt: old ? old.createdAt || now : now,
      updatedAt: now,
      updatedBy: (ME.name || CLIENT.short).slice(0, 80),
    };
    btn.disabled = true;
    try {
      await putDoc("vault", old ? old.id : newId(), data);
      pvClose();
      toast(old ? "Nalog je sačuvan" : "Nalog je dodat");
    } catch (e) {
      btn.disabled = false;
      toast("Čuvanje nije uspelo. Probaj ponovo.");
    }
  }
  async function pvDel(id) {
    const x = D.V.find((y) => y.id === id);
    if (!x) return;
    const { id: _, ...copy } = x;
    try {
      await delDoc("vault", id);
      toast("Nalog je obrisan", {
        label: "Vrati",
        fn: () => putDoc("vault", id, copy),
      });
    } catch (e) {
      toast("Brisanje nije uspelo");
    }
  }

  /* =====================================================================
     DOGAĐAJI (jedan slušalac po vrsti, za ceo dokument)
     ===================================================================== */
  document.addEventListener("click", (e) => {
    const t = e.target;
    const a = t.closest("a[data-back]");
    if (a && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      goBack(a.getAttribute("href"));
      return;
    }
    // prethodna/sledeća kreativa: bez novog koraka u istoriji, "nazad" vraća u galeriju
    const rp = t.closest("a[data-rep]");
    if (rp && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      if (!rp.classList.contains("off")) goReplace(rp.getAttribute("href"));
      return;
    }
    if (t.closest("[data-close]")) return closeOvRoute();
    let b;
    if ((b = t.closest("[data-retry]"))) {
      COLS.forEach((c) => delete ERR[c]);
      loadAll().catch(() => {});
      return;
    }
    if ((b = t.closest("[data-redoc]"))) {
      const box = $("#dframe");
      if (box) {
        box.__rid = null;
        box.innerHTML = '<div class="ld"><i></i></div>';
        refresh();
      }
      return;
    }
    if ((b = t.closest("[data-cnew]"))) {
      CQ = null;
      unwrap("mark.pend");
      openComposer();
      return;
    }
    if ((b = t.closest("[data-ccancel]"))) return closeComposer(true);
    if ((b = t.closest(".cqx"))) {
      const f = b.closest("form");
      if (f.id === "vform") CX = { none: true };
      else {
        CQ = null;
        unwrap("mark.pend");
      }
      syncForm(f);
      f.querySelector("textarea").focus();
      return;
    }
    if ((b = t.closest("[data-cdel]")))
      return void delComment(b.dataset.cdel, b.dataset.col);
    if ((b = t.closest("[data-jump]"))) {
      const ms = ANCH.get(b.dataset.jump);
      if (ms && ms[0]) {
        ms[0].scrollIntoView({
          block: "center",
          behavior: reduce ? "auto" : "smooth",
        });
        ms.forEach(flash);
      }
      return;
    }
    if ((b = t.closest("mark.hl"))) {
      const card = $(`.cc[data-cid="${CSS.escape(b.dataset.cid)}"]`);
      if (card) {
        card.scrollIntoView({
          block: "nearest",
          behavior: reduce ? "auto" : "smooth",
        });
        flash(card);
      }
      return;
    }
    if ((b = t.closest("[data-seek]"))) {
      const v = OV && OV.el.querySelector("video.md");
      if (v) {
        v.currentTime = Number(b.dataset.seek) || 0;
        v.pause();
      }
      return;
    }
    if ((b = t.closest("[data-slide]")))
      return goSlide(Number(b.dataset.slide) || 0);
    if ((b = t.closest("[data-csd]"))) {
      const car = b.closest("[data-car]");
      return goSlide(slideOf(car) + Number(b.dataset.csd));
    }
    if ((b = t.closest("[data-olines]"))) {
      const k = b.dataset.olines,
        l = b.nextElementSibling,
        op = l.hidden;
      l.hidden = !op;
      b.setAttribute("aria-expanded", String(op));
      op ? OPEN.add(k) : OPEN.delete(k);
      const reg = b.closest("[data-r]");
      if (reg) reg.__h = null;
      return;
    }
    if ((b = t.closest("[data-pvadd]"))) return pvForm(null);
    if ((b = t.closest("[data-pvlock]"))) return pvLock();
    if ((b = t.closest("[data-pvedit]")))
      return pvForm(D.V.find((x) => x.id === b.dataset.pvedit));
    if ((b = t.closest("[data-pvf]"))) {
      pvF = b.dataset.pvf;
      return refresh();
    }
    if ((b = t.closest("[data-pveye]"))) {
      const id = b.closest("[data-vid]").dataset.vid;
      pvShow.has(id) ? pvShow.delete(id) : pvShow.add(id);
      return refresh();
    }
    if ((b = t.closest("[data-pvcp]"))) {
      const x = D.V.find((y) => y.id === b.closest("[data-vid]").dataset.vid);
      if (x) copyText(x[b.dataset.pvcp] || "", b.dataset.pvcp);
      return;
    }
  });
  document.addEventListener("submit", (e) => {
    const f = e.target;
    if (f.id === "cform") {
      e.preventDefault();
      sendScript(f);
    } else if (f.id === "vform") {
      e.preventDefault();
      sendCreative(f);
    } else if (f.id === "pvUnlock") {
      e.preventDefault();
      pvUnlock(f);
    }
  });
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.matches(".cform textarea")) {
      autoGrow(t);
      syncForm(t.form);
    } else if (t.id === "pvQ") {
      pvQ = t.value;
      refresh();
    } else if (t.id === "pvPass") $("#pvErr").textContent = "";
  });
  document.addEventListener("focusin", (e) => {
    if (e.target.matches("#vform textarea")) captureCX();
    if (e.target.matches("#cform textarea") && !WIDE.matches)
      root.classList.add("composing");
  });
  document.addEventListener("keydown", (e) => {
    const el = e.target && e.target.nodeType === 1 ? e.target : document.body,
      typing = el.matches("input,textarea");
    if (
      e.key === "Enter" &&
      (e.metaKey || e.ctrlKey) &&
      el.matches(".cform textarea")
    ) {
      e.preventDefault();
      el.form.requestSubmit();
      return;
    }
    if (e.key === "Escape") {
      if (document.querySelector(".sheet")) return pvClose();
      if (el.matches("#vform textarea") && el.value.trim()) return el.blur();
      if (root.classList.contains("composing") || CQ)
        return closeComposer(true);
      if (menu) return closeMenu();
      if (OV) return closeOvRoute();
      return;
    }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (
      OV &&
      OV.kind === "cr" &&
      (e.key === "ArrowLeft" || e.key === "ArrowRight")
    ) {
      if (
        document.activeElement &&
        document.activeElement.closest("[data-car]")
      )
        return;
      const a =
        OV.el.querySelectorAll(".vwa a[data-rep]")[
          e.key === "ArrowLeft" ? 0 : 1
        ];
      if (a && !a.classList.contains("off")) goReplace(a.getAttribute("href"));
    }
  });
  WIDE.addEventListener("change", () => root.classList.remove("composing"));

  /* ---------- poruka na dnu ---------- */
  const toastEl = $("#toast"),
    toastMsg = $("#toastMsg"),
    toastAct = $("#toastAct");
  let toastTm = 0,
    toastFn = null;
  function toast(msg, act) {
    clearTimeout(toastTm);
    toastMsg.textContent = msg;
    toastFn = act ? act.fn || (() => (location.hash = act.href)) : null;
    toastAct.hidden = !act;
    if (act) toastAct.textContent = act.label;
    toastEl.classList.add("on");
    toastTm = setTimeout(
      () => toastEl.classList.remove("on"),
      act ? 6000 : 2800,
    );
  }
  toastAct.addEventListener("click", () => {
    toastEl.classList.remove("on");
    const f = toastFn;
    toastFn = null;
    f && f();
  });

  /* ---------- nalog: meni gore desno ---------- */
  const meBtn = $("#me");
  let menu = null;
  function closeMenu() {
    if (!menu) return;
    menu.remove();
    menu = null;
    meBtn.setAttribute("aria-expanded", "false");
  }
  meBtn.addEventListener("click", () => {
    if (menu) return closeMenu();
    const r = meBtn.getBoundingClientRect();
    menu = document.createElement("div");
    menu.className = "menu";
    menu.setAttribute("role", "menu");
    menu.innerHTML = `<div class="mn">Prijavljen nalog<b></b></div><button type="button" role="menuitem">${I.out}<span>Odjavi se</span></button>`;
    menu.querySelector("b").textContent = ME.name;
    menu.style.top = r.bottom + 8 + "px";
    menu.style.right = Math.max(12, innerWidth - r.right) + "px";
    menu.querySelector("button").onclick = logout;
    document.body.appendChild(menu);
    meBtn.setAttribute("aria-expanded", "true");
  });
  addEventListener(
    "pointerdown",
    (e) =>
      menu &&
      !menu.contains(e.target) &&
      !meBtn.contains(e.target) &&
      closeMenu(),
    true,
  );
  async function logout() {
    closeMenu();
    try {
      localStorage.removeItem(K.cache);
      sessionStorage.removeItem(K.priv);
    } catch (e) {}
    await sb.auth.signOut().catch(() => {});
    location.replace(location.pathname);
  }

  /* =====================================================================
     PRIJAVA I POKRETANJE
     ===================================================================== */
  let ME = null;
  /* ko je prijavljen: null = nije (ili nije Neto nalog), greška = nema veze */
  async function whoAmI() {
    const { data } = await sb.auth.getSession();
    if (!data.session) return null;
    const { data: me, error } = await sb.rpc("crm_me");
    if (error) {
      if (!error.code) throw error;
      return null;
    }
    if (!me) return null;
    if (me.clientId !== CLIENT.id) {
      await sb.auth.signOut().catch(() => {});
      return null;
    }
    return me;
  }
  function showApp() {
    root.classList.remove("boot", "gate");
    $("#login").hidden = true;
    main.hidden = false;
    if (ME && !GUEST) {
      meBtn.hidden = false;
      $("#meAv").textContent = initials(ME.name);
      $("#meNm").textContent = first(ME.name);
    }
    route();
  }
  function askLogin() {
    root.classList.remove("boot");
    root.classList.add("gate");
    main.hidden = true;
    meBtn.hidden = true;
    const box = $("#login"),
      f = $("#lform"),
      nm = $("#lName"),
      pw = $("#lPass"),
      err = $("#lErr"),
      btn = $("#lGo");
    box.hidden = false;
    try {
      nm.value = localStorage.getItem(K.name) || "";
    } catch (e) {}
    if (fine) (nm.value ? pw : nm).focus();
    return new Promise((done) => {
      const bad = (msg, el) => {
        err.textContent = msg;
        f.classList.remove("bad");
        void f.offsetWidth;
        f.classList.add("bad");
        el && el.select && el.select();
      };
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (btn.disabled) return;
        const name = nm.value.replace(/\s+/g, " ").trim();
        if (!name) return bad("Upiši svoje ime.", nm);
        if (!pw.value) return bad("Upiši šifru.", pw);
        btn.disabled = true;
        err.textContent = "";
        let r = null,
          j = {};
        try {
          r = await fetch("/crm/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              client: CLIENT.key,
              name,
              password: pw.value,
            }),
          });
          j = await r.json().catch(() => ({}));
        } catch (x) {}
        const fin = (msg, el) => {
          btn.disabled = false;
          bad(msg, el);
        };
        if (!r || !r.ok)
          return fin(
            !r
              ? "Nema veze. Probaj ponovo."
              : j.error === "not_configured"
                ? "Prijava još nije podešena. Javi se Skeylo timu."
                : j.error === "no_name"
                  ? "Upiši ime slovima."
                  : r.status >= 500
                    ? "Nešto nije u redu. Probaj ponovo za minut."
                    : "Pogrešna šifra.",
            r && r.status < 500 && j.error !== "no_name" ? pw : nm,
          );
        const { error } = await sb.auth.setSession(j);
        let me = null;
        try {
          me = !error && (await whoAmI());
        } catch (x) {}
        if (!me) return fin("Nešto nije u redu. Probaj ponovo.", pw);
        try {
          localStorage.setItem(K.name, me.name);
        } catch (x) {}
        pw.value = "";
        btn.disabled = false;
        done(me);
      });
    });
  }
  /* gost: jedan raspored, osvežava se dok je stranica otvorena */
  function startGuest() {
    [
      "items",
      "reports",
      "scripts",
      "comments",
      "creatives",
      "creativeComments",
      "vault",
    ].forEach((c) => (RAW[c] = []));
    netReady = true;
    let last = null,
      tm = 0;
    async function poll() {
      clearTimeout(tm);
      try {
        const { data, error } = await sb.rpc("schedule_get", { p_id: GUEST });
        if (error) throw error;
        const sig = data ? data.v : 0;
        if (sig !== last) {
          last = sig;
          RAW.schedules = data ? [{ id: data.id, ...data.data }] : [];
          delete ERR.schedules;
          refresh();
        }
      } catch (e) {
        if (last === null) {
          ERR.schedules = e;
          refresh();
        }
      }
      tm = setTimeout(poll, document.hidden ? 60000 : 15000);
    }
    document.addEventListener(
      "visibilitychange",
      () => !document.hidden && poll(),
    );
    poll();
  }
  async function boot() {
    if (!sb) {
      main.innerHTML = failed();
      root.classList.remove("boot");
      return;
    }
    if (GUEST) {
      root.classList.add("guest");
      showApp();
      startGuest();
      return;
    }
    const uid = savedUid();
    if (uid) {
      // posle prve prijave: ekran odmah (iz keša), provera naloga u pozadini
      const c = readCache(uid);
      let nm = "";
      try {
        nm = localStorage.getItem(K.name) || "";
      } catch (e) {}
      ME = { uid, name: (c && c.name) || nm, clientId: CLIENT.id };
      if (c) seedCache(c);
      showApp();
      let me;
      for (let w = 800; ; w = Math.min(w * 2, 10000)) {
        try {
          me = await whoAmI();
          break;
        } catch (e) {
          await sleep(w);
        }
      }
      if (me) {
        ME = me;
        showApp();
        startLive();
        return;
      }
      try {
        localStorage.removeItem(K.cache);
      } catch (e) {}
      ME = null;
      VKEY = null;
      main.innerHTML = "";
      COLS.forEach((c2) => {
        RAW[c2] = null;
        store.get(c2).clear();
      });
    }
    ME = await askLogin();
    showApp();
    startLive();
  }
  boot().catch((e) => console.error("[crm]", e));
})();
