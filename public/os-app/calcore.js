/* Skeylo OS · Kalendar: domenski sloj (vreme i zone, ponavljanja, snimanja, zauzetost,
   konflikti, predlog termina, privatnost). Jedan fajl za sve: OS ga učitava kao
   window.SKCalCore, MCP server (src/lib/os-mcp2/calendar.ts) ga uvozi kao modul. SQL u
   docs/kalendar/kalendar.sql ponavlja ponavljanja, snimanja i konflikte (os.cal_*), a
   tests/kalendar proverava da JS i SQL daju iste rezultate.

   Zapisi (os.docs):
     cal/{id}       lična obaveza, vidi je samo vlasnik (RLS preko privateTo = owner)
                    { owner, title, description, location, allDay, start, end ("YYYY-MM-DDTHH:MM",
                      zidno vreme u tz), date, endDate (celodnevni, endDate ekskluzivan), tz,
                      visibility busy_only|team|private_hidden, showAs busy|free|tentative,
                      rrule, exdate [datumi], rdate [datumi], recurringEventId, originalDate,
                      status confirmed|cancelled, reminders, source, via, agent }
     calBusy/{id}   ista obaveza bez detalja (pravi je okidač u bazi), vidi ceo tim
     calConflicts   konflikti snimanja i obaveza (pravi ih baza)
     calCfg/team    { defaultCrew, bufferMin, dayFrom, dayTo, shootDays }
     calCfg/{slug}  { tz, workFrom, workTo, workDays, defaultVisibility, mcpWrite, quietFrom, quietTo }
     tasks (kind "event") = sastanci; assignees = pozvani, createdBy = organizator, rsvp
     entities / dayItems / days = snimanje (izvor istine), days.crew = ekipa dana */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SKCalCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const TZ = "Europe/Belgrade";
  const DAY = 864e5;
  const MIN = 6e4;
  const WD = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"]; // ISO 1..7
  const WD_SR = ["pon", "uto", "sre", "čet", "pet", "sub", "ned"];
  const WD_LONG = [
    "ponedeljak",
    "utorak",
    "sreda",
    "četvrtak",
    "petak",
    "subota",
    "nedelja",
  ];
  const WD_ACC = [
    "ponedeljkom",
    "utorkom",
    "sredom",
    "četvrtkom",
    "petkom",
    "subotom",
    "nedeljom",
  ];
  const MON_SR = [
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

  const TEAM_DEFAULTS = {
    defaultCrew: ["mihajlo", "nina"],
    bufferMin: 30,
    dayFrom: "08:00",
    dayTo: "20:00",
    shootDays: [1, 2, 3, 4, 5, 6],
    organizer: "nina",
  };
  const PERSON_DEFAULTS = {
    tz: TZ,
    workFrom: "09:00",
    workTo: "18:00",
    workDays: [1, 2, 3, 4, 5],
    defaultVisibility: "busy_only",
    mcpWrite: false,
    quietFrom: "22:00",
    quietTo: "08:00",
  };
  const VIS = ["busy_only", "team", "private_hidden"];
  const SHOW = ["busy", "free", "tentative"];

  /* ---------------- datumi (dan = broj dana od 1970-01-01) ---------------- */

  const pad = (n) => String(n).padStart(2, "0");
  const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
  function dn(date) {
    const m = DATE_RE.exec(String(date || "").slice(0, 10));
    if (!m) return NaN;
    return Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY;
  }
  function ds(n) {
    const d = new Date(n * DAY);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const addDays = (date, k) => ds(dn(date) + k);
  const dow = (n) => (((n % 7) + 7 + 3) % 7) + 1; // 1 = ponedeljak … 7 = nedelja
  const ymd = (n) => {
    const d = new Date(n * DAY);
    return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
  };
  const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const toMin = (hhmm) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ""));
    return m ? +m[1] * 60 + +m[2] : null;
  };
  const hm = (min) => {
    const m = ((Math.round(min) % 1440) + 1440) % 1440;
    return pad(Math.floor(m / 60)) + ":" + pad(m % 60);
  };
  const isDate = (s) => DATE_RE.test(String(s || "")) && !isNaN(dn(s));
  const isLocal = (s) => LOCAL_RE.test(String(s || ""));

  /* ---------------- vremenske zone ---------------- */

  const FMT = new Map();
  function fmt(tz) {
    let f = FMT.get(tz);
    if (!f) {
      f = new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      FMT.set(tz, f);
    }
    return f;
  }
  function validTz(tz) {
    try {
      fmt(String(tz));
      return true;
    } catch (e) {
      return false;
    }
  }
  /* zidno vreme trenutka ms u zoni, kao da je UTC (ms) */
  function wall(ms, tz) {
    const p = {};
    for (const x of fmt(tz || TZ).formatToParts(new Date(ms)))
      p[x.type] = x.value;
    return Date.UTC(
      +p.year,
      +p.month - 1,
      +p.day,
      +p.hour === 24 ? 0 : +p.hour,
      +p.minute,
      +p.second,
    );
  }
  const offMin = (ms, tz) =>
    Math.round(
      (wall(Math.floor(ms / 1000) * 1000, tz) - Math.floor(ms / 1000) * 1000) /
        MIN,
    );
  function localParts(local) {
    const m = LOCAL_RE.exec(String(local || ""));
    if (!m) return null;
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  }
  /* "YYYY-MM-DDTHH:MM" u zoni → ms. Sat koji ne postoji (prelazak na letnje vreme) ide na
     prvi važeći trenutak (02:30 → 03:00); sat koji postoji dva puta (zimsko) uzima prvi. */
  function wallToMs(L, tz) {
    tz = tz || TZ;
    const cands = [
      L - offMin(L - DAY, tz) * MIN,
      L - offMin(L + DAY, tz) * MIN,
      L - offMin(L, tz) * MIN,
    ];
    const ok = cands.filter((t) => wall(t, tz) === L);
    if (ok.length) return Math.min(...ok);
    // rupa: prvi trenutak posle prelaza
    let lo = Math.min(...cands),
      hi = Math.max(...cands);
    const before = offMin(lo, tz);
    while (hi - lo > MIN) {
      const mid = lo + Math.floor((hi - lo) / 2 / MIN) * MIN;
      if (offMin(mid, tz) === before) lo = mid;
      else hi = mid;
    }
    return hi;
  }
  function localToMs(local, tz) {
    const L = localParts(local);
    return L == null ? NaN : wallToMs(L, tz);
  }
  function msToLocal(ms, tz) {
    const d = new Date(wall(ms, tz || TZ));
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  }
  const msToDate = (ms, tz) => msToLocal(ms, tz).slice(0, 10);
  const msToHm = (ms, tz) => msToLocal(ms, tz).slice(11, 16);
  function offStr(ms, tz) {
    const o = offMin(ms, tz || TZ),
      a = Math.abs(o);
    return (o < 0 ? "-" : "+") + pad(Math.floor(a / 60)) + ":" + pad(a % 60);
  }
  const iso = (ms, tz) => msToLocal(ms, tz) + ":00" + offStr(ms, tz);
  const dayStart = (date, tz) => localToMs(date + "T00:00", tz);
  /* ulaz: "YYYY-MM-DD", "YYYY-MM-DDTHH:MM[:SS]" (zidno vreme u tz) ili sa offsetom/Z */
  function parseWhen(s, tz) {
    s = String(s || "").trim();
    if (isDate(s)) return { date: s, ms: dayStart(s, tz), allDay: true };
    const m =
      /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(
        s,
      );
    if (!m || !isDate(m[1]) || +m[2] > 23 || +m[3] > 59) return null;
    const local = `${m[1]}T${m[2]}:${m[3]}`;
    if (!m[5]) return { local, ms: localToMs(local, tz) };
    const ms = Date.parse(
      `${m[1]}T${m[2]}:${m[3]}:${m[4] || "00"}${m[5] === "Z" ? "Z" : m[5].length === 5 ? m[5].slice(0, 3) + ":" + m[5].slice(3) : m[5]}`,
    );
    if (isNaN(ms)) return null;
    return { local: msToLocal(ms, tz), ms, exact: true };
  }

  /* ---------------- ponavljanja (podskup RFC 5545) ---------------- */

  /* FREQ DAILY|WEEKLY|MONTHLY|YEARLY, INTERVAL, BYDAY (MO, 1MO, -1FR), BYMONTHDAY (i
     negativni), BYMONTH, COUNT, UNTIL (datum, ili trenutak koji se svodi na lokalni datum),
     WKST se prihvata i ne koristi (nedelja počinje ponedeljkom). */
  function parseRule(s) {
    if (!s) return null;
    s = String(s)
      .trim()
      .replace(/^RRULE:/i, "");
    if (!s) return null;
    const r = {
      freq: "",
      interval: 1,
      byday: [],
      bymonthday: [],
      bymonth: [],
      count: 0,
      until: "",
    };
    for (const part of s.split(";")) {
      if (!part) continue;
      const [k0, v0] = part.split("=");
      const k = String(k0 || "").toUpperCase(),
        v = String(v0 || "").toUpperCase();
      if (k === "FREQ") {
        if (!/^(DAILY|WEEKLY|MONTHLY|YEARLY)$/.test(v))
          throw ruleErr(
            `FREQ=${v} nije podržan (DAILY, WEEKLY, MONTHLY, YEARLY).`,
          );
        r.freq = v;
      } else if (k === "INTERVAL") {
        r.interval = parseInt(v, 10);
        if (!(r.interval >= 1 && r.interval <= 999))
          throw ruleErr("INTERVAL mora biti 1–999.");
      } else if (k === "BYDAY") {
        for (const d of v.split(",")) {
          const m = /^([+-]?\d{1,2})?(MO|TU|WE|TH|FR|SA|SU)$/.exec(d);
          if (!m) throw ruleErr(`BYDAY=${d} nije ispravan.`);
          const n = m[1] ? parseInt(m[1], 10) : 0;
          if (n && (n < -5 || n > 5))
            throw ruleErr(`BYDAY=${d}: redni broj mora biti od -5 do 5.`);
          r.byday.push({ n, wd: WD.indexOf(m[2]) + 1 });
        }
      } else if (k === "BYMONTHDAY") {
        for (const d of v.split(",")) {
          const n = parseInt(d, 10);
          if (!n || n < -31 || n > 31)
            throw ruleErr(`BYMONTHDAY=${d} nije ispravan.`);
          r.bymonthday.push(n);
        }
      } else if (k === "BYMONTH") {
        for (const d of v.split(",")) {
          const n = parseInt(d, 10);
          if (!(n >= 1 && n <= 12))
            throw ruleErr(`BYMONTH=${d} nije ispravan.`);
          r.bymonth.push(n);
        }
      } else if (k === "COUNT") {
        r.count = parseInt(v, 10);
        if (!(r.count >= 1 && r.count <= 5000))
          throw ruleErr("COUNT mora biti 1–5000.");
      } else if (k === "UNTIL") {
        const m =
          /^(\d{4})-?(\d{2})-?(\d{2})(?:T(\d{2}):?(\d{2}):?(\d{2})?(Z)?)?$/.exec(
            v,
          );
        if (!m) throw ruleErr(`UNTIL=${v} nije ispravan.`);
        r.until = `${m[1]}-${m[2]}-${m[3]}`;
        if (m[4] && m[7])
          r.untilUtc = Date.UTC(
            +m[1],
            +m[2] - 1,
            +m[3],
            +m[4],
            +m[5],
            +(m[6] || 0),
          );
        if (!isDate(r.until)) throw ruleErr(`UNTIL=${v} nije ispravan.`);
      } else if (k === "WKST") {
        // prihvata se, nedelja uvek počinje ponedeljkom
      } else throw ruleErr(`${k} nije podržan u ponavljanju.`);
    }
    if (!r.freq) throw ruleErr("Ponavljanju fali FREQ.");
    if (r.count && r.until)
      throw ruleErr("Ponavljanje ima ili COUNT ili UNTIL, ne oba.");
    return r;
  }
  function ruleErr(msg) {
    const e = new Error(msg);
    e.code = "invalid_input";
    return e;
  }
  function ruleToString(r) {
    if (!r || !r.freq) return "";
    const p = ["FREQ=" + r.freq];
    if (r.interval > 1) p.push("INTERVAL=" + r.interval);
    if (r.byday && r.byday.length)
      p.push(
        "BYDAY=" +
          r.byday.map((b) => (b.n ? b.n : "") + WD[b.wd - 1]).join(","),
      );
    if (r.bymonthday && r.bymonthday.length)
      p.push("BYMONTHDAY=" + r.bymonthday.join(","));
    if (r.bymonth && r.bymonth.length) p.push("BYMONTH=" + r.bymonth.join(","));
    if (r.count) p.push("COUNT=" + r.count);
    if (r.until) p.push("UNTIL=" + r.until.replace(/-/g, ""));
    return p.join(";");
  }
  /* MCP i obrazac: string, ili { freq, interval, byDay: ["MO","1FR"], byMonthDay, byMonth, count, until } */
  function ruleFrom(input) {
    if (input == null || input === "" || input === false) return "";
    if (typeof input === "string") {
      if (/^(none|ne)$/i.test(input.trim())) return "";
      return ruleToString(parseRule(input));
    }
    if (typeof input !== "object")
      throw ruleErr("recurrence mora biti RRULE tekst ili objekat.");
    const parts = ["FREQ=" + String(input.freq || "").toUpperCase()];
    if (input.interval) parts.push("INTERVAL=" + input.interval);
    const bd = input.byDay || input.byday;
    if (bd && [].concat(bd).length)
      parts.push("BYDAY=" + [].concat(bd).join(","));
    const bmd = input.byMonthDay || input.bymonthday;
    if (bmd != null && [].concat(bmd).length)
      parts.push("BYMONTHDAY=" + [].concat(bmd).join(","));
    const bm = input.byMonth || input.bymonth;
    if (bm != null && [].concat(bm).length)
      parts.push("BYMONTH=" + [].concat(bm).join(","));
    if (input.count) parts.push("COUNT=" + input.count);
    if (input.until)
      parts.push("UNTIL=" + String(input.until).replace(/-/g, ""));
    return ruleToString(parseRule(parts.join(";")));
  }

  function nth(n, wd) {
    // da li je dan n "b.n-ti wd" u svom mesecu
    const [y, m, d] = ymd(n);
    return {
      pos: Math.ceil(d / 7),
      neg: -Math.ceil((dim(y, m) - d + 1) / 7),
      wd: dow(n),
    };
  }
  function dayMatch(r, s, n) {
    const [, , d] = ymd(n);
    if (r.bymonthday.length) {
      const [y, m] = ymd(n),
        last = dim(y, m);
      if (!r.bymonthday.some((md) => (md > 0 ? d === md : d === last + md + 1)))
        return false;
      if (r.byday.length) return r.byday.some((b) => b.wd === dow(n));
      return true;
    }
    if (r.byday.length) {
      const t = nth(n);
      return r.byday.some(
        (b) => b.wd === t.wd && (!b.n || b.n === t.pos || b.n === t.neg),
      );
    }
    return d === ymd(s)[2];
  }
  function matches(r, s, n) {
    const [ys, ms] = ymd(s),
      [y, m] = ymd(n);
    switch (r.freq) {
      case "DAILY":
        if ((n - s) % r.interval) return false;
        if (r.bymonth.length && !r.bymonth.includes(m)) return false;
        if (r.bymonthday.length) return dayMatch(r, s, n);
        return !r.byday.length || r.byday.some((b) => b.wd === dow(n));
      case "WEEKLY": {
        const w = (n - dow(n) - (s - dow(s))) / 7;
        if (w % r.interval) return false;
        if (r.bymonth.length && !r.bymonth.includes(m)) return false;
        const days = r.byday.length ? r.byday.map((b) => b.wd) : [dow(s)];
        return days.includes(dow(n));
      }
      case "MONTHLY": {
        const k = y * 12 + m - (ys * 12 + ms);
        if (k % r.interval) return false;
        if (r.bymonth.length && !r.bymonth.includes(m)) return false;
        return dayMatch(r, s, n);
      }
      case "YEARLY": {
        if ((y - ys) % r.interval) return false;
        const months = r.bymonth.length ? r.bymonth : [ms];
        if (!months.includes(m)) return false;
        return dayMatch(r, s, n);
      }
    }
    return false;
  }
  const MAX_SCAN = 4000; // dana; serija sa COUNT-om se broji od početka

  /* originalni datumi instanci serije u [d0, d1] (bez exdate, sa rdate) */
  function occurDates(ev, d0, d1) {
    const s = dn(ev.allDay ? ev.date : String(ev.start || "").slice(0, 10)),
      a = dn(d0),
      b = dn(d1);
    if (isNaN(s) || isNaN(a) || isNaN(b) || b < a) return [];
    let rule = null;
    try {
      rule = ev.rrule ? parseRule(ev.rrule) : null;
    } catch (e) {
      rule = null;
    }
    const ex = new Set((ev.exdate || []).map((x) => dn(x)));
    const out = [];
    if (!rule) {
      if (s >= a && s <= b && !ex.has(s)) out.push(s);
    } else {
      const until = rule.until ? dn(rule.until) : Infinity;
      const end = Math.min(
        b,
        until,
        s + (rule.count ? MAX_SCAN * 4 : Infinity),
      );
      let n = rule.count ? s : Math.max(s, a),
        count = 0;
      for (; n <= end; n++) {
        if (n !== s && !matches(rule, s, n)) continue;
        count++;
        if (rule.count && count > rule.count) break;
        if (n >= a && !ex.has(n)) out.push(n);
      }
    }
    for (const r of ev.rdate || []) {
      const n = dn(r);
      if (
        !isNaN(n) &&
        n >= a &&
        n <= b &&
        n >= s &&
        !ex.has(n) &&
        !out.includes(n)
      )
        out.push(n);
    }
    out.sort((x, y) => x - y);
    return out.map(ds);
  }

  /* trajanje u zidnom vremenu (min), za vremenske događaje */
  function wallDur(ev) {
    const a = localParts(ev.start),
      b = localParts(ev.end);
    if (a == null) return 60;
    if (b == null || b <= a) return 60;
    return Math.round((b - a) / MIN);
  }
  function spanDays(ev) {
    const a = dn(ev.date),
      b = dn(ev.endDate);
    return isNaN(b) || b <= a ? 1 : b - a;
  }
  /* instance koje seku [w0, w1) (ms); inst = originalni datum instance */
  function instances(ev, w0, w1) {
    const tz = ev.tz || TZ;
    const out = [];
    if (ev.allDay) {
      const span = spanDays(ev);
      const d0 = addDays(msToDate(w0, tz), -span - 1),
        d1 = msToDate(w1, tz);
      for (const d of occurDates(ev, d0, d1)) {
        const s = dayStart(d, tz),
          e = dayStart(addDays(d, span), tz);
        if (s < w1 && e > w0)
          out.push({
            inst: d,
            s,
            e,
            allDay: true,
            date: d,
            endDate: addDays(d, span),
          });
      }
      return out;
    }
    const L = localParts(ev.start);
    if (L == null) return out;
    const dur = wallDur(ev),
      t = (((L / MIN) % 1440) + 1440) % 1440;
    const back = Math.ceil(dur / 1440) + 1;
    const d0 = addDays(msToDate(w0, tz), -back),
      d1 = msToDate(w1, tz);
    for (const d of occurDates(ev, d0, d1)) {
      const sL = dn(d) * DAY + t * MIN;
      const s = wallToMs(sL, tz),
        e = wallToMs(sL + dur * MIN, tz);
      if (s < w1 && e > w0) out.push({ inst: d, s, e, allDay: false });
    }
    return out;
  }

  /* ---------------- normalizacija ---------------- */

  const str = (v) => (typeof v === "string" ? v : v == null ? "" : String(v));
  const arr = (v) => (Array.isArray(v) ? v : []);

  /* cal / calBusy zapis → događaj */
  function normPersonal(d) {
    return {
      id: d.id,
      kind: "personal",
      owner: str(d.owner),
      title: d.title == null ? null : str(d.title),
      description: d.description == null ? null : str(d.description),
      location: d.location == null ? null : str(d.location),
      allDay: !!d.allDay,
      start: str(d.start),
      end: str(d.end),
      date: str(d.date),
      endDate: str(d.endDate),
      tz: str(d.tz) || TZ,
      visibility: VIS.includes(d.visibility) ? d.visibility : "busy_only",
      showAs: SHOW.includes(d.showAs) ? d.showAs : "busy",
      rrule: str(d.rrule),
      exdate: arr(d.exdate).map(str),
      rdate: arr(d.rdate).map(str),
      recurringEventId: str(d.recurringEventId),
      originalDate: str(d.originalDate),
      status: d.status === "cancelled" ? "cancelled" : "confirmed",
      reminders: arr(d.reminders),
      masked: !!d.masked,
      v: d.v,
      raw: d,
    };
  }
  /* task (kind "event") → sastanak; start/end su zidno vreme Beograda */
  function normMeeting(t) {
    const start = str(t.start).slice(0, 16);
    let end = str(t.end).slice(0, 16);
    if (!isLocal(end) || end <= start)
      end = isLocal(start)
        ? msToLocal(localToMs(start, TZ) + 60 * MIN, TZ)
        : "";
    return {
      id: t.id,
      kind: "meeting",
      owner: str(t.createdBy),
      title: str(t.title) || "Sastanak",
      allDay: false,
      start,
      end,
      tz: TZ,
      visibility: "team",
      showAs: "busy",
      rrule: "",
      exdate: [],
      rdate: [],
      status: t.done ? "cancelled" : "confirmed",
      attendees: arr(t.assignees).map(str),
      rsvp: t.rsvp && typeof t.rsvp === "object" ? t.rsvp : {},
      clientId: str(t.clientId),
      raw: t,
    };
  }
  const isMeeting = (t) =>
    t && t.kind === "event" && isLocal(str(t.start).slice(0, 16));

  /* ko je zauzet sastankom: pozvani koji nisu odbili */
  function meetingPeople(m) {
    return m.attendees.filter((p) => {
      const r = m.rsvp[p];
      return !(r && (r.r || r) === "declined");
    });
  }

  /* ---------------- podešavanja ---------------- */

  function teamCfg(c) {
    const t = Object.assign({}, TEAM_DEFAULTS, c || {});
    if (!Array.isArray(t.defaultCrew) || !t.defaultCrew.length)
      t.defaultCrew = TEAM_DEFAULTS.defaultCrew;
    t.bufferMin = Math.max(0, Math.min(240, +t.bufferMin || 0));
    if (toMin(t.dayFrom) == null) t.dayFrom = TEAM_DEFAULTS.dayFrom;
    if (toMin(t.dayTo) == null) t.dayTo = TEAM_DEFAULTS.dayTo;
    if (!Array.isArray(t.shootDays) || !t.shootDays.length)
      t.shootDays = TEAM_DEFAULTS.shootDays;
    return t;
  }
  function personCfg(c) {
    const p = Object.assign({}, PERSON_DEFAULTS, c || {});
    if (!validTz(p.tz)) p.tz = TZ;
    if (toMin(p.workFrom) == null) p.workFrom = PERSON_DEFAULTS.workFrom;
    if (toMin(p.workTo) == null) p.workTo = PERSON_DEFAULTS.workTo;
    if (!Array.isArray(p.workDays) || !p.workDays.length)
      p.workDays = PERSON_DEFAULTS.workDays;
    if (!VIS.includes(p.defaultVisibility)) p.defaultVisibility = "busy_only";
    return p;
  }

  /* ---------------- snimanja ---------------- */

  /* Snimajući dan = scene (entities) tog datuma. Interval je od početka prve do kraja
     poslednje stavke sa vremenom (scene, pauze, prevoz). Ako nijedna scena nema vreme,
     snimanje traje ceo dan snimanja (dayFrom–dayTo, ili days.start–dayTo). Ekipa:
     days.crew, inače podrazumevana ekipa tima. done = Nina je završila organizaciju. */
  function shootOf(date, src) {
    const ents = arr(src.entities).filter((e) => e.date === date);
    if (!ents.length) return null;
    const cfg = teamCfg(src.team);
    const day = arr(src.days).find((x) => x.id === date) || {};
    const items = [
      ...ents.map((e) => ({ s: toMin(e.start), dur: +e.duration || 0 })),
      ...arr(src.dayItems)
        .filter((x) => x.date === date)
        .map((x) => ({ s: toMin(x.start), dur: +x.duration || 0 })),
    ].filter((x) => x.s != null);
    let a,
      b,
      approx = false;
    if (ents.some((e) => toMin(e.start) != null)) {
      a = Math.min(...items.map((x) => x.s));
      b = Math.max(...items.map((x) => x.s + Math.max(0, x.dur)));
      if (b <= a) b = a + 60;
    } else {
      approx = true;
      a = toMin(day.start) != null ? toMin(day.start) : toMin(cfg.dayFrom);
      b = Math.max(a + 60, toMin(cfg.dayTo));
    }
    const base = dn(date) * DAY;
    const crew =
      Array.isArray(day.crew) && day.crew.length
        ? day.crew.map(str)
        : cfg.defaultCrew.slice();
    const clients = [
      ...new Set(ents.map((e) => str(e.clientId)).filter(Boolean)),
    ];
    return {
      date,
      s: wallToMs(base + a * MIN, TZ),
      e: wallToMs(base + b * MIN, TZ),
      approx,
      crew,
      crewSet: !!(Array.isArray(day.crew) && day.crew.length),
      clients,
      done: !!day.orgDone,
      scenes: ents.length,
    };
  }
  function shootDates(src, d0, d1) {
    return [
      ...new Set(
        arr(src.entities)
          .map((e) => e.date)
          .filter((d) => d && d >= d0 && d <= d1),
      ),
    ].sort();
  }
  function shoots(src, d0, d1, opt) {
    const out = [];
    for (const d of shootDates(src, addDays(d0, -1), d1)) {
      const s = shootOf(d, src);
      if (s && (!opt || !opt.doneOnly || s.done)) out.push(s);
    }
    return out;
  }
  const clientName = (src, id) => {
    const c = arr(src.clients).find((x) => x.id === id);
    return c ? str(c.short || c.name) : id;
  };
  const shootLabel = (src, sh) =>
    "Snimanje: " +
    (sh.clients.map((c) => clientName(src, c)).join(", ") || "Skeylo");

  /* ---------------- zauzetost ---------------- */

  /* svi događaji (lični + sastanci) koji zauzimaju osobu p, kao instance u [w0, w1) */
  function personEvents(p, w0, w1, src, opt) {
    opt = opt || {};
    const out = [];
    const exc = new Map(); // master → originalni datumi izuzetaka
    for (const ev of src.personal || []) {
      if (ev.recurringEventId && ev.originalDate) {
        if (!exc.has(ev.recurringEventId))
          exc.set(ev.recurringEventId, new Set());
        exc.get(ev.recurringEventId).add(ev.originalDate);
      }
    }
    for (const ev of src.personal || []) {
      if (ev.owner !== p || ev.status === "cancelled") continue;
      if (
        !opt.all &&
        (ev.visibility === "private_hidden" || ev.showAs === "free")
      )
        continue;
      const skip = exc.get(ev.id);
      const e2 = skip
        ? Object.assign({}, ev, { exdate: ev.exdate.concat([...skip]) })
        : ev;
      for (const i of instances(e2, w0, w1)) out.push(Object.assign({ ev }, i));
    }
    for (const m of src.meetings || []) {
      if (m.status === "cancelled") continue;
      if (!meetingPeople(m).includes(p)) continue;
      for (const i of instances(m, w0, w1))
        out.push(Object.assign({ ev: m }, i));
    }
    return out.sort((a, b) => a.s - b.s);
  }

  /* zauzetost osobe: busy (tvrdo), tentative, shoot, buffer (meko oko snimanja) */
  function busyOf(p, w0, w1, src, opt) {
    opt = Object.assign(
      { includeTentative: true, includeBuffers: true, drafts: true },
      opt || {},
    );
    const cfg = teamCfg(src.team);
    const out = [];
    for (const i of personEvents(p, w0, w1, src)) {
      const tent = i.ev.showAs === "tentative";
      if (tent && !opt.includeTentative) continue;
      out.push({
        s: i.s,
        e: i.e,
        type: tent ? "tentative" : "busy",
        kind: i.ev.kind,
        allDay: i.allDay,
        eventId: i.ev.id,
        inst: i.inst,
        ev: i.ev,
      });
    }
    for (const sh of shoots(src, msToDate(w0 - DAY, TZ), msToDate(w1, TZ))) {
      if (!sh.crew.includes(p) || (!opt.drafts && !sh.done)) continue;
      if (sh.s < w1 && sh.e > w0)
        out.push({
          s: sh.s,
          e: sh.e,
          type: "shoot",
          shoot: sh,
          label: shootLabel(src, sh),
        });
      if (opt.includeBuffers && cfg.bufferMin) {
        const b = cfg.bufferMin * MIN;
        if (sh.s - b < w1 && sh.s > w0)
          out.push({ s: sh.s - b, e: sh.s, type: "buffer", shoot: sh });
        if (sh.e < w1 && sh.e + b > w0)
          out.push({ s: sh.e, e: sh.e + b, type: "buffer", shoot: sh });
      }
    }
    return out.sort((a, b) => a.s - b.s || a.e - b.e);
  }

  /* spoji intervale */
  function merge(list) {
    const xs = list
      .map((x) => [x.s, x.e])
      .filter((x) => x[1] > x[0])
      .sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const x of xs) {
      const l = out[out.length - 1];
      if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]);
      else out.push([x[0], x[1]]);
    }
    return out;
  }
  function minus(win, busy) {
    // slobodni delovi intervala win [s, e] posle oduzimanja busy (spojenih)
    const out = [];
    let cur = win[0];
    for (const [s, e] of busy) {
      if (e <= cur) continue;
      if (s >= win[1]) break;
      if (s > cur) out.push([cur, Math.min(s, win[1])]);
      cur = Math.max(cur, e);
    }
    if (cur < win[1]) out.push([cur, win[1]]);
    return out;
  }
  const clipLen = (list, a, b) =>
    merge(list).reduce(
      (t, [s, e]) => t + Math.max(0, Math.min(e, b) - Math.max(s, a)),
      0,
    );

  /* status osobe za dan: free | partially_busy | mostly_busy | has_shoot */
  function dayStatus(p, date, src, opt) {
    const cfg = teamCfg(src.team);
    const a = localToMs(date + "T" + cfg.dayFrom, TZ),
      b = localToMs(date + "T" + cfg.dayTo, TZ);
    const busy = busyOf(
      p,
      dayStart(date, TZ),
      dayStart(addDays(date, 1), TZ),
      src,
      Object.assign({ includeBuffers: false }, opt),
    );
    const sh = busy.filter(
      (x) => x.type === "shoot" && msToDate(x.shoot.s, TZ) === date,
    );
    const hard = busy.filter((x) => x.type === "busy" || x.type === "shoot");
    const tent = busy.filter((x) => x.type === "tentative");
    const len = clipLen(hard, a, b),
      tlen = clipLen(tent, a, b);
    let status = "free";
    if (sh.length) status = "has_shoot";
    else if (len >= (b - a) * 0.5) status = "mostly_busy";
    else if (len > 0 || tlen > 0) status = "partially_busy";
    return { status, busy, shoots: sh, window: [a, b] };
  }

  /* ---------------- konflikti (isto pravilo kao os.cal_sync u bazi) ---------------- */

  /* Za završen snimajući dan (orgDone) i svakog iz ekipe: instance ličnih obaveza
     (busy/tentative, nije private_hidden, nije otkazana) i sastanaka koje seku snimanje
     ± buffer. busy preko snimanja = hard; tentative ili samo buffer = soft. Celodnevna
     busy obaveza = hard za ceo dan. Dodirne granice nisu preklapanje. */
  function conflicts(src, d0, d1, opt) {
    opt = Object.assign({ doneOnly: true }, opt || {});
    const cfg = teamCfg(src.team);
    const B = cfg.bufferMin * MIN;
    const out = [];
    for (const sh of shoots(src, d0, d1, { doneOnly: opt.doneOnly })) {
      if (sh.date < d0 || sh.date > d1) continue;
      for (const p of sh.crew) {
        if (opt.person && opt.person !== p) continue;
        for (const i of personEvents(p, sh.s - B, sh.e + B, src)) {
          let sev, os, oe;
          if (i.s < sh.e && i.e > sh.s) {
            sev = i.ev.showAs === "tentative" ? "soft" : "hard";
            os = Math.max(i.s, sh.s);
            oe = Math.min(i.e, sh.e);
          } else {
            sev = "soft";
            os = Math.max(i.s, sh.s - B);
            oe = Math.min(i.e, sh.e + B);
          }
          out.push({
            id: conflictId(p, sh.date, i.ev.id, i.inst),
            person: p,
            date: sh.date,
            eventId: i.ev.id,
            eventKind: i.ev.kind,
            inst: i.inst,
            severity: sev,
            os,
            oe,
            shootStart: sh.s,
            shootEnd: sh.e,
            clients: sh.clients,
            ev: i.ev,
            shoot: sh,
          });
        }
      }
    }
    return out;
  }
  const conflictId = (p, date, eventId, inst) =>
    `${p}.${date}.${eventId}.${inst}`.slice(0, 64);

  /* konflikti koje bi napravila jedna obaveza (pre čuvanja) */
  function conflictsOfEvent(ev, src, opt) {
    const today = (opt && opt.today) || msToDate(Date.now(), TZ);
    const s2 = Object.assign({}, src, {
      personal: (src.personal || [])
        .filter((x) => x.id !== ev.id)
        .concat(ev.kind === "personal" ? [ev] : []),
      meetings: (src.meetings || [])
        .filter((x) => x.id !== ev.id)
        .concat(ev.kind === "meeting" ? [ev] : []),
    });
    return conflicts(s2, addDays(today, -1), addDays(today, 400), opt).filter(
      (c) => c.eventId === ev.id,
    );
  }
  /* konflikti koje bi napravio snimajući dan (Nina pre čuvanja); drafts uključeni */
  function conflictsOfDay(date, src) {
    return conflicts(src, date, date, { doneOnly: false });
  }

  /* ---------------- predlog termina ---------------- */

  function suggest(q, src) {
    const cfg = teamCfg(src.team);
    const purpose = q.purpose === "shoot" ? "shoot" : "meeting";
    const who = arr(q.who).map(str);
    const optional = arr(q.optional)
      .map(str)
      .filter((p) => !who.includes(p));
    const dur = Math.max(5, Math.round(+q.durationMinutes || 60));
    const from = q.from || msToDate(Date.now(), TZ);
    const to = q.to || addDays(from, purpose === "shoot" ? 13 : 6);
    const within = q.withinWorkingHours !== false;
    const allowSoft = q.allowSoftConflicts !== false;
    const max = Math.max(1, Math.min(20, +q.maxResults || 5));
    const step = (q.stepMinutes || 30) * MIN;
    const B = purpose === "shoot" ? cfg.bufferMin * MIN : 0;
    const nowMs = q.now || Date.now();
    const cands = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const wd = dow(dn(d));
      let wa, wb;
      if (purpose === "shoot") {
        if (within && !cfg.shootDays.includes(wd)) continue;
        wa = toMin(cfg.dayFrom);
        wb = toMin(cfg.dayTo);
      } else {
        const cs = who.map((p) => personCfg((src.pcfg || {})[p]));
        if (within && cs.some((c) => !c.workDays.includes(wd))) continue;
        wa = Math.max(...cs.map((c) => toMin(c.workFrom)), 0);
        wb = Math.min(...cs.map((c) => toMin(c.workTo)), 1440);
        if (!who.length) {
          wa = toMin(PERSON_DEFAULTS.workFrom);
          wb = toMin(PERSON_DEFAULTS.workTo);
        }
      }
      if (!within) {
        wa = 7 * 60;
        wb = 22 * 60;
      }
      if (q.preferredTimes === "morning") wb = Math.min(wb, 12 * 60 + dur);
      if (q.preferredTimes === "afternoon") {
        wa = Math.max(wa, 12 * 60);
        wb = Math.min(wb, 17 * 60 + dur);
      }
      if (q.preferredTimes === "evening") wa = Math.max(wa, 17 * 60);
      if (wb - wa < dur) continue;
      const base = dn(d) * DAY;
      const A = wallToMs(base + wa * MIN, TZ),
        Z = wallToMs(base + wb * MIN, TZ);
      const busyBy = {};
      for (const p of who.concat(optional))
        busyBy[p] = busyOf(p, A - B - DAY / 4, Z + B + DAY / 4, src, {
          includeBuffers: purpose === "meeting",
        });
      const mid = (A + Z) / 2;
      for (let s = A; s + dur * MIN <= Z; s += step) {
        if (s < nowMs) continue;
        const e = s + dur * MIN;
        let hard = 0,
          soft = 0,
          optFree = 0;
        const notes = [];
        const seen = new Set();
        for (const p of who.concat(optional)) {
          const req = who.includes(p);
          let pHard = false;
          for (const x of busyBy[p]) {
            const core = x.s < e && x.e > s;
            const edge = !core && B && x.s < e + B && x.e > s - B;
            if (!core && !edge) continue;
            if (x.type === "buffer" && !core) continue;
            const isHard = core && (x.type === "busy" || x.type === "shoot");
            const key = p + (x.eventId || (x.shoot && x.shoot.date)) + x.s;
            if (seen.has(key)) continue;
            seen.add(key);
            if (isHard) pHard = true;
            if (req) {
              if (isHard) hard++;
              else soft++;
            }
            notes.push({ p, x, hard: isHard, req });
          }
          if (!req && !pHard) optFree++;
        }
        cands.push({
          s,
          e,
          date: d,
          hard,
          soft,
          optFree,
          dist: dn(d) - dn(from),
          mid: Math.abs((s + e) / 2 - mid),
          tod: wa + Math.round((s - A) / MIN),
          notes,
        });
      }
    }
    let pool = cands.filter((c) => (allowSoft ? true : c.soft === 0));
    if (pool.some((c) => c.hard === 0)) pool = pool.filter((c) => c.hard === 0);
    /* MCP: … bliže from, pa bliže sredini dana. Cockpit (order "early"): najranije u danu, pa bliže from. */
    const early = q.order === "early";
    pool.sort(
      (a, b) =>
        a.hard - b.hard ||
        a.soft - b.soft ||
        b.optFree - a.optFree ||
        (early
          ? a.tod - b.tod || a.dist - b.dist
          : a.dist - b.dist || a.mid - b.mid) ||
        a.s - b.s,
    );
    const picked = [];
    const perDay = {};
    for (const c of pool) {
      if (picked.length >= max) break;
      if (purpose === "shoot" && perDay[c.date]) continue;
      if ((perDay[c.date] || 0) >= 2) continue;
      if (picked.some((p) => p.s < c.e && p.e > c.s)) continue;
      picked.push(c);
      perDay[c.date] = (perDay[c.date] || 0) + 1;
    }
    return picked.map((c) => ({
      start: c.s,
      end: c.e,
      date: c.date,
      hard: c.hard,
      soft: c.soft,
      optionalFree: c.optFree,
      score: Math.max(
        0,
        100 - c.hard * 40 - c.soft * 10 - c.dist + c.optFree * 5,
      ),
      conflicts: c.notes.map((n) => ({
        who: n.p,
        required: n.req,
        severity: n.hard ? "hard" : "soft",
        type: n.x.type,
        start: Math.max(n.x.s, c.s - B),
        end: Math.min(n.x.e, c.e + B),
        label:
          n.x.type === "shoot"
            ? n.x.label
            : n.x.type === "buffer"
              ? "Buffer oko snimanja"
              : "Zauzet",
      })),
      note: noteOf(c, src),
    }));
  }
  function personName(src, p) {
    const x = arr(src.people).find((u) => u.slug === p || u.id === p);
    return x ? str(x.name) : p.charAt(0).toUpperCase() + p.slice(1);
  }
  function noteOf(c, src) {
    if (!c.notes.length) return "Svi slobodni.";
    return (
      c.notes
        .map((n) => {
          const lbl =
            n.x.type === "shoot"
              ? n.x.label
              : n.x.type === "buffer"
                ? "buffer snimanja"
                : n.x.type === "tentative"
                  ? "Možda"
                  : "Zauzet";
          return `${personName(src, n.p)}: ${lbl} ${msToHm(n.x.s, TZ)}–${msToHm(n.x.e, TZ)}${n.hard ? "" : " (soft)"}${n.req ? "" : ", opciono"}`;
        })
        .join("; ") + "."
    );
  }

  /* ---------------- privatnost ---------------- */

  /* šta gledalac sme da vidi od tuđe lične obaveze (null = ništa) */
  function visibleTo(ev, viewer) {
    if (!ev) return null;
    if (ev.kind !== "personal" || ev.owner === viewer) return ev;
    if (ev.visibility === "private_hidden") return null;
    if (ev.visibility === "team" && !ev.masked && ev.title != null) return ev;
    return Object.assign({}, ev, {
      title: "Zauzet",
      description: null,
      location: null,
      busy: true,
      masked: true,
      reminders: [],
    });
  }
  /* calBusy: šta ide timu (isto što pravi okidač u bazi) */
  function projection(d) {
    if (!d || d.visibility === "private_hidden" || d.status === "cancelled")
      return null;
    const team = d.visibility === "team";
    const keep = [
      "owner",
      "allDay",
      "start",
      "end",
      "date",
      "endDate",
      "tz",
      "visibility",
      "showAs",
      "rrule",
      "exdate",
      "rdate",
      "recurringEventId",
      "originalDate",
      "status",
    ];
    const o = {};
    for (const k of keep) if (d[k] !== undefined) o[k] = d[k];
    if (team) {
      for (const k of ["title", "location", "description"])
        if (d[k] !== undefined) o[k] = d[k];
    } else o.masked = true;
    return o;
  }

  /* ---------------- unos i izmene ---------------- */

  /* proverava i normalizuje lični događaj (create/update). Vraća { data } ili baca invalid_input. */
  function validate(d, tzDefault) {
    const err = (m) => {
      const e = new Error(m);
      e.code = "invalid_input";
      throw e;
    };
    const o = Object.assign({}, d);
    o.title = str(o.title).trim();
    if (!o.title) err("Naslov je obavezan.");
    if (o.title.length > 300) err("Naslov može imati najviše 300 znakova.");
    o.tz = str(o.tz) || tzDefault || TZ;
    if (!validTz(o.tz)) err(`Nepoznata vremenska zona ${o.tz}.`);
    if (o.visibility != null && !VIS.includes(o.visibility))
      err("visibility: busy_only, team ili private_hidden.");
    if (o.showAs != null && !SHOW.includes(o.showAs))
      err("showAs: busy, free ili tentative.");
    if (o.allDay) {
      if (!isDate(o.date)) err("Celodnevna obaveza traži date (YYYY-MM-DD).");
      if (o.endDate) {
        if (!isDate(o.endDate)) err("endDate mora biti YYYY-MM-DD.");
        if (o.endDate <= o.date)
          err("endDate je ekskluzivan i mora biti posle date.");
      } else o.endDate = addDays(o.date, 1);
      if (dn(o.endDate) - dn(o.date) > 92)
        err("Celodnevna obaveza može trajati najviše 92 dana.");
      delete o.start;
      delete o.end;
    } else {
      if (!isLocal(o.start)) err("start mora biti YYYY-MM-DDTHH:MM.");
      if (!isLocal(o.end)) err("end mora biti YYYY-MM-DDTHH:MM.");
      if (localToMs(o.end, o.tz) <= localToMs(o.start, o.tz))
        err("Kraj mora biti posle početka.");
      if (localToMs(o.end, o.tz) - localToMs(o.start, o.tz) > 14 * DAY)
        err(
          "Obaveza može trajati najviše 14 dana (za duže koristi celodnevnu).",
        );
      delete o.date;
      delete o.endDate;
    }
    if (o.rrule) {
      o.rrule = ruleToString(parseRule(o.rrule));
      const r = parseRule(o.rrule);
      const sd = o.allDay ? o.date : o.start.slice(0, 10);
      if (r.until && r.until < sd) err("UNTIL je pre početka serije.");
    } else o.rrule = "";
    o.exdate = arr(o.exdate).filter(isDate);
    o.rdate = arr(o.rdate).filter(isDate);
    if (o.reminders != null) {
      if (!Array.isArray(o.reminders)) err("reminders je lista.");
      o.reminders = o.reminders
        .filter((r) => r && (r.method === "telegram" || r.method === "inapp"))
        .map((r) => ({
          method: r.method,
          minutes: Math.max(0, Math.min(40320, Math.round(+r.minutes || 0))),
        }))
        .slice(0, 5);
    }
    if (o.description != null)
      o.description = str(o.description).slice(0, 8000);
    if (o.location != null) o.location = str(o.location).slice(0, 300);
    return o;
  }

  /* izmena serije. scope: this | this_and_following | all. Vraća operacije:
     { set: [{id, data}], patch: [{id, data}], del: [id] } nad kolekcijom cal.
     master = zapis serije (data, sa id), inst = originalni datum instance,
     patch = nova polja (za delete: null), exc = izuzeci serije (zapisi sa recurringEventId),
     newId() = novi id. */
  function seriesOps(master, inst, patch, scope, exc, newId) {
    const ops = { set: [], patch: [], del: [] };
    exc = exc || [];
    const sd = master.allDay ? master.date : str(master.start).slice(0, 10);
    const isSeries = !!master.rrule;
    if (
      !isSeries ||
      scope === "all" ||
      (scope === "this_and_following" && inst <= sd)
    ) {
      if (patch === null) {
        ops.del.push(master.id);
        for (const x of exc) ops.del.push(x.id);
      } else {
        const p = Object.assign({}, patch);
        // pomeranje cele serije: početni datum ostaje, menja se vreme; izuzeci ostaju
        ops.patch.push({ id: master.id, data: p });
      }
      return ops;
    }
    if (!inst || !isDate(inst)) {
      const e = new Error(
        "instanceStart je obavezan za jednu instancu serije.",
      );
      e.code = "invalid_input";
      throw e;
    }
    if (scope === "this") {
      const own = exc.find((x) => x.originalDate === inst);
      if (patch === null) {
        ops.patch.push({
          id: master.id,
          data: {
            exdate: [...new Set(arr(master.exdate).concat(inst))].sort(),
          },
        });
        if (own) ops.del.push(own.id);
        return ops;
      }
      if (own) {
        ops.patch.push({ id: own.id, data: patch });
        return ops;
      }
      const base = Object.assign({}, master);
      delete base.id;
      delete base.v;
      delete base.rrule;
      delete base.exdate;
      delete base.rdate;
      if (base.allDay) {
        const span = spanDays(master);
        base.date = inst;
        base.endDate = addDays(inst, span);
      } else {
        const dur = wallDur(master);
        base.start = inst + master.start.slice(10);
        base.end = msToLocal(localToMs(base.start, "UTC") + dur * MIN, "UTC");
      }
      const data = Object.assign(base, patch, {
        recurringEventId: master.id,
        originalDate: inst,
        rrule: "",
      });
      ops.set.push({ id: newId(), data });
      ops.patch.push({
        id: master.id,
        data: { exdate: [...new Set(arr(master.exdate).concat(inst))].sort() },
      });
      return ops;
    }
    // this_and_following: stara serija se završava dan pre instance
    const r = parseRule(master.rrule);
    const before = occurDates(
      Object.assign({}, master, { exdate: [] }),
      sd,
      addDays(inst, -1),
    ).length;
    const oldR = Object.assign({}, r, { count: 0, until: addDays(inst, -1) });
    ops.patch.push({
      id: master.id,
      data: {
        rrule: ruleToString(oldR),
        exdate: arr(master.exdate).filter((x) => x < inst),
      },
    });
    const later = exc.filter((x) => x.originalDate >= inst);
    if (patch === null) {
      for (const x of later) ops.del.push(x.id);
      return ops;
    }
    const nid = newId();
    const nr = Object.assign({}, r);
    if (r.count) nr.count = Math.max(1, r.count - before);
    const base = Object.assign({}, master);
    delete base.id;
    delete base.v;
    if (base.allDay) {
      const span = spanDays(master);
      base.date = inst;
      base.endDate = addDays(inst, span);
    } else {
      const dur = wallDur(master);
      base.start = inst + master.start.slice(10);
      base.end = msToLocal(localToMs(base.start, "UTC") + dur * MIN, "UTC");
    }
    base.exdate = arr(master.exdate).filter((x) => x >= inst);
    base.rrule = ruleToString(nr);
    const data = Object.assign(base, patch);
    if (patch.rrule === undefined) data.rrule = ruleToString(nr);
    ops.set.push({ id: nid, data });
    for (const x of later)
      ops.patch.push({ id: x.id, data: { recurringEventId: nid } });
    return ops;
  }

  /* ---------------- tekst ---------------- */

  function describeRule(rrule, startDate) {
    if (!rrule) return "Ne ponavlja se";
    let r;
    try {
      r = parseRule(rrule);
    } catch (e) {
      return rrule;
    }
    const iv = r.interval > 1;
    const days = r.byday.filter((b) => !b.n).map((b) => b.wd);
    let t;
    if (r.freq === "DAILY") t = iv ? `Svakog ${r.interval}. dana` : "Svaki dan";
    else if (r.freq === "WEEKLY") {
      const ds2 = days.length ? days : [dow(dn(startDate))];
      if (
        !iv &&
        ds2.length === 5 &&
        [1, 2, 3, 4, 5].every((x) => ds2.includes(x))
      )
        t = "Svakog radnog dana";
      else
        t =
          (iv ? `Svake ${r.interval}. nedelje, ` : "") +
          ds2
            .sort()
            .map((x) => WD_ACC[x - 1])
            .join(", ")
            .replace(/, ([^,]*)$/, " i $1");
      if (!iv && t && t[0] !== "S") t = t.charAt(0).toUpperCase() + t.slice(1);
    } else if (r.freq === "MONTHLY") {
      const b = r.byday.find((x) => x.n);
      if (b)
        t = `Mesečno, ${b.n === -1 ? "poslednji" : b.n + "."} ${WD_LONG[b.wd - 1]}`;
      else {
        const md = r.bymonthday.length
          ? r.bymonthday[0]
          : ymd(dn(startDate))[2];
        t =
          md === -1
            ? "Mesečno, poslednjeg dana"
            : `Mesečno, ${md}.` + (md > 28 ? " (neki meseci se preskaču)" : "");
      }
      if (iv) t = `Svakih ${r.interval} meseci` + t.slice(7);
    } else {
      const [, m, d] = ymd(dn(startDate));
      t = `Godišnje, ${d}. ${MON_SR[(r.bymonth[0] || m) - 1]}`;
    }
    if (r.until) t += `, do ${fmtDate(r.until)}`;
    if (r.count) t += `, ${r.count} puta`;
    return t;
  }
  const fmtDate = (d) => {
    const [y, m, dd] = ymd(dn(d));
    return `${dd}. ${m}. ${y}.`;
  };
  const fmtDay = (d) => {
    const n = dn(d),
      [, m, dd] = ymd(n);
    return `${WD_SR[dow(n) - 1]} ${dd}.${m}.`;
  };
  const fmtRange = (s, e, tz) =>
    `${msToHm(s, tz || TZ)}–${msToHm(e, tz || TZ)}`;

  return {
    TZ,
    DAY,
    MIN,
    WD,
    WD_SR,
    WD_LONG,
    MON_SR,
    TEAM_DEFAULTS,
    PERSON_DEFAULTS,
    VIS,
    SHOW,
    dn,
    ds,
    addDays,
    dow,
    ymd,
    dim,
    toMin,
    hm,
    isDate,
    isLocal,
    validTz,
    wall,
    offMin,
    localToMs,
    msToLocal,
    msToDate,
    msToHm,
    iso,
    dayStart,
    parseWhen,
    parseRule,
    ruleToString,
    ruleFrom,
    occurDates,
    instances,
    wallDur,
    normPersonal,
    normMeeting,
    isMeeting,
    meetingPeople,
    teamCfg,
    personCfg,
    shootOf,
    shoots,
    shootLabel,
    clientName,
    personEvents,
    busyOf,
    merge,
    minus,
    dayStatus,
    conflicts,
    conflictId,
    conflictsOfEvent,
    conflictsOfDay,
    suggest,
    personName,
    visibleTo,
    projection,
    validate,
    seriesOps,
    describeRule,
    fmtDate,
    fmtDay,
    fmtRange,
  };
});
