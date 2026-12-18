/* Skeylo OS · Sastanci: pravila sastanaka i note-ova. Jedan fajl za sve: OS ga učitava kao
   window.SKMeet, MCP server (src/lib/os-mcp2) ga uvozi kao modul.

   meetings/{id}      {clientId, date "YYYY-MM-DD", time "18:00", title "Utorak 22.12.2026.",
                       attendees (slobodan tekst), status "open"|"closed", closedAt, closedBy,
                       order (= datum), createdAt, createdBy, updatedAt, updatedBy}
   meetingNotes/{id}  {meetingId, clientId, author (slug člana tima ili "karter"), text (md),
                       conclusion (md), status "open"|"concluded"|"carried", carriedFrom (id note-a),
                       order, createdAt, createdBy, updatedAt, updatedBy}

   Završavanje sastanka (closePlan): sastanak dobija status closed; svaki note bez zaključka
   postaje carried i kopira se na sledeći sastanak istog klijenta (carriedFrom = stari note);
   sledeći sastanak (prvi utorak posle ovog, ne pre današnjeg dana) nastaje ako ne postoji. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SKMeet = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const DAYS = [
    "Nedelja",
    "Ponedeljak",
    "Utorak",
    "Sreda",
    "Četvrtak",
    "Petak",
    "Subota",
  ];
  const TUESDAY = 2;
  const TIME = "18:00";
  const KARTER = "karter";
  const STATUSES = ["open", "concluded", "carried"];

  const pad = (n) => String(n).padStart(2, "0");
  const str = (v) => (v === null || v === undefined ? "" : String(v));
  const isDate = (s) =>
    /^\d{4}-\d{2}-\d{2}$/.test(str(s)) &&
    !Number.isNaN(Date.parse(str(s) + "T00:00:00Z"));
  /* datum kao UTC ponoć, da vremenska zona ne pomera dan */
  const utc = (s) => new Date(str(s) + "T00:00:00Z");
  const iso = (d) =>
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const addDays = (s, n) => {
    const d = utc(s);
    d.setUTCDate(d.getUTCDate() + n);
    return iso(d);
  };
  const dow = (s) => utc(s).getUTCDay();
  /* današnji datum u Beogradu (sastanci su lokalni) */
  function today(now) {
    const p = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Belgrade",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now ? new Date(now) : new Date());
    const g = (t) => (p.find((x) => x.type === t) || {}).value;
    return `${g("year")}-${g("month")}-${g("day")}`;
  }
  /* "22.12.2026." */
  function fmt(s) {
    if (!isDate(s)) return "";
    const [y, m, d] = str(s).split("-");
    return `${d}.${m}.${y}.`;
  }
  /* "Utorak 22.12.2026." (dan u nedelji po stvarnom datumu) */
  function title(s) {
    return isDate(s) ? `${DAYS[dow(s)]} ${fmt(s)}` : "";
  }
  /* prvi utorak posle datuma `after` (strogo posle), ne pre `min` */
  function nextTuesday(after, min) {
    let d = addDays(after, 1);
    while (dow(d) !== TUESDAY || (min && d < min)) d = addDays(d, 1);
    return d;
  }
  /* prvi utorak od danas (uključujući danas) */
  function upcomingTuesday(t) {
    return nextTuesday(addDays(t, -1));
  }
  const order = (s) => (isDate(s) ? Date.parse(s + "T00:00:00Z") : 0);

  /* "22.12.", "22.12.2026.", "2026-12-22" → "YYYY-MM-DD" (godina bez navođenja: najbliža) */
  function parseDate(arg, t) {
    const a = str(arg).trim();
    if (isDate(a)) return a;
    const m = /^(\d{1,2})\.\s*(\d{1,2})\.?\s*(\d{4})?\.?$/.exec(a);
    if (!m) return "";
    const d = pad(m[1]),
      mo = pad(m[2]);
    if (m[3]) return isDate(`${m[3]}-${mo}-${d}`) ? `${m[3]}-${mo}-${d}` : "";
    const y = +(t || today()).slice(0, 4);
    const c = [y - 1, y, y + 1]
      .map((yy) => `${yy}-${mo}-${d}`)
      .filter(isDate)
      .sort(
        (a1, b1) =>
          Math.abs(order(a1) - order(t || today())) -
          Math.abs(order(b1) - order(t || today())),
      );
    return c[0] || "";
  }

  /* status note-a iz zaključka (carried ostaje carried) */
  function noteStatus(n, conclusion) {
    if (n && n.status === "carried") return "carried";
    return str(conclusion !== undefined ? conclusion : n && n.conclusion).trim()
      ? "concluded"
      : "open";
  }

  const sameClient = (a, b) => str(a.clientId) === str(b.clientId);
  const byDate = (a, b) =>
    str(a.date).localeCompare(str(b.date)) ||
    str(a.time).localeCompare(str(b.time));

  /* sledeći otvoreni sastanak klijenta (najraniji od danas) */
  function nextOpen(meetings, clientId, t) {
    return (
      meetings
        .filter(
          (m) =>
            str(m.clientId) === str(clientId) &&
            m.status !== "closed" &&
            str(m.date) >= (t || ""),
        )
        .sort(byDate)[0] || null
    );
  }

  /* novi sastanak: podrazumevane vrednosti (učesnici sa poslednjeg sastanka klijenta) */
  function fresh(meetings, clientId, date, o) {
    const prev = meetings
      .filter((m) => str(m.clientId) === str(clientId))
      .sort(byDate)
      .pop();
    return {
      clientId: str(clientId),
      date,
      time: (o && o.time) || (prev && prev.time) || TIME,
      title: title(date),
      attendees:
        o && o.attendees !== undefined
          ? str(o.attendees)
          : str(prev && prev.attendees),
      status: "open",
      closedAt: null,
      order: order(date),
      createdAt: o && o.now,
      createdBy: (o && o.me) || null,
    };
  }

  /* Završi sastanak: ops [{op: "set"|"patch", col, id, data}] (OS ih upisuje redom, MCP u jednoj
     transakciji). m = sastanak {id, ...}, notes = note-ovi tog sastanka, meetings = svi sastanci
     (bar tog klijenta). o = {now, me, today, newId}. */
  function closePlan(m, notes, meetings, o) {
    const now = o.now || Date.now();
    const t = o.today || today(now);
    const me = o.me || null;
    const ops = [];
    ops.push({
      op: "patch",
      col: "meetings",
      id: m.id,
      data: {
        status: "closed",
        closedAt: now,
        closedBy: me,
        updatedAt: now,
        updatedBy: me,
      },
    });
    const left = notes
      .filter((n) => str(n.meetingId) === str(m.id))
      .filter((n) => n.status !== "carried" && !str(n.conclusion).trim())
      .sort(
        (a, b) =>
          (+a.order || 0) - (+b.order || 0) ||
          (+a.createdAt || 0) - (+b.createdAt || 0),
      );
    let next = meetings
      .filter(
        (x) =>
          x.id !== m.id &&
          sameClient(x, m) &&
          x.status !== "closed" &&
          str(x.date) > str(m.date),
      )
      .sort(byDate)[0];
    let created = null;
    if (!next) {
      const date = nextTuesday(m.date, t);
      next = {
        id: o.newId(),
        ...fresh(meetings.concat([m]), m.clientId, date, {
          now,
          me,
          time: m.time || TIME,
          attendees: m.attendees,
        }),
      };
      created = next.id;
      const { id, ...data } = next;
      ops.push({
        op: "set",
        col: "meetings",
        id,
        data: { ...data, updatedAt: now, updatedBy: me },
      });
    }
    left.forEach((n) => {
      ops.push({
        op: "patch",
        col: "meetingNotes",
        id: n.id,
        data: { status: "carried", updatedAt: now, updatedBy: me },
      });
      ops.push({
        op: "set",
        col: "meetingNotes",
        id: o.newId(),
        data: {
          meetingId: next.id,
          clientId: str(n.clientId || m.clientId),
          author: n.author || n.createdBy || null,
          text: str(n.text),
          conclusion: "",
          status: "open",
          carriedFrom: n.id,
          order: +n.order || now,
          createdAt: n.createdAt || now,
          createdBy: n.createdBy || null,
          updatedAt: now,
          updatedBy: me,
        },
      });
    });
    return { ops, next, created, carried: left.length };
  }

  return {
    DAYS,
    TIME,
    KARTER,
    STATUSES,
    isDate,
    addDays,
    dow,
    today,
    fmt,
    title,
    nextTuesday,
    upcomingTuesday,
    order,
    parseDate,
    noteStatus,
    nextOpen,
    fresh,
    closePlan,
  };
});
