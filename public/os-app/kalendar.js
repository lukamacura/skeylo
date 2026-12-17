/* Skeylo OS · Kalendar (UI). Lične obaveze svakog člana tima, prikazi Dan / Nedelja / Mesec /
   Agenda, zauzetost tima, konflikti sa snimanjima i Cockpit "Ekipa" za Ninu (free-busy mreža,
   status po osobi, predlog termina, otvoreni konflikti, toplotna mapa meseca).
   Domen (vreme, ponavljanja, snimanja, konflikti, privatnost) je u calcore.js (SKCalCore),
   isti kod koristi i MCP. Konflikte u bazi pravi okidač (docs/kalendar/kalendar.sql); ovde se
   prikazuju, a pre čuvanja se računaju unapred da bi upozorenje stiglo pre upisa.

   Zapisi: cal (moje, privateTo = ja), calBusy (tuđe bez detalja), calConflicts, calCfg.
   Pravilo: snimanje uvek ima prednost, ništa se ne blokira. */
// eslint-disable-next-line react/display-name -- modul OS-a, ne React komponenta
window.SKKal = function (X) {
  "use strict";
  const C = window.SKCalCore;
  if (!C) return null;
  const { S, api, esc, toast, errMsg } = X;
  const TZ = C.TZ,
    MIN = C.MIN;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const my = () => (X.me() || {}).id || "";
  const TEAM = X.TEAM;
  const nameOf = (p) =>
    (
      TEAM.find((u) => u.id === p) || {
        name: p ? p[0].toUpperCase() + p.slice(1) : "",
      }
    ).name;
  const colOf = (p) => X.TCOL[p] || "#9a9ca3";
  const imgOf = (p) => X.IMG[p] || "";
  const today = () => C.msToDate(Date.now(), TZ);
  const cfgDoc = (id) => S.calCfg.find((x) => x.id === id);
  /* calCfg/team pravi migracija os_kalendar: bez nje se lične obaveze ne upisuju (ne bi bile privatne) */
  const live = () => !!cfgDoc("team");
  const tcfg = () => C.teamCfg(cfgDoc("team"));
  const pcfg = (p) => C.personCfg(cfgDoc(p));
  const wmin = (ms) => C.toMin(C.msToHm(ms, TZ));
  const hmr = (s, e) => C.fmtRange(s, e, TZ);
  const clientOf = (id) => S.clients.find((c) => c.id === id);
  const clientCol = (id) => (clientOf(id) || {}).color || "#e1802c";
  const clientNm = (id) => (clientOf(id) || { name: id || "Skeylo" }).name;
  const dayLbl = (d) => C.fmtDay(d).replace(/^./, (c) => c.toUpperCase());
  const plural = (n, a, b, c) => {
    const k = n % 10,
      h = n % 100;
    return k === 1 && h !== 11
      ? a
      : k >= 2 && k <= 4 && (h < 12 || h > 14)
        ? b
        : c;
  };
  const joinNames = (xs) =>
    xs.length > 1
      ? xs.slice(0, -1).join(", ") + " i " + xs[xs.length - 1]
      : xs[0] || "";
  function newId() {
    const a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789",
      r = crypto.getRandomValues(new Uint8Array(20));
    let s = "";
    for (const b of r) s += a[b % 62];
    return s;
  }
  const SV = (p, w) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w || 2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const I = {
    l: SV('<path d="m15 18-6-6 6-6"/>', 2.2),
    r: SV('<path d="m9 18 6-6-6-6"/>', 2.2),
    plus: SV('<path d="M12 5v14M5 12h14"/>', 2.4),
    gear: SV(
      '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    ),
    warn: SV(
      '<path d="M12 3.5 2.5 20h19L12 3.5z"/><path d="M12 10v4.5M12 17.2h.01"/>',
      2.1,
    ),
    lock: SV(
      '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    ),
    film: SV(
      '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/>',
    ),
    rep: SV(
      '<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>',
    ),
    x: SV('<path d="M18 6 6 18M6 6l12 12"/>', 2.2),
    ok: SV('<path d="M20 6 9 17l-5-5"/>', 2.4),
    pin: SV(
      '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    ),
    spark: SV(
      '<path d="M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6z"/>',
    ),
  };

  /* ---------------- podaci ---------------- */

  let memo = null;
  function src() {
    const k = [
        S.cal,
        S.calBusy,
        S.calCfg,
        S.tasks,
        S.entities,
        S.dayItems,
        S.days,
        S.clients,
      ],
      m = my();
    if (memo && memo.m === m && memo.k.every((x, i) => x === k[i]))
      return memo.v;
    const pc = {};
    S.calCfg.forEach((c) => c.id !== "team" && (pc[c.id] = c));
    const v = {
      team: cfgDoc("team"),
      pcfg: pc,
      entities: S.entities,
      dayItems: S.dayItems,
      days: S.days,
      clients: S.clients,
      personal: S.cal
        .filter((x) => x.owner === m)
        .map(C.normPersonal)
        .concat(S.calBusy.filter((x) => x.owner !== m).map(C.normPersonal)),
      meetings: S.tasks.filter(C.isMeeting).map(C.normMeeting),
      people: TEAM.map((u) => ({ slug: u.id, name: u.name })),
    };
    memo = { k, m, v };
    return v;
  }
  const OPEN = ["open", "acknowledged", "dismissed"];
  function cfIndex() {
    const ix = new Map();
    for (const c of S.calConflicts) {
      if (!OPEN.includes(c.status)) continue;
      const k = c.person + "|" + c.eventId + "|" + c.inst;
      if (!ix.has(k)) ix.set(k, []);
      ix.get(k).push(c);
    }
    return ix;
  }
  const myOpen = () =>
    S.calConflicts
      .filter(
        (c) => c.person === my() && c.status === "open" && c.date >= today(),
      )
      .sort((a, b) => a.os - b.os);
  const crewOf = (d) => {
    const day = S.days.find((x) => x.id === d);
    return day && Array.isArray(day.crew) && day.crew.length
      ? day.crew
      : tcfg().defaultCrew;
  };
  const shootLine = (c) =>
    `${(c.clients || []).map(clientNm).join(", ") || "Skeylo"}, ${hmr(c.shootStart, c.shootEnd)}`;

  /* ---------------- stanje prikaza ---------------- */

  const LS = "skeylo-os-kal";
  let st;
  try {
    st = JSON.parse(localStorage.getItem(LS)) || {};
  } catch (e) {
    st = {};
  }
  st = {
    view: ["day", "week", "month", "agenda"].includes(st.view)
      ? st.view
      : "week",
    f: Object.assign(
      {
        mine: true,
        shoots: true,
        meet: true,
        tasks: false,
        client: "",
        team: {},
      },
      st.f || {},
    ),
    date: today(),
  };
  const saveSt = () => {
    try {
      localStorage.setItem(LS, JSON.stringify({ view: st.view, f: st.f }));
    } catch (e) {}
  };
  const narrow = () => window.innerWidth < 720;
  const monday = (d) => C.addDays(d, 1 - C.dow(C.dn(d)));
  function days() {
    if (st.view === "day") return [st.date];
    const n = narrow() ? 3 : 7,
      d0 = narrow() ? st.date : monday(st.date);
    return Array.from({ length: n }, (_, i) => C.addDays(d0, i));
  }

  /* sve što ide u prikaz za [d0, d1] (datumi), po filterima */
  function collect(d0, d1) {
    const w0 = C.dayStart(d0, TZ),
      w1 = C.dayStart(C.addDays(d1, 1), TZ);
    const s = src(),
      m = my(),
      f = st.f,
      out = [];
    const cf = f.client;
    if (f.mine)
      for (const i of C.personEvents(m, w0, w1, s, { all: true }))
        if (i.ev.kind === "personal")
          out.push(Object.assign({ k: "mine", p: m }, i));
    for (const u of TEAM) {
      const p = u.id;
      if (p === m || !f.team[p]) continue;
      for (const i of C.personEvents(p, w0, w1, s))
        if (i.ev.kind === "personal")
          out.push(Object.assign({ k: "team", p }, i));
    }
    if (f.meet)
      for (const mt of s.meetings) {
        const who = mt.attendees.concat(mt.owner);
        if (!who.includes(m) && !who.some((p) => f.team[p])) continue;
        if (cf && mt.clientId !== cf) continue;
        for (const i of C.instances(mt, w0, w1))
          out.push(Object.assign({ k: "meet", ev: mt }, i));
      }
    if (f.shoots)
      for (const sh of C.shoots(s, C.addDays(d0, -1), d1, { doneOnly: true })) {
        if (cf && !sh.clients.includes(cf)) continue;
        if (sh.s < w1 && sh.e > w0)
          out.push({ k: "shoot", s: sh.s, e: sh.e, sh });
      }
    if (f.tasks)
      for (const t of S.tasks)
        if (
          t.kind !== "event" &&
          !t.done &&
          t.due &&
          t.due >= d0 &&
          t.due <= d1 &&
          (t.assignees || []).includes(m) &&
          (!cf || t.clientId === cf)
        )
          out.push({
            k: "task",
            allDay: true,
            date: t.due,
            endDate: C.addDays(t.due, 1),
            t,
          });
    return out;
  }

  /* izgled jedne stavke */
  function vm(x, cfi) {
    const m = my();
    if (x.k === "shoot") {
      const sh = x.sh;
      return {
        cls: "kl-shoot",
        c: clientCol(sh.clients[0]),
        data: `data-klshoot="${sh.date}"`,
        title: `${I.film}<span>${esc(sh.clients.map(clientNm).join(", ") || "Snimanje")}</span>`,
        sub: (sh.approx ? "≈ " : "") + hmr(sh.s, sh.e),
        tip:
          C.shootLabel(src(), sh) +
          " · " +
          hmr(sh.s, sh.e) +
          " · " +
          joinNames(sh.crew.map(nameOf)),
      };
    }
    if (x.k === "task")
      return {
        cls: "kl-task",
        c: clientCol(x.t.clientId),
        data: `data-kltask="${esc(x.t.id)}"`,
        title: `<span>${esc(x.t.title || "Task")}</span>`,
        sub: "",
        tip: x.t.title || "Task",
      };
    if (x.k === "meet") {
      const ev = x.ev,
        r = ((ev.rsvp || {})[m] || {}).r;
      return {
        cls:
          "kl-meet" +
          (r === "declined" ? " kl-decl" : r === "tentative" ? " kl-tent" : ""),
        c: clientCol(ev.clientId),
        data: `data-klmeet="${esc(ev.id)}"`,
        title: `<span>${esc(ev.title)}</span>`,
        sub: x.allDay ? "" : hmr(x.s, x.e),
        tip: ev.title + " · " + joinNames(ev.attendees.map(nameOf)),
      };
    }
    const ev = C.visibleTo(x.ev, m) || {};
    const mine = x.k === "mine";
    const cfs = (cfi && cfi.get(x.p + "|" + x.ev.id + "|" + x.inst)) || [];
    const hard = cfs.some((c) => c.severity === "hard");
    let cls = mine ? "kl-mine" : "kl-team";
    if (!mine && ev.masked) cls += " kl-busy";
    if (x.ev.showAs === "tentative") cls += " kl-tent";
    if (x.ev.showAs === "free" || x.ev.visibility === "private_hidden")
      cls += " kl-free";
    if (cfs.length) cls += hard ? " kl-cf" : " kl-cfs";
    const lock = mine && x.ev.visibility === "private_hidden" ? I.lock : "";
    const rep = x.ev.rrule || x.ev.recurringEventId ? I.rep : "";
    const who = mine
      ? ""
      : `<i class="kl-who" style="--pc:${colOf(x.p)}">${esc(nameOf(x.p))}</i>`;
    const cfl = cfs.length
      ? `<span class="kl-cfl" data-klshoot="${cfs[0].date}">${I.warn}Preklapa se sa snimanjem: ${esc(shootLine(cfs[0]))}</span>`
      : "";
    return {
      cls,
      c: colOf(x.p),
      data: mine
        ? `data-klev="${esc(x.ev.id)}" data-kli="${esc(x.inst)}"`
        : `data-klbusy="${esc(x.ev.id)}" data-klp="${esc(x.p)}" data-kli="${esc(x.inst)}"`,
      title: `${cfs.length ? `<i class="kl-wi">${I.warn}</i>` : ""}${who}${lock}${rep}<span>${esc(ev.title || "Zauzet")}</span>`,
      sub: x.allDay
        ? ""
        : hmr(x.s, x.e) + (x.ev.tz && x.ev.tz !== TZ ? " ·" : ""),
      tip:
        (ev.title || "Zauzet") +
        (x.allDay ? "" : " · " + hmr(x.s, x.e)) +
        (x.ev.tz && x.ev.tz !== TZ
          ? ` (${x.ev.tz} ${C.msToHm(x.s, x.ev.tz)}–${C.msToHm(x.e, x.ev.tz)})`
          : "") +
        (ev.location ? " · " + ev.location : "") +
        (cfs.length ? "\nPreklapa se sa snimanjem: " + shootLine(cfs[0]) : ""),
      cfl,
    };
  }

  /* ---------------- stranica Kalendar ---------------- */

  const HH = 44; // px po satu
  let drag = null;
  function render() {
    const page = $("#cal");
    if (!page || page.hidden) return;
    if (drag) return;
    let bar = $("#klBar"),
      main = $("#klMain");
    if (!bar) return;
    bar.innerHTML = barHTML();
    const mo = st.view === "month";
    $("#calMain").hidden = !mo;
    $("#calMain").classList.add("kl-month");
    main.hidden = mo;
    if (mo) {
      X.renderMonth();
      return;
    }
    const keep = $(".kl-body", main);
    const top = keep ? keep.scrollTop : null;
    main.innerHTML = st.view === "agenda" ? agendaHTML() : gridHTML();
    const body = $(".kl-body", main);
    if (body)
      body.scrollTop =
        top != null && main.dataset.v === st.view + st.date ? top : 7.5 * HH;
    main.dataset.v = st.view + st.date;
  }
  function rangeLabel() {
    if (st.view === "agenda") return "Agenda";
    if (st.view === "month") {
      const [y, mo] = C.ymd(C.dn(st.date));
      return C.MON_SR[mo - 1].replace(/^./, (c) => c.toUpperCase()) + " " + y;
    }
    const ds = days(),
      a = C.ymd(C.dn(ds[0])),
      b = C.ymd(C.dn(ds[ds.length - 1]));
    if (ds.length === 1) return dayLbl(ds[0]) + " " + a[0] + ".";
    const mon = (x) => C.MON_SR[x[1] - 1];
    return a[1] === b[1]
      ? `${a[2]}.–${b[2]}. ${mon(b)} ${b[0]}.`
      : `${a[2]}. ${mon(a)} – ${b[2]}. ${mon(b)} ${b[0]}.`;
  }
  function barHTML() {
    const m = my(),
      f = st.f,
      n = myOpen().length;
    const views = [
      ["day", "Dan"],
      ["week", "Nedelja"],
      ["month", "Mesec"],
      ["agenda", "Agenda"],
    ];
    const tog = (k, l) =>
      `<button type="button" class="kl-fl" data-klf="${k}" aria-pressed="${!!f[k]}">${l}</button>`;
    const team = TEAM.filter((u) => u.id !== m)
      .map(
        (u) =>
          `<button type="button" class="kl-fp" data-klfp="${u.id}" aria-pressed="${!!f.team[u.id]}" style="--pc:${colOf(u.id)}"><img src="${esc(imgOf(u.id))}" alt="">${esc(u.name)}</button>`,
      )
      .join("");
    const cls = S.clients
      .filter((c) => c.kind !== "archived")
      .map(
        (c) =>
          `<option value="${esc(c.id)}"${f.client === c.id ? " selected" : ""}>${esc(c.name)}</option>`,
      )
      .join("");
    return `<div class="kl-tb">
      <h3 class="kl-rl">${esc(rangeLabel())}</h3>
      <div class="kl-nav">${st.view === "agenda" ? "" : `<button type="button" data-klnav="-1" aria-label="Nazad">${I.l}</button><button type="button" data-klnav="0">Danas</button><button type="button" data-klnav="1" aria-label="Napred">${I.r}</button>`}</div>
      <div class="kl-vw" role="tablist">${views.map(([k, l]) => `<button type="button" role="tab" data-klv="${k}" aria-selected="${st.view === k}">${l}</button>`).join("")}</div>
      <div class="kl-acts">${n ? `<button type="button" class="kl-cfpill" data-klcfs>${I.warn}${n} ${plural(n, "konflikt", "konflikta", "konflikata")}</button>` : ""}<button type="button" class="kl-ib" data-klset aria-label="Podešavanja kalendara" title="Podešavanja">${I.gear}</button>${live() ? `<button type="button" class="pill solid kl-add" data-kladd>${I.plus}Obaveza</button>` : ""}</div>
    </div>
    <div class="kl-flt">${tog("mine", "Moje obaveze")}${tog("shoots", "Snimanja")}${tog("meet", "Sastanci")}${tog("tasks", "Taskovi sa terminom")}<span class="kl-sep"></span>${team}<select class="kl-cl" data-klcl aria-label="Klijent"><option value="">Svi klijenti</option>${cls}</select></div>
    <div class="kl-cfp" id="klCfp" hidden></div>`;
  }

  function layout(list) {
    list.sort((x, y) => x.a - y.a || y.b - x.b);
    let grp = [],
      end = -1;
    const groups = [];
    for (const x of list) {
      if (x.a >= end) groups.push((grp = []));
      grp.push(x);
      end = Math.max(end, x.b);
    }
    for (const g of groups) {
      const cols = [];
      for (const x of g) {
        let i = cols.findIndex((e) => e <= x.a);
        if (i < 0) {
          i = cols.length;
          cols.push(0);
        }
        cols[i] = x.b;
        x.col = i;
      }
      g.forEach((x) => (x.n = cols.length));
    }
    return list;
  }
  function gridHTML() {
    const ds = days(),
      d0 = ds[0],
      d1 = ds[ds.length - 1],
      t = today(),
      m = my();
    const items = collect(d0, d1),
      cfi = cfIndex(),
      pc = pcfg(m);
    const allDay = (d) =>
      items.filter(
        (x) =>
          x.allDay && x.date <= d && d < (x.endDate || C.addDays(x.date, 1)),
      );
    const nowMin = wmin(Date.now());
    const head = ds
      .map((d) => {
        const n = C.dn(d),
          [, , dd] = C.ymd(n);
        return `<div class="kl-dh${d === t ? " kl-today" : ""}" data-klday="${d}"><span>${C.WD_SR[C.dow(n) - 1]}</span><b>${dd}</b></div>`;
      })
      .join("");
    const ad = ds
      .map((d) => {
        const l = allDay(d);
        return `<div class="kl-adc" data-kladd-day="${d}">${l
          .map((x) => {
            const v = vm(x, cfi);
            return `<div class="kl-ad ${v.cls}" style="--c:${v.c}" ${v.data} title="${esc(v.tip)}">${v.title}</div>`;
          })
          .join("")}</div>`;
      })
      .join("");
    const hours = Array.from(
      { length: 24 },
      (_, h) =>
        `<span style="top:${h * HH}px">${h ? String(h).padStart(2, "0") + ":00" : ""}</span>`,
    ).join("");
    const cols = ds
      .map((d) => {
        const ws = C.dayStart(d, TZ),
          we = C.dayStart(C.addDays(d, 1), TZ);
        const segs = items
          .filter((x) => !x.allDay && x.s < we && x.e > ws)
          .map((x) => {
            const a = x.s <= ws ? 0 : wmin(x.s);
            let b = x.e >= we ? 1440 : wmin(x.e);
            if (b <= a) b = Math.min(1440, a + 15);
            return { x, a, b };
          });
        /* snimanje je pozadina cele kolone; obaveze idu preko njega, malo uvučene */
        const shootSegs = segs.filter((g) => g.x.k === "shoot"),
          rest = segs.filter((g) => g.x.k !== "shoot");
        layout(shootSegs);
        layout(rest);
        rest.forEach(
          (g) => (g.ind = shootSegs.some((h) => h.a < g.b && h.b > g.a)),
        );
        const off = [];
        const wd = C.dow(C.dn(d));
        if (!pc.workDays.includes(wd)) off.push([0, 1440]);
        else {
          off.push([0, C.toMin(pc.workFrom)]);
          off.push([C.toMin(pc.workTo), 1440]);
        }
        return `<div class="kl-col${d === t ? " kl-today" : ""}" data-klcol="${d}">${off
          .filter(([a, b]) => b > a)
          .map(
            ([a, b]) =>
              `<i class="kl-off" style="top:${(a / 60) * HH}px;height:${((b - a) / 60) * HH}px"></i>`,
          )
          .join("")}${shootSegs
          .concat(rest)
          .map(({ x, a, b, col, n, ind }) => {
            const v = vm(x, cfi),
              h = Math.max(18, ((b - a) / 60) * HH - 2),
              L = ind ? 18 : 0;
            const left = `calc(${L}% + ${((100 - L) * col) / n}% + 2px)`,
              width = `calc(${(100 - L) / n}% - 4px)`;
            return `<div class="kl-ev ${v.cls}${h < 30 ? " kl-sm" : h < 60 ? " kl-md" : ""}${ind ? " kl-over" : ""}" style="top:${(a / 60) * HH + 1}px;height:${h}px;left:${left};width:${width};--c:${v.c}" ${v.data} title="${esc(v.tip)}"><b>${v.title}</b>${v.sub ? `<small>${esc(v.sub)}</small>` : ""}${v.cfl || ""}</div>`;
          })
          .join(
            "",
          )}${d === t ? `<i class="kl-now" style="top:${(nowMin / 60) * HH}px"></i>` : ""}</div>`;
      })
      .join("");
    return `<div class="kl-wk" style="--n:${ds.length};--hh:${HH}px">
      <div class="kl-body">
        <div class="kl-sticky"><div class="kl-row"><div class="kl-corner"></div>${head}</div><div class="kl-row kl-adr"><div class="kl-corner kl-adl">ceo dan</div>${ad}</div></div>
        <div class="kl-row kl-grid"><div class="kl-hrs">${hours}</div>${cols}</div>
      </div>
    </div>`;
  }

  function agendaHTML() {
    const d0 = st.date,
      d1 = C.addDays(d0, 29),
      cfi = cfIndex();
    const items = collect(d0, d1);
    const out = [];
    for (let d = d0; d <= d1; d = C.addDays(d, 1)) {
      const ws = C.dayStart(d, TZ),
        we = C.dayStart(C.addDays(d, 1), TZ);
      const l = items
        .filter((x) =>
          x.allDay
            ? x.date <= d && d < (x.endDate || C.addDays(x.date, 1))
            : x.s < we && x.e > ws,
        )
        .sort((a, b) => (a.allDay ? -1 : b.allDay ? 1 : a.s - b.s));
      if (!l.length) continue;
      out.push(
        `<div class="kl-agd${d === today() ? " kl-today" : ""}"><div class="kl-agh" data-klday="${d}">${esc(dayLbl(d))}</div><div class="kl-agl">${l
          .map((x) => {
            const v = vm(x, cfi);
            return `<div class="kl-agi ${v.cls}" style="--c:${v.c}" ${v.data}><span class="kl-agt">${x.allDay ? "ceo dan" : esc(hmr(Math.max(x.s, ws), Math.min(x.e, we)))}</span><span class="kl-agn"><span class="kl-agtt">${v.title}</span>${v.cfl || ""}</span></div>`;
          })
          .join("")}</div></div>`,
      );
    }
    return `<div class="kl-ag">${out.join("") || `<div class="kl-empty">Nema ničega u narednih 30 dana.</div>`}</div>`;
  }

  /* Mesec: postojeći kalendar (Skeylo Calendar) + moje obaveze i izabrani iz tima */
  function monthChips(d) {
    if (!live()) return [];
    const ws = C.dayStart(d, TZ),
      we = C.dayStart(C.addDays(d, 1), TZ),
      cfi = cfIndex();
    const f = Object.assign({}, st.f, { shoots: false, meet: false });
    const keep = st.f;
    st.f = f;
    const items = collect(d, d);
    st.f = keep;
    return items
      .filter((x) => x.allDay || (x.s < we && x.e > ws))
      .map((x) => {
        const v = vm(x, cfi),
          s = x.allDay ? -1 : Math.max(0, wmin(Math.max(x.s, ws)));
        return {
          s,
          o: 0,
          h: `<span class="cchip kl-mc ${v.cls}" style="--ec:${v.c}" ${v.data} title="${esc(v.tip)}">${x.allDay ? "" : `<b>${C.hm(s)}</b>`}<span class="cn">${x.k === "team" ? esc(nameOf(x.p)) + " · " : ""}${esc((C.visibleTo(x.ev, my()) || {}).title || "Zauzet")}</span></span>`,
        };
      });
  }

  /* ---------------- navigacija i filteri ---------------- */

  function go(v) {
    if (v === 0) st.date = today();
    else if (st.view === "day") st.date = C.addDays(st.date, v);
    else if (st.view === "month") {
      const [y, mo] = C.ymd(C.dn(st.date));
      const n = new Date(Date.UTC(y, mo - 1 + v, 1));
      st.date = n.toISOString().slice(0, 10);
    } else st.date = C.addDays(st.date, v * (narrow() ? 3 : 7));
    if (st.view === "month") X.setMonth(st.date);
    render();
  }
  function setView(v) {
    st.view = v;
    saveSt();
    if (v === "month") X.setMonth(st.date);
    render();
  }
  function goDay(d) {
    st.date = d;
    st.view = "day";
    saveSt();
    render();
    const b = $("#klMain .kl-body");
    if (b) b.scrollTop = 7.5 * HH;
  }

  /* ---------------- unos i izmena ---------------- */

  let ed = null;
  function dlg() {
    let o = $("#klDlg");
    if (!o) {
      o = document.createElement("div");
      o.id = "klDlg";
      o.className = "scrim kl-scrim";
      o.hidden = true;
      o.innerHTML = `<form class="sheet kl-sheet" novalidate></form>`;
      document.body.appendChild(o);
      o.addEventListener("mousedown", (e) => {
        if (e.target === o) closeDlg();
      });
    }
    return o;
  }
  function openDlg(html) {
    const o = dlg();
    $("form", o).innerHTML = html;
    o.hidden = false;
    requestAnimationFrame(() => o.classList.add("open"));
    return $("form", o);
  }
  function closeDlg() {
    const o = $("#klDlg");
    if (!o || o.hidden) return;
    o.classList.remove("open");
    ed = null;
    setTimeout(() => {
      if (!o.classList.contains("open")) o.hidden = true;
    }, 260);
  }
  const REM = [
    [0, "Bez podsetnika"],
    [10, "10 min pre"],
    [30, "30 min pre"],
    [60, "1 h pre"],
    [1440, "1 dan pre"],
  ];
  function repOf(master) {
    const out = {
      rep: "none",
      iv: 1,
      unit: "WEEKLY",
      days: [],
      endK: "never",
      until: "",
      count: 10,
    };
    if (!master || !master.rrule) return out;
    let r;
    try {
      r = C.parseRule(master.rrule);
    } catch (e) {
      return Object.assign(out, { rep: "keep" });
    }
    const sd = master.allDay ? master.date : master.start.slice(0, 10),
      wd = C.dow(C.dn(sd)),
      md = +sd.slice(8);
    const days = r.byday.filter((b) => !b.n).map((b) => b.wd);
    const plain = !r.count && !r.until && r.interval === 1 && !r.bymonth.length;
    if (plain && r.freq === "DAILY" && !days.length) out.rep = "daily";
    else if (
      plain &&
      r.freq === "WEEKLY" &&
      days.length === 1 &&
      days[0] === wd
    )
      out.rep = "weekly";
    else if (
      plain &&
      r.freq === "WEEKLY" &&
      days.length === 5 &&
      [1, 2, 3, 4, 5].every((x) => days.includes(x))
    )
      out.rep = "workdays";
    else if (
      plain &&
      r.freq === "MONTHLY" &&
      r.bymonthday.length === 1 &&
      r.bymonthday[0] === md &&
      !r.byday.length
    )
      out.rep = "monthly";
    else if (
      ["DAILY", "WEEKLY", "MONTHLY"].includes(r.freq) &&
      !r.byday.some((b) => b.n) &&
      !r.bymonth.length &&
      (r.freq !== "MONTHLY" ||
        (r.bymonthday.length <= 1 &&
          (!r.bymonthday.length || r.bymonthday[0] === md)))
    )
      Object.assign(out, { rep: "custom", iv: r.interval, unit: r.freq, days });
    else out.rep = "keep";
    if (r.until) Object.assign(out, { endK: "until", until: r.until });
    if (r.count) Object.assign(out, { endK: "count", count: r.count });
    return out;
  }
  /* o: { id?, inst?, date?, from?, to?, allDay? } */
  function openEditor(o) {
    if (!live()) return;
    o = o || {};
    const m = my(),
      pc = pcfg(m);
    const master = o.id
      ? S.cal.find((x) => x.id === o.id && x.owner === m)
      : null;
    if (o.id && !master) return;
    const isSeries = !!(master && master.rrule);
    const isExc = !!(master && master.recurringEventId);
    let date = o.date || st.date,
      from = o.from || "09:00",
      to = o.to || "10:00",
      dateTo = date,
      allDay = !!o.allDay;
    if (master) {
      allDay = !!master.allDay;
      if (allDay) {
        const span =
          C.dn(master.endDate || C.addDays(master.date, 1)) - C.dn(master.date);
        date = isSeries && o.inst ? o.inst : master.date;
        dateTo = C.addDays(date, Math.max(1, span) - 1);
      } else {
        const dur = C.wallDur(master);
        date = isSeries && o.inst ? o.inst : master.start.slice(0, 10);
        from = master.start.slice(11, 16);
        to = C.hm((C.toMin(from) + dur) % 1440);
      }
    }
    const rp = repOf(master);
    ed = {
      id: master ? master.id : null,
      master,
      inst: isSeries ? o.inst || null : null,
      isSeries,
      isExc,
      vis: master ? master.visibility || "busy_only" : pc.defaultVisibility,
      show: master ? master.showAs || "busy" : "busy",
      days: rp.days.slice(),
      invite: [],
      scope: null,
    };
    const rem =
      master && (master.reminders || [])[0] ? master.reminders[0].minutes : 0;
    const wd = C.dow(C.dn(date)),
      md = +date.slice(8);
    const seg = (k, opts, v) =>
      `<div class="kl-seg" data-klseg="${k}">${opts.map(([val, l]) => `<button type="button" data-v="${val}" aria-pressed="${v === val}">${l}</button>`).join("")}</div>`;
    const repOpts = [
      ["none", "Ne ponavlja se"],
      ["daily", "Svaki dan"],
      ["weekly", `Svake nedelje, ${C.WD_LONG[wd - 1]}`],
      ["workdays", "Svakog radnog dana"],
      ["monthly", `Mesečno, ${md}.`],
      ["custom", "Prilagođeno…"],
    ];
    if (rp.rep === "keep")
      repOpts.unshift(["keep", C.describeRule(master.rrule, date)]);
    const f =
      openDlg(`<div class="kl-edh"><h3>${master ? "Obaveza" : "Nova obaveza"}</h3><button type="button" class="kl-x" data-klx aria-label="Zatvori">${I.x}</button></div>
      <div class="kl-body2">
      <input name="title" class="kl-ti" placeholder="Naslov" maxlength="300" autocomplete="off" value="${esc(master ? master.title || "" : o.title || "")}">
      <label class="kl-chk"><input type="checkbox" name="allDay"${allDay ? " checked" : ""}><span>Ceo dan</span></label>
      <div class="kl-when">
        <input type="date" name="date" value="${date}" aria-label="Datum">
        <span class="kl-tm"><input type="time" name="from" value="${from}" step="300" aria-label="Od"><i>–</i><input type="time" name="to" value="${to}" step="300" aria-label="Do"></span>
        <span class="kl-adt"><i>–</i><input type="date" name="dateTo" value="${dateTo}" aria-label="Do datuma"></span>
      </div>
      <label class="kl-f${isExc ? " kl-hide" : ""}"><span>Ponavljanje</span><select name="rep">${repOpts.map(([v, l]) => `<option value="${v}"${rp.rep === v ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <div class="kl-cust"${rp.rep === "custom" ? "" : " hidden"}>
        <div class="kl-cr"><span>Svakih</span><input type="number" name="iv" min="1" max="99" value="${rp.iv}"><select name="unit"><option value="DAILY"${rp.unit === "DAILY" ? " selected" : ""}>dana</option><option value="WEEKLY"${rp.unit === "WEEKLY" ? " selected" : ""}>nedelja</option><option value="MONTHLY"${rp.unit === "MONTHLY" ? " selected" : ""}>meseci</option></select></div>
        <div class="kl-wds">${C.WD_SR.map((w, i) => `<button type="button" data-klwd="${i + 1}" aria-pressed="${rp.days.includes(i + 1)}">${w}</button>`).join("")}</div>
        <div class="kl-cr"><span>Kraj</span><select name="endK"><option value="never"${rp.endK === "never" ? " selected" : ""}>nikad</option><option value="until"${rp.endK === "until" ? " selected" : ""}>do datuma</option><option value="count"${rp.endK === "count" ? " selected" : ""}>posle</option></select><input type="date" name="until" value="${rp.until || C.addDays(date, 90)}"><span class="kl-cnt"><input type="number" name="count" min="1" max="999" value="${rp.count}"> puta</span></div>
      </div>
      <div class="kl-f"><span>Privatnost</span>${seg(
        "vis",
        [
          ["busy_only", "Zauzet (bez detalja)"],
          ["team", "Tim vidi detalje"],
          ["private_hidden", "Samo za mene (ne blokira)"],
        ],
        ed.vis,
      )}</div>
      <details class="kl-more"${master && (master.description || master.location || master.showAs !== "busy" || rem) ? " open" : ""}><summary>Više opcija</summary>
        <textarea name="desc" rows="3" placeholder="Opis">${esc(master ? master.description || "" : "")}</textarea>
        <input name="loc" placeholder="Lokacija" value="${esc(master ? master.location || "" : "")}" autocomplete="off">
        <div class="kl-f"><span>Prikaži kao</span>${seg(
          "show",
          [
            ["busy", "Zauzet"],
            ["tentative", "Možda"],
            ["free", "Slobodan"],
          ],
          ed.show,
        )}</div>
        <label class="kl-f"><span>Podsetnik</span><select name="rem">${REM.map(([v, l]) => `<option value="${v}"${rem === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>
        ${
          master
            ? ""
            : `<div class="kl-f"><span>Pozvani</span><div class="kl-ppl">${TEAM.filter(
                (u) => u.id !== m,
              )
                .map(
                  (u) =>
                    `<button type="button" data-klinv="${u.id}" aria-pressed="false" style="--pc:${colOf(u.id)}"><img src="${esc(imgOf(u.id))}" alt="">${esc(u.name)}</button>`,
                )
                .join("")}</div></div>`
        }
      </details>
      <div class="kl-warn" hidden></div>
      <p class="kl-err" role="alert"></p>
      </div>
      <div class="kl-scope" hidden></div>
      <div class="kl-foot">${master ? `<button type="button" class="pill danger" data-kldel>Obriši</button>` : ""}<span></span><button type="button" class="pill" data-klx>Otkaži</button><button type="submit" class="pill solid">Sačuvaj</button></div>`);
    ed.form = f;
    syncForm();
    setTimeout(() => {
      try {
        f.title.focus({ preventScroll: true });
        if (!master) f.title.select();
      } catch (e) {}
    }, 40);
  }
  function syncForm() {
    const f = ed && ed.form;
    if (!f) return;
    const ad = f.allDay.checked;
    $(".kl-tm", f).hidden = ad;
    $(".kl-adt", f).hidden = !ad;
    const rep = f.rep.value;
    $(".kl-cust", f).hidden = rep !== "custom";
    $(".kl-wds", f).hidden = f.unit.value !== "WEEKLY";
    f.until.hidden = f.endK.value !== "until";
    $(".kl-cnt", f).hidden = f.endK.value !== "count";
    const d = f.date.value;
    if (C.isDate(d)) {
      const wd = C.dow(C.dn(d)),
        md = +d.slice(8);
      const o1 = $('option[value="weekly"]', f.rep),
        o2 = $('option[value="monthly"]', f.rep);
      if (o1) o1.textContent = `Svake nedelje, ${C.WD_LONG[wd - 1]}`;
      if (o2) o2.textContent = `Mesečno, ${md}.`;
    }
  }
  function ruleOf(f, d) {
    const sd = d.allDay ? d.date : d.start.slice(0, 10),
      wd = C.dow(C.dn(sd)),
      md = +sd.slice(8);
    switch (f.rep.value) {
      case "daily":
        return "FREQ=DAILY";
      case "weekly":
        return "FREQ=WEEKLY;BYDAY=" + C.WD[wd - 1];
      case "workdays":
        return "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR";
      case "monthly":
        return "FREQ=MONTHLY;BYMONTHDAY=" + md;
      case "keep":
        return ed.master ? ed.master.rrule : "";
      case "custom": {
        const unit = f.unit.value,
          iv = Math.max(1, Math.min(99, +f.iv.value || 1));
        let r = "FREQ=" + unit + (iv > 1 ? ";INTERVAL=" + iv : "");
        if (unit === "WEEKLY")
          r +=
            ";BYDAY=" +
            (ed.days.length ? ed.days : [wd])
              .sort()
              .map((x) => C.WD[x - 1])
              .join(",");
        if (unit === "MONTHLY") r += ";BYMONTHDAY=" + md;
        if (f.endK.value === "until" && C.isDate(f.until.value))
          r += ";UNTIL=" + f.until.value.replace(/-/g, "");
        if (f.endK.value === "count")
          r += ";COUNT=" + Math.max(1, Math.min(999, +f.count.value || 1));
        return r;
      }
      default:
        return "";
    }
  }
  function formData() {
    const f = ed.form,
      d = {
        title: f.title.value.trim(),
        allDay: f.allDay.checked,
        visibility: ed.vis,
        showAs: ed.show,
        description: f.desc.value.trim() || null,
        location: f.loc.value.trim() || null,
        tz: (ed.master && ed.master.tz) || pcfg(my()).tz,
      };
    const date = f.date.value;
    if (d.allDay) {
      d.date = date;
      const to =
        C.isDate(f.dateTo.value) && f.dateTo.value >= date
          ? f.dateTo.value
          : date;
      d.endDate = C.isDate(date) ? C.addDays(to, 1) : "";
    } else {
      d.start = date + "T" + f.from.value;
      d.end =
        (f.to.value < f.from.value && C.isDate(date)
          ? C.addDays(date, 1)
          : date) +
        "T" +
        f.to.value;
    }
    d.rrule = ed.isExc ? "" : ruleOf(f, d);
    const rem = +f.rem.value;
    d.reminders = rem ? [{ method: "telegram", minutes: rem }] : [];
    return d;
  }
  const clean = (x) => {
    const o = Object.assign({}, x);
    delete o.id;
    delete o.v;
    return o;
  };
  const excOf = (id) =>
    S.cal.filter((x) => x.recurringEventId === id && x.owner === my());
  function fullDoc(base, d) {
    const o = Object.assign({}, base, d);
    if (d.allDay) {
      delete o.start;
      delete o.end;
    } else {
      delete o.date;
      delete o.endDate;
    }
    return o;
  }
  /* izmena cele serije: datum početka ostaje, menjaju se vreme i ostalo */
  function allPatch(d) {
    const ms = ed.master,
      o = Object.assign({}, d);
    if (d.allDay) {
      const span = C.dn(d.endDate) - C.dn(d.date),
        d0 = ms.allDay ? ms.date : ms.start.slice(0, 10);
      o.date = d0;
      o.endDate = C.addDays(d0, span);
    } else {
      const d0 = ms.allDay ? ms.date : ms.start.slice(0, 10),
        dur = Math.round(
          (C.localToMs(d.end, "UTC") - C.localToMs(d.start, "UTC")) / MIN,
        );
      o.start = d0 + d.start.slice(10);
      o.end = C.msToLocal(C.localToMs(o.start, "UTC") + dur * MIN, "UTC");
    }
    o.exdate = ms.exdate || [];
    return o;
  }
  /* hipotetička obaveza posle izmene (za upozorenje pre upisa) */
  function hypo(d, scope) {
    const m = my();
    if (!ed.id) return Object.assign({}, d, { id: "__new", owner: m });
    if (!ed.isSeries || !ed.inst)
      return fullDoc(Object.assign({}, ed.master), d);
    if (scope === "this")
      return Object.assign({}, d, { id: "__exc", owner: m, rrule: "" });
    if (scope === "all")
      return fullDoc(Object.assign({}, ed.master), allPatch(d));
    return Object.assign({}, d, { id: "__new", owner: m });
  }
  function preview(doc) {
    if (doc.showAs === "free" || doc.visibility === "private_hidden") return [];
    const m = my(),
      acked = new Set(
        S.calConflicts
          .filter(
            (c) =>
              c.person === m &&
              (c.status === "acknowledged" || c.status === "dismissed"),
          )
          .map((c) => c.id),
      );
    return C.conflictsOfEvent(C.normPersonal(doc), src()).filter(
      (c) =>
        c.person === m && !acked.has(C.conflictId(m, c.date, doc.id, c.inst)),
    );
  }
  function err(msg) {
    const e = $(".kl-err", ed.form);
    e.textContent = msg || "";
    if (msg) X.shake(ed.form);
  }
  async function submit(force) {
    if (!ed) return;
    err("");
    let d;
    try {
      d = C.validate(formData(), pcfg(my()).tz);
    } catch (e) {
      return err(e.message);
    }
    if (!ed.id && ed.invite.length) return saveMeeting(d);
    if (ed.isSeries && ed.inst && !ed.scope) return askScope("save");
    if (!force) {
      const cf = preview(hypo(d, ed.scope));
      if (cf.length) return warn(cf);
    }
    await write(d, force);
  }
  function warn(cf) {
    const w = $(".kl-warn", ed.form);
    const byDay = new Map();
    cf.forEach((c) => byDay.has(c.date) || byDay.set(c.date, c));
    const l = [...byDay.values()];
    const txt =
      l.length === 1
        ? `Tog dana od ${C.msToHm(l[0].shootStart, TZ)} do ${C.msToHm(l[0].shootEnd, TZ)} imaš snimanje (${esc(l[0].clients.map(clientNm).join(", ") || "Skeylo")}).`
        : `Preklapa se sa ${l.length} snimanja: ${l
            .slice(0, 4)
            .map(
              (c) =>
                `${esc(dayLbl(c.date))} ${hmr(c.shootStart, c.shootEnd)} (${esc(c.clients.map(clientNm).join(", ") || "Skeylo")})`,
            )
            .join(", ")}${l.length > 4 ? "…" : ""}.`;
    w.innerHTML = `<div class="kl-wt">${I.film}<p>${txt} Snimanje ima prednost. Želiš li ipak da upišeš obavezu?</p></div><div class="kl-wb"><button type="button" class="pill solid" data-klforce>Upiši svejedno</button><button type="button" class="pill" data-klother>Izaberi drugi termin</button></div>`;
    w.hidden = false;
    w.scrollIntoView({ block: "nearest" });
  }
  function askScope(kind) {
    const sc = $(".kl-scope", ed.form);
    sc.innerHTML = `<h4>${kind === "del" ? "Brisanje ponavljajuće obaveze" : "Izmena ponavljajuće obaveze"}</h4>
      <button type="button" class="kl-sc" data-klscope="this" data-k="${kind}">Samo ovaj termin</button>
      <button type="button" class="kl-sc" data-klscope="this_and_following" data-k="${kind}">Ovaj i sledeći</button>
      <button type="button" class="kl-sc" data-klscope="all" data-k="${kind}">Svi termini</button>
      <button type="button" class="pill" data-klscback>Nazad</button>`;
    sc.hidden = false;
    $(".kl-body2", ed.form).hidden = true;
    $(".kl-foot", ed.form).hidden = true;
  }
  function backScope() {
    $(".kl-scope", ed.form).hidden = true;
    $(".kl-body2", ed.form).hidden = false;
    $(".kl-foot", ed.form).hidden = false;
    ed.scope = null;
  }
  /* upis operacija nad kolekcijom cal, sa snimkom za "Poništi" */
  async function apply(ops) {
    const m = my(),
      now = Date.now();
    const ids = [
      ...ops.set.map((x) => x.id),
      ...ops.patch.map((x) => x.id),
      ...ops.del,
    ];
    const before = new Map(
      ids.map((id) => [id, S.cal.find((x) => x.id === id)]),
    );
    for (const x of ops.set)
      await api.set(
        "cal",
        x.id,
        Object.assign(clean(x.data), {
          owner: m,
          privateTo: m,
          createdBy: m,
          createdAt: now,
          updatedAt: now,
          via: "web",
          order: now,
        }),
      );
    for (const x of ops.patch)
      await api.upd("cal", x.id, Object.assign({}, x.data, { updatedAt: now }));
    for (const id of ops.del) await api.del("cal", id);
    const undo = async () => {
      for (const [id, b] of before) {
        if (b) await api.set("cal", id, clean(b));
        else await api.del("cal", id).catch(() => {});
      }
    };
    return {
      ids: ops.set.map((x) => x.id).concat(ops.patch.map((x) => x.id)),
      undo,
    };
  }
  async function write(d, force) {
    const m = my(),
      now = Date.now(),
      f = ed.form;
    const btn = $('[type="submit"]', f);
    if (btn) btn.disabled = true;
    try {
      let res;
      if (!ed.id) {
        const id = newId();
        res = await apply({ set: [{ id, data: d }], patch: [], del: [] });
      } else if (!ed.isSeries || !ed.inst || ed.scope === "all") {
        const data = ed.isSeries && ed.scope === "all" ? allPatch(d) : d;
        const full = fullDoc(clean(ed.master), data);
        full.updatedAt = now;
        const before = clean(ed.master);
        await api.set("cal", ed.id, full);
        res = { ids: [ed.id], undo: () => api.set("cal", ed.id, before) };
      } else {
        const patch = Object.assign({}, d);
        if (ed.scope === "this") {
          delete patch.rrule;
          delete patch.exdate;
          delete patch.rdate;
        } else if (patch.rrule === ed.master.rrule) delete patch.rrule;
        const ops = C.seriesOps(
          Object.assign({}, ed.master),
          ed.inst,
          patch,
          ed.scope,
          excOf(ed.id),
          newId,
        );
        res = await apply(ops);
      }
      if (force) await ackAll(res.ids);
      const nm = d.title;
      closeDlg();
      toast(`„${nm}“ sačuvano`, res.undo);
    } catch (e) {
      if (btn) btn.disabled = false;
      err(e && e.code === "invalid_input" ? e.message : errMsg(e));
    }
  }
  /* "Upiši svejedno": konflikti nove obaveze odmah dobijaju status "video" */
  async function ackAll(ids) {
    const m = my(),
      s = src();
    const calls = [];
    for (const id of ids) {
      const doc = S.cal.find((x) => x.id === id);
      if (!doc) continue;
      for (const c of C.conflictsOfEvent(C.normPersonal(doc), s))
        if (c.person === m)
          calls.push(
            ack(C.conflictId(m, c.date, id, c.inst), "acknowledge", true),
          );
    }
    await Promise.all(calls);
  }
  async function ack(id, action, quiet) {
    try {
      const { error } = await window.OS.sb.rpc("cal_ack", {
        p_id: id,
        p_action: action || "acknowledge",
        p_via: "web",
      });
      if (error && !quiet) throw error;
    } catch (e) {
      if (!quiet) toast(errMsg(e));
    }
  }
  async function saveMeeting(d) {
    if (d.allDay || d.rrule)
      return err("Sastanak sa pozvanima ima početak i kraj i ne ponavlja se.");
    const m = my(),
      now = Date.now();
    const data = {
      title: d.title,
      assignees: [m, ...ed.invite],
      clientId: "skeylo",
      projectId: "",
      kind: "event",
      due: "",
      start: d.start,
      end: d.end,
      done: false,
      doneAt: null,
      createdBy: m,
      createdAt: now,
      order: now,
      rsvp: { [m]: { r: "accepted", at: now, via: "web" } },
    };
    if (d.location) data.location = d.location;
    if (d.description) data.description = d.description;
    try {
      await api.add("tasks", data);
      closeDlg();
      toast(`Sastanak zakazan: ${joinNames(data.assignees.map(nameOf))}`);
    } catch (e) {
      err(errMsg(e));
    }
  }
  async function remove(scope) {
    const m = my();
    if (ed.isSeries && ed.inst && !scope) return askScope("del");
    try {
      let undo;
      const nm = ed.master.title;
      if (!ed.isSeries || !ed.inst || scope === "all") {
        const ops = {
          set: [],
          patch: [],
          del: [ed.id, ...(ed.isSeries ? excOf(ed.id).map((x) => x.id) : [])],
        };
        undo = (await apply(ops)).undo;
      } else
        undo = (
          await apply(
            C.seriesOps(
              Object.assign({}, ed.master),
              ed.inst,
              null,
              scope,
              excOf(ed.id),
              newId,
            ),
          )
        ).undo;
      closeDlg();
      toast(`„${nm}“ obrisano`, undo);
    } catch (e) {
      err(errMsg(e));
    }
  }

  /* sastanak: odgovor na poziv */
  async function rsvp(id, r) {
    const t = S.tasks.find((x) => x.id === id),
      m = my();
    if (!t) return;
    const v = Object.assign({}, t.rsvp || {}, {
      [m]: { r, at: Date.now(), via: "web" },
    });
    try {
      await api.upd("tasks", id, { rsvp: v });
      toast(
        r === "accepted"
          ? "Prihvaćeno"
          : r === "declined"
            ? "Odbijeno"
            : "Možda",
      );
    } catch (e) {
      toast(errMsg(e));
    }
  }
  function pop(el, html) {
    closePop();
    const p = document.createElement("div");
    p.className = "kl-pop";
    p.innerHTML = html;
    document.body.appendChild(p);
    const r = el.getBoundingClientRect(),
      w = Math.min(300, window.innerWidth - 24);
    p.style.width = w + "px";
    let x = r.right + 8;
    if (x + w > window.innerWidth - 12) x = Math.max(12, r.left - w - 8);
    let y = r.top;
    const h = p.offsetHeight;
    if (y + h > window.innerHeight - 12)
      y = Math.max(12, window.innerHeight - h - 12);
    p.style.left = x + "px";
    p.style.top = y + "px";
    requestAnimationFrame(() => p.classList.add("open"));
  }
  function closePop() {
    $$(".kl-pop").forEach((p) => p.remove());
  }
  function meetPop(el, id) {
    const t = S.tasks.find((x) => x.id === id);
    if (!t) return;
    const mt = C.normMeeting(t),
      m = my();
    const r = ((mt.rsvp || {})[m] || {}).r;
    const st2 = (p) => {
      const x = ((mt.rsvp || {})[p] || {}).r;
      return x === "accepted"
        ? " ✓"
        : x === "declined"
          ? " ✕"
          : x === "tentative"
            ? " ?"
            : "";
    };
    const s = C.localToMs(mt.start, TZ),
      e = C.localToMs(mt.end, TZ);
    pop(
      el,
      `<b>${esc(mt.title)}</b><span>${esc(dayLbl(mt.start.slice(0, 10)))} ${hmr(s, e)}</span><span>${esc(joinNames(mt.attendees.map((p) => nameOf(p) + st2(p))))}</span>${t.location ? `<span>${I.pin}${esc(t.location)}</span>` : ""}
      ${
        mt.attendees.includes(m) && mt.owner !== m
          ? `<div class="kl-rsvp">${[
              ["accepted", "Prihvati"],
              ["tentative", "Možda"],
              ["declined", "Odbij"],
            ]
              .map(
                ([v, l]) =>
                  `<button type="button" data-klrsvp="${v}" data-id="${esc(id)}" aria-pressed="${r === v}">${l}</button>`,
              )
              .join("")}</div>`
          : ""
      }
      <button type="button" class="kl-lnk" data-klopentask="${esc(id)}">Otvori event</button>`,
    );
  }
  function busyPop(el, id, p, inst) {
    const b = S.calBusy.find((x) => x.id === id);
    if (!b) return;
    const ev = C.visibleTo(C.normPersonal(b), my());
    const i = C.instances(
      C.normPersonal(b),
      C.dayStart(inst, TZ) - C.DAY,
      C.dayStart(C.addDays(inst, 2), TZ),
    ).find((x) => x.inst === inst);
    pop(
      el,
      `<b>${esc(nameOf(p))} · ${esc(ev.title || "Zauzet")}</b><span>${esc(dayLbl(inst))}${i && !i.allDay ? " " + hmr(i.s, i.e) : ", ceo dan"}</span>${ev.location ? `<span>${I.pin}${esc(ev.location)}</span>` : ""}${b.showAs === "tentative" ? "<span>Možda</span>" : ""}`,
    );
  }

  /* ---------------- konflikti (moji) ---------------- */

  function cfLabel(c) {
    if (c.eventKind === "meeting") {
      const t = S.tasks.find((x) => x.id === c.eventId);
      return t ? t.title || "Sastanak" : "Sastanak";
    }
    const own = S.cal.find((x) => x.id === c.eventId);
    if (own) return own.title || "Obaveza";
    const b = S.calBusy.find((x) => x.id === c.eventId);
    return b && b.visibility === "team" && !b.masked && b.title
      ? b.title
      : "Zauzet";
  }
  function cfPanel() {
    const p = $("#klCfp");
    if (!p) return;
    if (!p.hidden) {
      p.hidden = true;
      return;
    }
    const l = S.calConflicts
      .filter(
        (c) =>
          c.person === my() && OPEN.includes(c.status) && c.date >= today(),
      )
      .sort((a, b) => a.os - b.os);
    p.innerHTML = l.length
      ? l
          .map(
            (c) => `<div class="kl-cfr${c.status === "open" ? "" : " kl-seen"}">
        <div class="kl-cft"><b>${esc(cfLabel(c))}</b><span>${esc(dayLbl(c.date))} ${hmr(c.os, c.oe)} · ${c.severity === "hard" ? "preklapa se" : "blizu"} sa snimanjem ${esc(shootLine(c))}</span></div>
        <div class="kl-cfa">${c.eventKind === "meeting" ? `<button type="button" data-klopentask="${esc(c.eventId)}">Otvori</button><button type="button" data-klrsvp="declined" data-id="${esc(c.eventId)}">Odbij</button>` : `<button type="button" data-klev="${esc(c.eventId)}" data-kli="${esc(c.inst)}">Pomeri</button><button type="button" data-klcancel="${esc(c.eventId)}" data-kli="${esc(c.inst)}">Otkaži obavezu</button>`}${c.status === "open" ? `<button type="button" data-klack="${esc(c.id)}">Video sam</button>` : `<span class="kl-st">video</span>`}</div>
      </div>`,
          )
          .join("")
      : `<div class="kl-empty">Nema konflikata.</div>`;
    p.hidden = false;
  }
  async function cancelInst(id, inst) {
    const master = S.cal.find((x) => x.id === id && x.owner === my());
    if (!master) return;
    ed = {
      id,
      master,
      inst: master.rrule ? inst : null,
      isSeries: !!master.rrule,
      isExc: !!master.recurringEventId,
    };
    try {
      const ops = master.rrule
        ? C.seriesOps(
            Object.assign({}, master),
            inst,
            null,
            "this",
            excOf(id),
            newId,
          )
        : { set: [], patch: [], del: [id] };
      const { undo } = await apply(ops);
      toast(`„${master.title}“ otkazano`, undo);
    } catch (e) {
      toast(errMsg(e));
    }
    ed = null;
  }

  /* ---------------- podešavanja ---------------- */

  function openSettings() {
    const m = my(),
      pc = pcfg(m);
    const f =
      openDlg(`<div class="kl-edh"><h3>Podešavanja kalendara</h3><button type="button" class="kl-x" data-klx aria-label="Zatvori">${I.x}</button></div>
      <div class="kl-body2">
      <div class="kl-f"><span>Radno vreme</span><span class="kl-tm"><input type="time" name="workFrom" value="${pc.workFrom}" step="900"><i>–</i><input type="time" name="workTo" value="${pc.workTo}" step="900"></span></div>
      <div class="kl-f"><span>Radni dani</span><div class="kl-wds">${C.WD_SR.map((w, i) => `<button type="button" data-klwd2="${i + 1}" aria-pressed="${pc.workDays.includes(i + 1)}">${w}</button>`).join("")}</div></div>
      <div class="kl-f"><span>Nova obaveza je</span><div class="kl-seg" data-klseg="dvis">${[
        ["busy_only", "Zauzet (bez detalja)"],
        ["team", "Tim vidi detalje"],
        ["private_hidden", "Samo za mene"],
      ]
        .map(
          ([v, l]) =>
            `<button type="button" data-v="${v}" aria-pressed="${pc.defaultVisibility === v}">${l}</button>`,
        )
        .join("")}</div></div>
      <div class="kl-f"><span>Tihi sati</span><span class="kl-tm"><input type="time" name="quietFrom" value="${pc.quietFrom}" step="900"><i>–</i><input type="time" name="quietTo" value="${pc.quietTo}" step="900"></span></div>
      <label class="kl-chk"><input type="checkbox" name="mcpWrite"${pc.mcpWrite ? " checked" : ""}><span>AI agent sme da upisuje i menja moj kalendar</span></label>
      <p class="kl-err" role="alert"></p>
      </div>
      <div class="kl-foot"><span></span><button type="button" class="pill" data-klx>Otkaži</button><button type="submit" class="pill solid">Sačuvaj</button></div>`);
    ed = {
      settings: true,
      form: f,
      dvis: pc.defaultVisibility,
      wdays: pc.workDays.slice(),
    };
  }
  async function saveSettings() {
    const f = ed.form,
      m = my();
    if (f.workTo.value <= f.workFrom.value)
      return err("Kraj radnog vremena mora biti posle početka.");
    if (!ed.wdays.length) return err("Izaberi bar jedan radni dan.");
    const prev = cfgDoc(m) || {};
    const data = Object.assign(clean(prev), {
      tz: prev.tz || TZ,
      workFrom: f.workFrom.value,
      workTo: f.workTo.value,
      workDays: ed.wdays.slice().sort(),
      defaultVisibility: ed.dvis,
      quietFrom: f.quietFrom.value || "22:00",
      quietTo: f.quietTo.value || "08:00",
      mcpWrite: f.mcpWrite.checked,
      order: 0,
    });
    try {
      await api.set("calCfg", m, data);
      closeDlg();
      toast("Podešavanja sačuvana");
    } catch (e) {
      err(errMsg(e));
    }
  }
  function openTeamSettings() {
    const t = tcfg();
    const f =
      openDlg(`<div class="kl-edh"><h3>Snimanja i ekipa</h3><button type="button" class="kl-x" data-klx aria-label="Zatvori">${I.x}</button></div>
      <div class="kl-body2">
      <div class="kl-f"><span>Podrazumevana ekipa</span><div class="kl-ppl">${TEAM.map((u) => `<button type="button" data-klcrewdef="${u.id}" aria-pressed="${t.defaultCrew.includes(u.id)}" style="--pc:${colOf(u.id)}"><img src="${esc(imgOf(u.id))}" alt="">${esc(u.name)}</button>`).join("")}</div></div>
      <div class="kl-f"><span>Dan snimanja</span><span class="kl-tm"><input type="time" name="dayFrom" value="${t.dayFrom}" step="900"><i>–</i><input type="time" name="dayTo" value="${t.dayTo}" step="900"></span></div>
      <label class="kl-f"><span>Buffer oko snimanja</span><select name="buf">${[0, 15, 30, 45, 60, 90, 120].map((v) => `<option value="${v}"${t.bufferMin === v ? " selected" : ""}>${v ? v + " min" : "bez"}</option>`).join("")}</select></label>
      <div class="kl-f"><span>Dani za snimanje</span><div class="kl-wds">${C.WD_SR.map((w, i) => `<button type="button" data-klsd="${i + 1}" aria-pressed="${t.shootDays.includes(i + 1)}">${w}</button>`).join("")}</div></div>
      <p class="kl-err" role="alert"></p>
      </div>
      <div class="kl-foot"><span></span><button type="button" class="pill" data-klx>Otkaži</button><button type="submit" class="pill solid">Sačuvaj</button></div>`);
    ed = {
      team: true,
      form: f,
      crew: t.defaultCrew.slice(),
      sdays: t.shootDays.slice(),
    };
  }
  async function saveTeam() {
    const f = ed.form;
    if (!ed.crew.length) return err("Ekipa ima bar jednu osobu.");
    if (f.dayTo.value <= f.dayFrom.value)
      return err("Kraj dana snimanja mora biti posle početka.");
    const prev = cfgDoc("team") || {};
    const data = Object.assign(clean(prev), {
      defaultCrew: ed.crew.slice(),
      dayFrom: f.dayFrom.value,
      dayTo: f.dayTo.value,
      bufferMin: +f.buf.value,
      shootDays: (ed.sdays.length ? ed.sdays : [1, 2, 3, 4, 5, 6])
        .slice()
        .sort(),
      organizer: prev.organizer || "nina",
      order: 0,
    });
    try {
      await api.set("calCfg", "team", data);
      closeDlg();
      toast("Sačuvano");
    } catch (e) {
      err(errMsg(e));
    }
  }

  /* ---------------- Cockpit: Ekipa ---------------- */

  const ck = {
    date: null,
    n: 7,
    crew: null,
    dur: 360,
    sugg: null,
    sel: null,
    msg: "",
  };
  const ckCrew = () => ck.crew || tcfg().defaultCrew.slice();
  const H0 = 7,
    H1 = 22;
  const pct = (min) =>
    (((min - H0 * 60) / ((H1 - H0) * 60)) * 100).toFixed(3) + "%";
  const STAT = {
    free: ["🟢", "Slobodan ceo dan", "kl-s-free"],
    partially_busy: ["🟡", "Delimično zauzet", "kl-s-part"],
    mostly_busy: ["🔴", "Zauzet većinu dana", "kl-s-busy"],
    has_shoot: ["🎬", "Već ima snimanje", "kl-s-shoot"],
  };
  function fbRow(p, d, s) {
    const ws = C.dayStart(d, TZ),
      we = C.dayStart(C.addDays(d, 1), TZ),
      m = my();
    const pc = pcfg(p),
      wd = C.dow(C.dn(d));
    const off = !pc.workDays.includes(wd)
      ? [[H0 * 60, H1 * 60]]
      : [
          [H0 * 60, C.toMin(pc.workFrom)],
          [C.toMin(pc.workTo), H1 * 60],
        ];
    const clip = (a) => Math.max(H0 * 60, Math.min(H1 * 60, a));
    const bl = C.busyOf(p, ws, we, s, { drafts: true })
      .map((x) => {
        const a = clip(x.s <= ws ? 0 : wmin(x.s)),
          b = clip(x.e >= we ? 1440 : wmin(x.e));
        if (b <= a) return "";
        let cls = "kl-b-" + x.type,
          lbl = "",
          sty = "";
        if (x.type === "shoot") {
          lbl = x.shoot.clients.map(clientNm).join(", ") || "Snimanje";
          sty = `--c:${clientCol(x.shoot.clients[0])}`;
          if (!x.shoot.done) cls += " kl-draft";
        } else if (x.type === "buffer") lbl = "";
        else {
          const v = C.visibleTo(x.ev, m) || {};
          lbl = x.kind === "meeting" ? x.ev.title : v.title || "Zauzet";
        }
        const tip = `${nameOf(p)} · ${lbl || "buffer"} ${C.hm(a)}–${C.hm(b)}`;
        return `<i class="kl-b ${cls}" style="left:${pct(a)};width:calc(${pct(b)} - ${pct(a)});${sty}" title="${esc(tip)}">${b - a >= 50 ? esc(lbl) : ""}</i>`;
      })
      .join("");
    return `<div class="kl-fbr" data-klfb="${d}" data-p="${p}"><span class="kl-fbn" style="--pc:${colOf(p)}"><img src="${esc(imgOf(p))}" alt="">${esc(nameOf(p))}</span><div class="kl-fbt">${off
      .filter(([a, b]) => b > a)
      .map(
        ([a, b]) =>
          `<i class="kl-offw" style="left:${pct(Math.max(a, H0 * 60))};width:calc(${pct(Math.min(b, H1 * 60))} - ${pct(Math.max(a, H0 * 60))})"></i>`,
      )
      .join("")}${bl}</div></div>`;
  }
  function allFree(d, crew, s) {
    const ws = C.dayStart(d, TZ),
      we = C.dayStart(C.addDays(d, 1), TZ);
    const busy = C.merge(
      crew.flatMap((p) =>
        C.busyOf(p, ws, we, s, { includeBuffers: false }).filter(
          (x) => x.type !== "buffer",
        ),
      ),
    );
    const win = [
      C.localToMs(d + "T" + C.hm(H0 * 60), TZ),
      C.localToMs(d + "T" + C.hm(H1 * 60), TZ),
    ];
    return C.minus(win, busy).map(([a, b]) => [
      wmin(a),
      b >= win[1] ? H1 * 60 : wmin(b),
    ]);
  }
  function ckHTML() {
    if (!ck.date) ck.date = today();
    const s = src(),
      crew = ckCrew(),
      ds = Array.from({ length: ck.n }, (_, i) => C.addDays(ck.date, i));
    const hrs = [];
    for (let h = H0; h <= H1; h += narrow() ? 3 : 1)
      hrs.push(
        `<span style="left:${pct(h * 60)}">${String(h).padStart(2, "0")}</span>`,
      );
    const grid = ds
      .map((d) => {
        const free = allFree(d, crew, s);
        const sel =
          ck.sel && ck.sel.d === d
            ? `<i class="kl-fsel" style="left:${pct(ck.sel.a)};width:calc(${pct(ck.sel.b)} - ${pct(ck.sel.a)})"></i>`
            : "";
        return `<div class="kl-fbd"><div class="kl-fbh">${esc(dayLbl(d))}</div>${crew.map((p) => fbRow(p, d, s)).join("")}<div class="kl-fbr kl-fball" data-klfb="${d}"><span class="kl-fbn">Svi slobodni</span><div class="kl-fbt">${free
          .filter(([a, b]) => b > a)
          .map(
            ([a, b]) =>
              `<i class="kl-b kl-b-free" style="left:${pct(a)};width:calc(${pct(b)} - ${pct(a)})" title="${C.hm(a)}–${C.hm(b)}"></i>`,
          )
          .join("")}${sel}</div></div></div>`;
      })
      .join("");
    const stat = ds
      .map((d) => {
        const row = crew
          .map((p) => {
            const r = C.dayStatus(p, d, s, { drafts: true }),
              [e, l, cls] = STAT[r.status];
            const iv = C.merge(
              r.busy.filter((x) => x.type === "busy" || x.type === "tentative"),
            ).map(([a, b]) => hmr(a, b));
            return `<div class="kl-stp ${cls}"><span>${e}</span><b>${esc(nameOf(p))}</b><small>${r.status === "has_shoot" ? esc(l) : r.status === "free" ? esc(l) : esc(l) + (iv.length ? ": zauzet " + esc(iv.join(", ")) : "")}</small></div>`;
          })
          .join("");
        return `<div class="kl-std"><div class="kl-sth">${esc(dayLbl(d))}</div>${row}</div>`;
      })
      .join("");
    const sugg = ck.sugg
      ? `<div class="kl-sug">${
          ck.sugg.length
            ? ck.sugg
                .map(
                  (x, i) =>
                    `<button type="button" class="kl-sgi${x.hard ? " kl-sgh" : x.soft ? " kl-sgs" : ""}" data-klsug="${i}"><b>${esc(dayLbl(x.date))} ${hmr(x.start, x.end)}</b><span>${esc(x.note)}</span></button>`,
                )
                .join("")
            : `<div class="kl-empty">Nema slobodnog termina u ovom periodu.</div>`
        }</div>`
      : "";
    const mk = ck.sel ? mkHTML() : "";
    return `<div class="cksec"><h2>Ekipa</h2><button type="button" class="kl-ib kl-ckset" data-klteam aria-label="Snimanja i ekipa" title="Snimanja i ekipa">${I.gear}</button></div>
      <div class="kl-ckbar">
        <div class="kl-ckd"><button type="button" data-klckn="-1" aria-label="Nazad">${I.l}</button><input type="date" data-klckdate value="${ck.date}" aria-label="Od datuma"><button type="button" data-klckn="1" aria-label="Napred">${I.r}</button></div>
        <div class="kl-vw">${[1, 3, 7, 14].map((n) => `<button type="button" data-klckr="${n}" aria-selected="${ck.n === n}">${n === 1 ? "1 dan" : n + " dana"}</button>`).join("")}</div>
        <div class="kl-ppl">${TEAM.map((u) => `<button type="button" data-klckp="${u.id}" aria-pressed="${crew.includes(u.id)}" style="--pc:${colOf(u.id)}"><img src="${esc(imgOf(u.id))}" alt="">${esc(u.name)}</button>`).join("")}</div>
        <select data-klckdur aria-label="Trajanje snimanja">${[120, 180, 240, 300, 360, 480, 600].map((v) => `<option value="${v}"${ck.dur === v ? " selected" : ""}>${v / 60} h</option>`).join("")}</select>
        <button type="button" class="pill solid" data-klsuggest>${I.spark}Predloži termine</button>
      </div>
      ${sugg}${mk}
      <div class="kl-ckmain">
        <div class="kl-fb"><div class="kl-fbhr"><span class="kl-fbn"></span><div class="kl-fbt">${hrs.join("")}</div></div>${grid}</div>
        <aside class="kl-stat"><h4>Da li je ekipa slobodna?</h4>${stat}</aside>
      </div>`;
  }
  function selConflicts(d, a, b) {
    const s = src(),
      crew = ckCrew(),
      m = my();
    const w0 = C.localToMs(d + "T" + C.hm(a), TZ),
      w1 =
        C.localToMs(d + "T" + C.hm(Math.min(b, 1439)), TZ) +
        (b >= 1440 ? MIN : 0);
    const out = [];
    for (const p of crew)
      for (const x of C.busyOf(p, w0, w1, s, { includeBuffers: false }))
        if (
          x.s < w1 &&
          x.e > w0 &&
          (x.type === "busy" || x.type === "tentative" || x.type === "shoot")
        )
          out.push({
            p,
            lbl:
              x.type === "shoot"
                ? C.shootLabel(s, x.shoot)
                : x.kind === "meeting"
                  ? x.ev.title
                  : (C.visibleTo(x.ev, m) || {}).title || "Zauzet",
            s: x.s,
            e: x.e,
            soft: x.type === "tentative",
            shoot: x.type === "shoot",
          });
    return out;
  }
  function mkHTML() {
    const { d, a, b } = ck.sel,
      cf = selConflicts(d, a, b);
    const ppl = [
      ...new Set(cf.filter((x) => !x.shoot).map((x) => nameOf(x.p))),
    ];
    const two = cf.filter((x) => x.shoot);
    return `<div class="kl-mk"><div class="kl-mkh"><b>Snimanje ${esc(dayLbl(d))} ${C.hm(a)}–${C.hm(b)}</b><span>${esc(joinNames(ckCrew().map(nameOf)))}</span></div>
      ${cf.length ? `<p class="kl-mkw">${I.warn}<span>Ovo snimanje se preklapa sa: ${cf.map((x) => `${esc(nameOf(x.p))}, ‘${esc(x.lbl)}’ ${hmr(x.s, x.e)}${x.soft ? " (možda)" : ""}`).join("; ")}.</span></p>${ppl.length ? `<p class="kl-mks">Snimanje ima prednost. ${esc(joinNames(ppl))} ${ppl.length > 1 ? "će dobiti obaveštenje" : "će dobiti obaveštenje"}.</p>` : ""}${two.length ? `<p class="kl-mks">Isti ljudi već imaju snimanje tog dana.</p>` : ""}` : `<p class="kl-mks">Svi slobodni.</p>`}
      ${cf.some((x) => !x.shoot) ? `<input class="kl-mkm" data-klmkmsg placeholder="Poruka pogođenima" maxlength="300" value="${esc(ck.msg)}">` : ""}
      <div class="kl-mkb"><button type="button" class="pill" data-klmkx>Otkaži</button><button type="button" class="pill solid" data-klmk>${I.film}Napravi snimanje</button></div></div>`;
  }
  function renderCK() {
    const el = $("#klCk");
    if (!el || $("#cockpit").hidden) return;
    if (!live()) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    if (ckDrag) return;
    const sl = $(".kl-fb", el) ? $(".kl-fb", el).scrollLeft : 0;
    const act =
      document.activeElement &&
      document.activeElement.matches &&
      document.activeElement.matches("[data-klmkmsg]");
    el.innerHTML = ckHTML();
    if ($(".kl-fb", el)) $(".kl-fb", el).scrollLeft = sl;
    if (act) {
      const i = $("[data-klmkmsg]", el);
      if (i) {
        i.focus();
        i.setSelectionRange(i.value.length, i.value.length);
      }
    }
    renderCKcf();
  }
  function renderCKcf() {
    const el = $("#klCkCf");
    if (!el) return;
    const t = today(),
      end = C.addDays(t, 30),
      from = C.addDays(t, -7);
    const l = S.calConflicts
      .filter(
        (c) =>
          c.date >= t &&
          c.date <= end &&
          (OPEN.includes(c.status) || (c.resolvedAt && c.date >= from)),
      )
      .sort((a, b) => a.person.localeCompare(b.person) || a.os - b.os);
    if (!l.length) {
      el.innerHTML = "";
      el.hidden = true;
      return;
    }
    el.hidden = false;
    const stTxt = (c) =>
      c.status.startsWith("resolved")
        ? "rešeno"
        : c.status === "acknowledged"
          ? "video"
          : c.status === "dismissed"
            ? "ostavlja"
            : c.notifiedAt
              ? c.notifiedVia === "telegram"
                ? "obavešten"
                : "obavešten u OS-u"
              : "čeka";
    const by = {};
    l.forEach((c) => (by[c.person] = by[c.person] || []).push(c));
    el.innerHTML = `<div class="cksec"><h2>Otvoreni konflikti</h2><span class="cnt">${l.filter((c) => c.status === "open").length}</span></div>
      <div class="kl-ocf">${Object.keys(by)
        .map(
          (p) =>
            `<div class="kl-ocp"><div class="kl-ocn" style="--pc:${colOf(p)}"><img src="${esc(imgOf(p))}" alt="">${esc(nameOf(p))}</div>${by[
              p
            ]
              .map(
                (c) =>
                  `<button type="button" class="kl-ocr kl-o-${c.status.startsWith("resolved") ? "ok" : c.status}${c.severity === "soft" ? " kl-soft" : ""}" data-klshoot="${c.date}"><span>${esc(dayLbl(c.date))}</span><b>${esc(cfLabel(c))} ${hmr(c.os, c.oe)}</b><em>${c.after ? "upisao posle snimanja · " : ""}${c.severity === "hard" ? "" : "blizu snimanja · "}${stTxt(c)}</em></button>`,
              )
              .join("")}</div>`,
        )
        .join("")}</div>`;
  }
  /* toplotna mapa: dan u Cockpit kalendaru obojen po slobodi podrazumevane ekipe */
  function heat(d) {
    if (!live()) return "";
    const s = src(),
      crew = tcfg().defaultCrew;
    if (d < C.addDays(today(), -1)) return "";
    const rank = { free: 0, partially_busy: 1, mostly_busy: 2, has_shoot: 3 };
    let worst = "free";
    const parts = [];
    for (const p of crew) {
      const r = C.dayStatus(p, d, s, { drafts: false });
      if (rank[r.status] > rank[worst]) worst = r.status;
      parts.push(nameOf(p) + ": " + STAT[r.status][1].toLowerCase());
    }
    return `<i class="kl-heat ${STAT[worst][2]}" title="${esc(parts.join(" · "))}"></i>`;
  }
  async function mkShoot(d, a) {
    const crew = ckCrew(),
      ex = S.days.find((x) => x.id === d);
    const patch = { crew, start: C.hm(a) };
    if (ck.msg.trim()) patch.crewMsg = ck.msg.trim();
    try {
      if (ex) await api.upd("days", d, patch);
      else await api.set("days", d, Object.assign({ order: 0 }, patch));
      ck.sel = null;
      ck.msg = "";
      X.openDay(d, "ck");
    } catch (e) {
      toast(errMsg(e));
    }
  }
  let ckDrag = null;

  /* ---------------- planer dana: ekipa i konflikti ---------------- */

  const msgDraft = {};
  function dayCrew(d) {
    if (!live()) return "";
    const s = src(),
      crew = crewOf(d),
      m = my();
    const day = S.days.find((x) => x.id === d) || {};
    const cf = C.conflictsOfDay(d, s);
    const sh = C.shootOf(d, s);
    const ppl = [
      ...new Set(
        cf.filter((c) => c.severity === "hard").map((c) => nameOf(c.person)),
      ),
    ];
    const lines = cf.map((c) => {
      const v = C.visibleTo(c.ev, m) || {};
      return `${esc(nameOf(c.person))}, ‘${esc(c.ev.kind === "meeting" ? c.ev.title : v.title || "Zauzet")}’ ${hmr(c.os, c.oe)}${c.severity === "soft" ? " (soft)" : ""}`;
    });
    const msg = msgDraft[d] != null ? msgDraft[d] : day.crewMsg || "";
    return `<div class="kl-dc">
      <div class="kl-dch"><span>Ekipa</span><div class="kl-ppl">${TEAM.map((u) => `<button type="button" data-klcrew="${u.id}" data-d="${d}" aria-pressed="${crew.includes(u.id)}" style="--pc:${colOf(u.id)}"><img src="${esc(imgOf(u.id))}" alt="">${esc(u.name)}</button>`).join("")}</div>${sh ? `<em>${hmr(sh.s, sh.e)}${sh.approx ? " ≈" : ""}</em>` : ""}</div>
      ${cf.length ? `<div class="kl-dcw">${I.warn}<div><p>Ovo snimanje se preklapa sa: ${lines.join("; ")}.</p>${ppl.length ? `<small>Snimanje ima prednost. ${esc(joinNames(ppl))} će dobiti obaveštenje${day.orgDone ? "" : " kad završiš organizaciju"}.</small>` : ""}</div></div><input class="kl-dcm" data-klmsg="${d}" placeholder="Poruka pogođenima" maxlength="300" value="${esc(msg)}">` : ""}
    </div>`;
  }
  async function setCrew(d, p) {
    const crew = crewOf(d).slice(),
      i = crew.indexOf(p);
    if (i >= 0) crew.splice(i, 1);
    else crew.push(p);
    if (!crew.length) return toast("Ekipa ima bar jednu osobu");
    const ex = S.days.find((x) => x.id === d);
    try {
      if (ex) {
        ex.crew = crew;
        await api.upd("days", d, { crew });
      } else await api.set("days", d, { order: 0, crew });
    } catch (e) {
      toast(errMsg(e));
    }
  }

  /* ---------------- zauzetost ekipe za postojeći planer (umesto blokade) ---------------- */

  /* d = datum, a/b = minuti tog dana. Vraća stavke u obliku dayEvents: { s, dur, ref: { title, assignees } } */
  function crewClash(d, a, b) {
    const s = src(),
      crew = crewOf(d),
      m = my();
    const base = C.dayStart(d, TZ);
    const w0 = C.localToMs(d + "T" + C.hm(Math.max(0, Math.min(1439, a))), TZ),
      w1 =
        b >= 1440
          ? C.dayStart(C.addDays(d, 1), TZ) + (b - 1440) * MIN
          : C.localToMs(d + "T" + C.hm(b), TZ);
    const byId = new Map();
    for (const p of crew)
      for (const i of C.personEvents(p, w0, w1, s)) {
        if (!(i.s < w1 && i.e > w0)) continue;
        const k = i.ev.id + "|" + i.inst;
        const sa = i.s <= base ? 0 : wmin(i.s),
          ea = i.e >= base + C.DAY ? 1440 : wmin(i.e);
        if (byId.has(k)) {
          byId.get(k).ref.assignees.push(p);
          continue;
        }
        const v = C.visibleTo(i.ev, m) || {};
        byId.set(k, {
          t: "ev",
          id: i.ev.id,
          s: sa,
          dur: Math.max(5, ea - sa),
          soft: i.ev.showAs === "tentative",
          ref: {
            title: i.ev.kind === "meeting" ? i.ev.title : v.title || "Zauzet",
            assignees: [p],
          },
        });
      }
    return [...byId.values()].sort((x, y) => x.s - y.s);
  }
  const who = (l) => {
    const ns = [...new Set(l.flatMap((x) => x.ref.assignees))].map(nameOf);
    return ns.length
      ? joinNames(ns) + (ns.length > 1 ? " zauzeti" : " zauzet")
      : "";
  };
  const clashText = (l) =>
    `Preklapa se sa: ${l.map((x) => `${joinNames(x.ref.assignees.map(nameOf))}, ‘${x.ref.title}’ ${C.hm(x.s)}–${C.hm(Math.min(1440, x.s + x.dur))}`).join("; ")}. Snimanje ima prednost.`;

  /* ---------------- događaji ---------------- */

  function within(e, sel) {
    return e.target.closest && e.target.closest(sel);
  }
  document.addEventListener(
    "click",
    (e) => {
      // Mesec (Skeylo Calendar): moje obaveze i dani bez snimanja vode u moj kalendar
      const mc = within(e, "#calMain [data-klev], #calMain [data-klbusy]");
      if (mc) {
        e.stopPropagation();
        if (mc.dataset.klev)
          openEditor({ id: mc.dataset.klev, inst: mc.dataset.kli });
        else busyPop(mc, mc.dataset.klbusy, mc.dataset.klp, mc.dataset.kli);
        return;
      }
      const cd = within(e, "#calMain [data-day]");
      if (cd && !within(e, "[data-cnav]") && live()) {
        const d = cd.dataset.day;
        if (!S.entities.some((x) => x.date === d)) {
          e.stopPropagation();
          goDay(d);
        }
      }
    },
    true,
  );
  document.addEventListener("click", (e) => {
    if (Date.now() - dragged < 400 && within(e, "#klMain")) return;
    if (!within(e, ".kl-pop") && !within(e, "[data-klmeet],[data-klbusy]"))
      closePop();
    const t = e.target;
    const q = (s) => within(e, s);
    let x;
    if ((x = q("[data-klnav]"))) return go(+x.dataset.klnav);
    if ((x = q("[data-klv]"))) return setView(x.dataset.klv);
    if ((x = q("[data-klf]"))) {
      st.f[x.dataset.klf] = !st.f[x.dataset.klf];
      saveSt();
      return render();
    }
    if ((x = q("[data-klfp]"))) {
      st.f.team[x.dataset.klfp] = !st.f.team[x.dataset.klfp];
      saveSt();
      return render();
    }
    if (q("[data-kladd]"))
      return openEditor({ date: st.date >= today() ? st.date : today() });
    if (q("[data-klset]")) return openSettings();
    if (q("[data-klteam]")) return openTeamSettings();
    if (q("[data-klcfs]")) return cfPanel();
    if ((x = q("[data-klack]"))) {
      x.disabled = true;
      return ack(x.dataset.klack, "acknowledge").then(() => {
        const p = $("#klCfp");
        if (p) p.hidden = true;
      });
    }
    if ((x = q("[data-klcancel]")))
      return cancelInst(x.dataset.klcancel, x.dataset.kli);
    if ((x = q("[data-klrsvp]"))) {
      closePop();
      return rsvp(x.dataset.id, x.dataset.klrsvp);
    }
    if ((x = q("[data-klopentask]"))) {
      closePop();
      return X.openTask(x.dataset.klopentask);
    }
    if (
      (x = q(
        ".kl-cfl[data-klshoot], #klCkCf [data-klshoot], #klMain .kl-shoot[data-klshoot]",
      ))
    ) {
      e.stopPropagation();
      return X.openDay(x.dataset.klshoot, q("#klCkCf") ? "ck" : "cal");
    }
    if ((x = q("#klMain [data-klev], #klCfp [data-klev]"))) {
      const p = $("#klCfp");
      if (p) p.hidden = true;
      return openEditor({ id: x.dataset.klev, inst: x.dataset.kli });
    }
    if ((x = q("#klMain [data-klmeet]"))) return meetPop(x, x.dataset.klmeet);
    if ((x = q("#klMain [data-klbusy]")))
      return busyPop(x, x.dataset.klbusy, x.dataset.klp, x.dataset.kli);
    if ((x = q("#klMain [data-kltask]"))) return X.openTask(x.dataset.kltask);
    if ((x = q("#klMain [data-klday]"))) return goDay(x.dataset.klday);
    if ((x = q("#klMain [data-kladd-day]")) && live() && !q(".kl-ad"))
      return openEditor({ date: x.dataset.kladdDay, allDay: true });
    // dijalog
    if (q("#klDlg [data-klx]")) return closeDlg();
    if (ed && ed.form && ed.form.contains(t)) {
      if ((x = q("[data-klseg] button"))) {
        const k = x.parentNode.dataset.klseg;
        $$("button", x.parentNode).forEach((b) =>
          b.setAttribute("aria-pressed", b === x),
        );
        ed[k] = x.dataset.v;
        return;
      }
      if ((x = q("[data-klwd]"))) {
        const v = +x.dataset.klwd,
          i = ed.days.indexOf(v);
        i >= 0 ? ed.days.splice(i, 1) : ed.days.push(v);
        return x.setAttribute("aria-pressed", i < 0);
      }
      if ((x = q("[data-klwd2]"))) {
        const v = +x.dataset.klwd2,
          i = ed.wdays.indexOf(v);
        i >= 0 ? ed.wdays.splice(i, 1) : ed.wdays.push(v);
        return x.setAttribute("aria-pressed", i < 0);
      }
      if ((x = q("[data-klsd]"))) {
        const v = +x.dataset.klsd,
          i = ed.sdays.indexOf(v);
        i >= 0 ? ed.sdays.splice(i, 1) : ed.sdays.push(v);
        return x.setAttribute("aria-pressed", i < 0);
      }
      if ((x = q("[data-klcrewdef]"))) {
        const v = x.dataset.klcrewdef,
          i = ed.crew.indexOf(v);
        i >= 0 ? ed.crew.splice(i, 1) : ed.crew.push(v);
        return x.setAttribute("aria-pressed", i < 0);
      }
      if ((x = q("[data-klinv]"))) {
        const v = x.dataset.klinv,
          i = ed.invite.indexOf(v);
        i >= 0 ? ed.invite.splice(i, 1) : ed.invite.push(v);
        return x.setAttribute("aria-pressed", i < 0);
      }
      if (q("[data-klforce]")) return submit(true);
      if (q("[data-klother]")) {
        $(".kl-warn", ed.form).hidden = true;
        try {
          ed.form.date.focus();
        } catch (er) {}
        return;
      }
      if (q("[data-kldel]")) return remove(null);
      if (q("[data-klscback]")) return backScope();
      if ((x = q("[data-klscope]"))) {
        ed.scope = x.dataset.klscope;
        const k = x.dataset.k;
        backScope();
        ed.scope = x.dataset.klscope;
        return k === "del" ? remove(ed.scope) : submit(false);
      }
      return;
    }
    // Cockpit
    if ((x = q("[data-klckn]"))) {
      ck.date = C.addDays(ck.date || today(), +x.dataset.klckn * ck.n);
      ck.sugg = null;
      ck.sel = null;
      return renderCK();
    }
    if ((x = q("[data-klckr]"))) {
      ck.n = +x.dataset.klckr;
      ck.sugg = null;
      return renderCK();
    }
    if ((x = q("[data-klckp]"))) {
      const c = ckCrew(),
        p = x.dataset.klckp,
        i = c.indexOf(p);
      i >= 0 ? c.splice(i, 1) : c.push(p);
      if (!c.length) return;
      ck.crew = c;
      ck.sugg = null;
      return renderCK();
    }
    if (q("[data-klsuggest]")) {
      ck.sugg = C.suggest(
        {
          purpose: "shoot",
          who: ckCrew(),
          durationMinutes: ck.dur,
          from: ck.date < today() ? today() : ck.date,
          to: C.addDays(
            ck.date < today() ? today() : ck.date,
            Math.max(ck.n, 7) - 1,
          ),
          maxResults: 5,
          order: "early",
        },
        src(),
      );
      return renderCK();
    }
    if ((x = q("[data-klsug]"))) {
      const sg = ck.sugg && ck.sugg[+x.dataset.klsug];
      if (!sg) return;
      ck.sel = { d: sg.date, a: wmin(sg.start), b: wmin(sg.start) + ck.dur };
      return renderCK();
    }
    if (q("[data-klmkx]")) {
      ck.sel = null;
      return renderCK();
    }
    if (q("[data-klmk]") && ck.sel) return mkShoot(ck.sel.d, ck.sel.a);
    if ((x = q("[data-klcrew]"))) return setCrew(x.dataset.d, x.dataset.klcrew);
  });
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.matches("[data-klcl]")) {
      st.f.client = t.value;
      saveSt();
      return render();
    }
    if (t.matches("[data-klckdate]") && C.isDate(t.value)) {
      ck.date = t.value;
      ck.sugg = null;
      return renderCK();
    }
    if (t.matches("[data-klckdur]")) {
      ck.dur = +t.value;
      ck.sugg = null;
      if (ck.sel) ck.sel.b = ck.sel.a + ck.dur;
      return renderCK();
    }
    if (t.matches("[data-klmsg]")) {
      const d = t.dataset.klmsg,
        v = t.value.trim(),
        ex = S.days.find((x) => x.id === d);
      delete msgDraft[d];
      (ex
        ? api.upd("days", d, { crewMsg: v })
        : api.set("days", d, { order: 0, crewMsg: v })
      ).catch((er) => toast(errMsg(er)));
      return;
    }
    if (ed && ed.form && ed.form.contains(t)) syncForm();
  });
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.matches("[data-klmsg]")) msgDraft[t.dataset.klmsg] = t.value;
    if (t.matches("[data-klmkmsg]")) ck.msg = t.value;
  });
  document.addEventListener("submit", (e) => {
    if (!ed || e.target !== ed.form) return;
    e.preventDefault();
    if (ed.settings) return saveSettings();
    if (ed.team) return saveTeam();
    submit(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if ($$(".kl-pop").length) return closePop();
      if (ed && ed.form) {
        e.stopPropagation();
        if (!$(".kl-scope", ed.form) || $(".kl-scope", ed.form).hidden)
          return closeDlg();
        return backScope();
      }
    }
    if (
      e.key === "Enter" &&
      ed &&
      ed.form &&
      e.target.matches &&
      e.target.matches("input:not([type=checkbox])") &&
      ed.form.contains(e.target)
    ) {
      e.preventDefault();
      ed.form.requestSubmit();
    }
  });

  /* prevlačenje po kalendaru: novi termin (miš); dodir: klik = sat vremena. Preko snimanja
     se takođe prevlači (obaveza tokom snimanja), a klik bez pomeranja otvara snimanje. */
  let dragged = 0;
  const snap = (m, q) => Math.max(0, Math.min(1440, Math.round(m / q) * q));
  document.addEventListener("pointerdown", (e) => {
    const col = within(e, "#klMain .kl-col");
    if (
      !col ||
      (within(e, ".kl-ev") && !within(e, ".kl-shoot")) ||
      e.button !== 0 ||
      !live()
    )
      return;
    const onShoot = !!within(e, ".kl-shoot");
    const r = col.getBoundingClientRect(),
      m0 = ((e.clientY - r.top) / HH) * 60;
    drag = {
      col,
      d: col.dataset.klcol,
      y0: e.clientY,
      m0,
      m1: m0,
      moved: false,
      touch: e.pointerType !== "mouse",
      id: e.pointerId,
      onShoot,
    };
    if (!drag.touch) {
      e.preventDefault();
      col.setPointerCapture(e.pointerId);
    }
  });
  document.addEventListener("pointermove", (e) => {
    if (!drag || drag.touch || e.pointerId !== drag.id) return;
    const r = drag.col.getBoundingClientRect();
    drag.m1 = Math.max(0, Math.min(1440, ((e.clientY - r.top) / HH) * 60));
    if (Math.abs(e.clientY - drag.y0) > 4) drag.moved = true;
    if (!drag.moved) return;
    let s = $(".kl-sel", drag.col);
    if (!s) {
      s = document.createElement("i");
      s.className = "kl-sel";
      drag.col.appendChild(s);
    }
    const a = snap(Math.min(drag.m0, drag.m1), 15),
      b = Math.max(a + 15, snap(Math.max(drag.m0, drag.m1), 15));
    s.style.top = (a / 60) * HH + "px";
    s.style.height = ((b - a) / 60) * HH + "px";
    s.textContent = C.hm(a) + "–" + C.hm(b % 1440);
  });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const g = drag;
    drag = null;
    if (
      g.touch &&
      (e.type === "pointercancel" || Math.abs(e.clientY - g.y0) > 8)
    )
      return;
    if (e.type === "pointercancel") return render();
    if (g.onShoot && !g.moved) return; // klik na snimanje otvara dan (click)
    dragged = Date.now();
    let a, b;
    if (g.moved) {
      a = snap(Math.min(g.m0, g.m1), 15);
      b = Math.max(a + 15, snap(Math.max(g.m0, g.m1), 15));
    } else {
      a = Math.min(1380, Math.floor(g.m0 / 30) * 30);
      b = a + 60;
    }
    openEditor({ date: g.d, from: C.hm(a), to: C.hm(b % 1440) });
    setTimeout(() => {
      const s = $(".kl-sel", g.col);
      if (s) s.remove();
    }, 300);
  };
  document.addEventListener("pointerup", endDrag);
  document.addEventListener("pointercancel", endDrag);

  /* Cockpit mreža: prevuci interval → "Napravi snimanje" */
  document.addEventListener("pointerdown", (e) => {
    const row = within(e, "#klCk .kl-fbr[data-klfb] .kl-fbt");
    if (!row || e.button !== 0) return;
    const r = row.getBoundingClientRect(),
      at = (x) => H0 * 60 + ((x - r.left) / r.width) * (H1 - H0) * 60;
    ckDrag = {
      row,
      d: row.parentNode.dataset.klfb,
      a: at(e.clientX),
      b: at(e.clientX),
      x0: e.clientX,
      at,
      id: e.pointerId,
      moved: false,
    };
    if (e.pointerType === "mouse") {
      e.preventDefault();
      row.setPointerCapture(e.pointerId);
    }
  });
  document.addEventListener("pointermove", (e) => {
    if (!ckDrag || e.pointerId !== ckDrag.id) return;
    ckDrag.b = Math.max(H0 * 60, Math.min(H1 * 60, ckDrag.at(e.clientX)));
    if (Math.abs(e.clientX - ckDrag.x0) > 4) ckDrag.moved = true;
    if (!ckDrag.moved) return;
    let s = $(".kl-fsel", ckDrag.row);
    if (!s) {
      s = document.createElement("i");
      s.className = "kl-fsel";
      ckDrag.row.appendChild(s);
    }
    const a = snap(Math.min(ckDrag.a, ckDrag.b), 15),
      b = Math.max(a + 30, snap(Math.max(ckDrag.a, ckDrag.b), 15));
    s.style.left = pct(a);
    s.style.width = `calc(${pct(b)} - ${pct(a)})`;
  });
  const endCk = (e) => {
    if (!ckDrag || e.pointerId !== ckDrag.id) return;
    const g = ckDrag;
    ckDrag = null;
    if (e.type === "pointercancel") return renderCK();
    let a, b;
    if (g.moved) {
      a = snap(Math.min(g.a, g.b), 15);
      b = Math.max(a + 30, snap(Math.max(g.a, g.b), 15));
      ck.dur = b - a;
    } else {
      a = Math.max(H0 * 60, Math.min(H1 * 60 - 60, Math.floor(g.a / 30) * 30));
      b = a + ck.dur;
    }
    ck.sel = { d: g.d, a, b };
    renderCK();
  };
  document.addEventListener("pointerup", endCk);
  document.addEventListener("pointercancel", endCk);

  let rz = 0;
  window.addEventListener("resize", () => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      if ($("#cal") && !$("#cal").hidden && st.view !== "month") render();
    }, 200);
  });
  setInterval(() => {
    const n = $("#klMain .kl-now");
    if (n) n.style.top = (wmin(Date.now()) / 60) * HH + "px";
  }, 60000);

  /* značka na kartici Kalendar (dashboard): moji otvoreni konflikti */
  function badge() {
    const card = $("#calCard");
    if (!card) return;
    let b = $(".kl-badge", card);
    const n = myOpen().length;
    if (!n) {
      if (b) b.remove();
      return;
    }
    if (!b) {
      b = document.createElement("span");
      b.className = "kl-badge";
      card.appendChild(b);
    }
    b.textContent = n;
    b.title = `${n} ${plural(n, "konflikt", "konflikta", "konflikata")} sa snimanjem`;
  }
  function refresh() {
    badge();
    if ($("#cockpit") && !$("#cockpit").hidden) renderCK();
  }
  /* ruta cal~YYYY-MM-DD otvara dan */
  function openAt(d) {
    if (C.isDate(d)) {
      st.date = d;
      if (st.view === "month") X.setMonth(d);
    }
  }

  return {
    render,
    refresh,
    renderCK,
    monthChips,
    heat,
    dayCrew,
    crewOf,
    crewClash,
    who,
    clashText,
    openEditor,
    openAt,
    view: () => st.view,
  };
};
