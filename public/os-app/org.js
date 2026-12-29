/* Skeylo OS · Daily i Weekly Organisation (ekran #org, Filipov raspored).

   Kolekcija orgTasks u os.docs, jedan dokument = jedan task:
     { owner, privateTo (= owner), scope: "day" | "week", date: "YYYY-MM-DD" (dan, ili ponedeljak
       nedelje za "week"), title, note, status: "open" | "done" | "missed", order, doneAt,
       missedAt, movedFrom, carriedTo, goalId, createdAt, updatedAt }
   goalId: dnevni task napravljen iz cilja nedelje ("Dodeli danu"); kad su svi dani tog cilja
   urađeni, i cilj postaje urađen.
   Nedelje i dani ne postoje kao zapisi: prikaz uvek crta 7 dana izabrane nedelje.
   Vidi ih samo vlasnik (docs_read + os.org_guard, docs/organisation/organisation.sql).
   Uključuje se po osobi: calCfg/{slug}.features.organisation = true.

   Rute: #daily, #weekly, sa ~w=YYYY-MM-DD|next (nedelja) i ~d=YYYY-MM-DD (dan u fokusu).
   /os/daily i /os/weekly (next.config) vode ovde; ?w= i ?d= app.js prebaci u hash.
   app.js zove window.SKOrg(most) i dobija { enabled, route, refresh, dash }. */
