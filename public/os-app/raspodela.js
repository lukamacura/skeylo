/* Skeylo OS · Raspodela uplate: plaćena faktura ili predračun → ko koliko dobija.
   Sve je u knjizi "ledger" (finance.js), bez novih kolekcija:
     fk-{faktura}         uplata (kind "in") + split = { status: "open" | "done",
                            exps: [{ amount, note }], nina, luka, filip, mihajlo (RSD), eq, doneAt, doneBy }
                            + forYear/forMonth = mesec projekta kad je štiklirano „za prošli mesec“
     fk-{faktura}_x{n}    troškovi iz raspodele (kind "exp", splitId)
     fk-{faktura}_{član}_{oznaka}  jedna isplata (kind "pay", splitId, who); može ih biti više.
                            Do 29.12.2026. postojala je samo cela isplata, id fk-{faktura}_{član}.
   Dodeljeno je u split, a isplaćeno i preostalo se UVEK računaju iz pay stavki (splitId + who), pa
   izmena ili brisanje u Finance ili preko MCP-a odmah menja i prozor. Oznaka isplate nastaje kad se
   polje otvori i važi do uspešnog upisa: dupli klik i ponovljen pokušaj pogađaju istu stavku.
   year/month su uvek mesec datuma (zarada se vidi kad je novac stigao); monthId je mesec projekta.
   Zbir troškova i svih delova mora da bude jednak uplati, inače evidencija ne može da se završi.
   Račun je u parama (ceo broj). window.SKRaspodela(X) pravi finance.js. */
