/* Skeylo OS · nav_v2: klijent → alat → mesec (brief „klijent → alat → mesec“, 21. 12. 2026).
   Sve je iza flaga calCfg/{slug}.features.nav_v2 (za probu i ?nav2=1 / ?nav2=0 u adresi).
   Alati (Content Manager, Final Creatives, Reports, Finances) ostaju na svojim ekranima i rade
   isto; ovde se crta samo okvir oko njih (traka, zaglavlje perioda, „Raniji meseci“), Start
   Grinding, stranica klijenta, dugme nazad (tap = nivo gore, zadržavanje = Dashboard) i pretraga.
   General klijenta crta notes.js (NT.chub), a pravila meseca su u general.js.

   Rute: #k-<klijent>, #k-<klijent>/<alat>[/<period>]; alat = content | creatives | reports |
   finances | general; period = '2026-11', 'ciklus-4', 'k1-2027' ili slug projekta.
   Stare rute (#m-, #mg-<period>, #mg-k:, #cm-, #r-, #f-) se zamenjuju novom adresom bez novog
   koraka u istoriji; #fc-… (folderi i kreativa) ostaju kakve jesu i dobijaju isti okvir.
   window.SKNav2(X) */
(function () {
  "use strict";
  window.SKNav2 = function (X) {
    const { S, esc, SV, nav } = X;
    const QS = window.SKQuarters;
    const GN = window.SKGeneral;
    const G = GN.make(S);
    const $ = (s, r) => (r || document).querySelector(s);
    const MONTHS = X.MONTHS;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const plural = (n, one, few, many) => {
      const a = n % 10,
        b = n % 100;
      return a === 1 && b !== 11
        ? one
        : a >= 2 && a <= 4 && (b < 12 || b > 14)
          ? few
          : many;
    };
    const fold = (s) =>
      String(s || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "dj");
    const slug = (s) =>
      fold(s)
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");

    /* lucide: clapperboard, bar-chart-3, wallet, folder-open */
    const IC = {
      content: SV(
        '<path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z"/><path d="m6.2 5.3 3.1 3.9M12.4 3.4l3.1 4M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
      ),
      reports: SV('<path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-3"/>'),
      finances: SV(
        '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
      ),
      general: SV(
        '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.2 10H20a2 2 0 0 1 1.9 2.5l-1.5 6a2 2 0 0 1-1.9 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.7.9l.8 1.2a2 2 0 0 0 1.7.9H18a2 2 0 0 1 2 2v2"/>',
      ),
      back: SV('<path d="M19 12H5M11 18l-6-6 6-6"/>', 2.2),
      go: SV('<path d="M5 12h14M13 6l6 6-6 6"/>', 2.4),
      down: SV('<path d="M12 5v14M6 13l6 6 6-6"/>', 2.2),
      search: SV('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', 2.2),
      plat: SV(
        '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 21h8M12 18v3"/>',
      ),
      plus: SV('<path d="M12 5v14M5 12h14"/>', 2.4),
      dots: SV(
        '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
        2.6,
      ),
      img: SV(
        '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
      ),
      trash: SV('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>'),
    };
    const TOOLS = [
      { k: "content", n: "Content Manager", s: "Content" },
      { k: "reports", n: "Reports", s: "Reports" },
      { k: "finances", n: "Finances", s: "Finances" },
      { k: "general", n: "General", s: "General" },
    ];
    const toolOfView = (v) =>
      v.name === "cm" || v.name === "fc"
        ? "content"
        : v.name === "rp"
          ? "reports"
          : v.name === "fin"
            ? "finances"
            : v.name === "general" && v.nv
              ? "general"
              : "";

    /* ---------------- flag ---------------- */
    try {
      const q = new URLSearchParams(location.search).get("nav2");
      if (q === "1") localStorage.setItem("sk_nav2", "1");
      if (q === "0") localStorage.removeItem("sk_nav2");
    } catch (e) {}
    let lastOn = null;
    function on() {
      const u = X.me();
      if (!u) return false;
      let v;
      try {
        if (localStorage.getItem("sk_nav2") === "1") return true;
      } catch (e) {}
      if (S.mode !== "local" && !(S.got && S.got.calCfg)) {
        /* pre nego što stigne calCfg: poslednja poznata vrednost (bez treptanja starog izgleda) */
        try {
          v = localStorage.getItem("sk_nav2_last:" + u.id) === "1";
        } catch (e) {
          v = false;
        }
        return v;
      }
      const c = (S.calCfg || []).find((d) => d.id === u.id);
      v = !!(c && c.features && c.features.nav_v2);
      try {
        localStorage.setItem("sk_nav2_last:" + u.id, v ? "1" : "0");
      } catch (e) {}
      return v;
    }

    /* ---------------- periodi ---------------- */
    const clientOf = (id) => S.clients.find((c) => c.id === id) || null;
    const itemOf = (id) => S.items.find((i) => i.id === id) || null;
    const itemsOf = (cid) => S.items.filter((i) => i.clientId === cid);
    const isM = (it) => it && it.type === "month" && it.year && it.month;
    const internal = (c) => !!c && c.kind === "internal";
    const mIx = (it) => it.year * 12 + (it.month - 1);
    function rawKey(it) {
      if (isM(it)) return GN.ymOf(it);
      if (it.type === "quarter" && it.year && it.month)
        return "k" + QS.nOf(it) + "-" + it.year;
      return slug(it.title) || it.id;
    }
    /* čitljiv ključ; kad se dva perioda istog klijenta poklope, id */
    function keyOf(it) {
      const k = rawKey(it);
      const twin = itemsOf(it.clientId).some(
        (o) => o.id !== it.id && o.type !== "platform" && rawKey(o) === k,
      );
      return twin ? it.id : k;
    }
    function byKey(cid, k) {
      if (!k) return null;
      const L = itemsOf(cid).filter((i) => i.type !== "platform");
      return L.find((i) => i.id === k) || L.find((i) => keyOf(i) === k) || null;
    }
    const monthName = (it) =>
      isM(it) ? MONTHS[it.month - 1] : it.title || "Period";
    const periodLabel = (it) =>
      isM(it) ? MONTHS[it.month - 1] + " " + it.year : it.title || "Period";
    const ymLabel = (ym) =>
      ym ? MONTHS[+ym.slice(5, 7) - 1] + " " + ym.slice(0, 4) : "";
    /* poslednji projekat koji je osoba koristila (Skeylo), po osobi */
    const projKey = () => "sk_nv2_proj:" + ((X.me() && X.me().id) || "");
    function activityOf(pid) {
      let t = 0;
      const up = (x) => {
        const v = x.updatedAt || x.createdAt || 0;
        if (v > t) t = v;
      };
      S.scripts.forEach((s) => s.monthId === pid && up(s));
      (S.creatives || []).forEach((s) => s.monthId === pid && up(s));
      (S.reports || []).forEach((s) => s.monthId === pid && up(s));
      (S.notes || []).forEach((s) => s.spaceId === pid && up(s));
      return t;
    }
    function projectsOf(cid) {
      return itemsOf(cid)
        .filter((i) => i.type === "project")
        .map((p) => ({ p, t: activityOf(p.id) || p.order || 0 }))
        .sort((a, b) => b.t - a.t)
        .map((x) => x.p);
    }
    /* tekući period: tekući mesec, kod Skeyla poslednji korišćen projekat */
    function currentOf(cid) {
      const c = clientOf(cid);
      if (internal(c)) {
        const ps = projectsOf(cid);
        let last = "";
        try {
          last = localStorage.getItem(projKey()) || "";
        } catch (e) {}
        return ps.find((p) => p.id === last) || ps[0] || null;
      }
      return X.currentMonthItem(itemsOf(cid));
    }

    /* ---------------- brojke po alatu i periodu (sve iz memorije, jedan prolaz) ---------------- */
    const scriptsOf = (pid) =>
      S.scripts.filter((s) => s.monthId === pid && s.status !== "canceled");
    function countLine(tool, it) {
      const pid = it.id;
      if (tool === "content") {
        const s = scriptsOf(pid).length,
          k = X.creativesOf(pid).length;
        return {
          has: !!(s || k),
          text:
            [
              s ? s + " " + plural(s, "skripta", "skripte", "skripti") : "",
              k ? k + " " + plural(k, "kreativa", "kreative", "kreativa") : "",
            ]
              .filter(Boolean)
              .join(" · ") || "Još nema skripti",
        };
      }
      if (tool === "creatives") {
        const k = X.creativesOf(pid).length;
        return {
          has: !!k,
          text: k
            ? k + " " + plural(k, "kreativa", "kreative", "kreativa")
            : "Još nema kreativa",
        };
      }
      if (tool === "reports") {
        const r = X.reportsOf(pid).length;
        return {
          has: !!r,
          text: r
            ? r + " " + plural(r, "izveštaj", "izveštaja", "izveštaja")
            : "Još nema izveštaja",
        };
      }
      if (tool === "finances") {
        const f = X.finLine(it);
        return { has: f.has, text: f.text || "Još nije upisano" };
      }
      const n = genCount(it.clientId, isM(it) ? { ym: GN.ymOf(it) } : { pid });
      return {
        has: !!n,
        text: n
          ? n + " " + plural(n, "strana", "strane", "strana")
          : "Još nema strana",
      };
    }
    /* General: stranice klijenta (i podstranice) u mesecu ili periodu, bez prikačenih */
    function genNotes(cid) {
      const sps = new Set(["k:" + cid, ...itemsOf(cid).map((i) => i.id)]);
      return (S.notes || []).filter(
        (n) => sps.has(n.spaceId) && n.view !== "meetings",
      );
    }
    function genCount(cid, sel) {
      return genNotes(cid).filter((n) => {
        const r = G.rootOf(n);
        if (r.pinned) return false;
        const p = G.placeOf(n, true);
        return sel.ym ? p.ym === sel.ym : p.pid === sel.pid;
      }).length;
    }
    /* pregled: do 3 naslova („papiri“) ili sličice kreativa */
    function peekOf(tool, it) {
      const pid = it.id;
      if (tool === "content" || tool === "reports") {
        const L =
          tool === "content"
            ? scriptsOf(pid).sort(
                (a, b) =>
                  (b.updatedAt || b.createdAt || 0) -
                  (a.updatedAt || a.createdAt || 0),
              )
            : X.reportsOf(pid).slice().reverse();
        return papers(L.slice(0, 3).map((x) => x.title || "Bez naslova"));
      }
      if (tool === "creatives") {
        const th = X.creativesOf(pid)
          .slice(-3)
          .map(X.fcPoster)
          .filter(Boolean)
          .reverse();
        return th.length
          ? `<span class="nv2-thumbs" aria-hidden="true">${th.map((s, i) => `<img src="${esc(s)}" alt="" loading="lazy" style="--k:${i}">`).join("")}</span>`
          : "";
      }
      if (tool === "general") {
        const sel = isM(it) ? { ym: GN.ymOf(it) } : { pid };
        const L = genNotes(it.clientId)
          .filter((n) => !n.parentId && !n.pinned)
          .filter((n) => {
            const p = G.placeOf(n, true);
            return sel.ym ? p.ym === sel.ym : p.pid === sel.pid;
          })
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        return papers(L.slice(0, 3).map((n) => n.title || "Bez naslova"));
      }
      return "";
    }
    const papers = (ts) =>
      ts.length
        ? `<span class="nv2-papers" aria-hidden="true">${ts.map((t, i) => `<span class="nv2-paper" style="--k:${i};--n:${ts.length}"><b>${esc(t)}</b><i></i><i></i><i></i></span>`).join("")}</span>`
        : "";

    /* ---------------- rute ---------------- */
    const TOOL_RX =
      /^k-([^/]+)\/(content|creatives|reports|finances|general)(?:\/(.+))?$/;
    const toolPath = (cid, tool, it) =>
      "k-" + cid + "/" + tool + (it ? "/" + keyOf(it) : "");
    /* ruta alata za period: tekući period bez ključa (kraći link) */
    function toolHash(cid, tool, it) {
      const cur = currentOf(cid);
      return toolPath(
        cid,
        tool,
        it && (!cur || it.id !== cur.id || internal(clientOf(cid))) ? it : null,
      );
    }
    /* javna adresa (#…) → unutrašnja ruta app.js; stare adrese se zamene novom */
    let ctx = null, // {cid, tool, pid, ym}
      pending = false; // ruta pročitana pre podataka: ponovi kad stignu
    /* prvi ekran klijenta po osobi; ko nije naveden dobija Content Manager */
    const HOME_TOOL = { filip: "general", luka: "general", mihajlo: "content" };
    const homeTool = () => HOME_TOOL[(X.me() && X.me().id) || ""] || "content";
    function map(h) {
      if (!on()) return h;
      if (!S.ready) {
        const m0 = TOOL_RX.exec(h);
        if (m0 || /^(k|m|mg|cm|r|f)-/.test(h)) pending = true;
        return m0 ? "k-" + m0[1] : h;
      }
      const swap = (nh) => {
        try {
          history.replaceState(history.state, "", "#" + nh);
        } catch (e) {}
        return map(nh);
      };
      let m;
      /* klijent nema svoju početnu stranu: odmah u alat te osobe, a ostali su u traci.
         Iz Client Platforme se vraća u alat iz kog je otvorena. */
      if (h.startsWith("k-") && clientOf(h.slice(2))) {
        const cid = h.slice(2),
          back = X.view().name === "cplat" && ctx && ctx.cid === cid;
        return swap(toolPath(cid, back ? ctx.tool : homeTool()));
      }
      if ((m = TOOL_RX.exec(h))) {
        const cid = m[1],
          tool = m[2],
          k = m[3] ? decodeURIComponent(m[3]) : "",
          c = clientOf(cid);
        if (!c) return "k-" + cid;
        if (tool === "general") {
          let sel;
          if (/^\d{4}-\d{2}$/.test(k)) sel = { ym: k };
          else if (k) {
            const it = byKey(cid, k);
            sel = it ? (isM(it) ? { ym: GN.ymOf(it) } : { pid: it.id }) : null;
          }
          const cur = curGenYm(cid);
          if (!sel) sel = { ym: cur };
          ctx = { cid, tool, pid: sel.pid || null, ym: sel.ym || null };
          rememberProject(sel.pid);
          return "nvg-" + cid + "~" + (sel.pid || sel.ym || "");
        }
        const it = (k && byKey(cid, k)) || currentOf(cid);
        if (!it) {
          ctx = { cid, tool, pid: null };
          return "k-" + cid;
        }
        ctx = { cid, tool, pid: it.id, ym: isM(it) ? GN.ymOf(it) : null };
        rememberProject(it.id);
        const pre =
          tool === "content"
            ? "cm-"
            : tool === "creatives"
              ? "fc-"
              : tool === "reports"
                ? "r-"
                : "f-";
        return pre + it.id;
      }
      /* stare adrese */
      const old = (pre, tool) => {
        if (!h.startsWith(pre)) return null;
        const it = itemOf(h.slice(pre.length));
        if (!it || it.type === "quarter" || it.type === "platform") return null;
        return toolHash(it.clientId, tool, it);
      };
      const r =
        old("m-", "content") ||
        old("cm-", "content") ||
        old("r-", "reports") ||
        old("f-", "finances");
      if (r) return swap(r);
      if (h.startsWith("mg-") && !h.includes("~")) {
        const sp = h.slice(3);
        if (sp.startsWith("k:")) return swap("k-" + sp.slice(2) + "/general");
        const it = itemOf(sp);
        if (it && it.type !== "platform")
          return swap(
            toolPath(
              it.clientId,
              "general",
              isM(it) && GN.ymOf(it) === curGenYm(it.clientId) ? null : it,
            ),
          );
      }
      /* #fc-…: okvir zna alat i period iz rute */
      if (h.startsWith("fc-")) {
        const mid = h.slice(3).split(/[~.]/)[0],
          it = itemOf(mid);
        if (it)
          ctx = {
            cid: it.clientId,
            tool: "creatives",
            pid: it.id,
            ym: isM(it) ? GN.ymOf(it) : null,
          };
      }
      return h;
    }
    function rememberProject(pid) {
      const it = pid && itemOf(pid);
      if (it && it.type === "project")
        try {
          localStorage.setItem(projKey(), it.id);
        } catch (e) {}
    }
    /* General: tekući mesec klijenta, a kod Skeyla (bez meseci) kalendarski */
    function curGenYm(cid) {
      const c = clientOf(cid);
      const m = !internal(c) && X.currentMonthItem(itemsOf(cid));
      return m ? GN.ymOf(m) : GN.ymOfMs(Date.now());
    }

    /* ---------------- dugme nazad: tap = nivo gore, zadržavanje 500 ms = Dashboard ---------------- */
    const BACK =
      ".nv2-back, header.top > .pill:first-child, .rv-top > .pill:first-child, #gpBack";
    let H = null,
      firedAt = 0,
      tipT = 0,
      tipEl = null;
    const HOLD = 500;
    function holdCancel() {
      if (!H) return;
      clearTimeout(H.t);
      H.b.classList.remove("nv2-holding");
      H = null;
    }
    function holdFire() {
      if (!H) return;
      const b = H.b;
      H = null;
      firedAt = performance.now();
      b.classList.remove("nv2-holding");
      b.classList.add("nv2-fired");
      setTimeout(() => b.classList.remove("nv2-fired"), 400);
      try {
        if (navigator.vibrate) navigator.vibrate(10);
      } catch (e) {}
      tipHide();
      setTimeout(() => nav(""), reduce ? 0 : 120);
    }
    document.addEventListener(
      "pointerdown",
      (e) => {
        if (!on() || (e.pointerType === "mouse" && e.button !== 0)) return;
        const b = e.target.closest(BACK);
        if (!b || b.closest("#dash")) return;
        holdCancel();
        H = { b, id: e.pointerId, t: setTimeout(holdFire, HOLD) };
        b.classList.add("nv2-holding");
        tipHide();
      },
      true,
    );
    document.addEventListener(
      "pointermove",
      (e) => {
        if (!H || e.pointerId !== H.id) return;
        const r = H.b.getBoundingClientRect();
        if (
          e.clientX < r.left - 4 ||
          e.clientX > r.right + 4 ||
          e.clientY < r.top - 4 ||
          e.clientY > r.bottom + 4
        )
          holdCancel();
      },
      { capture: true, passive: true },
    );
    document.addEventListener(
      "pointerup",
      (e) => {
        if (!H || e.pointerId !== H.id) return;
        const home = H.b.dataset.go === "";
        holdCancel();
        if (!home) tipOnce();
      },
      true,
    );
    document.addEventListener("pointercancel", holdCancel, true);
    /* posle dugog pritiska ne sme da okine i običan klik */
    document.addEventListener(
      "click",
      (e) => {
        if (performance.now() - firedAt < 800 && e.target.closest(BACK)) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      true,
    );
    document.addEventListener(
      "contextmenu",
      (e) => {
        if (on() && e.target.closest(BACK)) e.preventDefault();
      },
      true,
    );
    /* jednom po osobi, posle prvog običnog tapa */
    function tipOnce() {
      const k = "sk_nv2_holdtip:" + ((X.me() && X.me().id) || "");
      try {
        if (localStorage.getItem(k)) return;
        localStorage.setItem(k, "1");
      } catch (e) {
        return;
      }
      setTimeout(
        () => X.toast("Savet: zadrži ← za povratak na Dashboard"),
        450,
      );
    }
    /* desktop: posle 600 ms hovera */
    function tipHide() {
      clearTimeout(tipT);
      if (tipEl) tipEl.classList.remove("on");
    }
    document.addEventListener(
      "pointerover",
      (e) => {
        if (e.pointerType !== "mouse" || !on()) return;
        const b = e.target.closest(BACK);
        if (!b || b.dataset.go === "" || b.contains(e.relatedTarget)) return;
        clearTimeout(tipT);
        tipT = setTimeout(() => {
          if (!b.isConnected || b.offsetParent === null) return;
          if (!tipEl) {
            tipEl = document.createElement("div");
            tipEl.className = "nv2-tip";
            tipEl.setAttribute("role", "tooltip");
            tipEl.textContent = "Zadrži za Dashboard";
            document.body.appendChild(tipEl);
          }
          const r = b.getBoundingClientRect();
          tipEl.style.left = Math.max(8, r.left) + "px";
          tipEl.style.top = r.bottom + 8 + "px";
          tipEl.classList.add("on");
        }, 600);
      },
      true,
    );
    document.addEventListener(
      "pointerout",
      (e) => {
        const b = e.target.closest(BACK);
        if (b && !b.contains(e.relatedTarget)) tipHide();
      },
      true,
    );
    function labelBacks() {
      document.querySelectorAll(BACK).forEach((b) => {
        if (b.closest("#dash")) return;
        const l =
          b.dataset.go === ""
            ? "Nazad na Dashboard"
            : "Nazad. Zadrži za Dashboard";
        if (b.getAttribute("aria-label") !== l) b.setAttribute("aria-label", l);
      });
    }

    /* ---------------- zajedničko ---------------- */
    const colorOf = (c) => (c && c.color) || "#e1802c";
    /* medaljon: logo u krugu sa prstenom u boji klijenta, a bez loga monogram */
    function medal(c, cls) {
      const L = X.logoOf(c);
      return `<span class="nv2-medal ${cls || ""}" style="--c:${esc(colorOf(c))}">${
        L
          ? `<img${L.cls ? ` class="${esc(L.cls)}"` : ""} src="${esc(L.src)}" alt="" draggable="false" decoding="async">`
          : `<b>${esc((c.name || "?").trim().charAt(0).toUpperCase())}</b>`
      }</span>`;
    }
    const setHtml = (el, html) => {
      if (el && el.dataset.h !== html) {
        el.innerHTML = html;
        el.dataset.h = html;
        return true;
      }
      return false;
    };

    /* ---------------- 1. Start Grinding ---------------- */
    let sq = "",
      startFirst = true;
    /* „Decembar · 3 skripte u radu“ (Client Manager i paneli na dashboardu) */
    function clientLine(c) {
      const cur = currentOf(c.id);
      let line = "";
      if (cur) {
        const live = scriptsOf(cur.id).filter(
          (s) => (s.status || "write") !== "uploaded",
        ).length;
        line =
          monthName(cur) +
          " · " +
          live +
          " " +
          plural(live, "skripta", "skripte", "skripti") +
          " u radu";
      }
      return line;
    }
    function startCard(c, i) {
      const line = clientLine(c);
      return `<button class="nv2-cc" type="button" data-go="k-${esc(c.id)}" style="--c:${esc(colorOf(c))};--i:${i}">
        <span class="nv2-cc-glow" aria-hidden="true"></span>
        ${medal(c, "lg")}
        <span class="nv2-cc-n">${esc(c.name || "Klijent")}</span>
        <span class="nv2-cc-l">${esc(line)}</span>
      </button>`;
    }
    function renderStart() {
      const root = $("#clients");
      $("#pm").classList.add("nv2-start");
      /* bez pretrage: klijenata je malo, kartice su dovoljne */
      if (!root.querySelector(":scope > #nv2s")) {
        root.innerHTML = `<div id="nv2s"></div>`;
        root.dataset.h = "";
      }
      const box = $("#nv2s");
      if (!S.ready) {
        setHtml(
          box,
          `<div class="nv2-grid">${[0, 1, 2, 3].map(() => '<span class="nv2-cc nv2-sk"></span>').join("")}</div>`,
        );
        return;
      }
      const anim = startFirst;
      startFirst = false;
      if (sq.trim()) {
        setHtml(box, searchHtml(sq.trim()));
        return;
      }
      const cs = S.clients
        .slice()
        .sort((a, b) => (a.order || 0) - (b.order || 0));
      setHtml(
        box,
        cs.length
          ? `<div class="nv2-grid${anim && !reduce ? " enter" : ""}">${cs.map(startCard).join("")}</div>`
          : '<div class="state"><b>Još nema klijenata</b><button class="pill solid" data-add-client>Novi klijent</button></div>',
      );
    }
    document.addEventListener("input", (e) => {
      if (e.target.id === "nv2q") {
        sq = e.target.value;
        renderStart();
      }
    });
    /* pretraga: stranice Generala (naslov i tekst) i naslovi skripti svih klijenata */
    const plainMd = (md) =>
      String(md || "")
        .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/[#>*_`~|-]+/g, " ")
        .replace(/\{[^}]*\}/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    function mark(text, q) {
      const t = String(text || ""),
        i = fold(t).indexOf(fold(q));
      if (i < 0) return esc(t);
      return (
        esc(t.slice(0, i)) +
        "<mark>" +
        esc(t.slice(i, i + q.length)) +
        "</mark>" +
        esc(t.slice(i + q.length))
      );
    }
    function snippet(text, q) {
      const t = plainMd(text),
        i = fold(t).indexOf(fold(q));
      if (i < 0) return "";
      const s = Math.max(0, i - 40);
      return (s ? "…" : "") + mark(t.slice(s, i + q.length + 70), q) + "…";
    }
    function placeLabel(cid, n) {
      const p = G.placeOf(n, true);
      if (p.ym)
        return ymLabel(p.ym).replace(" " + new Date().getFullYear(), "");
      const it = itemOf(p.pid);
      return it ? periodLabel(it) : "";
    }
    function searchHtml(q, onlyCid) {
      const f = fold(q),
        out = [];
      for (const c of S.clients) {
        if (onlyCid && c.id !== onlyCid) continue;
        for (const n of genNotes(c.id)) {
          const inT = fold(n.title).includes(f);
          const sn =
            !inT && fold(plainMd(n.md)).includes(f) ? snippet(n.md, q) : "";
          if (!inT && !sn) continue;
          out.push({
            t: n.updatedAt || n.createdAt || 0,
            go: "g-" + n.id,
            title: n.title || "Bez naslova",
            where: [onlyCid ? "" : c.name, "General", placeLabel(c.id, n)]
              .filter(Boolean)
              .join(" · "),
            sn,
          });
        }
        if (onlyCid) continue;
        for (const s of S.scripts) {
          const it = itemOf(s.monthId);
          if (!it || it.clientId !== c.id || !fold(s.title).includes(f))
            continue;
          out.push({
            t: s.updatedAt || s.createdAt || 0,
            go: "s-" + s.id,
            title: s.title || "Bez naslova",
            where: c.name + " · Content Manager · " + monthName(it),
            sn: "",
          });
        }
      }
      out.sort((a, b) => b.t - a.t);
      const L = out.slice(0, 40);
      return L.length
        ? `<div class="nv2-res" role="list">${L.map((r) => `<button class="nv2-r" type="button" role="listitem" data-go="${esc(r.go)}"><b>${mark(r.title, q)}</b><span>${esc(r.where)}</span>${r.sn ? `<em>${r.sn}</em>` : ""}</button>`).join("")}${out.length > L.length ? `<div class="nv2-more">i još ${out.length - L.length}…</div>` : ""}</div>`
        : `<div class="state">Ništa za „${esc(q)}“.</div>`;
    }

    /* ---------------- 2. Klijent bez perioda ----------------
       Svaki klijent otvara alat iz HOME_TOOL (map). Ovde stiže samo učitavanje, obrisan klijent
       i klijent koji još nema nijedan mesec ili projekat: ista traka, pa dugme za prvi. */
    function renderClient() {
      $("#kf").classList.add("nv2-kf");
      const body = $("#kfBody");
      const cid = X.view().id;
      if (!S.ready) {
        setHtml(body, '<div class="nv2-kload nv2-sk"></div>');
        return;
      }
      const c = clientOf(cid);
      if (!c) {
        setHtml(
          body,
          '<div class="state"><b>Klijent ne postoji</b>Možda je obrisan.<button class="pill" data-go="">Nazad na Dashboard</button></div>',
        );
        return;
      }
      /* prvi mesec je upravo stigao: otvori alat */
      if (currentOf(cid)) {
        X.route();
        return;
      }
      X.applyTheme(cid);
      const tool = ctx && ctx.cid === cid ? ctx.tool : "content",
        intl = internal(c);
      setHtml(
        body,
        `<div class="nv2-bar" style="--c:${esc(colorOf(c))}">${barHtml(c, tool, null, "")}</div><div class="state"><b>${intl ? "Još nema projekata" : "Još nema meseci"}</b>${newBtn(c, tool, "pill solid")}</div>`,
      );
      labelBacks();
    }
    /* „u decembru“ */
    const LOC = [
      "januaru",
      "februaru",
      "martu",
      "aprilu",
      "maju",
      "junu",
      "julu",
      "avgustu",
      "septembru",
      "oktobru",
      "novembru",
      "decembru",
    ];
    const monthLoc = (ym) => (ym ? LOC[+ym.slice(5, 7) - 1] : "");

    /* ---------------- 3. Okvir alata ---------------- */
    function ensure(scr, cls, where) {
      let el = scr.querySelector(":scope > ." + cls);
      if (!el) {
        el = document.createElement("div");
        el.className = cls;
        if (where === "top") scr.prepend(el);
        else if (where === "end") scr.appendChild(el);
        else {
          const ph = scr.querySelector(":scope > .phead");
          scr.insertBefore(el, ph || scr.children[1] || null);
        }
      }
      return el;
    }
    /* stariji periodi alata: meseci (najnoviji prvi), pa ciklusi; prazni se ne crtaju */
    function archiveOf(cid, tool, cur) {
      const L = itemsOf(cid);
      const months = L.filter(isM)
        .filter((m) => !cur || !isM(cur) || mIx(m) < mIx(cur))
        .sort((a, b) => mIx(b) - mIx(a));
      const cycles = L.filter((i) => i.type === "cycle").sort(
        (a, b) =>
          (parseInt(String(b.title).replace(/\D+/g, ""), 10) || b.order || 0) -
          (parseInt(String(a.title).replace(/\D+/g, ""), 10) || a.order || 0),
      );
      const t = tool === "creatives" ? "creatives" : tool;
      const has = (it) => countLine(t, it).has;
      return { months: months.filter(has), cycles: cycles.filter(has) };
    }
    /* sledeći mesec posle datog (i prazan, npr. januar u koji se tek pišu skripte); kad ga nema,
       {virt, year, month}: dugme ga otvara (X.addMonth) */
    function nextOf(cid, tool, it) {
      if (!it || !isM(it)) return null;
      const n = itemsOf(cid)
        .filter(isM)
        .filter((m) => mIx(m) > mIx(it))
        .sort((a, b) => mIx(a) - mIx(b))[0];
      if (n) return n;
      const later = itemsOf(cid).some((m) => isM(m) && mIx(m) > mIx(it));
      if (later) return null;
      const k = mIx(it) + 1;
      return { virt: true, year: Math.floor(k / 12), month: (k % 12) + 1 };
    }
    function card(tool, it, cid, i) {
      const t = tool === "creatives" ? "creatives" : tool;
      const L = countLine(t, it);
      return `<button class="nv2-card" type="button" data-go="${esc(toolPath(cid, tool, it))}" data-nv-arch="1" style="--i:${i}">
        <span class="nv2-ct"><b>${esc(monthName(it))}</b>${isM(it) ? `<span>${esc(String(it.year))}</span>` : ""}</span>
        <span class="nv2-cn">${esc(L.text)}</span>
        ${peekOf(t, it)}
      </button>`;
    }
    function archHtml(tool, cid, A) {
      if (!A.months.length && !A.cycles.length) return "";
      let i = 0;
      return `<h2 class="nv2-h">Raniji meseci</h2>${
        A.months.length
          ? `<div class="nv2-cards">${A.months.map((m) => card(tool, m, cid, i++)).join("")}</div>`
          : ""
      }${
        A.cycles.length
          ? `<h3 class="nv2-h3">Ciklusi</h3><div class="nv2-cards">${A.cycles.map((m) => card(tool, m, cid, i++)).join("")}</div>`
          : ""
      }`;
    }
    const newBtn = (c, tool, cls) =>
      internal(c)
        ? `<button class="${cls}" type="button" data-nv-sheet="project" data-cid="${esc(c.id)}">${IC.plus}<span>Novi projekat</span></button>`
        : `<button class="${cls}" type="button" data-nv-newm="${esc(c.id)}" data-tool="${esc(tool)}">${IC.plus}<span>Novi mesec</span></button>`;
    /* desno u traci: Client Platform, novi mesec, a u „…“ logo i brisanje (na telefonu i novi mesec) */
    function actsHtml(c, tool) {
      if (internal(c))
        return `<div class="nv2-acts">${newBtn(c, tool, "nv2-act")}</div>`;
      return `<div class="nv2-acts"><button class="nv2-act" type="button" data-go="cp-${esc(c.id)}" title="Client Platform">${IC.plat}<span>Client Platform</span></button>${newBtn(c, tool, "nv2-act nv2-wide")}<details class="nv2-dd"><summary class="nv2-act" aria-label="Još opcija" title="Još opcija">${IC.dots}</summary><div class="nv2-ddm">${newBtn(c, tool, "nv2-narrow")}<button type="button" data-nv-sheet="logo" data-cid="${esc(c.id)}">${IC.img}<span>${X.logoOf(c) ? "Promeni logo" : "Dodaj logo"}</span></button><button type="button" data-nv-sheet="client">${IC.plus}<span>Novi klijent</span></button><button class="del" type="button" data-nv-sheet="delclient" data-cid="${esc(c.id)}">${IC.trash}<span>Obriši klijenta</span></button></div></details></div>`;
    }
    /* traka: nazad + logo + ime + radnje, pa prekidač alata (pamti period) */
    function barHtml(c, tool, it, up) {
      const seg = TOOLS.map((t) => {
        const on = t.k === tool || (t.k === "content" && tool === "creatives");
        let go;
        if (t.k === "general")
          go = toolPath(
            c.id,
            "general",
            it && !(isM(it) && GN.ymOf(it) === curGenYm(c.id)) ? it : null,
          );
        else if (tool === "general" && ctx && ctx.ym && !ctx.pid) {
          const m = itemsOf(c.id).find((x) => isM(x) && GN.ymOf(x) === ctx.ym);
          go = toolHash(c.id, t.k, m || null);
        } else go = toolHash(c.id, t.k, it);
        return `<button class="nv2-sg${on ? " on" : ""}" type="button" data-go="${esc(go)}"${on ? ' aria-current="page"' : ""}>${IC[t.k]}<span class="l">${esc(t.n)}</span><span class="s">${esc(t.s)}</span></button>`;
      }).join("");
      return `<div class="nv2-row"><button class="nv2-back" type="button" data-go="${esc(up)}">${IC.back}</button>${medal(c, "sm")}<span class="nv2-cname">${esc(c.name)}</span>${actsHtml(c, tool)}</div><nav class="nv2-seg" aria-label="Alati">${seg}</nav>`;
    }
    function phHtml(c, tool, it, cur, A, nx) {
      if (internal(c)) {
        const ps = projectsOf(c.id);
        return `<div class="nv2-ptabs" role="tablist">${ps
          .map(
            (p) =>
              `<button class="nv2-prj${it && p.id === it.id ? " on" : ""}" type="button" role="tab" aria-selected="${!!it && p.id === it.id}" data-go="${esc(toolPath(c.id, tool, p))}">${esc(p.title || "Projekat")}</button>`,
          )
          .join("")}</div>`;
      }
      if (!it)
        return `<div class="nv2-ph"><h1 class="nv2-pt">Nema meseci</h1></div>`;
      const isCur = cur && it.id === cur.id,
        older = cur && isM(it) && isM(cur) && mIx(it) < mIx(cur),
        pill = isCur
          ? '<span class="nv2-pill cur">tekući</span>'
          : older || !isM(it)
            ? '<span class="nv2-pill arch">arhiva</span>'
            : '<span class="nv2-pill arch">sledeći</span>';
      const nxBtn = nx
        ? nx.virt
          ? `<button class="nv2-next" type="button" data-nv-newm="${esc(c.id)}" data-tool="${esc(tool)}" title="Otvara ${esc(MONTHS[nx.month - 1] + " " + nx.year)}">${IC.plus}<span>${esc(MONTHS[nx.month - 1] + " " + nx.year)}</span></button>`
          : `<button class="nv2-next" type="button" data-go="${esc(toolPath(c.id, tool, nx))}"><span>${isCur ? "Sledeći: " : ""}${esc(periodLabel(nx))}</span>${IC.go}</button>`
        : "";
      const right = isCur
        ? (A.months.length || A.cycles.length
            ? `<button class="nv2-lnk" type="button" data-nv-down>Raniji meseci ${IC.down}</button>`
            : "") + nxBtn
        : `<button class="pill nv2-curbtn" type="button" data-go="${esc(toolPath(c.id, tool, null))}" data-nv-cur>${IC.back}Tekući mesec</button>` +
          (older ? "" : nxBtn);
      return `<div class="nv2-ph"><h1 class="nv2-pt">${esc(monthName(it))}${isM(it) ? ` <span>${esc(String(it.year))}</span>` : ""}</h1>${pill}<span class="nv2-sp"></span>${right}</div>`;
    }
    function tabsHtml(c, tool, it) {
      if (tool !== "content" && tool !== "creatives") return "";
      const L = it ? X.creativesOf(it.id) : [];
      const n = L.reduce((a, x) => a + X.fcOpenCC(x.id).length, 0);
      return `<div class="nv2-tabs" role="tablist"><button class="nv2-tab${tool === "content" ? " on" : ""}" type="button" role="tab" aria-selected="${tool === "content"}" data-go="${esc(toolHash(c.id, "content", it))}">Skripte</button><button class="nv2-tab${tool === "creatives" ? " on" : ""}" type="button" role="tab" aria-selected="${tool === "creatives"}" data-go="${esc(toolHash(c.id, "creatives", it))}">Final Creatives${n ? `<b title="Otvoreni komentari">${n}</b>` : ""}</button></div>`;
    }
    const SCREENS = {
      cm: "cm",
      fc: "fc",
      rp: "rp",
      fin: "fin",
      general: "general",
    };
    function clearFrames(except) {
      for (const id of Object.values(SCREENS)) {
        if (id === except) continue;
        const s = document.getElementById(id);
        if (s && s.classList.contains("nv2-tool"))
          s.classList.remove("nv2-tool");
      }
    }
    let restoreY = null;
    function frame() {
      const v = X.view();
      let tool = toolOfView(v);
      if (!on() || !tool || !S.ready) {
        clearFrames(null);
        return;
      }
      if (v.name === "fc") tool = "creatives";
      const scr = document.getElementById(SCREENS[v.name]);
      if (!scr || scr.hidden) return;
      /* period i klijent iz prikaza (ruta može da bude i stara #fc-…) */
      let it = null,
        cid = "";
      if (tool === "general") {
        cid = v.cid;
        it = v.pid ? itemOf(v.pid) : null;
        if (!it && v.ym)
          it = itemsOf(cid).find((x) => isM(x) && GN.ymOf(x) === v.ym) || null;
      } else {
        it = itemOf(v.id);
        cid = it ? it.clientId : "";
      }
      const c = clientOf(cid);
      if (
        !c ||
        (it &&
          (it.type === "quarter" || it.type === "platform") &&
          tool !== "general")
      ) {
        clearFrames(null);
        return;
      }
      clearFrames(scr.id);
      scr.classList.add("nv2-tool");
      scr.style.setProperty("--c", colorOf(c));
      const cur = currentOf(cid);
      let up = ""; // Dashboard
      if (v.name === "fc" && v.fid) up = X.fcUp(v.id, v.fid);
      const bar = ensure(scr, "nv2-bar", "top");
      setHtml(bar, barHtml(c, tool, it, up));
      if (tool === "general") {
        /* General crta svoje zaglavlje i arhivu (notes.js: NT.chub) */
        const ph = ensure(scr, "nv2-phw", "mid");
        setHtml(ph, "");
        ensure(scr, "nv2-arch", "end").hidden = true;
        labelBacks();
        return;
      }
      const A =
        !internal(c) && it
          ? archiveOf(cid, tool, cur)
          : { months: [], cycles: [] };
      /* sledeći mesec: sa tekućeg i sa meseci posle njega (ne iz arhive) */
      const nx =
        it && cur && isM(it) && isM(cur) && mIx(it) >= mIx(cur)
          ? nextOf(cid, tool, it)
          : null;
      const ph = ensure(scr, "nv2-phw", "mid");
      setHtml(ph, phHtml(c, tool, it, cur, A, nx) + tabsHtml(c, tool, it));
      /* Fakture: samo u Finances, iznad finansija perioda */
      const fak = ensure(scr, "nv2-fakw", "mid");
      if (tool === "finances") {
        const fb = $("#finBody");
        if (fak.nextElementSibling !== fb) scr.insertBefore(fak, fb);
        setHtml(fak, X.invoicesHtml ? X.invoicesHtml(cid) : "");
      } else setHtml(fak, "");
      const arch = ensure(scr, "nv2-arch", "end");
      arch.hidden = false;
      setHtml(arch, archHtml(tool, cid, A));
      labelBacks();
      if (restoreY !== null && cur && it && it.id === cur.id) {
        const y = restoreY;
        restoreY = null;
        requestAnimationFrame(() => scrollTo(0, y));
      }
    }
    /* „…“ se zatvara klikom sa strane, izborom ili Escape-om */
    const ddClose = (keep) =>
      document.querySelectorAll(".nv2-dd[open]").forEach((d) => {
        if (d !== keep) d.open = false;
      });
    document.addEventListener("pointerdown", (e) =>
      ddClose(e.target.closest(".nv2-dd")),
    );
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") ddClose();
    });
    document.addEventListener("click", (e) => {
      if (!on()) return;
      if (e.target.closest(".nv2-ddm button")) ddClose();
      const sh = e.target.closest("[data-nv-sheet]");
      if (sh) {
        const c = clientOf(sh.dataset.cid);
        if (sh.dataset.nvSheet === "client") X.openSheet("client");
        else if (c) X.openSheet(sh.dataset.nvSheet, c);
        return;
      }
      const nm = e.target.closest("[data-nv-newm]");
      if (nm) {
        if (nm.disabled) return;
        nm.disabled = true;
        const c = clientOf(nm.dataset.nvNewm),
          tool = nm.dataset.tool;
        Promise.resolve(c && X.addMonth ? X.addMonth(c) : null).then(
          async (id) => {
            if (!id) return (nm.disabled = false);
            /* sačeka da mesec stigne u S.items, pa ga otvori */
            for (let i = 0; i < 40 && !itemOf(id); i++)
              await new Promise((r) => setTimeout(r, 75));
            const it = itemOf(id);
            nm.disabled = false;
            if (it) nav(toolPath(c.id, tool, it));
          },
        );
        return;
      }
      if (e.target.closest("[data-nv-down]")) {
        const a = document.querySelector(
          ".screen:not([hidden]) .nv2-arch, #gpages .nv2-arch",
        );
        if (a)
          a.scrollIntoView({
            behavior: reduce ? "auto" : "smooth",
            block: "start",
          });
        return;
      }
      const ac = e.target.closest("[data-nv-arch]");
      if (ac) {
        try {
          sessionStorage.setItem("nv2y", String(scrollY));
        } catch (er) {}
        return;
      }
      if (e.target.closest("[data-nv-cur]")) {
        try {
          const y = sessionStorage.getItem("nv2y");
          if (y) restoreY = +y;
          sessionStorage.removeItem("nv2y");
        } catch (er) {}
      }
    });
    /* nazad iz arhive (dugme u pregledaču): isti skrol */
    addEventListener("popstate", () => {
      try {
        const y = sessionStorage.getItem("nv2y");
        if (y) restoreY = +y;
        sessionStorage.removeItem("nv2y");
      } catch (er) {}
    });

    /* posle svake rute i svakog osvežavanja */
    function after() {
      const v = on();
      if (v && pending && S.ready) {
        pending = false;
        X.route();
        return;
      }
      document.documentElement.classList.toggle("nv2", v);
      if (lastOn !== null && v !== lastOn) {
        lastOn = v;
        if (!v) {
          $("#pm").classList.remove("nv2-start");
          $("#kf").classList.remove("nv2-kf");
          clearFrames(null);
          const r = $("#clients");
          if (r) r.innerHTML = "";
        }
        X.route();
        return;
      }
      lastOn = v;
      if (!v) {
        $("#pm").classList.remove("nv2-start");
        $("#kf").classList.remove("nv2-kf");
        clearFrames(null);
        return;
      }
      frame();
      labelBacks();
    }

    return {
      on,
      map,
      after,
      renderStart,
      clientLine,
      renderClient,
      ctx: () => ctx,
      keyOf,
      byKey,
      currentOf,
      curGenYm,
      toolPath,
      archiveOf,
      monthName,
      periodLabel,
      ymLabel,
      monthLoc,
      searchHtml,
      genNotes,
      medal,
      papers,
      projectsOf,
      internal: (cid) => internal(clientOf(cid)),
    };
  };
})();