window.SKOrg = function (X) {
  "use strict";
  const { S, api, esc, toast, errMsg, nav } = X;
  const $ = (s, r) => (r || document).querySelector(s);
  const me = () => X.me();
  const COL = "orgTasks";
  const TZ = "Europe/Belgrade";
  const DAYS = [
    "Ponedeljak",
    "Utorak",
    "Sreda",
    "Četvrtak",
    "Petak",
    "Subota",
    "Nedelja",
  ];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = () => matchMedia("(pointer: coarse)").matches;

  const SVG = (p, w = 2.2) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const IC = {
    back: SVG('<path d="M19 12H5M11 18l-6-6 6-6"/>'),
    l: SVG('<path d="m15 18-6-6 6-6"/>', 2.4),
    r: SVG('<path d="m9 18 6-6-6-6"/>', 2.4),
    ck: SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 3),
    x: SVG('<path d="M7 7l10 10M17 7 7 17"/>', 2.6),
    more: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>',
    plus: SVG('<path d="M12 5v14M5 12h14"/>', 2.4),
    daily: SVG(
      '<path d="M3 5h2M3 12h2M3 19h2M9 5h12M9 12h12M9 19h12"/><path d="m2.5 5 .9.9L5.5 3.8" stroke-width="1.6"/>',
    ),
    weekly: SVG(
      '<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M7.5 13.5h.01M12 13.5h.01M16.5 13.5h.01M7.5 17h.01M12 17h.01"/>',
    ),
    move: SVG('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    up: SVG('<path d="m6 15 6-6 6 6"/>', 2.4),
    down: SVG('<path d="m6 9 6 6 6-6"/>', 2.4),
    edit: SVG('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>'),
    note: SVG('<path d="M4 5h16v11H8l-4 4z"/>'),
    trash: SVG('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>'),
    cal: SVG(
      '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8.5 3v4M15.5 3v4"/>',
    ),
    goal: SVG(
      '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/>',
      2,
    ),
    carry: SVG(
      '<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18 3v4h-4M6 21v-4h4"/>',
    ),
  };

  /* ---------------- datumi (Europe/Belgrade, nedelja od ponedeljka) ---------------- */
  const fYMD = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const fHour = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    hour: "2-digit",
    hourCycle: "h23",
  });
  const today = () => fYMD.format(new Date());
  const hourNow = () => +fHour.format(new Date());
  const isYMD = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const toD = (s) => {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  };
  const ymd = (D) => D.toISOString().slice(0, 10);
  const addDays = (s, n) => {
    const D = toD(s);
    D.setUTCDate(D.getUTCDate() + n);
    return ymd(D);
  };
  const dow = (s) => (toD(s).getUTCDay() + 6) % 7; // 0 = ponedeljak
  const monday = (s) => addDays(s, -dow(s));
  const p2 = (n) => String(n).padStart(2, "0");
  const dm = (s) => `${p2(+s.slice(8, 10))}.${p2(+s.slice(5, 7))}`;
  const weekLabel = (mon) => `${dm(mon)} - ${dm(addDays(mon, 6))}`;
  const dayTitle = (s) => `${DAYS[dow(s)]} (${+s.slice(8, 10)}.)`;
  const days7 = (mon) => [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(mon, i));
  /* nedelja o kojoj se radi: nedeljom od 17h sledeća, inače tekuća */
  const planWeek = () => {
    const t = today(),
      m = monday(t);
    return dow(t) === 6 && hourNow() >= 17 ? addDays(m, 7) : m;
  };

  /* ---------------- podaci ---------------- */
  const enabled = () => {
    const u = me();
    if (!u) return false;
    const c = (S.calCfg || []).find((d) => d.id === u.id);
    return !!(c && c.features && c.features.organisation);
  };
  /* da li su podešavanja stigla (da se ne vrati na dashboard pre vremena) */
  const known = () =>
    S.mode === "local" || !!(S.got && S.got.calCfg && S.got.orgTasks);
  const mine = () => {
    const u = me();
    return (S.orgTasks || []).filter((t) => u && t.owner === u.id);
  };
  const byOrder = (a, b) =>
    (a.order || 0) - (b.order || 0) || (a.createdAt || 0) - (b.createdAt || 0);
  const listOf = (scope, date) =>
    mine()
      .filter((t) => t.scope === scope && t.date === date)
      .sort(byOrder);
  const taskOf = (id) => mine().find((t) => t.id === id) || null;
  /* dnevni taskovi napravljeni iz cilja nedelje */
  const dayLinks = (g) =>
    mine()
      .filter((t) => t.scope === "day" && t.goalId === g.id)
      .sort((a, b) => a.date.localeCompare(b.date));
  const keyOf = (scope, date) => scope + ":" + date;
  const parseKey = (k) => {
    const i = k.indexOf(":");
    return { scope: k.slice(0, i), date: k.slice(i + 1) };
  };
  const sc = (list) => {
    const s = { done: 0, missed: 0, open: 0, total: list.length };
    for (const t of list) s[t.status in s ? t.status : "open"]++;
    return s;
  };
  /* budući dan još nema ocenu: siv dok ne dođe */
  const tone = (s, date) =>
    !s.total || (date && date > today())
      ? "n"
      : s.done / s.total >= 0.8
        ? "g"
        : s.done / s.total >= 0.5
          ? "o"
          : "r";
  const pct = (s) => (s.total ? Math.round((s.done / s.total) * 100) : null);
  const weekDayTasks = (mon) =>
    mine().filter(
      (t) => t.scope === "day" && t.date >= mon && t.date <= addDays(mon, 6),
    );
  /* zatvoren dan: imao je bar jedan task i nijedan nije ostao otvoren */
  const closed = (date) => {
    const l = listOf("day", date);
    return l.length > 0 && l.every((t) => t.status !== "open");
  };
  function streak() {
    let n = 0,
      d = today();
    if (closed(d)) n++;
    d = addDays(d, -1);
    for (let g = 0; g < 2000 && closed(d); g++) {
      n++;
      d = addDays(d, -1);
    }
    return n;
  }

  /* ---------------- upis ---------------- */
  const stamp = () => ({ updatedAt: Date.now() });
  const endOrder = (scope, date) => {
    const l = listOf(scope, date);
    return l.length ? (l[l.length - 1].order || 0) + 1000 : 1000;
  };
  async function addTask(scope, date, title, extra) {
    const u = me();
    title = String(title || "").trim();
    if (!u || !title) return null;
    try {
      return await api.add(COL, {
        owner: u.id,
        privateTo: u.id,
        scope,
        date,
        title,
        note: "",
        status: "open",
        order: endOrder(scope, date),
        doneAt: null,
        missedAt: null,
        movedFrom: null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        ...(extra || {}),
      });
    } catch (e) {
      toast(errMsg(e));
      return null;
    }
  }
  async function patch(t, p) {
    try {
      await api.upd(COL, t.id, { ...p, ...stamp() });
    } catch (e) {
      toast(errMsg(e));
    }
    paint();
  }
  const statusPatch = (s) => ({
    status: s,
    doneAt: s === "done" ? Date.now() : null,
    missedAt: s === "missed" ? Date.now() : null,
  });
  function tapCheck(t) {
    const to = t.status === "done" ? "open" : "done";
    patch(t, statusPatch(to));
    /* poslednji urađen dan cilja zatvara i cilj */
    const g = to === "done" && t.goalId ? taskOf(t.goalId) : null;
    if (
      g &&
      g.status === "open" &&
      dayLinks(g).every((x) => x.id === t.id || x.status === "done")
    )
      patch(g, statusPatch("done"));
  }
  /* cilj nedelje → task za izabrani dan (ili ga skloni sa tog dana, ako je već tamo) */
  async function assignDay(g, d) {
    const have = dayLinks(g).filter((x) => x.date === d);
    if (have.length) {
      for (const x of have) await delTask(x);
      return;
    }
    const id = await addTask("day", d, g.title, { goalId: g.id });
    paint();
    if (id)
      toast(
        `Dodato: ${dayTitle(d)}`,
        () => api.del(COL, id).then(paint, (e) => toast(errMsg(e))),
        "Vrati",
      );
  }
  function tapMiss(t) {
    if (t.status === "done") return;
    patch(t, statusPatch(t.status === "missed" ? "open" : "missed"));
  }
  /* prebacivanje: novi datum, moved_from = stari, status ponovo otvoren */
  function moveTo(t, date, silent) {
    if (!isYMD(date) || date === t.date) return;
    patch(t, {
      date,
      movedFrom: t.date,
      order: endOrder(t.scope, date),
      ...statusPatch("open"),
    });
    if (!silent)
      toast(
        t.scope === "week"
          ? `Prebačeno u nedelju ${weekLabel(date)}`
          : `Prebačeno: ${dayTitle(date)}`,
        () =>
          patch(t, {
            date: t.date,
            movedFrom: t.movedFrom || null,
            order: t.order,
            status: t.status,
            doneAt: t.doneAt || null,
            missedAt: t.missedAt || null,
          }),
        "Vrati",
      );
  }
  async function delTask(t) {
    const { id, ...data } = t;
    try {
      await api.del(COL, id);
    } catch (e) {
      toast(errMsg(e));
      return;
    }
    paint();
    toast(
      `Obrisano: ${t.title}`,
      () => api.set(COL, id, data).then(paint, (e) => toast(errMsg(e))),
      "Vrati",
    );
  }
  async function reorder(t, dir) {
    const l = listOf(t.scope, t.date),
      i = l.findIndex((x) => x.id === t.id),
      j = i + dir;
    if (i < 0 || j < 0 || j >= l.length) return;
    const o = l[j];
    await Promise.all([
      api.upd(COL, t.id, { order: o.order || 0, ...stamp() }),
      api.upd(COL, o.id, { order: t.order || 0, ...stamp() }),
    ]).catch((e) => toast(errMsg(e)));
    paint();
  }
  /* prenos nezavršenih: kopija kao otvoren task, original pamti carriedTo */
  async function carry(list, scope, date) {
    let n = 0;
    for (const t of list) {
      const id = await addTask(scope, date, t.title, {
        movedFrom: t.date,
        note: t.note || "",
      });
      if (id) {
        n++;
        api.upd(COL, t.id, { carriedTo: date, ...stamp() }).catch(() => {});
      }
    }
    paint();
    if (n) toast(n === 1 ? "Prenet 1 task" : `Preneto taskova: ${n}`);
  }

  /* ---------------- stanje prikaza ---------------- */
  let V = { mode: "daily", mon: monday(today()), focus: null };
  let built = ""; // ključ nacrtanog kostura (mod + nedelja)
  let scrollTo = null; // dan na koji se skroluje posle crtanja
  let editing = null; // {id, el, old}
  let menu = null;
  let waiting = false; // ruta čeka calCfg/orgTasks

  function parseHash(h) {
    const [mode, ...rest] = h.split("~");
    const o = {};
    for (const p of rest) {
      const i = p.indexOf("=");
      if (i > 0) o[p.slice(0, i)] = p.slice(i + 1);
    }
    let w = o.w === "next" ? addDays(monday(today()), 7) : o.w;
    const d = isYMD(o.d) ? o.d : null;
    if (!isYMD(w)) w = d || today();
    return { mode, mon: monday(w), focus: d };
  }
  const hashOf = (mode, mon, d) => {
    const cur = monday(today());
    return (
      mode +
      (mon !== cur ? "~w=" + mon : "") +
      (d && mode === "daily" ? "~d=" + d : "")
    );
  };

  /* ---------------- crtanje ---------------- */
  const root = () => $("#ogBody");
  const DS = (d) => DAYS[dow(d)].slice(0, 3);
  function rowHTML(t, prev) {
    const st = t.status === "done" || t.status === "missed" ? t.status : "open";
    const wk = t.scope === "week" && !prev;
    const links = wk ? dayLinks(t) : [];
    const chips = links.length
      ? `<span class="og-days2">${links.map((x) => `<span class="og-dc${x.status === "done" ? " done" : x.status === "missed" ? " missed" : ""}">${esc(DS(x.date))}</span>`).join("")}</span>`
      : "";
    const fromGoal =
      t.scope === "day" && t.goalId
        ? `<span class="og-mv" title="Iz ciljeva nedelje">${IC.goal}</span>`
        : "";
    return `<li class="og-row is-${st}${wk ? " og-wrow" : ""}" data-id="${esc(t.id)}">
      <button type="button" class="og-ck" data-og="ck" aria-label="${st === "done" ? "Vrati u otvoreno" : "Urađeno"}" aria-pressed="${st === "done"}">${IC.ck}</button>
      <div class="og-tt"><span class="og-t" data-og="edit">${esc(t.title)}</span>${t.note ? ` <span class="og-note">(${esc(t.note)})</span>` : ""}${t.movedFrom ? `<span class="og-mv" title="Prebačeno sa ${esc(dm(t.movedFrom))}">${IC.carry}</span>` : ""}${fromGoal}${chips}</div>
      ${wk ? `<button type="button" class="og-as${links.length ? " on" : ""}" data-og="assign" aria-label="Dodeli danu" title="Dodeli danu">${IC.cal}</button>` : ""}
      ${
        wk
          ? `<button type="button" class="og-x og-del" data-og="del" aria-label="Obriši" title="Obriši">${IC.x}</button>`
          : `${st === "done" ? '<span class="og-xs" aria-hidden="true"></span>' : `<button type="button" class="og-x" data-og="x" aria-label="${st === "missed" ? "Vrati u otvoreno" : "Propušteno"}" aria-pressed="${st === "missed"}">${IC.x}</button>`}
      <button type="button" class="og-more" data-og="more" aria-label="Opcije">${IC.more}</button>`
      }
    </li>`;
  }
  const listHTML = (key) => {
    const { scope, date } = parseKey(key);
    return listOf(scope, date)
      .map((t) => rowHTML(t))
      .join("");
  };
  const addHTML = (key) =>
    `<label class="og-add">${IC.plus}<input type="text" data-add="${esc(key)}" placeholder="Dodaj task" enterkeyhint="enter" autocomplete="off" maxlength="300"></label>`;
  const pill = (s, date) =>
    s.total
      ? `<span class="og-pill t-${tone(s, date)}">${s.done}/${s.total}</span>`
      : "";

  function navHTML(label, todayLbl, isCur) {
    return `<div class="og-nav" role="group" aria-label="Nedelja">
      <button type="button" class="og-nb" data-og="prev" aria-label="Prethodna nedelja">${IC.l}</button>
      <span class="og-wk">${esc(label)}</span>
      <button type="button" class="og-nb" data-og="next" aria-label="Sledeća nedelja">${IC.r}</button>
      <button type="button" class="og-today${isCur ? " on" : ""}" data-og="today">${todayLbl}</button>
    </div>`;
  }

  let builtMode = "";
  function skeleton() {
    const el = root();
    if (!el) return;
    const t = today(),
      cur = monday(t);
    const isCur = V.mon === cur;
    if (builtMode !== V.mode || !$("#ogMain")) {
      const w = V.mode === "daily" ? "Daily" : "Weekly";
      el.innerHTML = `<div class="phead og-head">
        <h1><span class="w"><span>${w}</span></span> <span class="w"><span class="grad" style="animation-delay:.08s">Organisation</span></span></h1>
        <div class="og-navs" id="ogNav"></div>
      </div>
      <div class="og-line" id="ogLine"></div>
      <div id="ogMain"></div>`;
      builtMode = V.mode;
    }
    $("#ogNav").innerHTML = navHTML(
      weekLabel(V.mon),
      V.mode === "daily" ? "Danas" : "Ova nedelja",
      isCur,
    );
    const line = $("#ogLine");
    line.dataset.h = "";
    const main = $("#ogMain");
    main.classList.remove("og-in");
    void main.offsetWidth;
    if (!reduce) main.classList.add("og-in");
    if (V.mode === "daily") {
      const prev = addDays(V.mon, -7);
      const carryList = weekDayTasks(prev).filter(
        (x) => x.status !== "done" && !x.carriedTo,
      );
      main.innerHTML = `${V.mon >= cur && !weekDayTasks(V.mon).length && carryList.length ? `<button type="button" class="og-carry" data-og="carryweek">${IC.carry}<span>Prenesi nezavršene iz prošle nedelje</span><b>${carryList.length}</b></button>` : ""}
      <div class="og-days">${days7(V.mon)
        .map((d) => {
          const key = keyOf("day", d);
          return `<section class="og-day${d === t ? " is-today" : d < t ? " is-past" : ""}" data-day="${d}" id="ogd-${d}">
          <header class="og-dh"><h2>${esc(dayTitle(d))}</h2>${d === t ? '<span class="og-tag">Danas</span>' : ""}<span class="og-dp" data-pill="${esc(key)}"></span><button type="button" class="og-more og-dmore" data-og="daymore" data-key="${esc(key)}" aria-label="Opcije dana">${IC.more}</button></header>
          <ul class="og-list" data-list="${esc(key)}"></ul>
          ${addHTML(key)}
        </section>`;
        })
        .join("")}</div>`;
    } else {
      const key = keyOf("week", V.mon);
      const pkey = keyOf("week", addDays(V.mon, -7));
      main.innerHTML = `<section class="og-day og-week${isCur ? " is-today" : ""}">
        <header class="og-dh"><h2>Ciljevi nedelje</h2><span class="og-dp" data-pill="${esc(key)}"></span></header>
        <ul class="og-list" data-list="${esc(key)}"></ul>
        ${addHTML(key)}
      </section>
      <details class="og-prev" id="ogPrev">
        <summary><span>Prošla nedelja</span><span class="og-wk2">${esc(weekLabel(addDays(V.mon, -7)))}</span><span class="og-dp" data-pill="${esc(pkey)}"></span>${IC.down}</summary>
        <ul class="og-list og-plist" data-list="${esc(pkey)}" data-prev="1"></ul>
      </details>`;
    }
    built = V.mode + V.mon;
  }

  function lineHTML() {
    const t = today();
    if (V.mode === "daily") {
      const s = sc(weekDayTasks(V.mon)),
        n = streak();
      const sq = days7(V.mon)
        .map((d) => {
          const ds = sc(listOf("day", d));
          return `<button type="button" class="og-sq t-${tone(ds, d)}${d === t ? " is-today" : ""}" data-og="jump" data-d="${d}" aria-label="${esc(dayTitle(d))}${ds.total ? `: ${ds.done}/${ds.total}` : ""}"><i>${DAYS[dow(d)].slice(0, 1)}</i></button>`;
        })
        .join("");
      return `<span class="og-sum">${s.total ? `Urađeno <b>${s.done}/${s.total}</b> · <span class="og-m">✕ ${s.missed}</span> · otvoreno ${s.open}` : "Nema taskova"}</span><span class="og-sqs">${sq}</span>${n ? `<span class="og-streak" title="Zatvoreni dani zaredom">🔥 ${n}</span>` : ""}`;
    }
    const s = sc(listOf("week", V.mon));
    const last4 = [3, 2, 1, 0]
      .map((k) => pct(sc(weekDayTasks(addDays(V.mon, -7 * k)))))
      .map((p) => (p == null ? "–" : p + "%"));
    return `<span class="og-sum">${s.total ? `Ciljevi <b>${s.done}/${s.total}</b>` : "Nema ciljeva"}</span><span class="og-l4">Poslednje 4 nedelje: ${last4.join(" · ")}</span>`;
  }

  function paintList(ul) {
    const key = ul.dataset.list;
    let html = listHTML(key);
    if (ul.dataset.prev) {
      /* prošla nedelja: otvoreni i propušteni mogu u ovu nedelju */
      const { scope, date } = parseKey(key);
      html = listOf(scope, date)
        .map((t) =>
          rowHTML(t, true).replace(
            "</li>",
            t.status !== "done" && !t.carriedTo
              ? `<button type="button" class="og-cw" data-og="carryone">${IC.carry}<span>Prenesi u ovu nedelju</span></button></li>`
              : "</li>",
          ),
        )
        .join("");
    }
    if (ul.dataset.h === html) return;
    /* red koji se upravo menja (naslov) ostaje dok traje izmena */
    if (editing && ul.contains(editing.el)) {
      ul.dataset.pend = "1";
      return;
    }
    ul.dataset.h = html;
    ul.innerHTML = html;
    delete ul.dataset.pend;
  }

  function paint() {
    const el = root();
    if (!el || $("#org").hidden || !known()) return;
    if (!enabled()) return;
    if (built !== V.mode + V.mon || !$("#ogMain")) skeleton();
    el.querySelectorAll("[data-list]").forEach(paintList);
    el.querySelectorAll("[data-pill]").forEach((p) => {
      const { scope, date } = parseKey(p.dataset.pill);
      const h = pill(sc(listOf(scope, date)), scope === "day" ? date : null);
      if (p.innerHTML !== h) p.innerHTML = h;
    });
    const line = $("#ogLine");
    if (line) {
      const h = lineHTML();
      if (line.dataset.h !== h) {
        line.dataset.h = h;
        line.innerHTML = h;
      }
    }
    if (V.mode === "weekly") {
      const pr = $("#ogPrev");
      if (pr) pr.hidden = !listOf("week", addDays(V.mon, -7)).length;
    }
    if (scrollTo) {
      const d = scrollTo;
      scrollTo = null;
      const s = $("#ogd-" + d);
      if (s)
        requestAnimationFrame(() => {
          const y = s.getBoundingClientRect().top + scrollY - 84;
          window.scrollTo({ top: Math.max(0, y), behavior: "auto" });
        });
    }
  }

  /* ---------------- ruta ---------------- */
  function route(h) {
    const el = root();
    if (!known()) {
      if (el && !waiting) el.innerHTML = '<div class="state">Učitavam…</div>';
      built = "";
      builtMode = "";
      waiting = true;
      return "wait";
    }
    waiting = false;
    if (!enabled()) return "off";
    const p = parseHash(h);
    const again = built === p.mode + p.mon;
    V = p;
    if (!again) built = "";
    if (p.mode === "daily") {
      const t = today();
      scrollTo =
        p.focus && p.focus >= p.mon && p.focus <= addDays(p.mon, 6)
          ? p.focus
          : !again && t >= p.mon && t <= addDays(p.mon, 6)
            ? t
            : null;
    }
    paint();
    if (!again && !p.focus && p.mode === "daily" && !scrollTo)
      window.scrollTo(0, 0);
    return "ok";
  }

  /* ---------------- uvoz starih stranica (jednom, pri prvom otvaranju) ----------------
     "Daily Organisation" → podstrane "14.12. - 20.12.": dan iz imena dana u naslovu sekcije
     ("# Ponedeljak (14.)"), nedelja iz naslova strane. "Weekly Organisation" → "# November Week 3"
     = treći ponedeljak meseca. "- [x]" done; "- [ ] ~~…~~" ili <span data-c="pink"> missed (zagrada
     na kraju koja nije vreme ide u razlog); "- [ ]" open. Stranice ostaju kao arhiva; na vrh
     "Organisation Dashboard" ide jedan red. Gotovo: calCfg/{slug}.orgImported. Id-jevi su stalni
     (imp…), pa ponovljen uvoz samo prepiše iste zapise. */
  const MON_EN =
    "january february march april may june july august september october november december".split(
      " ",
    );
  const MON_SR =
    "januar februar mart april maj jun jul avgust septembar oktobar novembar decembar".split(
      " ",
    );
  const fold = (s) =>
    String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "dj");
  const DAY_F = DAYS.map(fold);
  const isTime = (s) => /\d{1,2}([:.]\d{2}|\s*h\b)/i.test(s);
  const pageWeek = (title, firstDay) => {
    const m = /(\d{1,2})\.(\d{1,2})/.exec(title || "");
    if (!m) return null;
    const t = today(),
      y0 = +t.slice(0, 4);
    const at = (d, mo) => {
      let y = y0;
      if (mo < 1) ((mo = 12), y--);
      if (mo > 12) ((mo = 1), y++);
      let s = `${y}-${p2(mo)}-${p2(d)}`;
      if (s > addDays(t, 180)) s = `${y - 1}-${p2(mo)}-${p2(d)}`;
      return isYMD(s) && ymd(toD(s)) === s ? s : null;
    };
    let d = at(+m[1], +m[2]);
    /* naslov ume da bude pogrešan ("30.10 - 06.11" za 30.11): prvi dan strane mora da bude dan iz
       prve sekcije, inače mesec pre ili posle */
    if (firstDay != null && d && dow(d) !== firstDay)
      d =
        [at(+m[1], +m[2] + 1), at(+m[1], +m[2] - 1)].find(
          (x) => x && dow(x) === firstDay,
        ) || d;
    return d ? monday(d) : null;
  };
  function parseLines(md) {
    const out = [];
    for (const raw of md.split("\n")) {
      const m = /^\s*[-*]\s*\[( |x|X)\]\s*(.*)$/.exec(raw);
      if (!m) continue;
      let s = m[2];
      const pink = /<span[^>]*data-c="pink"[^>]*>/.test(s);
      s = s.replace(/<\/?span[^>]*>/g, "");
      const strike = /~~[\s\S]+~~/.test(s);
      s = s.replace(/~~/g, "").replace(/\s+/g, " ").trim();
      if (!s) continue;
      let status = m[1] !== " " ? "done" : pink || strike ? "missed" : "open";
      let note = "";
      if (status === "missed") {
        const r = /\s*\(([^()]+)\)\s*$/.exec(s);
        if (r && !isTime(r[1])) {
          note = r[1].trim();
          s = s.slice(0, r.index).trim();
        }
      }
      out.push({ title: s, status, note });
    }
    return out;
  }
  function sections(md) {
    const out = [];
    let cur = null;
    for (const line of String(md || "").split("\n")) {
      const h = /^#{1,3}\s+(.+?)\s*$/.exec(line);
      if (h) {
        cur = { head: h[1], body: [] };
        out.push(cur);
      } else if (cur) cur.body.push(line);
    }
    return out.map((x) => ({
      head: x.head,
      items: parseLines(x.body.join("\n")),
    }));
  }
  function importPlan(notes, slug) {
    const mine = notes.filter((n) => !n.privateTo || n.privateTo === slug);
    const byTitle = (t) => mine.find((n) => fold(n.title).trim() === t);
    const daily = byTitle("daily organisation"),
      weekly = byTitle("weekly organisation"),
      dashP = byTitle("organisation dashboard");
    const tasks = [];
    const noon = (d) => Date.parse(d + "T12:00:00+01:00");
    const push = (scope, date, items, from) =>
      items.forEach((it, i) =>
        tasks.push({
          id: `imp${date.replace(/-/g, "")}${scope[0]}${p2(i + 1)}`,
          data: {
            owner: slug,
            privateTo: slug,
            scope,
            date,
            title: it.title,
            note: it.note,
            status: it.status,
            order: (i + 1) * 1000,
            doneAt: it.status === "done" ? noon(date) : null,
            missedAt: it.status === "missed" ? noon(date) : null,
            movedFrom: null,
            importedFrom: from,
            createdAt: noon(date),
            updatedAt: Date.now(),
          },
        }),
      );
    if (daily)
      for (const pg of mine.filter((n) => n.parentId === daily.id)) {
        const secs = sections(pg.md).map((s) => ({
          ...s,
          d: DAY_F.indexOf(fold(s.head).split(/[\s(]/)[0]),
        }));
        const first = secs.find((s) => s.d >= 0);
        const mon = pageWeek(pg.title, first ? first.d : null);
        if (!mon) continue;
        for (const s of secs)
          if (s.d >= 0 && s.items.length)
            push("day", addDays(mon, s.d), s.items, pg.id);
      }
    if (weekly)
      for (const s of sections(weekly.md)) {
        const m = /^(\S+)\s+(?:week|nedelja)\s*(\d)/i.exec(fold(s.head));
        if (!m || !s.items.length) continue;
        let mo = MON_EN.indexOf(m[1]);
        if (mo < 0) mo = MON_SR.indexOf(m[1]);
        if (mo < 0) continue;
        const t = today();
        let y = +t.slice(0, 4);
        if (`${y}-${p2(mo + 1)}-01` > addDays(t, 180)) y--;
        const first = `${y}-${p2(mo + 1)}-01`;
        const m1 = addDays(first, (7 - dow(first)) % 7);
        push("week", addDays(m1, 7 * (+m[2] - 1)), s.items, weekly.id);
      }
    return { tasks, dashP };
  }
  const ARCH =
    "Raspored je sada u [/os/daily](#daily) i [/os/weekly](#weekly). Ove stranice su arhiva.";
  let importing = false;
  async function autoImport() {
    const u = me();
    if (importing || !u || !S.ready || !known() || !enabled()) return;
    const cfg = (S.calCfg || []).find((d) => d.id === u.id) || {};
    if (cfg.orgImported) return;
    importing = true;
    try {
      const { tasks, dashP } = importPlan(S.notes || [], u.id);
      const have = new Set(mine().map((t) => t.id));
      for (const t of tasks)
        if (!have.has(t.id)) await api.set(COL, t.id, t.data);
      if (dashP && !String(dashP.md || "").includes("/os/daily"))
        await api.upd("notes", dashP.id, {
          md: ARCH + "\n\n" + String(dashP.md || ""),
          updatedAt: Date.now(),
        });
      await api.upd("calCfg", u.id, { orgImported: Date.now() });
      paint();
      dash();
    } catch (e) {
      toast(errMsg(e));
    } finally {
      importing = false;
    }
  }

  /* ---------------- dashboard: dva dugmeta i podsetnik ---------------- */
  const fDM = new Intl.DateTimeFormat("sr-Latn", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  /* ISO broj nedelje za ponedeljak (četvrtak te nedelje određuje godinu) */
  const isoWeek = (mon) => {
    const th = toD(addDays(mon, 3)),
      y0 = Date.UTC(th.getUTCFullYear(), 0, 1);
    return 1 + Math.floor((th - y0) / 864e5 / 7);
  };
  /* prsten napretka oko ikonice (p od 0 do 1) */
  const RC = 2 * Math.PI * 27;
  const ring = (p, icon) =>
    `<span class="og-ring"><svg viewBox="0 0 64 64" aria-hidden="true"><circle class="og-rt" cx="32" cy="32" r="27"/><circle class="og-rv" cx="32" cy="32" r="27" style="stroke-dashoffset:${(RC * (1 - Math.min(1, Math.max(0, p)))).toFixed(2)}px"/></svg><span class="og-bi">${icon}</span></span>`;
  /* svetlo prati pokazivač po kartici */
  document.addEventListener("pointermove", (e) => {
    const b =
      e.pointerType === "mouse" &&
      e.target.closest &&
      e.target.closest(".og-btn");
    if (!b) return;
    const r = b.getBoundingClientRect();
    b.style.setProperty("--mx", ((e.clientX - r.left) / r.width) * 100 + "%");
    b.style.setProperty("--my", ((e.clientY - r.top) / r.height) * 100 + "%");
  });
  const BN_KEY = "skeylo-os-orgbn";
  function dash() {
    const box = $("#ogDash");
    if (!box) return;
    if (!known() || !enabled()) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    const t = today(),
      ds = sc(listOf("day", t)),
      pw = planWeek(),
      noGoals = !listOf("week", pw).length;
    /* podsetnik: nedeljom od 17h (sledeća) i ponedeljkom (tekuća), kad nedelja nema ništa */
    const sun = dow(t) === 6 && hourNow() >= 17,
      mon = dow(t) === 0,
      wk = sun ? addDays(monday(t), 7) : monday(t),
      empty = !listOf("week", wk).length && !weekDayTasks(wk).length;
    let hide = "";
    try {
      hide = localStorage.getItem(BN_KEY) || "";
    } catch (e) {}
    const banner =
      (sun || mon) && empty && hide !== t
        ? `<div class="og-bn"><a href="#${sun ? "weekly~w=" + wk : "weekly"}" class="og-bnl">${IC.weekly}<span>Napravi raspored za ${sun ? "sledeću" : "ovu"} nedelju</span>${IC.move}</a><button type="button" class="og-bnx" data-ogbn aria-label="Skloni za danas">${IC.x}</button></div>`
        : "";
    const n = streak();
    /* Daily: prsten dana, datum, niz, pregled zadataka (otvoreni pa završeni), procenat */
    const dl = listOf("day", t),
      dp = ds.total ? ds.done / ds.total : 0,
      rank = (x) => (x.status === "open" ? 0 : x.status === "missed" ? 1 : 2),
      prev = dl
        .slice()
        .sort((a, b) => rank(a) - rank(b))
        .slice(0, 3),
      more = dl.length - prev.length;
    const daily = `<a class="og-btn og-d" href="#daily" data-tone="${ds.total && ds.done === ds.total ? "g" : "n"}" aria-label="Daily Organisation, ${ds.done} od ${ds.total} urađeno">
      <span class="og-glow" aria-hidden="true"></span>
      <span class="og-top">${ring(dp, IC.daily)}<span class="og-meta"><b>${esc(DAYS[dow(t)])}</b><span>${esc(fDM.format(toD(t)))}</span></span><span class="og-bdgs">${n ? `<span class="og-bdg og-str" title="Dana zaredom zatvoreno">🔥 ${n}</span>` : ""}${ds.total ? `<span class="og-bdg${ds.done === ds.total ? " all" : ""}">${ds.done}/${ds.total}</span>` : ""}</span></span>
      ${
        prev.length
          ? `<ul class="og-tl">${prev.map((x) => `<li class="og-pv ${x.status === "done" ? "done" : x.status === "missed" ? "missed" : ""}"><i>${x.status === "done" ? IC.ck : x.status === "missed" ? IC.x : ""}</i><span>${esc(x.title || "")}</span></li>`).join("")}${more > 0 ? `<li class="og-pm">+ još ${more}</li>` : ""}</ul>`
          : `<span class="og-empty">Dan je prazan. Isplaniraj ga ${IC.move}</span>`
      }
      <span class="og-foot"><h2 class="og-bt">Daily<span class="og-long"><br>Organisation</span></h2>${ds.total ? `<span class="og-pct">${Math.round(dp * 100)}<small>%</small></span>` : ""}</span>
    </a>`;
    /* Weekly: prsten ciljeva, nedelja, 7 stubića (visina = broj zadataka, punjenje = urađeno) */
    const wg = sc(listOf("week", pw)),
      dd = days7(pw).map((d) => ({ d, s: sc(listOf("day", d)) })),
      mx = Math.max(1, ...dd.map((x) => x.s.total));
    const weekly = `<a class="og-btn og-w" href="#weekly" aria-label="Weekly Organisation, ${wg.done} od ${wg.total} ciljeva">
      <span class="og-glow" aria-hidden="true"></span>
      <span class="og-top">${ring(wg.total ? wg.done / wg.total : 0, IC.weekly)}<span class="og-meta"><b>Nedelja ${isoWeek(pw)}</b><span>${esc(weekLabel(pw))}</span></span><span class="og-bdgs">${noGoals ? '<span class="og-bdg og-ng"><span class="og-dot" aria-hidden="true"></span>Bez ciljeva</span>' : `<span class="og-bdg${wg.done === wg.total ? " all" : ""}">${wg.done}/${wg.total} ${wg.total === 1 ? "cilj" : wg.total < 5 ? "cilja" : "ciljeva"}</span>`}</span></span>
      <span class="og-bars" aria-hidden="true">${dd
        .map(
          (x, i) =>
            `<span class="og-bar${x.d === t ? " now" : ""}${x.d < t ? " past" : ""}" data-tone="${x.d === t && x.s.done < x.s.total ? "n" : tone(x.s, x.d)}" style="--h:${x.s.total ? Math.max(0.14, x.s.total / mx) : 0.06};--f:${x.s.total ? x.s.done / x.s.total : 0};--i:${i}"><span class="og-bc"><span class="og-bf"></span></span><em>${DAYS[i].charAt(0)}</em></span>`,
        )
        .join("")}</span>
      <span class="og-foot"><h2 class="og-bt">Weekly<span class="og-long"><br>Organisation</span></h2></span>
    </a>`;
    const html = `${banner}<div class="og-btns">${daily}${weekly}</div>`;
    if (box.dataset.h !== html) {
      box.dataset.h = html;
      box.innerHTML = html;
    }
    box.hidden = false;
  }
  document.addEventListener("click", (e) => {
    const x = e.target.closest("[data-ogbn]");
    if (!x) return;
    try {
      localStorage.setItem(BN_KEY, today());
    } catch (err) {}
    dash();
  });

  /* ---------------- meni ---------------- */
  function closeMenu() {
    if (!menu) return;
    menu.el.remove();
    menu = null;
  }
  function openMenu(btn, items) {
    closeMenu();
    const el = document.createElement("div");
    el.className = "og-menu";
    el.setAttribute("role", "menu");
    el.innerHTML = items
      .map((it) =>
        it === "-"
          ? '<div class="og-msep"></div>'
          : it.html
            ? it.html
            : `<button type="button" role="menuitem" data-mi="${esc(it.id)}"${it.danger ? ' class="danger"' : ""}${it.off ? " disabled" : ""}>${it.ic || ""}<span>${esc(it.label)}</span></button>`,
      )
      .join("");
    document.body.appendChild(el);
    const r = btn.getBoundingClientRect(),
      w = el.offsetWidth,
      h = el.offsetHeight;
    let x = Math.min(innerWidth - w - 10, Math.max(10, r.right - w)),
      y = r.bottom + 6;
    if (y + h > innerHeight - 10) y = Math.max(10, r.top - h - 6);
    el.style.left = x + "px";
    el.style.top = y + "px";
    const acts = {};
    items.forEach((it) => it.id && (acts[it.id] = it.run));
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-mi]");
      if (!b || b.disabled) return;
      const f = acts[b.dataset.mi];
      if (f && f(b, el) === "keep") return;
      closeMenu();
    });
    menu = { el, btn };
    requestAnimationFrame(() => el.classList.add("open"));
  }
  addEventListener(
    "pointerdown",
    (e) => {
      if (menu && !menu.el.contains(e.target) && !menu.btn.contains(e.target))
        closeMenu();
    },
    true,
  );
  addEventListener("scroll", () => closeMenu(), { passive: true });

  function rowMenu(btn, t) {
    const day = t.scope === "day";
    /* cilj nedelje: samo dodela danu i brisanje (izmena je klik na tekst, redosled prevlačenjem) */
    if (!day) {
      openMenu(btn, [
        {
          id: "assign",
          label: "Dodeli danu…",
          ic: IC.cal,
          run: () => {
            const b = root().querySelector(
              `.og-row[data-id="${CSS.escape(t.id)}"] [data-og="assign"]`,
            );
            assignMenu(b || btn, t);
            return "keep";
          },
        },
        "-",
        {
          id: "del",
          label: "Obriši",
          ic: IC.trash,
          danger: true,
          run: () => delTask(t),
        },
      ]);
      return;
    }
    const next = day ? addDays(t.date, 1) : addDays(t.date, 7);
    const pick = day
      ? days7(monday(t.date))
          .concat([addDays(monday(t.date), 7)])
          .filter((d) => d !== t.date)
          .map(
            (d) =>
              `<button type="button" role="menuitem" data-mi="to:${d}" class="og-mday${d === today() ? " is-today" : ""}">${esc(d > addDays(monday(t.date), 6) ? "Sledeći ponedeljak" : DAYS[dow(d)].slice(0, 3) + " " + +d.slice(8, 10) + ".")}</button>`,
          )
          .join("")
      : [7, 14, 21]
          .map((k) => addDays(t.date, k))
          .map(
            (d) =>
              `<button type="button" role="menuitem" data-mi="to:${d}" class="og-mday">${esc(weekLabel(d))}</button>`,
          )
          .join("");
    const l = listOf(t.scope, t.date),
      i = l.findIndex((x) => x.id === t.id);
    const items = [
      { id: "edit", label: "Izmeni", ic: IC.edit, run: () => startEdit(t.id) },
      {
        id: "note",
        label: t.note ? "Razlog: " + t.note : "Razlog",
        ic: IC.note,
        run: (b, el) => {
          noteInput(el, t);
          return "keep";
        },
      },
      "-",
      {
        id: "next",
        label: day ? "Prebaci na sutra" : "Prebaci u sledeću nedelju",
        ic: IC.move,
        run: () => moveTo(t, next),
      },
      {
        id: "pick",
        label: "Prebaci na…",
        ic: IC.move,
        run: (b, el) => {
          const g = el.querySelector(".og-mgrid");
          g.hidden = !g.hidden;
          return "keep";
        },
      },
      { html: `<div class="og-mgrid" hidden>${pick}</div>` },
      "-",
      {
        id: "up",
        label: "Gore",
        ic: IC.up,
        off: i <= 0,
        run: () => reorder(t, -1),
      },
      {
        id: "down",
        label: "Dole",
        ic: IC.down,
        off: i < 0 || i >= l.length - 1,
        run: () => reorder(t, 1),
      },
      "-",
      {
        id: "del",
        label: "Obriši",
        ic: IC.trash,
        danger: true,
        run: () => delTask(t),
      },
    ];
    openMenu(btn, items);
    menu.el.addEventListener("click", (e) => {
      const b = e.target.closest('[data-mi^="to:"]');
      if (!b) return;
      moveTo(t, b.dataset.mi.slice(3));
      closeMenu();
    });
  }
  function assignMenu(btn, g) {
    const on = new Set(dayLinks(g).map((x) => x.date));
    const t0 = today();
    openMenu(btn, [
      {
        html: `<div class="og-ah"><span>Dodeli danu</span><b>${esc(g.title)}</b></div>`,
      },
      {
        html: `<div class="og-aw">${days7(g.date)
          .map(
            (d) =>
              `<button type="button" role="menuitemcheckbox" aria-checked="${on.has(d)}" aria-label="${esc(dayTitle(d))}" data-mi="day:${d}" class="og-ad${d === t0 ? " is-today" : ""}${on.has(d) ? " on" : ""}${d < t0 ? " past" : ""}"><i>${esc(DS(d))}</i><b>${+d.slice(8, 10)}</b><s aria-hidden="true">${IC.ck}</s></button>`,
          )
          .join("")}</div>`,
      },
      {
        html: `<div class="og-af">${on.size ? `Dodeljeno: ${on.size} ${on.size === 1 ? "dan" : "dana"} · klik ponovo skida` : "Task se pojavljuje u Daily za taj dan"}</div>`,
      },
    ]);
    menu.el.addEventListener("click", (e) => {
      const b = e.target.closest('[data-mi^="day:"]');
      if (!b) return;
      closeMenu();
      assignDay(g, b.dataset.mi.slice(4));
    });
  }
  function noteInput(el, t) {
    if (el.querySelector(".og-ni")) return;
    const box = document.createElement("form");
    box.className = "og-ni";
    box.innerHTML = `<input type="text" maxlength="80" placeholder="Razlog" value="${esc(t.note || "")}" aria-label="Razlog"><button type="submit" class="og-nok">${IC.ck}</button>`;
    el.querySelector('[data-mi="note"]').after(box);
    const inp = box.querySelector("input");
    inp.focus();
    inp.select();
    const save = () => {
      const v = inp.value.trim().replace(/^\(|\)$/g, "");
      if (v !== (t.note || "")) patch(t, { note: v });
      closeMenu();
    };
    box.addEventListener("submit", (e) => {
      e.preventDefault();
      save();
    });
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        save();
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeMenu();
      }
    });
  }
  function dayMenu(btn, key) {
    const { date } = parseKey(key);
    const open = listOf("day", date).filter((t) => t.status === "open");
    openMenu(btn, [
      {
        id: "tmr",
        label: "Prebaci otvorene na sutra",
        ic: IC.move,
        off: !open.length,
        run: () => {
          const to = addDays(date, 1);
          let o = endOrder("day", to);
          for (const t of open) {
            api
              .upd(COL, t.id, {
                date: to,
                movedFrom: t.date,
                order: (o += 1000),
                ...statusPatch("open"),
                ...stamp(),
              })
              .catch((e) => toast(errMsg(e)));
          }
          paint();
          toast(`Na sutra: ${open.length}`);
        },
      },
      {
        id: "miss",
        label: "Označi otvorene kao propuštene",
        ic: IC.x,
        off: !open.length,
        run: () => {
          for (const t of open)
            api
              .upd(COL, t.id, { ...statusPatch("missed"), ...stamp() })
              .catch((e) => toast(errMsg(e)));
          paint();
        },
      },
    ]);
  }

  /* ---------------- izmena naslova na licu mesta ---------------- */
  function startEdit(id) {
    const li = root().querySelector(`.og-row[data-id="${CSS.escape(id)}"]`),
      t = taskOf(id);
    if (!li || !t) return;
    const sp = li.querySelector(".og-t");
    editing = { id, el: sp, old: t.title };
    li.classList.add("editing");
    sp.contentEditable = "plaintext-only";
    if (sp.contentEditable !== "plaintext-only") sp.contentEditable = "true";
    sp.focus();
    const r = document.createRange();
    r.selectNodeContents(sp);
    r.collapse(false);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
  }
  function endEdit(save) {
    if (!editing) return;
    const { id, el, old } = editing;
    editing = null;
    const v = (el.textContent || "").replace(/\s+/g, " ").trim();
    el.contentEditable = "false";
    el.removeAttribute("contenteditable");
    const li = el.closest(".og-row");
    if (li) li.classList.remove("editing");
    const t = taskOf(id);
    if (save && t && v && v !== old) patch(t, { title: v });
    else {
      el.textContent = old;
      paint();
    }
  }

  /* ---------------- događaji ---------------- */
  function wire() {
    const el = root();
    if (!el || el.dataset.w) return;
    el.dataset.w = "1";
    el.addEventListener("click", (e) => {
      if (Date.now() - dragEnd < 350) return;
      const b = e.target.closest("[data-og]");
      if (!b) return;
      const a = b.dataset.og;
      const li = b.closest(".og-row"),
        t = li && taskOf(li.dataset.id);
      if (a === "prev" || a === "next") {
        nav(hashOf(V.mode, addDays(V.mon, a === "prev" ? -7 : 7)));
      } else if (a === "today") {
        if (V.mode === "daily") nav(hashOf("daily", monday(today()), today()));
        else nav("weekly");
      } else if (a === "jump") {
        const s = $("#ogd-" + b.dataset.d);
        if (s)
          window.scrollTo({
            top: s.getBoundingClientRect().top + scrollY - 84,
            behavior: reduce ? "auto" : "smooth",
          });
      } else if (a === "ck" && t) {
        tapCheck(t);
        if (t.status !== "done" && !reduce) pop(b);
      } else if (a === "x" && t) tapMiss(t);
      else if (a === "del" && t) delTask(t);
      else if (a === "more" && t) rowMenu(b, t);
      else if (a === "assign" && t) assignMenu(b, t);
      else if (a === "daymore") dayMenu(b, b.dataset.key);
      else if (a === "edit" && t && !editing) startEdit(t.id);
      else if (a === "carryweek") {
        const prev = addDays(V.mon, -7);
        carry(
          weekDayTasks(prev)
            .filter((x) => x.status !== "done" && !x.carriedTo)
            .sort((x, y) => x.date.localeCompare(y.date) || byOrder(x, y)),
          "day",
          V.mon,
        );
      } else if (a === "carryone" && t) carry([t], "week", V.mon);
    });
    el.addEventListener("keydown", (e) => {
      const inp = e.target.closest("[data-add]");
      if (inp && e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        const v = inp.value.trim();
        if (!v) return;
        const { scope, date } = parseKey(inp.dataset.add);
        inp.value = "";
        addTask(scope, date, v).then(paint);
        return;
      }
      if (inp && e.key === "Escape") {
        inp.value = "";
        inp.blur();
        return;
      }
      if (editing && e.target === editing.el) {
        if (e.key === "Enter") {
          e.preventDefault();
          endEdit(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          endEdit(false);
        }
      }
    });
    el.addEventListener(
      "blur",
      (e) => {
        if (editing && e.target === editing.el) endEdit(true);
      },
      true,
    );
    /* zalepljen tekst u više redova: jedan task po redu */
    el.addEventListener("paste", (e) => {
      const inp = e.target.closest("[data-add]");
      if (!inp) return;
      const txt = (e.clipboardData || window.clipboardData).getData("text");
      const lines = txt
        .split(/\r?\n/)
        .map((s) =>
          s.replace(/^\s*(?:[-*•]|\d+[.)])?\s*(?:\[[ xX]\]\s*)?/, "").trim(),
        )
        .filter(Boolean);
      if (lines.length < 2) return;
      e.preventDefault();
      const { scope, date } = parseKey(inp.dataset.add);
      (async () => {
        for (const l of lines) await addTask(scope, date, l);
        paint();
      })();
    });
    wireDrag(el);
  }
  function pop(b) {
    b.classList.remove("pop");
    void b.offsetWidth;
    b.classList.add("pop");
  }

  /* ---------------- prevlačenje (miš odmah, prst posle dugog pritiska) ---------------- */
  let D = null,
    dragEnd = 0;
  function wireDrag(el) {
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || editing) return;
      const li = e.target.closest(".og-row");
      if (!li || e.target.closest("button,input,[contenteditable='true']"))
        return;
      if (li.closest("[data-prev]")) return;
      const touch = e.pointerType !== "mouse";
      D = {
        li,
        id: li.dataset.id,
        x0: e.clientX,
        y0: e.clientY,
        pid: e.pointerId,
        touch,
        on: false,
        timer: touch
          ? setTimeout(() => D && D.li === li && begin(e.clientY), 340)
          : 0,
      };
    });
    addEventListener(
      "pointermove",
      (e) => {
        if (!D || e.pointerId !== D.pid) return;
        const dx = e.clientX - D.x0,
          dy = e.clientY - D.y0;
        if (!D.on) {
          if (D.touch) {
            if (Math.hypot(dx, dy) > 8) {
              clearTimeout(D.timer);
              D = null;
            }
            return;
          }
          if (Math.hypot(dx, dy) < 6) return;
          begin(e.clientY);
        }
        e.preventDefault();
        over(e.clientY);
      },
      { passive: false },
    );
    const up = () => {
      if (!D) return;
      clearTimeout(D.timer);
      const d = D;
      D = null;
      if (d.on) drop(d);
    };
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
    /* dok se nosi task, prst ne skroluje stranu */
    addEventListener(
      "touchmove",
      (e) => {
        if (D && D.on) e.preventDefault();
      },
      { passive: false },
    );
  }
  function begin(y) {
    if (!D) return;
    D.on = true;
    const r = D.li.getBoundingClientRect();
    D.dy = y - r.top;
    D.h = r.height;
    D.ghost = D.li.cloneNode(true);
    D.ghost.classList.add("og-ghost");
    D.ghost.style.width = r.width + "px";
    D.ghost.style.left = r.left + "px";
    D.ghost.style.top = r.top + "px";
    document.body.appendChild(D.ghost);
    D.ph = document.createElement("li");
    D.ph.className = "og-ph";
    D.ph.style.height = r.height + "px";
    D.li.after(D.ph);
    D.li.classList.add("og-lift");
    D.li.hidden = true;
    document.documentElement.classList.add("og-dragging");
    if (navigator.vibrate && D.touch) navigator.vibrate(12);
  }
  function over(y) {
    D.ghost.style.top = y - D.dy + "px";
    const lists = [...root().querySelectorAll(".og-list:not([data-prev])")];
    let best = null;
    for (const ul of lists) {
      const r = ul.getBoundingClientRect();
      const sec = ul.closest(".og-day") || ul;
      const rs = sec.getBoundingClientRect();
      if (y >= rs.top && y <= rs.bottom) best = ul;
      else if (!best && y < r.top) best = ul;
    }
    if (!best) best = lists[lists.length - 1];
    if (!best) return;
    const rows = [...best.querySelectorAll(".og-row:not([hidden])")];
    let before = null;
    for (const r of rows) {
      const b = r.getBoundingClientRect();
      if (y < b.top + b.height / 2) {
        before = r;
        break;
      }
    }
    if (before) before.before(D.ph);
    else best.appendChild(D.ph);
    /* blizu ivice ekrana: skroluje sam */
    const edge = 70;
    if (y < edge) window.scrollBy(0, -12);
    else if (y > innerHeight - edge) window.scrollBy(0, 12);
  }
  function drop(d) {
    dragEnd = Date.now();
    document.documentElement.classList.remove("og-dragging");
    const ul = d.ph.parentElement;
    const t = taskOf(d.id);
    const sibs = [...ul.children].filter(
      (x) => x !== d.li && (x === d.ph || x.classList.contains("og-row")),
    );
    const i = sibs.indexOf(d.ph);
    d.ghost.remove();
    d.li.hidden = false;
    d.li.classList.remove("og-lift");
    d.ph.replaceWith(d.li);
    if (!t || !ul.dataset.list) return paint();
    const { scope, date } = parseKey(ul.dataset.list);
    const l = listOf(scope, date).filter((x) => x.id !== t.id);
    const prev = l[i - 1],
      next = l[i];
    let order;
    if (!prev && !next) order = 1000;
    else if (!prev) order = (next.order || 0) - 1000;
    else if (!next) order = (prev.order || 0) + 1000;
    else order = ((prev.order || 0) + (next.order || 0)) / 2;
    const p = { order };
    if (date !== t.date)
      Object.assign(p, { date, movedFrom: t.date, ...statusPatch("open") });
    else if (order === t.order) return paint();
    patch(t, p);
    /* redovi bez razmaka (isti order): prenumeriši listu */
    if (prev && next && (prev.order || 0) === (next.order || 0)) {
      const all = listOf(scope, date);
      all.forEach((x, k) => {
        if ((x.order || 0) !== (k + 1) * 1000)
          api.upd(COL, x.id, { order: (k + 1) * 1000 }).catch(() => {});
      });
    }
  }

  return {
    enabled,
    known,
    /* sme na #daily/#weekly: uključeno, ili podešavanja još nisu stigla */
    allowed: () => !known() || enabled(),
    /* h = "daily…" ili "weekly…"; vraća "ok" | "wait" | "off" */
    route(h) {
      wire();
      const r = route(h);
      autoImport();
      return r;
    },
    refresh() {
      if (D && D.on) return;
      if (waiting && known() && !$("#org").hidden)
        route(location.hash.slice(1));
      else paint();
      dash();
      autoImport();
    },
    dash,
    leave() {
      closeMenu();
      if (editing) endEdit(true);
    },
    /* za testove i MCP pravila */
    _: { monday, weekLabel, dayTitle, streak, today, importPlan, parseLines },
  };
};