(function () {
  "use strict";
  const ORDER = ["nina", "luka", "filip", "mihajlo"];
  const TRIO = ["luka", "filip", "mihajlo"];

  /* ---------------- račun (bez ekrana, testira se posebno) ---------------- */
  /* procenat se zaokružuje na ceo dinar */
  const pct = (base, p) =>
    p === 100 ? base : Math.round((base * p) / 10000) * 100;
  /* na jednake delove u celim dinarima; dinar-dva viška i pare idu redom */
  function equal(rest, n) {
    if (!(rest > 0)) return Array(n).fill(0);
    const din = Math.floor(rest / 100),
      out = Array.from(
        { length: n },
        (_, i) => (Math.floor(din / n) + (i < din % n ? 1 : 0)) * 100,
      );
    out[n - 1] += rest % 100;
    return out;
  }
  /* „24.744 porez“ po redu, ili sa zarezom i razmakom: „porez 24.744, računi 6.000“ */
  function parseExps(text, total, parseAmount, rate) {
    const out = [],
      errs = [];
    const RX =
      /(€)?(\d[\d.,]*)\s*(k|hiljad[aeu]|hilj)?\s*(%|€|eur[ai]?|evr[aoi]|rsd|din(?:ara?)?)?(?![\p{L}\d])/giu;
    for (const line of String(text || "").split(/\n|;/)) {
      const items = [];
      for (const part of line.split(/,\s+|\s\+\s/)) {
        const t = part.trim();
        if (!t) continue;
        const hits = [...t.matchAll(RX)]
          .map((m) => {
            let v = parseAmount(m[2].replace(/[.,]$/, ""));
            if (m[3]) v *= 1000;
            const u = (m[4] || "").toLowerCase();
            if (u === "%") v = pct(total, v) / 100;
            else if (m[1] || u === "€" || /^e/.test(u)) v *= rate;
            return { m, v, unit: !!(m[1] || m[3] || m[4]) };
          })
          .filter((h) => h.v > 0);
        /* više brojeva u redu: iznos je onaj sa oznakom, inače najveći */
        const best = hits.reduce(
          (a, h) =>
            !a || (h.unit && !a.unit) || (h.unit === a.unit && h.v > a.v)
              ? h
              : a,
          null,
        );
        const note = (
          best
            ? t.slice(0, best.m.index) +
              " " +
              t.slice(best.m.index + best.m[0].length)
            : t
        )
          .replace(/\s+/g, " ")
          .replace(/^[\s:·,–—-]+|[\s:·,–—-]+$/g, "")
          .replace(/^za /i, "");
        items.push({ amount: best ? Math.round(best.v * 100) : 0, note });
      }
      /* „gorivo, putarina 3.000“: reč bez iznosa pripada susednom iznosu */
      let hold = [];
      const got = [];
      for (const i of items) {
        if (i.amount) {
          i.note = [...hold, i.note].filter(Boolean).join(", ");
          hold = [];
          got.push(i);
        } else if (i.note) hold.push(i.note);
      }
      if (hold.length) {
        if (got.length) {
          const g = got[got.length - 1];
          g.note = [g.note, ...hold].filter(Boolean).join(", ");
        } else errs.push(`Upiši iznos za „${hold.join(", ")}“.`);
      }
      out.push(...got);
    }
    for (const g of out) {
      g.note = g.note.slice(0, 120);
      if (!g.note && !errs.length)
        errs.push("Upiši i na šta je otišao svaki trošak.");
    }
    return { list: out, err: errs[0] || "" };
  }
  /* unos jednog člana: { mode: "pct" | "rsd", v: broj } → pare */
  const part = (p, base) =>
    p.v == null ? 0 : p.mode === "pct" ? pct(base, p.v) : Math.round(p.v * 100);
  /* tri dela ostatka. 33,3% × 3 je 99,9%: kad su sva tri procenta i zbir je 100 (±0,1), deli se tačno */
  function trio(rest, eq, parts) {
    if (eq) return equal(rest, 3);
    const out = parts.map((p) => part(p, rest));
    if (rest > 0 && parts.every((p) => p.mode === "pct")) {
      const s = parts.reduce((a, p) => a + (p.v || 0), 0);
      if (Math.abs(s - 100) < 0.1001) {
        for (let i = 0; i < 3; i++)
          out[i] = Math.round((rest * (parts[i].v || 0)) / s / 100) * 100;
        const big = out.indexOf(Math.max(...out));
        out[big] += rest - out.reduce((a, b) => a + b, 0);
      }
    }
    return out;
  }
  /* stanje jedne osobe u parama: dodeljeno, isplaćeno (iz pay stavki) i preostalo */
  function state(assigned, pays, rate) {
    const a = Math.round((+assigned || 0) * 100),
      paid = pays.reduce(
        (s, p) =>
          s + Math.round((+p.amount || 0) * (p.cur === "EUR" ? rate : 1) * 100),
        0,
      );
    return { assigned: a, paid, left: a - paid };
  }
  window.SKRaspodelaCalc = { equal, parseExps, part, trio, state };

  window.SKRaspodela = function (X) {
    const { S, api, esc, toast, errMsg, IMG, RATE, MONTHS, I } = X;
    const { parseAmount, markFresh, shake, fmtR, dayLbl, colOf, userOf } = X;
    const $ = (s, r = document) => r.querySelector(s);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = matchMedia("(hover:hover) and (pointer:fine)").matches;
    const me = () => X.me();
    /* evidenciju vodi Mihajlo; ostali vide stanje */
    const can = () => !!me() && me().id === "mihajlo";
    const inId = (fid) => "fk-" + fid;
    const rowId = (id, w) => id + "_" + w;
    const docOf = (id) => (S.ledger || []).find((d) => d.id === id) || null;
    const total = (d) =>
      Math.round((+d.amount || 0) * (d.cur === "EUR" ? RATE : 1) * 100);
    const rsd = (p) =>
      (p < 0 ? "−" : "") +
      (p % 100 ? X.nf2.format(Math.abs(p) / 100) : fmtR(Math.abs(p) / 100));
    const paysOf = (id, w) =>
      (S.ledger || [])
        .filter((p) => p.splitId === id && p.kind === "pay" && p.who === w)
        .sort(
          (a, b) =>
            String(a.date).localeCompare(String(b.date)) ||
            (a.createdAt || 0) - (b.createdAt || 0),
        );
    /* i osoba kojoj više ništa nije dodeljeno ostaje u spisku dok ima isplata */
    const partsOf = (d) =>
      ORDER.map((w) => {
        const pays = paysOf(d.id, w);
        return { w, pays, ...state((d.split || {})[w], pays, RATE) };
      }).filter((p) => p.assigned > 0 || p.pays.length);
    const splits = () =>
      (S.ledger || []).filter((d) => d.kind === "in" && d.split);
    const waiting = () =>
      splits()
        .filter(
          (d) =>
            d.split.status !== "done" || partsOf(d).some((p) => p.left > 0),
        )
        .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const nameOf = (d) => {
      const c = X.clientOf(d.clientId);
      return c ? c.name : d.kupac || "Uplata";
    };
    const docWord = (d) =>
      (/^PR/.test(d.invoiceNo || "") ? "Predračun " : "Faktura ") +
      (d.invoiceNo || "");

    /* ---------------- upis ---------------- */
    function stamp() {
      const u = me();
      return { updatedAt: Date.now(), updatedBy: u ? u.id : null };
    }
    function childDoc(d, over) {
      const now = Date.now();
      return {
        cur: "RSD",
        clientId: d.clientId || null,
        monthId: d.monthId || null,
        invoiceId: null,
        invoiceNo: d.invoiceNo || null,
        fkKlijent: null,
        note: "",
        splitId: d.id,
        ...(d.forYear ? { forYear: d.forYear, forMonth: d.forMonth } : {}),
        order: now,
        createdAt: now,
        createdBy: me() ? me().id : null,
        ...stamp(),
        ...over,
      };
    }
    const ymd = (s) => ({ year: +s.slice(0, 4), month: +s.slice(5, 7) });
    async function dropExps(id, from) {
      for (const x of (S.ledger || []).filter(
        (d) => d.splitId === id && d.kind === "exp",
      ))
        if (+x.id.slice((id + "_x").length) >= from)
          await api.del("ledger", x.id);
    }
    async function complete(d, st, r) {
      const c = st.clientId || null,
        k = X.keyOf(d.date),
        pk = st.prev ? k - 1 : k;
      const patch = {
        clientId: c,
        monthId: X.monthFor(c, pk),
        forYear: st.prev ? X.kY(pk) : null,
        forMonth: st.prev ? X.kM(pk) : null,
        ...ymd(d.date),
        ...stamp(),
      };
      const nd = { ...d, ...patch };
      for (let i = 0; i < r.exps.length; i++)
        await api.set(
          "ledger",
          rowId(d.id, "x" + i),
          childDoc(nd, {
            kind: "exp",
            who: null,
            amount: r.exps[i].amount / 100,
            note: r.exps[i].note,
            date: d.date,
            ...ymd(d.date),
          }),
        );
      await dropExps(d.id, r.exps.length);
      patch.split = {
        status: "done",
        exps: r.exps.map((e) => ({ amount: e.amount / 100, note: e.note })),
        nina: r.nina / 100,
        luka: r.trio[0] / 100,
        filip: r.trio[1] / 100,
        mihajlo: r.trio[2] / 100,
        eq: st.eq,
        doneAt: Date.now(),
        doneBy: me() ? me().id : null,
      };
      await api.upd("ledger", d.id, patch);
      /* isplate ostaju kakve jesu; prate samo klijenta i mesec projekta */
      const link = {
        clientId: nd.clientId,
        monthId: nd.monthId,
        forYear: nd.forYear,
        forMonth: nd.forMonth,
      };
      for (const p of (S.ledger || []).filter(
        (x) => x.splitId === d.id && x.kind === "pay",
      ))
        if (Object.keys(link).some((k) => (p[k] || null) !== (link[k] || null)))
          await api.upd("ledger", p.id, { ...link, ...stamp() });
    }
    const lock = new Set();
    /* polja za novu isplatu, po osobi; prežive ponovno crtanje prozora */
    const mark = () =>
      Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const pfOf = (w) =>
      (R.pf[w] = R.pf[w] || {
        a: "",
        d: X.today(),
        n: "",
        id: mark(),
        err: "",
        sure: false,
      });
    /* provera iznosa i datuma; veće od preostalog traži još jedan klik */
    function checkPay(o, left, cur) {
      const amount = /^\s*[-−]/.test(o.a) ? 0 : parseAmount(o.a);
      o.err = "";
      if (!(amount > 0)) o.err = "Upiši iznos veći od 0.";
      else if (!/^\d{4}-\d{2}-\d{2}$/.test(o.d)) o.err = "Izaberi datum.";
      else {
        const v = state(0, [{ amount, cur }], RATE).paid;
        if (v > left && !o.sure) {
          o.sure = true;
          o.err = `To je ${rsd(v - Math.max(0, left))} RSD više od preostalog (${rsd(Math.max(0, left))} RSD). Potvrdi ako je tako.`;
        } else return amount;
      }
      return 0;
    }
    async function pay(w) {
      const d = cur(),
        key = "pay:" + w;
      if (!can() || !d || lock.has(key) || d.split.status !== "done") return;
      const o = pfOf(w),
        p = partsOf(d).find((x) => x.w === w),
        amount = p && checkPay(o, p.left, "RSD");
      if (!amount) {
        paint();
        return refocus(`a:${w}`, true);
      }
      const run = R,
        id = rowId(d.id, w) + "_" + o.id;
      lock.add(key);
      paint();
      try {
        markFresh(id);
        await api.set(
          "ledger",
          id,
          childDoc(d, {
            kind: "pay",
            who: w,
            amount,
            date: o.d,
            ...ymd(o.d),
            note: o.n.trim().slice(0, 120),
          }),
        );
        delete run.pf[w];
        toast(
          `${userOf(w).name} · ${rsd(Math.round(amount * 100))} RSD isplaćeno`,
          () => delPay(id, true),
        );
      } catch (e) {
        o.err = errMsg(e);
      } finally {
        lock.delete(key);
        changed();
      }
    }
    async function savePay() {
      const o = R && R.ed,
        p = o && docOf(o.id);
      if (!p || !can() || lock.has(o.id)) return;
      const st = state(0, [p], RATE).paid,
        part = partsOf(cur()).find((x) => x.w === p.who),
        amount = checkPay(o, (part ? part.left : 0) + st, p.cur);
      if (!amount) {
        paint();
        return refocus("ea", true);
      }
      const run = R;
      lock.add(o.id);
      paint();
      try {
        await api.upd("ledger", o.id, {
          amount,
          date: o.d,
          note: o.n.trim().slice(0, 120),
          ...(o.d !== p.date ? ymd(o.d) : {}),
          ...stamp(),
        });
        if (run.ed === o) run.ed = null;
        toast("Isplata je sačuvana");
      } catch (e) {
        o.err = errMsg(e);
      } finally {
        lock.delete(o.id);
        changed();
      }
    }
    async function delPay(id, quiet) {
      const p = docOf(id);
      if (!can() || !p || lock.has(id)) return;
      const { id: _, ...data } = p;
      lock.add(id);
      try {
        await api.del("ledger", id);
        if (R && R.ed && R.ed.id === id) R.ed = null;
        toast(
          `${userOf(p.who).name}: isplata je obrisana`,
          quiet
            ? null
            : () =>
                api
                  .set("ledger", id, data)
                  .then(changed)
                  .catch((e) => toast(errMsg(e))),
        );
      } catch (e) {
        toast(errMsg(e));
      } finally {
        lock.delete(id);
        changed();
      }
    }

    /* ---------------- fakture ↔ knjiga ---------------- */
    /* faktura je upravo plaćena: uplata u knjigu, pa pitanja za Mihajla. Vraća uplatu ili null. */
    async function paid(f) {
      if (!(f.iznos > 0)) return null;
      const all = (S.ledger || []).filter((d) => d.invoiceId === f.id),
        ex = all.find((d) => d.kind !== "skip");
      if (ex) return ex;
      for (const s of all) await api.del("ledger", s.id);
      const id = inId(f.id),
        data = X.invDoc(f, {
          split: { status: "open" },
          kupac: f.kupac || "",
        });
      markFresh(id);
      await api.set("ledger", id, data);
      return { id, ...data };
    }
    const linked = (fid) => {
      const d = docOf(inId(fid));
      return d && d.split ? d : null;
    };
    /* pre vraćanja na neplaćenu: isplaćen novac se prvo poništava ovde */
    function whyNotUnpaid(fid) {
      const d = linked(fid),
        got = d ? partsOf(d).filter((p) => p.pays.length) : [];
      return got.length
        ? `Od ove uplate je već isplaćeno: ${got.map((p) => userOf(p.w).name).join(", ")}. Prvo obriši te isplate u raspodeli uplate.`
        : "";
    }
    async function unpaid(fid) {
      const d = linked(fid);
      if (!d) return;
      if (R && R.id === d.id) close();
      await dropExps(d.id, 0);
      await api.del("ledger", d.id);
    }

    /* ---------------- kartica na ekranu Finance ---------------- */
    function panelHTML(anim) {
      const L = waiting();
      if (!L.length) return "";
      return `<section class="rs-box" style="${anim}"><div class="rs-bh"><b>Raspodela uplata</b><span>${can() ? "Koliko je kome isplaćeno i koliko je ostalo" : "Vodi Mihajlo"}</span></div>${L.map(
        (d) => {
          const open = d.split.status !== "done",
            c = X.clientOf(d.clientId);
          return `<div class="rs-it"><button type="button" class="rs-ih" data-rs-open="${esc(d.id)}">${c ? X.logo(c, "lg-ic") : `<span class="lg-ic sf-ii">${I.in}</span>`}<span class="sf-t"><b>${esc(nameOf(d))}</b><small>${esc([docWord(d), dayLbl(d.date).toLowerCase(), forLbl(d)].filter(Boolean).join(" · "))}</small></span><b class="rs-ia">${rsd(total(d))}<small> RSD</small></b></button>${
            open
              ? can()
                ? `<button type="button" class="pill solid rs-go" data-rs-open="${esc(d.id)}">Rasporedi uplatu</button>`
                : '<p class="rs-wait">Čeka da Mihajlo rasporedi uplatu.</p>'
              : `<div class="rs-pp">${partsOf(d)
                  .map((p) => rowHTML(d, p))
                  .join("")}</div>`
          }</div>`;
        },
      ).join("")}</section>`;
    }
    const forLbl = (d) =>
      d.forYear && d.forMonth
        ? "za " + MONTHS[d.forMonth - 1].toLowerCase()
        : "";
    const okHTML = `<span class="rs-ok">${I.check}Isplaćeno</span>`;
    /* red na ekranu Finance: samo stanje; upis isplate je u prozoru */
    function rowHTML(d, p) {
      const u = userOf(p.w);
      return `<div class="rs-p${p.left <= 0 ? " ok" : ""}" style="--m:${colOf(p.w)}"><img src="${esc(IMG[p.w])}" alt=""><span class="rs-pn"><b>${esc(u.name)}</b><small>${
        p.left <= 0
          ? `${rsd(p.paid)} RSD`
          : p.paid
            ? `Ostalo ${rsd(p.left)} od ${rsd(p.assigned)}`
            : `${rsd(p.assigned)} RSD`
      }</small></span>${
        p.left <= 0
          ? okHTML
          : can()
            ? `<button type="button" class="pill rs-pay" data-rs-open="${esc(d.id)}" data-rs-w="${p.w}">Isplati</button>`
            : p.paid
              ? ""
              : '<span class="rs-no">Nije isplaćeno</span>'
      }</div>`;
    }
    /* tri polja isplate: ista za novu (data-pf="a:nina"…) i za izmenu (data-pf="ea"…) */
    const fields = (o, w) => {
      const f = (x) => (w ? `${x}:${w}` : "e" + x);
      return `<label class="rs-fa"><span>Iznos</span><input data-pf="${f("a")}" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(o.a)}"></label><label class="rs-fd"><span>Datum</span><input type="date" data-pf="${f("d")}" value="${esc(o.d)}"></label><label class="rs-fn"><span>Napomena</span><input data-pf="${f("n")}" maxlength="120" autocomplete="off" placeholder="nije obavezno" value="${esc(o.n)}"></label>`;
    };
    function payHTML(p, x) {
      const o = R.ed;
      if (o && o.id === x.id && can())
        return `<li class="ed"><div class="rs-pf">${fields(o)}</div><p class="serr" role="alert">${esc(o.err)}</p><div class="row2"><button type="button" class="pill" data-pe-x>Odustani</button><button type="button" class="pill rs-pay" data-pe-ok${lock.has(x.id) ? " disabled" : ""}>${o.sure ? "Ipak sačuvaj" : "Sačuvaj"}</button></div></li>`;
      const amt =
        x.cur === "EUR"
          ? "€" + X.nf2.format(x.amount)
          : rsd(Math.round(x.amount * 100));
      return `<li><span class="rs-ld">${esc(dayLbl(x.date))}</span><span class="rs-ln">${esc(x.note || "")}</span><b>${amt}</b>${
        can()
          ? `<button type="button" class="rs-un ed" data-pe="${esc(x.id)}" aria-label="Izmeni isplatu ${amt}" title="Izmeni">${I.pen}</button><button type="button" class="rs-un" data-pe-del="${esc(x.id)}" aria-label="Obriši isplatu ${amt}" title="Obriši">${I.x}</button>`
          : ""
      }</li>`;
    }
    function personHTML(p) {
      const u = userOf(p.w),
        full = p.left <= 0,
        cell = (t, v, c = "") =>
          `<span${c}><small>${t}</small><b>${rsd(v)}</b></span>`;
      let form = "";
      if (!full && can()) {
        const o = pfOf(p.w);
        form = `<div class="rs-pf">${fields(o, p.w)}<button type="button" class="pill rs-pay" data-pf-go="${p.w}"${lock.has("pay:" + p.w) ? " disabled" : ""}>${o.sure ? "Ipak isplati" : "Isplati"}</button></div><div class="rs-pa"><button type="button" class="rs-all" data-pf-all="${p.w}">Sve preostalo</button><p class="serr" role="alert">${esc(o.err)}</p></div>`;
      }
      return `<section class="rs-w${full ? " ok" : ""}" data-w="${p.w}" style="--m:${colOf(p.w)}" aria-label="${esc(u.name)}"><div class="rs-wh"><img src="${esc(IMG[p.w])}" alt=""><b>${esc(u.name)}</b>${full ? okHTML : ""}</div><div class="rs-wn">${cell("Dodeljeno", p.assigned)}${cell("Isplaćeno", p.paid)}${p.left < 0 ? cell("Više od dodeljenog", -p.left, ' class="over"') : cell("Preostalo", p.left, ' class="left"')}</div>${p.pays.length ? `<ul class="rs-pl">${p.pays.map((x) => payHTML(p, x)).join("")}</ul>` : ""}${form}</section>`;
    }
    function onClick(e) {
      const o = e.target.closest("[data-rs-open]");
      if (o) {
        open(o.dataset.rsOpen, null, o.dataset.rsW);
        return true;
      }
      return false;
    }
    function changed() {
      X.render();
      sync(true);
    }
    /* podaci su se promenili (i sa drugog uređaja): crta se samo ako se raspodela promenila */
    const sigOf = (d) =>
      JSON.stringify([
        d.split,
        (S.ledger || []).filter((x) => x.splitId === d.id && x.kind === "pay"),
      ]);
    function sync(force) {
      const d = R && docOf(R.id);
      if (!d || !d.split || d.split.status !== "done" || R.busy || R.edit)
        return;
      if (R.ed && !docOf(R.ed.id)) R.ed = null;
      if (force || sigOf(d) !== R.sig) paint();
    }
    function refocus(k, err) {
      const i = R && $(`[data-pf="${k}"]`, R.el);
      if (!i) return;
      i.focus({ preventScroll: true });
      /* upozorenje ne sme da ostane ispod ivice prozora */
      if (err)
        $(
          ":scope > .serr, :scope > .rs-pa .serr",
          i.closest(".rs-pf").parentElement,
        ).scrollIntoView({ block: "center" });
    }

    /* ---------------- prozor: troškovi → Nina → ekipa → isplate ---------------- */
    let R = null; // { id, el, step }
    const drafts = new Map(); // započeta raspodela ostaje i kad se prozor zatvori
    function draftOf(d) {
      if (drafts.has(d.id)) return drafts.get(d.id);
      const s = d.split || {},
        old = s.doneAt != null; // ponovo otvorena: kreće od prethodnih iznosa
      const st = {
        clientId: d.clientId || "",
        prev: !!d.forYear,
        exp: old
          ? (s.exps || [])
              .map((e) => X.nf2.format(e.amount) + " " + e.note)
              .join("\n")
          : "",
        nina: old ? { mode: "rsd", v: +s.nina || 0 } : { mode: "pct", v: null },
        eq: old ? s.eq !== false : true,
        trio: TRIO.map((w) => ({ mode: "rsd", v: old ? +s[w] || 0 : null })),
      };
      drafts.set(d.id, st);
      return st;
    }
    function calc(d, st) {
      const T = total(d),
        ex = parseExps(st.exp, T, parseAmount, RATE),
        E = ex.list.reduce((a, e) => a + e.amount, 0),
        base = T - E,
        nina = part(st.nina, Math.max(0, base)),
        rest = base - nina,
        tr = trio(rest, st.eq, st.trio),
        sum = E + nina + tr.reduce((a, b) => a + b, 0);
      return {
        T,
        exps: ex.list,
        expErr: ex.err,
        E,
        base,
        nina,
        rest,
        trio: tr,
        sum,
        diff: T - sum,
      };
    }
    /* poruka zašto korak (ili ceo zbir) ne može dalje */
    function problem(st, r, step) {
      if (r.expErr) return [0, r.expErr];
      if (r.E > r.T)
        return [0, `Troškovi su veći od uplate za ${rsd(r.E - r.T)} RSD.`];
      if (step >= 1) {
        if (st.nina.v == null)
          return [1, "Upiši koliko ide Nini. Ako ne ide ništa, upiši 0."];
        if (r.rest < 0)
          return [
            1,
            `Troškovi i Nina su veći od uplate za ${rsd(-r.rest)} RSD.`,
          ];
      }
      if (step >= 2 && r.diff !== 0)
        return [
          2,
          r.diff > 0
            ? `Zbir nije jednak uplati: neraspoređeno je još ${rsd(r.diff)} RSD.`
            : `Zbir nije jednak uplati: raspoređeno je ${rsd(-r.diff)} RSD previše.`,
        ];
      return null;
    }
    const STEPS = ["Troškovi", "Nina", "Ekipa"];
    function open(id, doc, w) {
      const d = docOf(id) || doc;
      if (!d || !d.split) return;
      close(true);
      const el = document.createElement("div");
      el.className = "scrim rs-scrim";
      el.innerHTML = `<form class="sheet rs-sheet" role="dialog" aria-modal="true" aria-label="Raspodela uplate" novalidate></form>`;
      document.body.appendChild(el);
      R = {
        id: d.id,
        el,
        step: 0,
        doc: d,
        back: document.activeElement,
        pf: {},
        ed: null,
        edit: false,
      };
      const f = el.firstChild;
      f.addEventListener("submit", (e) => {
        e.preventDefault();
        next();
      });
      f.addEventListener("click", click);
      f.addEventListener("input", input);
      f.addEventListener("change", change);
      f.addEventListener("keydown", (e) => {
        const k = e.key === "Enter" && e.target.dataset.pf;
        if (k) {
          e.preventDefault();
          if (k.includes(":")) pay(k.slice(2));
          else savePay();
          return;
        }
        /* Enter u troškovima je nov red; ⌘/Ctrl + Enter ide dalje */
        if (
          e.key === "Enter" &&
          e.target.name === "exp" &&
          (e.metaKey || e.ctrlKey)
        ) {
          e.preventDefault();
          next();
        }
      });
      el.addEventListener("mousedown", (e) => {
        if (e.target === el) close();
      });
      paint();
      requestAnimationFrame(() => el.classList.add("open"));
      focus();
      const row = w && $(`[data-w="${w}"]`, el);
      if (row) {
        row.scrollIntoView({ block: "center" });
        if (fine) refocus("a:" + w);
      }
    }
    function close(now) {
      if (!R) return;
      const { el, back } = R;
      R = null;
      el.classList.remove("open");
      now || reduce ? el.remove() : setTimeout(() => el.remove(), 220);
      if (back && back.isConnected) back.focus({ preventScroll: true });
    }
    addEventListener("hashchange", () => close());
    addEventListener("keydown", (e) => {
      if (e.key === "Escape" && R) {
        e.stopPropagation();
        close();
      }
    });
    function focus() {
      if (!fine || !R) return;
      const i = $("[data-first]", R.el);
      if (i)
        setTimeout(() => i.isConnected && i.focus({ preventScroll: true }), 60);
    }
    const cur = () => (R ? docOf(R.id) || R.doc : null);
    const seg = (who, mode) =>
      `<span class="rs-seg" role="radiogroup" aria-label="Procenat ili iznos">${[
        ["pct", "%"],
        ["rsd", "RSD"],
      ]
        .map(
          ([m, t]) =>
            `<button type="button" role="radio" aria-checked="${mode === m}" class="${mode === m ? "on" : ""}" data-mode="${m}" data-for="${who}">${t}</button>`,
        )
        .join("")}</span>`;
    const val = (p) => (p.v == null ? "" : X.nf2.format(p.v));
    function headHTML(d) {
      return `<div class="rs-h"><div><h3>${esc(nameOf(d))}</h3><p>${esc([docWord(d), dayLbl(d.date).toLowerCase(), d.split.status === "done" ? forLbl(d) : ""].filter(Boolean).join(" · "))}</p></div><b class="rs-tot">${rsd(total(d))}<small> RSD</small></b></div>`;
    }
    function paint() {
      const d = cur();
      if (!d || !d.split) return close();
      const f = R.el.firstChild,
        done = d.split.status === "done" && !(R.edit && can());
      f.classList.toggle("done", done);
      R.sig = sigOf(d);
      if (done || !can()) {
        const ps = partsOf(d),
          ex = d.split.exps || [],
          at = document.activeElement,
          key = f.contains(at) && at.dataset.pf,
          pos = key && at.type !== "date" ? at.selectionStart : null,
          top = f.scrollTop;
        f.innerHTML = `${headHTML(d)}${
          done
            ? `<div class="rs-ws">${ps.map(personHTML).join("")}</div>${ex.length ? `<ul class="rs-ex">${ex.map((e) => `<li><span>${esc(e.note)}</span><b>${rsd(Math.round(e.amount * 100))} RSD</b></li>`).join("")}</ul>` : '<p class="rs-note">Bez troškova.</p>'}`
            : '<p class="rs-note">Čeka da Mihajlo rasporedi uplatu.</p>'
        }<div class="row2">${done && can() ? `<button type="button" class="pill" data-rs-re>Izmeni raspodelu</button>` : ""}<span class="sf-sp"></span><button type="button" class="pill solid" data-rs-x>Zatvori</button></div>`;
        f.scrollTop = top;
        if (key) {
          refocus(key);
          const i = document.activeElement;
          if (pos != null && i.dataset.pf === key)
            i.setSelectionRange(pos, pos);
        }
        return;
      }
      const st = draftOf(d),
        s = R.step,
        k = X.keyOf(d.date),
        pm = MONTHS[X.kM(k - 1) - 1].toLowerCase();
      const steps = `<ol class="rs-steps">${STEPS.map((t, i) => `<li class="${i === s ? "on" : i < s ? "ok" : ""}"><button type="button" data-step="${i}"${i > s ? " disabled" : ""}${i === s ? ' aria-current="step"' : ""}><i>${i < s ? I.check : i + 1}</i>${t}</button></li>`).join("")}</ol>`;
      let q;
      if (s === 0)
        q = `<div class="rs-meta"><label class="rs-cl"><span>Klijent</span><select name="client"><option value="">Izaberi klijenta</option>${X.extClients()
          .map(
            (c) =>
              `<option value="${esc(c.id)}"${c.id === st.clientId ? " selected" : ""}>${esc(c.name)}</option>`,
          )
          .join(
            "",
          )}</select></label><label class="rs-prev"><input type="checkbox" name="prev"${st.prev ? " checked" : ""}><span><b>Za prošli mesec</b><small>Vezuje se za ${pm}, a zarada ostaje u ovom mesecu</small></span></label></div>
          <label class="rs-q" for="rsExp">Koliko od ove uplate ide na troškove i na šta?</label>
          <textarea id="rsExp" name="exp" rows="3" data-first autocomplete="off" spellcheck="false" placeholder="24.744 porez&#10;6.000 računi">${esc(st.exp)}</textarea><div class="rs-live" data-live></div>`;
      else if (s === 1)
        q = `<label class="rs-q" for="rsNina">Koliko ide Nini?</label>
          <div class="rs-one" style="--m:${colOf("nina")}"><img src="${esc(IMG.nina)}" alt=""><input id="rsNina" name="nina" data-first inputmode="decimal" autocomplete="off" placeholder="0" value="${val(st.nina)}">${seg("nina", st.nina.mode)}</div><div class="rs-live" data-live></div>`;
      else
        q = `<div class="rs-q">${st.eq ? "Da li Luka, Filip i Mihajlo dele ostatak na jednake delove?" : "Koliko ide kome?"}</div>
          <div class="rs-trio${st.eq ? "" : " ed"}">${TRIO.map(
            (w, i) =>
              `<div class="rs-one" style="--m:${colOf(w)}"><img src="${esc(IMG[w])}" alt=""><b>${esc(userOf(w).name)}</b>${st.eq ? "" : `<input name="t${i}" aria-label="${esc(userOf(w).name)}"${i ? "" : " data-first"} inputmode="decimal" autocomplete="off" placeholder="0" value="${val(st.trio[i])}">${seg(i, st.trio[i].mode)}`}<span class="rs-am" data-am="${i}"></span></div>`,
          ).join("")}</div>
          <button type="button" class="pill rs-eq" data-eq>${st.eq ? I.pen + "Izmeni" : "Vrati na jednako"}</button>`;
      f.innerHTML = `${headHTML(d)}${steps}<div class="rs-body">${q}</div><div class="rs-sum" data-sum></div><p class="serr" data-err role="alert"></p>
        <div class="row2">${s ? '<button type="button" class="pill" data-back>Nazad</button>' : `<button type="button" class="pill" ${R.edit ? "data-re-x>Odustani" : "data-rs-x>Kasnije"}</button>`}<button type="submit" class="pill solid">${s === 2 ? "Završi evidenciju" : "Dalje"}</button></div>`;
      live();
    }
    /* brojke uživo, bez ponovnog crtanja polja */
    function live() {
      const d = cur(),
        st = draftOf(d),
        r = calc(d, st),
        el = R.el,
        s = R.step,
        L = $("[data-live]", el);
      if (s === 0)
        L.innerHTML = r.exps.length
          ? `<ul class="rs-ex">${r.exps.map((e) => `<li><span>${esc(e.note || "na šta?")}</span><b>${rsd(e.amount)} RSD</b></li>`).join("")}</ul>`
          : '<p class="rs-note">Ako nema troškova, ostavi prazno.</p>';
      if (s === 1)
        L.innerHTML = `<p class="rs-note">${st.nina.mode === "pct" ? `${st.nina.v == null ? "Procenat se računa" : `<b>${rsd(r.nina)} RSD</b>`} od ${rsd(Math.max(0, r.base))} RSD${r.E ? ", koliko ostaje posle troškova" : ""}` : r.base > 0 && st.nina.v != null ? `${X.nf2.format(Math.round((r.nina / r.base) * 1000) / 10)}% od ${rsd(r.base)} RSD` : "Fiksni iznos u dinarima"}</p>`;
      if (s === 2)
        el.querySelectorAll("[data-am]").forEach((x, i) => {
          const p = r.rest > 0 ? (r.trio[i] / r.rest) * 100 : 0,
            t = X.nf2.format(Math.round(p * 10) / 10) + "%";
          x.innerHTML = st.eq
            ? `<b>${rsd(r.trio[i])} RSD</b><small>33,3%</small>`
            : st.trio[i].mode === "pct"
              ? `<small>${rsd(r.trio[i])} RSD</small>`
              : `<small>${t}</small>`;
        });
      const tr = r.trio.reduce((a, b) => a + b, 0),
        full = s === 2,
        left = full ? r.diff : s === 1 ? r.rest : r.base,
        bad = left < 0 || (full && left !== 0);
      const cell = (t, v) => `<span><small>${t}</small><b>${rsd(v)}</b></span>`;
      const m = $("[data-sum]", el);
      m.className = "rs-sum" + (bad ? " bad" : full ? " ok" : "");
      m.innerHTML =
        cell("Troškovi", r.E) +
        (s ? cell("Nina", r.nina) : "") +
        (full ? cell("Ekipa", tr) : "") +
        `<span class="rs-left"><small>${full && !left ? "Zbir" : left < 0 ? "Previše" : full ? "Neraspoređeno" : "Ostaje"}</small><b>${full && !left ? I.check + rsd(r.sum) : rsd(Math.abs(left))}</b></span>`;
      $("[data-err]", el).textContent = "";
      return r;
    }
    function num(v) {
      const t = String(v).trim().replace(/%$/, "");
      if (!t) return null;
      return /^0+([.,]0+)?$/.test(t) ? 0 : parseAmount(t) || null;
    }
    function input(e) {
      const k = e.target.dataset.pf;
      if (k) {
        const o = k.includes(":") ? pfOf(k.slice(2)) : R.ed,
          x = k.includes(":") ? k[0] : k[1];
        if (!o) return;
        o[x] = e.target.value;
        /* nov iznos poništava potvrdu */
        if (x === "a" && o.sure) {
          o.sure = false;
          o.err = "";
          paint();
        }
        return;
      }
      const st = draftOf(cur()),
        n = e.target.name;
      if (n === "exp") st.exp = e.target.value;
      else if (n === "nina") st.nina.v = num(e.target.value);
      else if (/^t\d$/.test(n)) st.trio[+n[1]].v = num(e.target.value);
      else return;
      unsure(st);
      live();
    }
    /* izmena posle upozorenja traži novu potvrdu */
    function unsure(st) {
      if (!st.sure) return;
      st.sure = false;
      const b = $("[type=submit]", R.el);
      if (b && R.step === 2) b.textContent = "Završi evidenciju";
    }
    function change(e) {
      if (e.target.dataset.pf) return;
      const st = draftOf(cur());
      if (e.target.name === "client") st.clientId = e.target.value;
      if (e.target.name === "prev") st.prev = e.target.checked;
    }
    function click(e) {
      if (e.target.closest("[data-rs-x]")) return close();
      if (onClick(e)) return;
      const d = cur();
      const re = e.target.closest("[data-rs-re]");
      if (re) {
        /* do „Završi evidenciju“ se ništa ne upisuje: raspodela i isplate ostaju kakve jesu */
        drafts.delete(d.id);
        R.edit = true;
        R.ed = null;
        R.step = 0;
        paint();
        return focus();
      }
      if (e.target.closest("[data-re-x]")) {
        drafts.delete(d.id);
        R.edit = false;
        R.step = 0;
        return paint();
      }
      const go = e.target.closest("[data-pf-go]"),
        all = e.target.closest("[data-pf-all]"),
        pe = e.target.closest("[data-pe]"),
        pd = e.target.closest("[data-pe-del]");
      if (go) return pay(go.dataset.pfGo);
      if (all) {
        const w = all.dataset.pfAll,
          o = pfOf(w),
          p = partsOf(d).find((x) => x.w === w);
        o.a = X.nf2.format(p.left / 100);
        o.sure = false;
        o.err = "";
        return paint();
      }
      if (pe) {
        const x = docOf(pe.dataset.pe);
        if (!x) return;
        R.ed = {
          id: x.id,
          a: X.nf2.format(x.amount),
          d: x.date,
          n: x.note || "",
          err: "",
          sure: false,
        };
        paint();
        return refocus("ea");
      }
      if (pd) return delPay(pd.dataset.peDel);
      if (e.target.closest("[data-pe-ok]")) return savePay();
      if (e.target.closest("[data-pe-x]")) {
        R.ed = null;
        return paint();
      }
      if (d.split.status === "done" && !R.edit) return;
      const b = e.target.closest("[data-back]"),
        sp = e.target.closest("[data-step]");
      if (b || sp) {
        R.step = b ? R.step - 1 : +sp.dataset.step;
        paint();
        return focus();
      }
      const st = draftOf(d);
      if (e.target.closest("[data-eq]")) {
        st.eq = !st.eq;
        if (!st.eq) {
          const r = calc(d, { ...st, eq: true });
          st.trio = r.trio.map((v) => ({ mode: "rsd", v: v / 100 }));
        }
        paint();
        return focus();
      }
      const m = e.target.closest("[data-mode]");
      if (m) {
        /* promena jedinice čuva vrednost: iznos ↔ procenat */
        const nina = m.dataset.for === "nina",
          p = nina ? st.nina : st.trio[+m.dataset.for],
          r = calc(d, st),
          base = nina ? r.base : r.rest;
        if (p.mode === m.dataset.mode) return;
        if (p.v != null && base > 0)
          p.v =
            m.dataset.mode === "pct"
              ? Math.round(((p.v * 100) / base) * 10000) / 100
              : pct(base, p.v) / 100;
        p.mode = m.dataset.mode;
        paint();
        const i = $(`[name="${nina ? "nina" : "t" + m.dataset.for}"]`, R.el);
        if (i && fine) i.focus();
      }
    }
    async function next() {
      const d = cur();
      if (!R || R.busy || !can() || !d) return;
      if (d.split.status === "done" && !R.edit) return;
      const st = draftOf(d),
        r = calc(d, st),
        p =
          problem(st, r, R.step) ||
          (!st.clientId && [0, "Izaberi klijenta čija je ovo uplata."]);
      if (p) {
        if (p[0] !== R.step) {
          R.step = p[0];
          paint();
        }
        $("[data-err]", R.el).textContent = p[1];
        shake(R.el.firstChild);
        return;
      }
      if (R.step < 2) {
        R.step++;
        paint();
        return focus();
      }
      const btn = $("[type=submit]", R.el),
        run = R;
      /* manje od već isplaćenog: upozori, pa pusti tek na drugi klik */
      const given = { nina: r.nina };
      TRIO.forEach((w, i) => (given[w] = r.trio[i]));
      const less = partsOf(d).filter((x) => x.paid > given[x.w]);
      if (less.length && !st.sure) {
        st.sure = true;
        btn.textContent = "Ipak završi";
        $("[data-err]", R.el).textContent =
          less
            .map(
              (x) =>
                `${userOf(x.w).name} ima već isplaćeno ${rsd(x.paid)} RSD, a nov iznos je ${rsd(given[x.w])} RSD.`,
            )
            .join(" ") + " Isplate ostaju upisane. Potvrdi ako je tako.";
        shake(R.el.firstChild);
        return;
      }
      run.busy = btn.disabled = true;
      try {
        await complete(d, st, r);
        drafts.delete(d.id);
        run.busy = run.edit = false;
        if (R === run) paint();
        X.render();
        toast("Uplata je raspoređena");
      } catch (x) {
        run.busy = btn.disabled = false;
        const er = $("[data-err]", run.el);
        if (er) er.textContent = errMsg(x);
      }
    }
    return {
      can,
      open,
      close,
      paid,
      linked,
      unpaid,
      whyNotUnpaid,
      panelHTML,
      onClick,
      sync: () => sync(),
      /* finance.js: isplata iz raspodele se menja i tamo; upozorenje kad pređe preostalo */
      over(id, w, amount, cur) {
        const p = docOf(id),
          d = p && docOf(p.splitId);
        if (!d) return "";
        const rest = paysOf(d.id, w).filter((x) => x.id !== id),
          st = state((d.split || {})[w], [...rest, { amount, cur }], RATE);
        return st.left < 0
          ? `${userOf(w).name} ima ${rsd(-st.left)} RSD više od dodeljenog. Sačuvaj još jednom ako je tako.`
          : "";
      },
    };
  };
})();
