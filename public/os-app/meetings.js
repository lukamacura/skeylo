/* Skeylo OS · Utorak sastanci (ekran #mt). Stranica u General-u sa view: "meetings" otvara listu
   sastanaka (g-{stranica}), sastanak se otvara na g-{stranica}~{sastanak}. Pravila (naslov, sledeći
   utorak, prenos note-ova) su u meetcore.js, isti fajl koristi MCP. app.js zove
   window.SKMeetings(most) i dobija { open, refresh, busy }. */
window.SKMeetings = function (X) {
  "use strict";
  const { S, api, esc, toast, errMsg, nav, TEAM, IMG } = X;
  const M = window.SKMeet;
  const $ = (s, r) => (r || document).querySelector(s);
  const me = () => X.me();
  let view = { page: null, mid: null };
  let filter = ""; // klijent u listi ("" = svi)
  let lastKey = "";
  let pending = false; // osvežavanje čeka dok se kuca
  const saveT = new Map();

  const IC = {
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    go: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    ck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    carry:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18 3v4h-4M6 21v-4h4"/></svg>',
    /* Claude znak (Karter je Claude agent) */
    claude:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.2 12.3L21.5 13.3M13.7 13.4L18.5 17.0M12.8 14.0L15.4 20.5M11.7 14.2L10.9 19.5M10.6 13.7L6.0 19.7M10.0 12.8L4.2 15.1M9.8 11.7L3.1 10.7M10.3 10.6L5.9 7.2M11.2 10.0L8.4 3.1M12.3 9.8L13.1 4.1M13.4 10.3L17.8 4.6M14.0 11.2L19.0 9.2" stroke="#D97757" stroke-width="2.3" stroke-linecap="round" fill="none"/></svg>',
  };

  /* ---------------- podaci ---------------- */
  const meetings = () => S.meetings || [];
  const notesOf = (mid) =>
    (S.meetingNotes || [])
      .filter((n) => n.meetingId === mid)
      .sort(
        (a, b) =>
          (a.order || 0) - (b.order || 0) ||
          (a.createdAt || 0) - (b.createdAt || 0),
      );
  const tasksOf = (mid) =>
    (S.tasks || [])
      .filter((t) => t.meetingId === mid)
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const clientOf = (id) =>
    S.clients.find((c) => c.id === id) || { id, name: "Klijent" };
  const page = () => S.notes.find((n) => n.id === view.page) || null;
  const meeting = () => meetings().find((m) => m.id === view.mid) || null;
  const today = () => M.today();
  const byDate = (a, b) =>
    String(a.date).localeCompare(String(b.date)) ||
    String(a.time || "").localeCompare(String(b.time || ""));
  const newId = (col) => X.newId(col);

  /* ---------------- prikaz pomoćno ---------------- */
  const fmtDay = new Intl.DateTimeFormat("sr-Latn", {
    day: "numeric",
    month: "short",
  });
  const dayOf = (ms) => (ms ? fmtDay.format(new Date(ms)) : "");
  const dShort = (iso) => {
    if (!M.isDate(iso)) return "";
    const [, m, d] = iso.split("-");
    return `${+d}.${+m}.`;
  };
  function author(n) {
    const a = n.author || n.createdBy;
    if (a === M.KARTER)
      return {
        name: "Karter",
        av: `<span class="mtg-av k">${IC.claude}</span>`,
      };
    const u = TEAM.find((t) => t.id === a);
    return {
      name: u ? u.name : a || "Tim",
      av: IMG[a]
        ? `<img class="mtg-av" src="${IMG[a]}" alt="">`
        : `<span class="mtg-av">${esc((u ? u.name : a || "?").slice(0, 1))}</span>`,
    };
  }
  /* mali Markdown: pasusi, liste, **jako**, _kurziv_, `kod`, [link](url) */
  function inline(s) {
    return esc(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/(^|[\s(])_([^_]+)_(?=[\s).,!?:;]|$)/g, "$1<i>$2</i>")
      .replace(/(^|[\s(])\*([^*]+)\*(?=[\s).,!?:;]|$)/g, "$1<i>$2</i>")
      .replace(
        /\[([^\]]+)\]\(((?:https?:\/\/|#)[^)\s]+)\)/g,
        (_, t, u) =>
          `<a href="${u}"${u[0] === "#" ? "" : ' target="_blank" rel="noopener"'}>${t}</a>`,
      );
  }
  function md(text) {
    const out = [];
    let list = null;
    const flush = () => {
      if (list) out.push(`<${list.t}>${list.items.join("")}</${list.t}>`);
      list = null;
    };
    let para = [];
    const endPara = () => {
      if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`);
      para = [];
    };
    for (const raw of String(text || "").split("\n")) {
      const l = raw.trimEnd();
      const ul = /^\s*[-*•]\s+(.*)$/.exec(l);
      const ol = /^\s*\d+[.)]\s+(.*)$/.exec(l);
      if (ul || ol) {
        endPara();
        const t = ul ? "ul" : "ol";
        if (!list || list.t !== t) {
          flush();
          list = { t, items: [] };
        }
        list.items.push(`<li>${inline((ul || ol)[1])}</li>`);
        continue;
      }
      flush();
      if (!l.trim()) endPara();
      else para.push(l.replace(/^#{1,6}\s+/, ""));
    }
    endPara();
    flush();
    return out.join("");
  }
  const plain = (s) =>
    String(s || "")
      .replace(/[*_`#>]/g, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/\s+/g, " ")
      .trim();

  /* ---------------- otvaranje ---------------- */
  function open(pageId, mid) {
    view = { page: pageId, mid: mid || null };
    lastKey = "";
    const m = meeting();
    X.applyTheme(m ? m.clientId : null);
    render(true);
    window.scrollTo(0, 0);
  }
  const busy = () => {
    const a = document.activeElement;
    return (
      !!a &&
      !!a.closest &&
      !!a.closest("#mt") &&
      /TEXTAREA|INPUT/.test(a.tagName)
    );
  };
  function refresh() {
    if ($("#mt").hidden) return;
    if (busy()) {
      pending = true;
      return;
    }
    render(false);
  }

  /* ---------------- lista sastanaka ---------------- */
  function listClients() {
    const ids = [...new Set(meetings().map((m) => m.clientId))];
    return ids.map(clientOf).sort((a, b) => (a.order || 0) - (b.order || 0));
  }
  function rowHTML(m, i) {
    const ns = notesOf(m.id);
    const c = clientOf(m.clientId);
    const conc = ns.filter((n) => M.noteStatus(n) === "concluded").length;
    const open = ns.filter((n) => M.noteStatus(n) === "open").length;
    const meta =
      m.status === "closed"
        ? `${conc} ${conc === 1 ? "zaključak" : conc > 1 && conc < 5 ? "zaključka" : "zaključaka"}`
        : `${ns.length} ${noteWord(ns.length)}${open && open !== ns.length ? ` · ${open} otvoreno` : ""}`;
    return `<button type="button" class="row mtg-row${m.status === "closed" ? " done" : ""}" data-go="g-${esc(view.page)}~${esc(m.id)}" style="animation-delay:${0.12 + i * 0.05}s">${X.logo(c, "ri")}<span class="tt">${esc(m.title || M.title(m.date))}</span><span class="mtg-rm">${esc(meta)}</span>${IC.go}</button>`;
  }
  const noteWord = (n) =>
    n % 10 === 1 && n % 100 !== 11
      ? "note"
      : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)
        ? "note-a"
        : "note-ova";
  function renderList(fresh) {
    const p = page();
    $("#mtBackLbl").textContent = "General";
    const cs = listClients();
    if (filter && !cs.some((c) => c.id === filter)) filter = "";
    const all = meetings().filter((m) => !filter || m.clientId === filter);
    const t = today();
    const next = all
      .filter((m) => m.status !== "closed" && m.date >= t)
      .sort(byDate);
    const past = all
      .filter((m) => !next.includes(m))
      .sort((a, b) => byDate(b, a));
    const key = JSON.stringify([
      "L",
      view.page,
      filter,
      p && [p.title, p.icon],
      all.map((m) => [
        m.id,
        m.title,
        m.date,
        m.status,
        notesOf(m.id).map((n) => n.status + (n.conclusion ? 1 : 0)),
      ]),
      cs.map((c) => c.id),
    ]);
    if (!fresh && key === lastKey) return;
    lastKey = key;
    X.applyTheme(null);
    $("#mtId").innerHTML =
      `<div><h1><span class="w"><span>${p && p.icon ? esc(p.icon) + " " : ""}${esc((p && p.title) || "Sastanci")}</span></span></h1></div>`;
    $("#mtAct").innerHTML =
      `<button type="button" class="pill solid" data-mnew>${IC.plus}<span>Sastanak</span></button>`;
    const chips =
      cs.length > 1
        ? `<div class="mtg-f" role="tablist">${[{ id: "", name: "Svi" }, ...cs]
            .map(
              (c) =>
                `<button type="button" role="tab" class="mtg-chip${c.id === filter ? " on" : ""}" data-mf="${esc(c.id)}" aria-selected="${c.id === filter}">${esc(c.short || c.name)}</button>`,
            )
            .join("")}</div>`
        : "";
    const hero = next[0];
    const heroHTML = hero
      ? (() => {
          const ns = notesOf(hero.id);
          const c = clientOf(hero.clientId);
          return `<button type="button" class="mtg-next" data-go="g-${esc(view.page)}~${esc(hero.id)}">
            <span class="mtg-nl">Sledeći</span>
            <span class="mtg-nt">${esc(hero.title || M.title(hero.date))}</span>
            <span class="mtg-nm">${esc(c.name)} · ${esc(hero.time || M.TIME)}${hero.attendees ? " · " + esc(hero.attendees) : ""}</span>
            <span class="mtg-nn"><b>${ns.length}</b> ${noteWord(ns.length)}</span>
            <span class="mtg-ngo">${IC.go}</span>
          </button>`;
        })()
      : "";
    const more = next.slice(1);
    $("#mtBody").innerHTML = `${chips}${heroHTML}${
      more.length
        ? `<div class="mtg-sec"><h3>Zakazano</h3><div class="mtg-rows">${more.map(rowHTML).join("")}</div></div>`
        : ""
    }${
      past.length
        ? `<div class="mtg-sec"><h3>Prošli</h3><div class="mtg-rows">${past.map(rowHTML).join("")}</div></div>`
        : ""
    }`;
  }

  /* ---------------- jedan sastanak ---------------- */
  function noteHTML(n, m, i) {
    const a = author(n);
    const st = M.noteStatus(n);
    const closed = m.status === "closed";
    const src = n.carriedFrom
      ? (S.meetingNotes || []).find((x) => x.id === n.carriedFrom)
      : null;
    const srcM = src && meetings().find((x) => x.id === src.meetingId);
    return `<article class="mtg-note st-${st}" data-nid="${esc(n.id)}" style="animation-delay:${0.1 + i * 0.05}s">
      <header class="mtg-nh">${a.av}<span class="mtg-an">${esc(a.name)}</span><span class="mtg-ad">${esc(dayOf(n.createdAt))}</span>${
        n.carriedFrom
          ? `<span class="mtg-tag" title="Preneto">${IC.carry}${srcM ? esc(dShort(srcM.date)) : ""}</span>`
          : ""
      }${st === "carried" ? `<span class="mtg-tag">${IC.carry}Preneto</span>` : ""}<button type="button" class="mtg-del" data-ndel="${esc(n.id)}" aria-label="Obriši note">${IC.x}</button></header>
      <div class="mtg-tx" data-ned="${esc(n.id)}" tabindex="0">${md(n.text) || "<p>&nbsp;</p>"}</div>
      <div class="mtg-cc">
        <label class="mtg-cl" for="mc-${esc(n.id)}">Zaključak</label>
        <div class="mtg-cr">
          <textarea class="mtg-ct" id="mc-${esc(n.id)}" data-conc="${esc(n.id)}" rows="1" placeholder="piše se na sastanku"${st === "carried" ? " disabled" : ""}>${esc(n.conclusion || "")}</textarea>
          <button type="button" class="mtg-task" data-ntask="${esc(n.id)}"${String(n.conclusion || "").trim() ? "" : " disabled"}>→ Task</button>
        </div>
      </div>
    </article>`;
  }
  function todoHTML(t) {
    const avs = (t.assignees || [])
      .map((a) => (IMG[a] ? `<img src="${IMG[a]}" alt="${esc(a)}">` : ""))
      .join("");
    return `<div class="mtg-todo${t.done ? " done" : ""}" data-task="${esc(t.id)}" role="button" tabindex="0">
      <button type="button" class="mtg-ck" data-tck="${esc(t.id)}" aria-label="${t.done ? "Vrati task" : "Završi task"}">${IC.ck}</button>
      <span class="mtg-tt">${esc(t.title || "")}</span>
      ${t.due ? `<span class="mtg-due">${esc(dShort(t.due))}</span>` : ""}
      <span class="mtg-tav">${avs}</span>
    </div>`;
  }
  function renderMeeting(fresh) {
    const m = meeting();
    if (!m) {
      /* sastanak još nije stigao (prvo učitavanje) ili je obrisan: prazno, nazad radi */
      if (lastKey !== "M0") {
        lastKey = "M0";
        $("#mtId").innerHTML = "";
        $("#mtAct").innerHTML = "";
        $("#mtBody").innerHTML = "";
      }
      return;
    }
    const c = clientOf(m.clientId);
    const ns = notesOf(m.id);
    const own = ns.filter((n) => !n.carriedFrom);
    const carried = ns.filter((n) => n.carriedFrom);
    const todo = tasksOf(m.id);
    const next =
      m.status === "closed"
        ? meetings()
            .filter(
              (x) =>
                x.clientId === m.clientId && x.id !== m.id && x.date > m.date,
            )
            .sort(byDate)[0]
        : null;
    const key = JSON.stringify([
      "M",
      m,
      ns,
      todo.map((t) => [t.id, t.title, t.done, t.due, t.assignees]),
      next && next.id,
    ]);
    if (!fresh && key === lastKey) return;
    lastKey = key;
    X.applyTheme(m.clientId); // i kad sastanak stigne posle otvaranja (direktan link)
    const p = page();
    $("#mtBackLbl").textContent = (p && p.title) || "Sastanci";
    $("#mtId").innerHTML = X.idHTML(
      { title: m.title || M.title(m.date) },
      c,
      `${c.name} · ${m.time || M.TIME}${m.attendees ? " · " + m.attendees : ""}`,
    );
    $("#mtAct").innerHTML =
      m.status === "closed"
        ? `<span class="mtg-done">${IC.ck}Završen ${esc(dShort(m.date))}</span>${
            next
              ? `<button type="button" class="pill" data-go="g-${esc(view.page)}~${esc(next.id)}"><span>${esc(next.title || M.title(next.date))}</span>${IC.go}</button>`
              : ""
          }`
        : `<button type="button" class="pill solid" data-mclose>${IC.ck}<span>Završi sastanak</span></button>`;
    const empty = '<p class="mtg-empty">Prazno</p>';
    const meU = me();
    $("#mtBody").innerHTML = `
      <section class="mtg-sec">
        <h3>Note-ovi <span class="mtg-n">${own.length}</span></h3>
        <div class="mtg-notes">${own.map((n, i) => noteHTML(n, m, i)).join("")}</div>
        ${
          m.status !== "closed" && meU
            ? `<form class="mtg-new" data-nnew>
                ${author({ author: meU.id }).av}
                <textarea name="t" rows="1" placeholder="Novi note" aria-label="Novi note"></textarea>
                <button type="submit" class="pill solid" aria-label="Dodaj note">${IC.plus}<span>Dodaj</span></button>
              </form>`
            : ""
        }
      </section>
      <section class="mtg-sec">
        <h3>Otvoreno sa prošlog sastanka <span class="mtg-n">${carried.length}</span></h3>
        ${carried.length ? `<div class="mtg-notes">${carried.map((n, i) => noteHTML(n, m, i)).join("")}</div>` : empty}
      </section>
      <section class="mtg-sec">
        <h3>To-do <span class="mtg-n">${todo.length}</span></h3>
        ${todo.length ? `<div class="mtg-todos">${todo.map(todoHTML).join("")}</div>` : empty}
      </section>`;
    document.querySelectorAll("#mtBody textarea").forEach(grow);
  }

  function render(fresh) {
    pending = false;
    if (view.mid) renderMeeting(fresh);
    else renderList(fresh);
  }

  /* ---------------- upis ---------------- */
  const stamp = () => ({
    updatedAt: Date.now(),
    updatedBy: me() ? me().id : null,
  });
  function grow(ta) {
    ta.style.height = "auto";
    ta.style.height = ta.scrollHeight + 2 + "px";
  }
  async function saveConclusion(id, value) {
    const n = (S.meetingNotes || []).find((x) => x.id === id);
    if (!n || n.status === "carried") return;
    const v = value.replace(/\r\n?/g, "\n");
    if ((n.conclusion || "") === v) return;
    try {
      await api.upd("meetingNotes", id, {
        conclusion: v,
        status: M.noteStatus(n, v),
        ...stamp(),
      });
    } catch (e) {
      toast(errMsg(e));
    }
  }
  async function addNote(form) {
    const ta = form.querySelector("textarea");
    const text = ta.value.trim();
    const m = meeting();
    if (!text || !m || !me()) {
      if (!text) X.shake(ta);
      return;
    }
    const now = Date.now();
    ta.value = "";
    grow(ta);
    try {
      await api.add("meetingNotes", {
        meetingId: m.id,
        clientId: m.clientId,
        author: me().id,
        text,
        conclusion: "",
        status: "open",
        carriedFrom: null,
        order: now,
        createdAt: now,
        createdBy: me().id,
        ...stamp(),
      });
    } catch (e) {
      ta.value = text;
      toast(errMsg(e));
    }
    if (pending) render(false);
    ta.focus();
  }
  async function delNote(id) {
    const n = (S.meetingNotes || []).find((x) => x.id === id);
    if (!n) return;
    const { id: _, ...data } = n;
    try {
      await api.del("meetingNotes", id);
      toast("Note obrisan", () => api.set("meetingNotes", id, data));
    } catch (e) {
      toast(errMsg(e));
    }
  }
  /* tekst note-a: klik otvara uređivanje */
  function editText(el) {
    const id = el.dataset.ned;
    const n = (S.meetingNotes || []).find((x) => x.id === id);
    if (!n || el.querySelector("textarea")) return;
    el.innerHTML = `<textarea class="mtg-te" rows="2">${esc(n.text || "")}</textarea>`;
    const ta = el.firstChild;
    grow(ta);
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
    const done = async (save) => {
      const v = ta.value.replace(/\r\n?/g, "\n").trim();
      if (save && v && v !== n.text) {
        try {
          await api.upd("meetingNotes", id, { text: v, ...stamp() });
        } catch (e) {
          toast(errMsg(e));
        }
      }
      lastKey = "";
      render(false);
    };
    ta.addEventListener("blur", () => done(true), { once: true });
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        ta.value = n.text;
        ta.blur();
      } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        ta.blur();
      }
    });
  }
  /* "Završi sastanak": isti plan kao MCP (meetcore.closePlan), "Poništi" vraća sve */
  async function closeMeeting(btn) {
    const m = meeting();
    if (!m || m.status === "closed" || !me()) return;
    flushAll();
    btn.disabled = true;
    const plan = M.closePlan(m, notesOf(m.id), meetings(), {
      now: Date.now(),
      me: me().id,
      newId: () => newId("meetingNotes"),
    });
    /* id novog sastanka iz plana dolazi iz kolekcije sastanaka */
    const before = new Map();
    for (const o of plan.ops)
      if (o.op === "patch") {
        const cur = (S[o.col] || []).find((x) => x.id === o.id);
        if (cur)
          before.set(
            o.col + "/" + o.id,
            Object.fromEntries(
              Object.keys(o.data).map((k) => [k, cur[k] ?? null]),
            ),
          );
      }
    const done = [];
    try {
      for (const o of plan.ops) {
        if (o.op === "set") await api.set(o.col, o.id, o.data);
        else await api.upd(o.col, o.id, o.data);
        done.push(o);
      }
    } catch (e) {
      toast(errMsg(e));
      await undo(done, before);
      btn.disabled = false;
      return;
    }
    const n = plan.carried;
    toast(
      n
        ? `Sastanak završen · ${n} ${noteWord(n)} preneto na ${dShort(plan.next.date)}`
        : "Sastanak završen",
      () => undo(done, before),
    );
  }
  async function undo(ops, before) {
    for (const o of [...ops].reverse()) {
      try {
        if (o.op === "set") await api.del(o.col, o.id);
        else await api.upd(o.col, o.id, before.get(o.col + "/" + o.id) || {});
      } catch (e) {
        toast(errMsg(e));
      }
    }
  }
  /* novi sastanak: prvi utorak posle poslednjeg sastanka klijenta */
  async function newMeeting() {
    if (!me()) return;
    const cid =
      filter ||
      ([...meetings()].sort(byDate).pop() || {}).clientId ||
      (S.clients.find((c) => c.id === "ils") ? "ils" : "");
    if (!cid) return;
    const own = meetings()
      .filter((m) => m.clientId === cid)
      .sort(byDate);
    const t = today();
    const last = own[own.length - 1];
    const date = last ? M.nextTuesday(last.date, t) : M.upcomingTuesday(t);
    const now = Date.now();
    try {
      const id = await api.add("meetings", {
        ...M.fresh(meetings(), cid, date, { now, me: me().id }),
        ...stamp(),
      });
      X.markFresh(id);
      nav("g-" + view.page + "~" + id);
    } catch (e) {
      toast(errMsg(e));
    }
  }
  /* "→ Task": task sa naslovom iz zaključka, klijent sastanka, projekat = kvartal datuma sastanka */
  function toTask(id) {
    const n = (S.meetingNotes || []).find((x) => x.id === id);
    const m = n && meetings().find((x) => x.id === n.meetingId);
    if (!n || !m) return;
    const title = plain(n.conclusion).slice(0, 160);
    if (!title) return;
    const [y, mo] = String(m.date).split("-").map(Number);
    const q = window.SKQuarters
      ? window.SKQuarters.quarterFor(S.items, m.clientId, y, mo)
      : null;
    X.openTask({
      title,
      client: m.clientId,
      projectId: q ? q.id : "",
      extra: { meetingId: m.id, meetingNoteId: n.id },
    });
  }
  function flushAll() {
    for (const [id, t] of saveT) {
      clearTimeout(t);
      const ta = document.getElementById("mc-" + id);
      if (ta) saveConclusion(id, ta.value);
    }
    saveT.clear();
  }

  /* ---------------- događaji ---------------- */
  const root = $("#mt");
  root.addEventListener("click", (e) => {
    const t = e.target;
    const go = t.closest("[data-go]");
    if (go && root.contains(go)) {
      e.preventDefault();
      nav(go.dataset.go);
      return;
    }
    if (t.closest("#mtBack")) {
      nav(view.mid ? "g-" + view.page : X.hubOf(page()));
      return;
    }
    const f = t.closest("[data-mf]");
    if (f) {
      filter = f.dataset.mf;
      lastKey = "";
      render(false);
      return;
    }
    if (t.closest("[data-mnew]")) return newMeeting();
    const cl = t.closest("[data-mclose]");
    if (cl) return closeMeeting(cl);
    const del = t.closest("[data-ndel]");
    if (del) return delNote(del.dataset.ndel);
    const tk = t.closest("[data-ntask]");
    if (tk) {
      flushAll();
      return toTask(tk.dataset.ntask);
    }
    const ck = t.closest("[data-tck]");
    if (ck) {
      e.stopPropagation();
      return X.toggleTask(ck.dataset.tck, ck);
    }
    const td = t.closest(".mtg-todo[data-task]");
    if (td) return X.openTaskDetail(td.dataset.task);
    const ed = t.closest("[data-ned]");
    if (ed && !t.closest("a") && !t.closest("textarea")) editText(ed);
  });
  root.addEventListener("keydown", (e) => {
    const t = e.target;
    if (
      (e.key === "Enter" || e.key === " ") &&
      t.matches &&
      t.matches("[data-ned], .mtg-todo")
    ) {
      e.preventDefault();
      t.click();
    }
    if (
      e.key === "Enter" &&
      (e.metaKey || e.ctrlKey) &&
      t.closest("[data-nnew]")
    ) {
      e.preventDefault();
      addNote(t.closest("[data-nnew]"));
    }
  });
  root.addEventListener("submit", (e) => {
    const f = e.target.closest("[data-nnew]");
    if (!f) return;
    e.preventDefault();
    addNote(f);
  });
  root.addEventListener("input", (e) => {
    const ta = e.target;
    if (ta.tagName !== "TEXTAREA") return;
    grow(ta);
    const id = ta.dataset.conc;
    if (!id) return;
    const btn = ta.parentNode.querySelector("[data-ntask]");
    if (btn) btn.disabled = !ta.value.trim();
    clearTimeout(saveT.get(id));
    saveT.set(
      id,
      setTimeout(() => {
        saveT.delete(id);
        saveConclusion(id, ta.value);
      }, 700),
    );
  });
  root.addEventListener("focusout", (e) => {
    const ta = e.target;
    if (ta.dataset && ta.dataset.conc) {
      clearTimeout(saveT.get(ta.dataset.conc));
      saveT.delete(ta.dataset.conc);
      saveConclusion(ta.dataset.conc, ta.value);
    }
    /* osvežavanje koje je čekalo kucanje */
    setTimeout(() => {
      if (pending && !busy()) render(false);
    }, 0);
  });

  return { open, refresh, busy: () => busy(), flush: flushAll };
};
