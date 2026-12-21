/* Sonda za testove selekcije (harness.mjs je ubacuje kroz addInitScript): beleži programske
   izmene selekcije, fokus i skrol sa stekom u window.__seldbg i pokazuje poslednjih 15 u uglu.
   Ne menja ponašanje. Isti kod je bio privremeni ?seldebug=1 režim u aplikaciji. */
(() => {
  const q = new URLSearchParams(location.search).get("seldebug");
  if (q === "1") sessionStorage.setItem("seldebug", "1");
  if (q === "0") sessionStorage.removeItem("seldebug");
  if (sessionStorage.getItem("seldebug") !== "1") return;

  const LOG = (window.__seldbg = []),
    t0 = performance.now();
  let box = null,
    raf = 0;
  const ts = () => ((performance.now() - t0) / 1000).toFixed(2);
  const sy = () => Math.round(scrollY);

  /* gde je tačka selekcije: broj bloka (.nb), ofset u tekstu i par slova oko nje */
  function where(n, o) {
    if (!n) return "∅";
    const e = n.nodeType === 1 ? n : n.parentElement;
    const nb = e && e.closest && e.closest(".nb");
    let tag;
    if (nb) {
      const all = [...nb.parentElement.querySelectorAll(":scope > .nb")];
      tag = "b" + all.indexOf(nb) + (nb.dataset.t ? "/" + nb.dataset.t : "");
    } else
      tag =
        (e && (e.id ? "#" + e.id : e.tagName && e.tagName.toLowerCase())) ||
        "?";
    let ctx = "";
    if (n.nodeType === 3)
      ctx = JSON.stringify(
        n.data.slice(Math.max(0, o - 4), o) + "|" + n.data.slice(o, o + 4),
      );
    else ctx = "@" + o;
    return tag + " " + ctx;
  }
  /* ko je pozvao: prva linija steka iz naših fajlova, bez ovog fajla */
  function caller() {
    const st = (new Error().stack || "").split("\n");
    const l = st.find(
      (x) => /os-app\/(?!seldebug)/.test(x) && !/seldebug\.js/.test(x),
    );
    if (!l) return "";
    const m = l.match(/(?:at |^)([^@(\s]*)[@ (]*.*os-app\/([\w.-]+):(\d+)/);
    return m ? " ← " + (m[1] || "?") + " " + m[2] + ":" + m[3] : "";
  }
  function add(kind, msg, stack) {
    const row = {
      t: ts(),
      kind,
      msg,
      y: sy(),
      ae: aeOf(),
      stack: stack || "",
    };
    LOG.push(row);
    if (LOG.length > 5000) LOG.shift();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(paint);
  }
  function aeOf() {
    const a = document.activeElement;
    if (!a || a === document.body) return "body";
    const nb = a.closest && a.closest(".nb");
    if (nb) return "nb-t";
    return a.id
      ? "#" + a.id
      : a.className
        ? "." + String(a.className).split(" ")[0]
        : a.tagName.toLowerCase();
  }
  function paint() {
    if (!document.body) return;
    if (!box) {
      box = document.createElement("div");
      box.id = "seldbg";
      box.setAttribute("aria-hidden", "true");
      box.style.cssText =
        "position:fixed;left:4px;bottom:4px;z-index:2147483647;max-width:calc(100vw - 8px);" +
        "background:rgba(0,0,0,.82);color:#9f9;font:10px/1.25 ui-monospace,Menlo,monospace;" +
        "padding:4px 6px;border-radius:6px;pointer-events:none;-webkit-user-select:none;user-select:none;" +
        "white-space:pre-wrap;word-break:break-all";
      document.body.appendChild(box);
    }
    box.textContent = LOG.slice(-15)
      .map((r) => `${r.t} ${r.kind} ${r.msg} y=${r.y} ae=${r.ae}${r.stack}`)
      .join("\n");
  }

  /* programske izmene selekcije */
  const SP = Selection.prototype;
  for (const name of [
    "setBaseAndExtent",
    "addRange",
    "removeAllRanges",
    "removeRange",
    "collapse",
    "setPosition",
    "collapseToStart",
    "collapseToEnd",
    "extend",
    "selectAllChildren",
    "empty",
    "modify",
  ]) {
    const orig = SP[name];
    if (typeof orig !== "function") continue;
    SP[name] = function (...a) {
      let d = "";
      if (name === "setBaseAndExtent")
        d = where(a[0], a[1]) + " → " + where(a[2], a[3]);
      else if (name === "addRange" && a[0])
        d =
          where(a[0].startContainer, a[0].startOffset) +
          " → " +
          where(a[0].endContainer, a[0].endOffset);
      else if (
        name === "collapse" ||
        name === "setPosition" ||
        name === "extend"
      )
        d = where(a[0], a[1]);
      add("SEL." + name, d, caller());
      return orig.apply(this, a);
    };
  }
  /* fokus i skrol */
  const of = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (o) {
    const tgt = this.classList.contains("nb-t")
      ? "nb-t"
      : this.id
        ? "#" + this.id
        : this.className
          ? "." + String(this.className).split(" ")[0]
          : this.tagName;
    add(
      "FOCUS",
      tgt +
        (o && o.preventScroll ? " noScroll" : " SCROLL!") +
        (document.activeElement === this ? " (već aktivan)" : ""),
      caller(),
    );
    return of.call(this, o);
  };
  for (const [obj, name] of [
    [window, "scrollTo"],
    [window, "scrollBy"],
    [window, "scroll"],
    [Element.prototype, "scrollIntoView"],
    [Element.prototype, "scrollTo"],
    [Element.prototype, "scrollBy"],
  ]) {
    const orig = obj[name];
    if (typeof orig !== "function") continue;
    obj[name] = function (...a) {
      add("SCROLLCALL", name + " " + JSON.stringify(a).slice(0, 40), caller());
      return orig.apply(this, a);
    };
  }
  let lastY = scrollY;
  addEventListener(
    "scroll",
    () => {
      const y = scrollY;
      if (Math.abs(y - lastY) >= 2)
        add("scroll", (y > lastY ? "+" : "") + Math.round(y - lastY));
      lastY = y;
    },
    { passive: true, capture: true },
  );
  document.addEventListener("selectionchange", () => {
    const s = getSelection();
    add(
      "sc",
      s.rangeCount
        ? s.isCollapsed
          ? "• " + where(s.anchorNode, s.anchorOffset)
          : where(s.anchorNode, s.anchorOffset) +
            " ⇢ " +
            where(s.focusNode, s.focusOffset)
        : "none",
    );
  });
  for (const ev of ["touchstart", "touchend", "touchcancel"])
    document.addEventListener(ev, () => add(ev.replace("touch", "T-"), ""), {
      passive: true,
      capture: true,
    });
  if (window.visualViewport)
    visualViewport.addEventListener("resize", () =>
      add(
        "vv",
        "h=" +
          Math.round(visualViewport.height) +
          " top=" +
          Math.round(visualViewport.offsetTop),
      ),
    );
  /* koren editora postaje / prestaje da bude contenteditable (SP režim) */
  new MutationObserver((ms) => {
    for (const m of ms)
      if (m.target.classList && m.target.classList.contains("nbroot"))
        add(
          "CE",
          m.target.id +
            " contenteditable=" +
            m.target.getAttribute("contenteditable"),
        );
  }).observe(document, {
    subtree: true,
    attributes: true,
    attributeFilter: ["contenteditable"],
  });
  add(
    "seldebug",
    "uključen " +
      navigator.userAgent.match(/(iPhone|iPad|Mac|Android)[^;)]*/)?.[0],
  );
})();
