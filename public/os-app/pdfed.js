/* Skeylo OS · PDF pregled i oznake (kao Preview na Mac-u), u pregledu fajla (notes.js openFv).
   Stranice crta PDF.js (vendor/pdfjs), preko njih: sloj teksta (biranje), SVG oznake i tekst.
   Oznake žive u dokumentu fajla: files/{id}.marks = [{ id, p, t, c, r?, pts?, w?, txt?, fs?, bg?, by, at }]
     p   = strana (od 0), koordinate u jedinicama strane pri razmeri 1 (gore levo = 0,0)
     t   = hl marker · ul podvlačenje · st precrtano · tx tekst · fx izmenjen tekst (pokrivač + tekst)
           ink olovka · box okvir
     r   = [[x, y, w, h], …] (hl/ul/st: redovi; tx/fx/box: jedan pravougaonik)
   Original se ne menja; Preuzmi pravi PDF sa oznakama (pdf-lib), Original je u meniju „…“.
   window.SKPdf(X) → { open(host, file), close(), sync(file), active() } */
(function () {
  "use strict";
  const BASE = "/os-app/vendor/pdfjs/";
  let LIB = null;
  const lib = () =>
    (LIB =
      LIB ||
      import(BASE + "pdf.min.mjs").then((m) => {
        m.GlobalWorkerOptions.workerSrc = BASE + "pdf.worker.min.mjs";
        return m;
      }));
  const HL = ["#ffd60a", "#7ee081", "#6cc4ff", "#ff8fb1", "#c9a2ff"],
    PEN = ["#e5484d", "#111111", "#0a84ff", "#30a46c", "#f5a524"],
    TOOLS = [
      ["sel", "Izbor", "M5 3l14 9-6 1.5L10 20z"],
      ["hl", "Marker", "M4 20h7M14.5 4.5l5 5L11 18H6v-5z"],
      ["ul", "Podvuci", "M7 4v6a5 5 0 0 0 10 0V4M5 20h14"],
      [
        "st",
        "Precrtaj",
        "M5 12h14M16 6.5C15 5 13.6 4.5 12 4.5c-2.5 0-4 1.3-4 3 0 4 8 2.5 8 7 0 1.8-1.7 3-4 3-1.8 0-3.3-.7-4.2-2",
      ],
      ["tx", "Tekst", "M5 6V4h14v2M12 4v16M9 20h6"],
      [
        "fx",
        "Izmeni tekst",
        "M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3zM13.5 6.5l3 3",
      ],
      ["ink", "Olovka", "M3 17c3-1 4-5 7-5s2 5 5 5 4-4 6-6"],
      ["box", "Okvir", "M4 5h16v14H4z"],
    ];
  const SVGI = (d) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  const IC = {
    undo: SVGI("M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"),
    redo: SVGI("m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3"),
    minus: SVGI("M5 12h14"),
    plus: SVGI("M12 5v14M5 12h14"),
    trash: SVGI("M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"),
    copy: SVGI("M9 9h11v11H9zM5 15H4V4h11v1"),
    more: SVGI("M5 12h.01M12 12h.01M19 12h.01"),
    fit: SVGI("M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"),
  };
  const r1 = (v) => Math.round(v * 10) / 10;
  const uid = () => Math.random().toString(36).slice(2, 10);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  window.SKPdf = function (X) {
    const esc = X.esc;
    let P = null; // otvoren PDF (jedan u isto vreme)

    /* ---------- čuvanje ---------- */
    function save() {
      if (!P) return;
      clearTimeout(P.saveT);
      const fid = P.file.id,
        marks = P.marks.slice();
      P.saveT = setTimeout(() => {
        P && (P.pending = false);
        const at = Date.now();
        if (P) P.savedAt = at;
        X.api
          .upd("files", fid, {
            marks,
            marksAt: at,
            updatedAt: at,
            updatedBy: X.me() ? X.me().id : null,
          })
          .catch((e) => X.toast(X.errMsg(e)));
      }, 450);
      P.pending = true;
    }
    function commit(next, keepRedo) {
      P.undo.push(P.marks);
      if (P.undo.length > 80) P.undo.shift();
      if (!keepRedo) P.redo = [];
      P.marks = next;
      paintMarks();
      save();
      bar();
    }
    const add = (m) =>
      commit([
        ...P.marks,
        { id: uid(), by: X.me() ? X.me().id : null, at: Date.now(), ...m },
      ]);
    const patch = (id, d) =>
      commit(P.marks.map((m) => (m.id === id ? { ...m, ...d } : m)));
    const drop = (id) => commit(P.marks.filter((m) => m.id !== id));
    function undo() {
      if (!P.undo.length) return;
      P.redo.push(P.marks);
      P.marks = P.undo.pop();
      P.sel = null;
      paintMarks();
      save();
      bar();
    }
    function redo() {
      if (!P.redo.length) return;
      P.undo.push(P.marks);
      P.marks = P.redo.pop();
      paintMarks();
      save();
      bar();
    }

    /* ---------- otvaranje ---------- */
    async function open(host, file) {
      close();
      const me = (P = {
        file,
        host,
        tool: "sel",
        hc: HL[0],
        pc: PEN[0],
        marks: Array.isArray(file.marks) ? file.marks.slice() : [],
        undo: [],
        redo: [],
        pages: [],
        scale: 1,
        fit: true,
        sel: null,
        savedAt: file.marksAt || 0,
      });
      host.innerHTML = `<div class="px" data-tool="sel">
        <div class="px-bar" role="toolbar" aria-label="Oznake"></div>
        <div class="px-sc" tabindex="-1"><div class="px-pages"><div class="px-load">Učitavam PDF…</div></div></div>
        <div class="px-pop" hidden></div>
      </div>`;
      P.root = host.firstElementChild;
      P.sc = P.root.querySelector(".px-sc");
      P.box = P.root.querySelector(".px-pages");
      P.pop = P.root.querySelector(".px-pop");
      bar();
      wire();
      try {
        const pdfjs = await lib();
        if (P !== me) return;
        const src = X.direct ? X.direct(file.url) : file.url;
        P.task = pdfjs.getDocument({
          url: new URL(src, location.href).href,
          cMapUrl: BASE + "cmaps/",
          cMapPacked: true,
          standardFontDataUrl: BASE + "standard_fonts/",
          wasmUrl: BASE + "wasm/",
          iccUrl: BASE + "iccs/",
          isEvalSupported: false,
          enableScripting: false,
        });
        P.doc = await P.task.promise;
        if (P !== me) return;
        P.lib = pdfjs;
        await layout();
      } catch (e) {
        if (P !== me) return;
        P.box.innerHTML = `<div class="px-load">PDF nije otvoren.<a class="pill" href="${esc(file.url)}" target="_blank" rel="noopener">Otvori u novom tabu</a></div>`;
      }
    }
    function close() {
      if (!P) return;
      const p = P;
      if (p.pending) {
        clearTimeout(p.saveT);
        const at = Date.now();
        X.api
          .upd("files", p.file.id, {
            marks: p.marks,
            marksAt: at,
            updatedAt: at,
            updatedBy: X.me() ? X.me().id : null,
          })
          .catch(() => {});
      }
      P = null;
      if (p.io) p.io.disconnect();
      if (p.off) p.off();
      p.pages.forEach((g) => g.task && g.task.cancel && g.task.cancel());
      try {
        const t = p.task || p.doc;
        if (t && t.destroy) Promise.resolve(t.destroy()).catch(() => {});
      } catch (e) {}
    }
    /* promena sa druge strane (drugi uređaj ili osoba); naše čuvanje u toku ima prednost */
    function sync(file) {
      if (!P || !file || file.id !== P.file.id) return;
      P.file = file;
      if (P.pending || P.edit || P.drag) return;
      if ((file.marksAt || 0) <= (P.savedAt || 0)) return;
      P.savedAt = file.marksAt || 0;
      P.marks = Array.isArray(file.marks) ? file.marks.slice() : [];
      if (P.sel && !P.marks.some((m) => m.id === P.sel)) P.sel = null;
      paintMarks();
      bar();
    }

    /* ---------- strane ---------- */
    async function layout() {
      const n = P.doc.numPages,
        me = P;
      /* dimenzije svih strana unapred (prva odmah, ostale u pozadini), pa skrol ne skače */
      const first = await P.doc.getPage(1);
      if (P !== me) return;
      const v1 = first.getViewport({ scale: 1 });
      P.pages = Array.from({ length: n }, (_, i) => ({
        i,
        w: v1.width,
        h: v1.height,
        page: i === 0 ? first : null,
      }));
      P.box.innerHTML = P.pages
        .map(
          (g) =>
            `<div class="px-pg" data-p="${g.i}"><canvas></canvas><div class="textLayer"></div><svg class="px-mk" aria-hidden="true"></svg><div class="px-tl"></div><span class="px-no">${g.i + 1}</span></div>`,
        )
        .join("");
      P.pages.forEach((g) => (g.el = P.box.children[g.i]));
      fitScale();
      sizePages();
      paintMarks();
      P.io = new IntersectionObserver(
        (es) => {
          for (const e of es) {
            const g = P && P.pages[+e.target.dataset.p];
            if (!g) continue;
            g.vis = e.isIntersecting;
            if (g.vis) draw(g);
            else if (g.cv && !g.busy) {
              /* daleko od ekrana: platno se oslobađa, sloj teksta i oznake ostaju */
              const c = document.createElement("canvas");
              g.el.replaceChild(c, g.cv);
              g.cv = null;
              g.ds = 0;
            }
          }
        },
        { root: P.sc, rootMargin: "900px 0px" },
      );
      P.pages.forEach((g) => P.io.observe(g.el));
      bar();
      for (let i = 1; i < n; i++) {
        const pg = await P.doc.getPage(i + 1).catch(() => null);
        if (P !== me) return;
        if (!pg) continue;
        const v = pg.getViewport({ scale: 1 }),
          g = P.pages[i];
        g.page = pg;
        if (Math.abs(v.width - g.w) > 0.5 || Math.abs(v.height - g.h) > 0.5) {
          g.w = v.width;
          g.h = v.height;
          sizePage(g);
          paintPage(g);
        }
      }
    }
    function fitScale() {
      if (!P.fit || !P.pages.length) return;
      const wmax = Math.max(...P.pages.map((g) => g.w)),
        avail = P.sc.clientWidth - (innerWidth < 700 ? 16 : 64);
      P.scale = clamp(avail / wmax, 0.3, innerWidth < 700 ? 3 : 1.6);
    }
    function sizePage(g) {
      g.el.style.width = Math.floor(g.w * P.scale) + "px";
      g.el.style.height = Math.floor(g.h * P.scale) + "px";
      g.el.style.setProperty("--scale-factor", P.scale);
    }
    function sizePages() {
      P.pages.forEach(sizePage);
      P.root.style.setProperty("--scale-factor", P.scale);
    }
    /* crtanje strane u oštrini ekrana; posle zuma ista strana se precrta */
    async function draw(g) {
      if (!P || !g.vis) return;
      const s = P.scale;
      if (g.ds === s || g.busy) return;
      g.busy = true;
      const me = P;
      try {
        const page = g.page || (g.page = await P.doc.getPage(g.i + 1));
        if (P !== me) return;
        const vp = page.getViewport({ scale: s }),
          dpr = Math.min(devicePixelRatio || 1, 2),
          k = Math.min(dpr, Math.sqrt(5e6 / (vp.width * vp.height))),
          cv = document.createElement("canvas");
        cv.width = Math.floor(vp.width * k);
        cv.height = Math.floor(vp.height * k);
        g.task = page.render({
          canvasContext: cv.getContext("2d", { alpha: false }),
          viewport: vp,
          transform: k !== 1 ? [k, 0, 0, k, 0, 0] : null,
        });
        await g.task.promise;
        if (P !== me) return;
        g.el.replaceChild(cv, g.el.querySelector("canvas"));
        g.cv = cv;
        g.ds = s;
        /* sloj teksta: biranje, marker po rečima i izmena teksta */
        const tl = g.el.querySelector(".textLayer");
        if (!g.tl) {
          g.tl = new P.lib.TextLayer({
            textContentSource: page.streamTextContent(),
            container: tl,
            viewport: vp,
          });
          await g.tl.render();
          g.hasText = !!tl.querySelector("span");
        } else g.tl.update({ viewport: vp });
      } catch (e) {
        /* otkazano crtanje (zum, zatvaranje) nije greška */
      } finally {
        g.busy = false;
        if (P === me && g.vis && g.ds !== P.scale) draw(g);
      }
    }
    function zoom(s, ax, ay) {
      if (!P || !P.pages.length) return;
      s = clamp(s, 0.3, 4);
      if (Math.abs(s - P.scale) < 0.001) return;
      const sc = P.sc,
        r = sc.getBoundingClientRect(),
        x = ax == null ? sc.clientWidth / 2 : ax - r.left,
        y = ay == null ? sc.clientHeight / 2 : ay - r.top,
        k = s / P.scale,
        nx = (sc.scrollLeft + x) * k - x,
        ny = (sc.scrollTop + y) * k - y;
      P.scale = s;
      P.fit = false;
      sizePages();
      sc.scrollLeft = nx;
      sc.scrollTop = ny;
      clearTimeout(P.zT);
      P.zT = setTimeout(
        () => P && P.pages.forEach((g) => g.vis && draw(g)),
        140,
      );
      bar();
    }

    /* ---------- oznake ---------- */
    const pageOf = (p) => P && P.pages[p];
    function paintMarks() {
      if (!P || !P.pages.length) return;
      P.pages.forEach(paintPage);
      if (P.sel && !P.marks.some((m) => m.id === P.sel)) P.sel = null;
      popSel();
    }
    function paintPage(g) {
      const svg = g.el.querySelector(".px-mk"),
        tl = g.el.querySelector(".px-tl"),
        ms = P.marks.filter((m) => m.p === g.i);
      svg.setAttribute("viewBox", `0 0 ${g.w} ${g.h}`);
      let s = "",
        t = "";
      for (const m of ms) {
        const on = m.id === P.sel ? " on" : "";
        if (m.t === "hl")
          s += `<g class="mk hl${on}" data-m="${m.id}">${m.r.map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="${esc(m.c)}"/>`).join("")}</g>`;
        else if (m.t === "ul" || m.t === "st")
          s += `<g class="mk ln${on}" data-m="${m.id}">${m.r
            .map(([x, y, w, h]) => {
              const yy = m.t === "ul" ? y + h * 0.94 : y + h * 0.55,
                th = Math.max(0.8, h * 0.075);
              return `<rect class="hit" x="${x}" y="${y}" width="${w}" height="${h}"/><rect x="${x}" y="${yy - th / 2}" width="${w}" height="${th}" fill="${esc(m.c)}"/>`;
            })
            .join("")}</g>`;
        else if (m.t === "ink")
          s += `<g class="mk ink${on}" data-m="${m.id}"><path d="${inkD(m.pts)}" stroke="${esc(m.c)}" stroke-width="${m.w || 2.4}" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path class="hit" d="${inkD(m.pts)}" stroke-width="${(m.w || 2.4) + 10}" fill="none"/></g>`;
        else if (m.t === "box") {
          const [x, y, w, h] = m.r[0];
          s += `<g class="mk bx${on}" data-m="${m.id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" stroke="${esc(m.c)}" stroke-width="${m.w || 2}" fill="none"/><rect class="hit" x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke-width="10"/></g>`;
        } else if (m.t === "tx" || m.t === "fx") {
          const [x, y, w, h] = m.r[0];
          if (P.edit && P.edit.id === m.id) continue;
          t += `<div class="mk mt ${m.t}${on}" data-m="${m.id}" style="left:calc(${x}px * var(--scale-factor));top:calc(${y}px * var(--scale-factor));${m.t === "fx" ? `width:calc(${w}px * var(--scale-factor));min-height:calc(${h}px * var(--scale-factor));--bg:${esc(m.bg || "#fff")};` : ""}--fs:${m.fs || 12};color:${esc(m.c || "#111")}">${esc(m.txt || "")}</div>`;
        }
      }
      if (svg.dataset.h !== s) svg.innerHTML = svg.dataset.h = s;
      if (tl.dataset.h !== t) {
        tl.querySelectorAll(".mk").forEach((e) => e.remove());
        tl.insertAdjacentHTML("afterbegin", (tl.dataset.h = t));
      }
    }
    function inkD(pts) {
      if (!pts || !pts.length) return "";
      let d = `M${pts[0][0]} ${pts[0][1]}`;
      if (pts.length === 1) return d + ` l0.01 0`;
      for (let i = 1; i < pts.length - 1; i++) {
        const [x1, y1] = pts[i],
          [x2, y2] = pts[i + 1];
        d += ` Q${x1} ${y1} ${r1((x1 + x2) / 2)} ${r1((y1 + y2) / 2)}`;
      }
      const L = pts[pts.length - 1];
      return d + ` L${L[0]} ${L[1]}`;
    }
    /* uprošćavanje linije olovke (Ramer–Douglas–Peucker), da dokument ostane mali */
    function simplify(pts, eps) {
      if (pts.length < 3) return pts;
      const d2 = (p, a, b) => {
        const dx = b[0] - a[0],
          dy = b[1] - a[1],
          l = dx * dx + dy * dy;
        if (!l) return (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2;
        const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l, 0, 1);
        return (p[0] - a[0] - t * dx) ** 2 + (p[1] - a[1] - t * dy) ** 2;
      };
      const keep = new Uint8Array(pts.length);
      keep[0] = keep[pts.length - 1] = 1;
      const st = [[0, pts.length - 1]];
      while (st.length) {
        const [a, b] = st.pop();
        let mx = 0,
          ix = -1;
        for (let i = a + 1; i < b; i++) {
          const d = d2(pts[i], pts[a], pts[b]);
          if (d > mx) ((mx = d), (ix = i));
        }
        if (mx > eps * eps) {
          keep[ix] = 1;
          st.push([a, ix], [ix, b]);
        }
      }
      return pts.filter((_, i) => keep[i]);
    }
    /* oznaka ispod tačke (SVG ne hvata klik, da se tekst ispod markera može birati) */
    function hit(g, pt) {
      const tol = 6 / P.scale,
        [px, py] = pt,
        inR = ([x, y, w, h], t) =>
          px >= x - t && px <= x + w + t && py >= y - t && py <= y + h + t;
      const ms = P.marks.filter(
        (m) => m.p === g.i && m.t !== "tx" && m.t !== "fx",
      );
      for (let i = ms.length - 1; i >= 0; i--) {
        const m = ms[i];
        if (m.t === "hl" || m.t === "ul" || m.t === "st") {
          if (m.r.some((r) => inR(r, 1))) return m;
        } else if (m.t === "box") {
          const r = m.r[0];
          if (
            inR(r, tol) &&
            !inR([r[0] + tol, r[1] + tol, r[2] - 2 * tol, r[3] - 2 * tol], 0)
          )
            return m;
        } else if (m.t === "ink") {
          const lim = (m.w || 2.4) / 2 + tol,
            p = m.pts;
          for (let k = 0; k < p.length; k++) {
            const a = p[k],
              b = p[k + 1] || a,
              dx = b[0] - a[0],
              dy = b[1] - a[1],
              l = dx * dx + dy * dy,
              t = l
                ? clamp(((px - a[0]) * dx + (py - a[1]) * dy) / l, 0, 1)
                : 0;
            if (Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy) <= lim)
              return m;
          }
        }
      }
      return null;
    }
    /* tačka na strani (jedinice strane) iz događaja */
    function at(g, e) {
      const r = g.el.getBoundingClientRect();
      return [
        clamp((e.clientX - r.left) / P.scale, 0, g.w),
        clamp((e.clientY - r.top) / P.scale, 0, g.h),
      ];
    }
    /* izabran tekst → redovi po stranama (spojeni po liniji) */
    function selRows() {
      const s = getSelection();
      if (!s || s.isCollapsed || !s.rangeCount) return null;
      const out = new Map();
      for (let k = 0; k < s.rangeCount; k++) {
        const rg = s.getRangeAt(k);
        if (!P.root.contains(rg.commonAncestorContainer)) continue;
        for (const cr of rg.getClientRects()) {
          if (cr.width < 1 || cr.height < 1) continue;
          const cx = cr.left + cr.width / 2,
            cy = cr.top + cr.height / 2;
          const g = P.pages.find((q) => {
            const b = q.el.getBoundingClientRect();
            return (
              cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom
            );
          });
          if (!g) continue;
          const b = g.el.getBoundingClientRect();
          const r = [
            (cr.left - b.left) / P.scale,
            (cr.top - b.top) / P.scale,
            cr.width / P.scale,
            cr.height / P.scale,
          ];
          if (!out.has(g.i)) out.set(g.i, []);
          out.get(g.i).push(r);
        }
      }
      if (!out.size) return null;
      /* isti red: preklapanje po visini ≥ 50% → jedan pravougaonik */
      const res = [];
      for (const [p, rs] of out) {
        rs.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
        const rows = [];
        for (const r of rs) {
          const L = rows[rows.length - 1];
          if (L) {
            const top = Math.max(L[1], r[1]),
              bot = Math.min(L[1] + L[3], r[1] + r[3]);
            if (
              bot - top > 0.5 * Math.min(L[3], r[3]) &&
              r[0] <= L[0] + L[2] + 6
            ) {
              const x0 = Math.min(L[0], r[0]),
                y0 = Math.min(L[1], r[1]),
                x1 = Math.max(L[0] + L[2], r[0] + r[2]),
                y1 = Math.max(L[1] + L[3], r[1] + r[3]);
              rows[rows.length - 1] = [x0, y0, x1 - x0, y1 - y0];
              continue;
            }
          }
          rows.push(r.slice());
        }
        res.push({ p, r: rows.map((r) => r.map(r1)) });
      }
      return res;
    }
    function markSel(t, c) {
      const rows = selRows();
      if (!rows) return false;
      getSelection().removeAllRanges();
      const next = [...P.marks];
      for (const x of rows)
        next.push({
          id: uid(),
          by: X.me() ? X.me().id : null,
          at: Date.now(),
          p: x.p,
          t,
          c,
          r: x.r,
        });
      commit(next);
      hidePop();
      return true;
    }

    /* ---------- traka ---------- */
    function bar() {
      if (!P) return;
      const t = P.tool,
        hlT = t === "hl" || t === "ul" || t === "st",
        pal = hlT ? HL : PEN,
        cur = hlT ? P.hc : P.pc,
        showPal = t !== "sel" && t !== "fx";
      const pct = Math.round(P.scale * 100);
      const h = `<div class="px-g">${TOOLS.map(
        ([k, n, d]) =>
          `<button type="button" class="px-b${k === t ? " on" : ""}" data-tool="${k}" title="${n}" aria-label="${n}" aria-pressed="${k === t}">${SVGI(d)}</button>`,
      ).join("")}</div>${
        showPal
          ? `<div class="px-g px-pal">${pal
              .map(
                (c) =>
                  `<button type="button" class="px-c${c === cur ? " on" : ""}" data-c="${c}" style="--c:${c}" aria-label="Boja"></button>`,
              )
              .join("")}</div>`
          : ""
      }<div class="px-g px-r"><button type="button" class="px-b" data-a="undo" title="Poništi (⌘Z)" aria-label="Poništi"${P.undo.length ? "" : " disabled"}>${IC.undo}</button><button type="button" class="px-b" data-a="redo" title="Ponovi (⇧⌘Z)" aria-label="Ponovi"${P.redo.length ? "" : " disabled"}>${IC.redo}</button><span class="px-sep"></span><button type="button" class="px-b" data-a="out" aria-label="Umanji">${IC.minus}</button><button type="button" class="px-z" data-a="fit" title="Cela širina">${pct}%</button><button type="button" class="px-b" data-a="in" aria-label="Uvećaj">${IC.plus}</button>${P.doc ? `<span class="px-pn">${P.doc.numPages} str.</span>` : ""}<button type="button" class="px-b" data-a="more" aria-label="Još">${IC.more}</button></div>`;
      const b = P.root.querySelector(".px-bar");
      if (b.dataset.h !== h) b.innerHTML = b.dataset.h = h;
      P.root.dataset.tool = t;
    }
    function setTool(t) {
      P.tool = t;
      P.sel = null;
      hidePop();
      paintMarks();
      bar();
    }

    /* ---------- iskačuće: izbor teksta i izabrana oznaka ---------- */
    function hidePop() {
      if (P && P.pop) P.pop.hidden = true;
    }
    function placePop(rect) {
      const pop = P.pop,
        R = P.root.getBoundingClientRect();
      pop.hidden = false;
      const w = pop.offsetWidth,
        h = pop.offsetHeight;
      let x = rect.left + rect.width / 2 - w / 2 - R.left,
        y = rect.top - h - 10 - R.top;
      if (y < 56) y = rect.bottom + 10 - R.top;
      pop.style.left = clamp(x, 8, R.width - w - 8) + "px";
      pop.style.top = clamp(y, 8, R.height - h - 8) + "px";
    }
    function popText() {
      const s = getSelection();
      if (
        !s ||
        s.isCollapsed ||
        !s.rangeCount ||
        !P.root.contains(s.anchorNode)
      )
        return hidePop();
      const rect = s.getRangeAt(0).getBoundingClientRect();
      P.pop.innerHTML = `${HL.slice(0, 4)
        .map(
          (c) =>
            `<button type="button" class="px-c" data-sm="hl" data-c="${c}" style="--c:${c}" aria-label="Marker"></button>`,
        )
        .join(
          "",
        )}<span class="px-sep"></span><button type="button" class="px-b" data-sm="ul" title="Podvuci">${SVGI(TOOLS[2][2])}</button><button type="button" class="px-b" data-sm="st" title="Precrtaj">${SVGI(TOOLS[3][2])}</button><button type="button" class="px-b" data-sm="copy" title="Kopiraj">${IC.copy}</button>`;
      placePop(rect);
    }
    function popSel() {
      if (!P) return;
      const m = P.sel && P.marks.find((x) => x.id === P.sel);
      if (!m) {
        if (P.pop && P.pop.dataset.k === "m") hidePop();
        return;
      }
      const g = pageOf(m.p);
      const el = g && g.el.querySelector(`[data-m="${m.id}"]`);
      if (!el) return hidePop();
      const pal = m.t === "hl" || m.t === "ul" || m.t === "st" ? HL : PEN;
      P.pop.dataset.k = "m";
      P.pop.innerHTML = `${
        m.t === "fx"
          ? ""
          : pal
              .map(
                (c) =>
                  `<button type="button" class="px-c${c === m.c ? " on" : ""}" data-mc="${c}" style="--c:${c}" aria-label="Boja"></button>`,
              )
              .join("") + `<span class="px-sep"></span>`
      }${
        m.t === "tx" || m.t === "fx"
          ? `<button type="button" class="px-b" data-ma="fs-" title="Manji tekst">A−</button><button type="button" class="px-b" data-ma="fs+" title="Veći tekst">A+</button><button type="button" class="px-b" data-ma="edit" title="Izmeni">${SVGI(TOOLS[5][2])}</button>`
          : ""
      }<button type="button" class="px-b danger" data-ma="del" title="Obriši">${IC.trash}</button>`;
      placePop(el.getBoundingClientRect());
    }

    /* ---------- tekst: novi okvir i izmena ---------- */
    function editText(m, fresh, all) {
      const g = pageOf(m.p);
      if (!g) return;
      P.edit = { id: m.id, fresh };
      paintPage(g);
      const [x, y, w, h] = m.r[0];
      const ed = document.createElement("div");
      ed.className = "mk mt " + m.t + " editing";
      ed.contentEditable = "plaintext-only";
      if (ed.contentEditable !== "plaintext-only") ed.contentEditable = "true";
      ed.spellcheck = false;
      ed.style.cssText = `left:calc(${x}px * var(--scale-factor));top:calc(${y}px * var(--scale-factor));${m.t === "fx" ? `min-width:calc(${w}px * var(--scale-factor));min-height:calc(${h}px * var(--scale-factor));--bg:${m.bg || "#fff"};` : ""}--fs:${m.fs || 12};color:${m.c || "#111"}`;
      ed.textContent = m.txt || "";
      g.el.querySelector(".px-tl").appendChild(ed);
      hidePop();
      ed.focus();
      const r = document.createRange();
      r.selectNodeContents(ed);
      if (all) {
        const s = getSelection();
        s.removeAllRanges();
        s.addRange(r);
      }
      /* fresh: oznaka je već u P.marks, a stanje pre nje je na vrhu P.undo */
      const done = (keep) => {
        if (!P || !P.edit || P.edit.id !== m.id) return;
        const fr = P.edit.fresh,
          txt = ed.innerText.replace(/\n$/, ""),
          cur = P.marks.find((q) => q.id === m.id),
          W = ed.offsetWidth / P.scale,
          H = ed.offsetHeight / P.scale;
        P.edit = null;
        ed.remove();
        const back = () => {
          P.marks = P.undo.pop() || P.marks.filter((q) => q.id !== m.id);
          paintMarks();
          bar();
        };
        if (!keep || !cur) return fr ? back() : paintPage(g);
        if (!txt.trim() && m.t === "tx") {
          if (fr) return back();
          return commit(P.marks.filter((q) => q.id !== m.id));
        }
        if (txt === cur.txt && !fr) return paintPage(g);
        const ww = Math.max(m.t === "fx" ? cur.r[0][2] : 8, W),
          hh = Math.max(m.t === "fx" ? cur.r[0][3] : 0, H);
        const next = P.marks.map((q) =>
          q.id === m.id ? { ...q, txt, r: [[x, y, r1(ww), r1(hh)]] } : q,
        );
        if (fr) {
          P.redo = [];
          P.marks = next;
          paintMarks();
          save();
          bar();
        } else commit(next);
      };
      ed.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          done(false);
        } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          ed.blur();
        }
      });
      ed.addEventListener("blur", () => done(true));
    }
    function newText(g, pt) {
      const fs = 14;
      const m = {
        id: uid(),
        by: X.me() ? X.me().id : null,
        at: Date.now(),
        p: g.i,
        t: "tx",
        c: P.pc === "#f5a524" ? "#111111" : P.pc,
        fs,
        txt: "",
        r: [[r1(pt[0]), r1(Math.max(0, pt[1] - fs * 0.6)), 40, fs * 1.2]],
      };
      P.undo.push(P.marks);
      P.marks = [...P.marks, m];
      setTool("sel");
      editText(m, true, false);
    }
    /* izmena postojećeg teksta: pokrivač u boji pozadine + nov tekst, iste veličine */
    function fixText(span, g) {
      const b = g.el.getBoundingClientRect(),
        r = span.getBoundingClientRect();
      const x = (r.left - b.left) / P.scale,
        y = (r.top - b.top) / P.scale,
        w = r.width / P.scale,
        h = r.height / P.scale;
      let bg = "#ffffff";
      try {
        if (g.cv) {
          const k = g.cv.width / g.el.clientWidth,
            cx = clamp(
              Math.round((r.left - b.left - 3) * k),
              0,
              g.cv.width - 1,
            ),
            cy = clamp(
              Math.round((r.top - b.top + r.height / 2) * k),
              0,
              g.cv.height - 1,
            ),
            d = g.cv.getContext("2d").getImageData(cx, cy, 1, 1).data;
          bg = `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
        }
      } catch (e) {}
      const m = {
        id: uid(),
        by: X.me() ? X.me().id : null,
        at: Date.now(),
        p: g.i,
        t: "fx",
        c: "#111111",
        bg,
        fs: r1(h * 0.86),
        txt: span.textContent,
        r: [[r1(x - 1), r1(y - 0.5), r1(w + 2), r1(h + 1)]],
      };
      P.undo.push(P.marks);
      P.marks = [...P.marks, m];
      editText(m, true, true);
    }

    /* ---------- preuzimanje sa oznakama ---------- */
    async function exportPdf() {
      if (!P || !P.doc) return;
      const me = P;
      X.toast("Pravim PDF sa oznakama…");
      try {
        const load = (src) =>
          new Promise((res, rej) => {
            const s = document.createElement("script");
            s.src = src;
            s.onload = res;
            s.onerror = rej;
            document.head.appendChild(s);
          });
        await Promise.all([
          window.PDFLib ? 0 : load("/os-app/vendor/pdf-lib.min.js"),
          window.fontkit ? 0 : load("/os-app/vendor/fontkit.umd.min.js"),
        ]);
        const [bytes, font] = await Promise.all([
          me.doc.getData(),
          fetch("/os-app/fonts/DejaVuSans.ttf").then((r) => r.arrayBuffer()),
        ]);
        const { PDFDocument, rgb, BlendMode, LineCapStyle, degrees } =
          window.PDFLib;
        const out = await PDFDocument.load(bytes, { ignoreEncryption: true });
        out.registerFontkit(window.fontkit);
        const F = await out.embedFont(font, { subset: true });
        const col = (h) => {
          const n = parseInt(String(h || "#000").slice(1), 16);
          return rgb(
            ((n >> 16) & 255) / 255,
            ((n >> 8) & 255) / 255,
            (n & 255) / 255,
          );
        };
        for (const m of me.marks) {
          const pg = out.getPage(m.p),
            jp =
              me.pages[m.p] &&
              (me.pages[m.p].page || (await me.doc.getPage(m.p + 1)));
          if (!pg || !jp) continue;
          const vp = jp.getViewport({ scale: 1 }),
            P2 = (x, y) => vp.convertToPdfPoint(x, y),
            rect = ([x, y, w, h]) => {
              const a = P2(x, y),
                b = P2(x + w, y + h);
              return {
                x: Math.min(a[0], b[0]),
                y: Math.min(a[1], b[1]),
                width: Math.abs(b[0] - a[0]),
                height: Math.abs(b[1] - a[1]),
              };
            };
          const rot = vp.rotation || 0;
          if (m.t === "hl")
            m.r.forEach((r) =>
              pg.drawRectangle({
                ...rect(r),
                color: col(m.c),
                opacity: 0.45,
                blendMode: BlendMode.Multiply,
              }),
            );
          else if (m.t === "ul" || m.t === "st")
            m.r.forEach(([x, y, w, h]) => {
              const th = Math.max(0.8, h * 0.075),
                yy = m.t === "ul" ? y + h * 0.94 : y + h * 0.55;
              pg.drawRectangle({
                ...rect([x, yy - th / 2, w, th]),
                color: col(m.c),
              });
            });
          else if (m.t === "box")
            pg.drawRectangle({
              ...rect(m.r[0]),
              borderColor: col(m.c),
              borderWidth: m.w || 2,
            });
          else if (m.t === "ink") {
            const pts = m.pts.map(([x, y]) => P2(x, y));
            for (let i = 1; i < pts.length; i++)
              pg.drawLine({
                start: { x: pts[i - 1][0], y: pts[i - 1][1] },
                end: { x: pts[i][0], y: pts[i][1] },
                thickness: m.w || 2.4,
                color: col(m.c),
                lineCap: LineCapStyle.Round,
              });
          } else if (m.t === "tx" || m.t === "fx") {
            if (m.t === "fx")
              pg.drawRectangle({
                ...rect(m.r[0]),
                color: col(m.bg || "#ffffff"),
              });
            const fs = m.fs || 12,
              [x, y] = m.r[0];
            String(m.txt || "")
              .split("\n")
              .forEach((line, i) => {
                const [px, py] = P2(
                  x + (m.t === "fx" ? 1 : 0),
                  y + fs * (i * 1.2 + 0.95),
                );
                pg.drawText(line, {
                  x: px,
                  y: py,
                  size: fs,
                  font: F,
                  color: col(m.c || "#111"),
                  rotate: degrees(rot ? -rot : 0),
                });
              });
          }
        }
        const blob = new Blob([await out.save()], { type: "application/pdf" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = me.file.name || "dokument.pdf";
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          URL.revokeObjectURL(a.href);
          a.remove();
        }, 4000);
      } catch (e) {
        X.toast("PDF sa oznakama nije napravljen");
      }
    }
    function moreMenu(btn) {
      P.pop.dataset.k = "more";
      P.pop.innerHTML = `<div class="px-menu"><button type="button" data-ma="dl">Preuzmi sa oznakama</button><a href="${esc(P.file.url)}" download="${esc(P.file.name || "dokument.pdf")}">Preuzmi original</a>${P.marks.length ? `<button type="button" data-ma="clear" class="danger">Ukloni sve oznake (${P.marks.length})</button>` : ""}</div>`;
      placePop(btn.getBoundingClientRect());
    }

    /* ---------- događaji ---------- */
    function wire() {
      const root = P.root,
        sc = P.sc;
      root.addEventListener("click", (e) => {
        if (!P) return;
        const tb = e.target.closest("[data-tool]");
        if (tb && tb.classList.contains("px-b"))
          return setTool(tb.dataset.tool);
        const cb = e.target.closest(".px-bar [data-c]");
        if (cb) {
          if (P.tool === "hl" || P.tool === "ul" || P.tool === "st")
            P.hc = cb.dataset.c;
          else P.pc = cb.dataset.c;
          return bar();
        }
        const a = e.target.closest("[data-a]");
        if (a) {
          const k = a.dataset.a;
          if (k === "undo") undo();
          else if (k === "redo") redo();
          else if (k === "in") zoom(P.scale * 1.2);
          else if (k === "out") zoom(P.scale / 1.2);
          else if (k === "fit") {
            P.fit = true;
            const s0 = P.scale;
            fitScale();
            const s = P.scale;
            P.scale = s0;
            zoom(s);
            P.fit = true;
          } else if (k === "more") moreMenu(a);
          return;
        }
        const sm = e.target.closest("[data-sm]");
        if (sm) {
          const k = sm.dataset.sm;
          if (k === "copy") {
            const t = String(getSelection() || "");
            navigator.clipboard.writeText(t).then(
              () => X.toast("Kopirano"),
              () => {},
            );
            hidePop();
          } else
            markSel(
              k,
              k === "hl" ? sm.dataset.c : k === "ul" ? "#e5484d" : "#e5484d",
            );
          return;
        }
        const mc = e.target.closest("[data-mc]");
        if (mc && P.sel) return patch(P.sel, { c: mc.dataset.mc });
        const ma = e.target.closest("[data-ma]");
        if (ma) {
          const k = ma.dataset.ma,
            m = P.sel && P.marks.find((x) => x.id === P.sel);
          if (k === "dl") {
            hidePop();
            return exportPdf();
          }
          if (k === "clear") {
            hidePop();
            commit([]);
            X.toast("Oznake su uklonjene", () => undo());
            return;
          }
          if (!m) return;
          if (k === "del") {
            P.sel = null;
            drop(m.id);
            hidePop();
          } else if (k === "fs+" || k === "fs-")
            patch(m.id, {
              fs: clamp(
                r1((m.fs || 12) * (k === "fs+" ? 1.15 : 1 / 1.15)),
                5,
                96,
              ),
            });
          else if (k === "edit") editText(m, false, true);
          return;
        }
        if (P.pop.contains(e.target)) return;
        if (P.tool !== "sel") return;
        /* klik na oznaku u izboru: izaberi je (tekst okvir direktno, ostalo po geometriji) */
        const mk = e.target.closest(".mt[data-m]");
        if (mk && !mk.classList.contains("editing")) {
          P.sel = mk.dataset.m;
          paintMarks();
          return;
        }
        const pe = e.target.closest(".px-pg"),
          s = getSelection();
        const m =
          pe &&
          (!s || s.isCollapsed) &&
          hit(P.pages[+pe.dataset.p], at(P.pages[+pe.dataset.p], e));
        if (m) {
          P.sel = m.id;
          paintMarks();
        } else if (P.sel) {
          P.sel = null;
          paintMarks();
        }
      });
      root.addEventListener("dblclick", (e) => {
        if (!P) return;
        const mk = e.target.closest(".mt[data-m]");
        if (!mk) return;
        const m = P.marks.find((x) => x.id === mk.dataset.m);
        if (m) editText(m, false, true);
      });
      /* olovka, okvir, tekst, izmena, marker preko površine (sken bez teksta) */
      root.addEventListener("pointerdown", (e) => {
        if (!P || e.button > 0) return;
        const pe = e.target.closest(".px-pg");
        if (!pe || e.target.closest(".editing")) return;
        const g = P.pages[+pe.dataset.p],
          t = P.tool;
        if (t === "sel") {
          /* tekst okvir se pomera prevlačenjem */
          const mk = e.target.closest(".mt.tx[data-m]");
          if (!mk) return;
          const m = P.marks.find((x) => x.id === mk.dataset.m);
          if (!m) return;
          const p0 = at(g, e),
            r0 = m.r[0];
          P.drag = { id: m.id, moved: false };
          const mv = (ev) => {
            const p = at(g, ev),
              dx = p[0] - p0[0],
              dy = p[1] - p0[1];
            if (!P.drag.moved && Math.hypot(dx, dy) * P.scale < 4) return;
            P.drag.moved = true;
            mk.style.left = `calc(${r0[0] + dx}px * var(--scale-factor))`;
            mk.style.top = `calc(${r0[1] + dy}px * var(--scale-factor))`;
            P.drag.to = [r1(r0[0] + dx), r1(r0[1] + dy), r0[2], r0[3]];
          };
          const up = () => {
            removeEventListener("pointermove", mv);
            removeEventListener("pointerup", up);
            const d = P && P.drag;
            if (!d) return;
            P.drag = null;
            if (d.moved && d.to) patch(d.id, { r: [d.to] });
          };
          addEventListener("pointermove", mv);
          addEventListener("pointerup", up);
          return;
        }
        if (t === "tx") {
          e.preventDefault();
          return newText(g, at(g, e));
        }
        if (t === "fx") {
          const sp = e.target.closest(".textLayer span");
          if (sp && sp.textContent.trim()) {
            e.preventDefault();
            fixText(sp, g);
          } else X.toast("Klikni na tekst koji menjaš");
          return;
        }
        if (
          (t === "hl" || t === "ul" || t === "st") &&
          e.target.closest(".textLayer span")
        )
          return; // biranje teksta, oznaka na pointerup
        if (t === "hl" || t === "ink" || t === "box") {
          e.preventDefault();
          pe.setPointerCapture(e.pointerId);
          const p0 = at(g, e),
            svg = pe.querySelector(".px-mk"),
            NS = "http://www.w3.org/2000/svg",
            live = document.createElementNS(NS, t === "ink" ? "path" : "rect");
          const c = t === "hl" ? P.hc : P.pc;
          if (t === "ink") {
            live.setAttribute("stroke", c);
            live.setAttribute("stroke-width", 2.4);
            live.setAttribute("fill", "none");
            live.setAttribute("stroke-linecap", "round");
            live.setAttribute("stroke-linejoin", "round");
          } else if (t === "box") {
            live.setAttribute("stroke", c);
            live.setAttribute("stroke-width", 2);
            live.setAttribute("fill", "none");
          } else {
            live.setAttribute("fill", c);
            live.setAttribute("class", "live-hl");
          }
          svg.appendChild(live);
          const pts = [p0.map(r1)];
          let r = null;
          const mv = (ev) => {
            const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev];
            for (const q of evs.length ? evs : [ev]) {
              const p = at(g, q);
              if (t === "ink") pts.push(p.map(r1));
              else
                r = [
                  Math.min(p0[0], p[0]),
                  Math.min(p0[1], p[1]),
                  Math.abs(p[0] - p0[0]),
                  Math.abs(p[1] - p0[1]),
                ];
            }
            if (t === "ink") live.setAttribute("d", inkD(pts));
            else if (r) {
              live.setAttribute("x", r[0]);
              live.setAttribute("y", r[1]);
              live.setAttribute("width", r[2]);
              live.setAttribute("height", r[3]);
            }
          };
          const up = () => {
            pe.removeEventListener("pointermove", mv);
            pe.removeEventListener("pointerup", up);
            pe.removeEventListener("pointercancel", up);
            live.remove();
            if (!P) return;
            if (t === "ink") {
              add({ p: g.i, t: "ink", c, w: 2.4, pts: simplify(pts, 0.6) });
            } else if (r && r[2] * P.scale > 4 && r[3] * P.scale > 4)
              add({ p: g.i, t, c, r: [r.map(r1)] });
          };
          pe.addEventListener("pointermove", mv);
          pe.addEventListener("pointerup", up);
          pe.addEventListener("pointercancel", up);
        }
      });
      /* posle biranja teksta: u alatima markera odmah oznaka, u izboru mala traka */
      const onUp = () =>
        setTimeout(() => {
          if (!P) return;
          const t = P.tool;
          if (t === "hl" || t === "ul" || t === "st") {
            if (!markSel(t, t === "hl" ? P.hc : P.pc)) return;
          } else if (t === "sel" && !P.sel) popText();
        }, 0);
      root.addEventListener("pointerup", onUp);
      const onSel = () => {
        if (!P || P.tool !== "sel" || P.sel) return;
        const s = getSelection();
        if (!s || s.isCollapsed) {
          if (P.pop.dataset.k !== "m" && P.pop.dataset.k !== "more") hidePop();
        }
      };
      document.addEventListener("selectionchange", onSel);
      /* zum: ⌘/Ctrl + točkić ili štipanje na touchpad-u */
      sc.addEventListener(
        "wheel",
        (e) => {
          if (!P || (!e.ctrlKey && !e.metaKey)) return;
          e.preventDefault();
          zoom(P.scale * Math.exp(-e.deltaY * 0.0045), e.clientX, e.clientY);
        },
        { passive: false },
      );
      /* štipanje na telefonu: dva prsta zumiraju */
      let pinch = null;
      sc.addEventListener(
        "touchstart",
        (e) => {
          if (P && e.touches.length === 2) {
            const [a, b] = e.touches;
            pinch = {
              d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
              s: P.scale,
            };
          }
        },
        { passive: true },
      );
      sc.addEventListener(
        "touchmove",
        (e) => {
          if (!P || !pinch || e.touches.length !== 2) return;
          e.preventDefault();
          const [a, b] = e.touches,
            d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
          zoom(
            pinch.s * (d / pinch.d),
            (a.clientX + b.clientX) / 2,
            (a.clientY + b.clientY) / 2,
          );
        },
        { passive: false },
      );
      sc.addEventListener("touchend", (e) => {
        if (e.touches.length < 2) pinch = null;
      });
      sc.addEventListener(
        "scroll",
        () => {
          if (P && P.pop && !P.pop.hidden && P.pop.dataset.k !== "more") {
            if (P.sel) popSel();
            else hidePop();
          }
        },
        { passive: true },
      );
      const onKey = (e) => {
        if (!P || !document.body.contains(P.root)) return;
        if (
          e.target.closest &&
          e.target.closest("input,textarea,select,[contenteditable]")
        )
          return;
        const mod = e.metaKey || e.ctrlKey;
        if (mod && e.key.toLowerCase() === "z") {
          e.preventDefault();
          e.stopPropagation();
          e.shiftKey ? redo() : undo();
        } else if ((e.key === "Backspace" || e.key === "Delete") && P.sel) {
          e.preventDefault();
          const id = P.sel;
          P.sel = null;
          drop(id);
          hidePop();
        } else if (
          e.key === "Escape" &&
          (P.sel || !P.pop.hidden || P.tool !== "sel")
        ) {
          e.preventDefault();
          e.stopPropagation();
          P.sel = null;
          hidePop();
          setTool("sel");
        } else if (mod && (e.key === "=" || e.key === "+")) {
          e.preventDefault();
          zoom(P.scale * 1.2);
        } else if (mod && e.key === "-") {
          e.preventDefault();
          zoom(P.scale / 1.2);
        } else if (mod && e.key === "0") {
          e.preventDefault();
          root.querySelector('[data-a="fit"]').click();
        }
      };
      addEventListener("keydown", onKey, true);
      let rT = 0;
      const onRs = () => {
        clearTimeout(rT);
        rT = setTimeout(() => {
          if (!P || !P.fit || !P.pages.length) return;
          const s0 = P.scale;
          fitScale();
          if (Math.abs(P.scale - s0) > 0.001) {
            sizePages();
            P.pages.forEach((g) => g.vis && draw(g));
            bar();
          }
        }, 120);
      };
      addEventListener("resize", onRs);
      P.off = () => {
        removeEventListener("keydown", onKey, true);
        removeEventListener("resize", onRs);
        document.removeEventListener("selectionchange", onSel);
      };
    }

    return {
      open,
      close,
      sync,
      active: () => !!P,
      download: () => (P && P.marks.length ? (exportPdf(), true) : false),
    };
  };
})();
