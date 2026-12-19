/* Skeylo media: brze slike i video u OS-u i CRM-u (window.SkeyloMedia).
   Original ostaje kakav jeste (Export, Preuzmi, Ads Manager). Za prikaz postoje manje verzije u
   javnom bucketu os-assets, sa imenom izvedenim iz originala, pa dokumenti ne moraju da se menjaju:
     v/<k>.t.webp  sličica: kraća strana 480 px, duža najviše 1280
     v/<k>.p.webp  pregled: duža strana najviše 2048 px
     v/<k>.a.webp  pregled GIF-a (animiran)
     v/<k>.p.mp4   video za gledanje: 720p H.264, moov na početku (kreće odmah)
   <k> = id u os-assets ("/_blob/<id>") ili "c/" + putanja u bucketu creatives.
   Nove verzije pravi OS pri otpremanju (make + store), za stare fajlove ih pravi
   scripts/media-variants.mjs. Ako verzija ne postoji, slika pada na Supabase transformaciju pa na
   original, video na original; promašaj se pamti na uređaju 12 h. Sve ide pravo na Supabase CDN,
   ne preko /_blob (Vercel proxy je 5-10x sporiji za velike fajlove). */
(() => {
  const E = window.OS_ENV || {};
  const SB = String(E.url || "").replace(/\/+$/, "");
  const PUB = SB + "/storage/v1/object/public/",
    REN = SB + "/storage/v1/render/image/public/",
    VB = PUB + "os-assets/v/";
  /* Supabase transformacija kad verzija još ne postoji (bez uvećavanja, WebP/AVIF po pregledaču) */
  const RQ = {
    t: "width=560&height=560&resize=contain&quality=75",
    p: "width=2048&height=2048&resize=contain&quality=80",
  };

  /* ---------- promašaji: verzija koja ne postoji ne traži se ponovo 12 h ---------- */
  const MK = "skeylo-media-miss",
    TTL = 12 * 36e5,
    /* video verzija stiže posle kreative (pravi se dok se otprema), pa kraće */
    TTL_V = 10 * 6e4;
  let miss = {};
  try {
    miss = JSON.parse(localStorage.getItem(MK)) || {};
    const now = Date.now();
    for (const u in miss)
      if (!(now - miss[u] < (/\.mp4$/.test(u) ? TTL_V : TTL))) delete miss[u];
  } catch (e) {
    miss = {};
  }
  let saveT = 0;
  function markMiss(u) {
    miss[String(u).split("#")[0]] = Date.now();
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      try {
        const keys = Object.keys(miss);
        if (keys.length > 800)
          keys
            .sort((a, b) => miss[a] - miss[b])
            .slice(0, keys.length - 800)
            .forEach((k) => delete miss[k]);
        localStorage.setItem(MK, JSON.stringify(miss));
      } catch (e) {}
    }, 400);
  }
  const fresh = (u) =>
    !miss[u] || !(Date.now() - miss[u] < (/\.mp4$/.test(u) ? TTL_V : TTL));
  const pick = (list) => list.find(fresh) || list[list.length - 1];

  /* ---------- adrese ---------- */
  const enc = (k) => k.split("/").map(encodeURIComponent).join("/");
  /* original u Storage-u: {b: bucket, k: ključ} ili null (blob:, data:, /people/…, spolja) */
  function ref(src) {
    if (!src || !SB) return null;
    const s = String(src);
    const m = /^(?:https?:\/\/[^/]+)?\/_blob\/([A-Za-z0-9]+)(?:[?#].*)?$/.exec(
      s,
    );
    if (m) return { b: "os-assets", k: m[1] };
    if (!s.startsWith(PUB)) return null;
    const rest = s.slice(PUB.length).split(/[?#]/)[0],
      i = rest.indexOf("/");
    if (i < 0) return null;
    const b = rest.slice(0, i);
    let k = rest.slice(i + 1);
    try {
      k = decodeURIComponent(k);
    } catch (e) {}
    if (b === "creatives" || (b === "os-assets" && !k.startsWith("v/")))
      return { b, k };
    return null;
  }
  const vk = (r) => (r.b === "creatives" ? "c/" : "") + r.k;
  const orig = (r) => PUB + r.b + "/" + enc(r.k);
  const vurl = (r, name) => VB + enc(vk(r)) + "." + name;
  const rurl = (r, s) => REN + r.b + "/" + enc(r.k) + "?" + RQ[s];
  const kindOf = (r, type) => {
    const t = String(type || "").toLowerCase(),
      k = r.k.toLowerCase();
    if (/svg/.test(t) || /\.svg$/.test(k)) return "svg";
    if (/gif/.test(t) || /\.gif$/.test(k)) return "gif";
    return "img";
  };
  function img(src, s, type) {
    const r = ref(src);
    if (!r) return src || "";
    const k = kindOf(r, type);
    if (k === "svg") return orig(r);
    if (k === "gif" && s === "p") return pick([vurl(r, "a.webp"), orig(r)]);
    return pick([vurl(r, s + ".webp"), rurl(r, s), orig(r)]);
  }
  /* sledeći pokušaj posle neuspele adrese (verzija → transformacija → original) */
  function next(u) {
    if (u.startsWith(VB)) {
      let name = u.slice(VB.length).split(/[?#]/)[0];
      try {
        name = decodeURIComponent(name);
      } catch (e) {}
      const m = /^(.+)\.(t|p|a)\.(webp|mp4)$/.exec(name);
      if (!m) return null;
      const r = m[1].startsWith("c/")
        ? { b: "creatives", k: m[1].slice(2) }
        : { b: "os-assets", k: m[1] };
      if (m[3] === "mp4" || m[2] === "a") return orig(r);
      return pick([rurl(r, m[2]), orig(r)]);
    }
    if (u.startsWith(REN)) return PUB + u.slice(REN.length).split("?")[0];
    return null;
  }

  /* slika ili video koji ne učita verziju prelazi na sledeći izvor (hvata i <img> iz innerHTML-a) */
  addEventListener(
    "error",
    (e) => {
      const el = e.target;
      if (!el || (el.tagName !== "IMG" && el.tagName !== "VIDEO")) return;
      const u = el.getAttribute("src") || "",
        nx = u && next(u);
      if (!nx) return;
      markMiss(u);
      const play = el.tagName === "VIDEO" && (el.autoplay || !el.paused),
        frag = u.includes("#") ? u.slice(u.indexOf("#")) : ""; // npr. #t=0.5 (kadar u pločici)
      el.setAttribute("src", nx + frag);
      if (play) el.play().catch(() => {});
    },
    true,
  );

  function loadImg(u) {
    return new Promise((res, rej) => {
      const i = new Image();
      i.decoding = "async";
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = u;
    });
  }
  /* prva adresa iz lanca koja se zaista učita (za tihu zamenu sličice oštrom verzijom) */
  async function best(u) {
    for (let cur = u, n = 0; cur && n < 4; n++) {
      try {
        const i = await loadImg(cur);
        if (i.decode) await i.decode().catch(() => {});
        return cur;
      } catch (e) {
        const nx = next(cur);
        if (!nx) return null;
        markMiss(cur);
        cur = nx;
      }
    }
    return null;
  }

  const escA = (s) =>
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

  const M = {
    /* sličica za mrežu, fascikle, kartice */
    thumb: (src, type) => img(src, "t", type),
    /* pregled za viewer i stranice */
    prev: (src, type) => img(src, "p", type),
    /* video za gledanje (original ostaje za Export) */
    video(src) {
      const r = ref(src);
      return r ? pick([vurl(r, "p.mp4"), orig(r)]) : src || "";
    },
    /* original pravo sa CDN-a (poster, preuzimanje) */
    direct(src) {
      const r = ref(src);
      return r ? orig(r) : src || "";
    },
    /* atributi za <img> u vieweru: odmah sličica (već u kešu iz mreže), pa oštar pregled (hi) */
    attrs(src, type) {
      const t = img(src, "t", type),
        p = img(src, "p", type);
      return ` src="${escA(t)}"${p && p !== t ? ` data-hi="${escA(p)}"` : ""}`;
    },
    /* redom (karusel: prvi slajd prvi), svaka zamena tek kad je oštra slika dekodirana */
    async hi(root) {
      for (const el of (root || document).querySelectorAll("img[data-hi]")) {
        const u = el.dataset.hi;
        el.removeAttribute("data-hi");
        if (!u || u === el.getAttribute("src") || !el.isConnected) continue;
        const ok = await best(u);
        if (ok && el.isConnected) el.setAttribute("src", ok);
      }
    },
    /* sledeća adresa posle neuspele (za new Image() van stranice, koji globalni hvatač ne vidi) */
    next(u) {
      const n = u ? next(String(u)) : null;
      if (n) markMiss(u);
      return n;
    },
    /* unapred učitaj (npr. susedne u vieweru) */
    warm(urls) {
      (Array.isArray(urls) ? urls : [urls]).filter(Boolean).forEach((u) => {
        best(u);
      });
    },
    /* verzija ili transformacija → adresa originala kakvu čuvaju dokumenti (npr. posle kopiranja
       slike iz stranice u stranicu); ostalo ostaje isto */
    origOf(u) {
      let s = String(u || "");
      if (s.startsWith(REN)) s = PUB + s.slice(REN.length).split("?")[0];
      if (s.startsWith(VB)) {
        let name = s.slice(VB.length).split(/[?#]/)[0];
        try {
          name = decodeURIComponent(name);
        } catch (e) {}
        const m = /^(.+)\.(t|p|a)\.(webp|mp4)$/.exec(name);
        if (!m) return s;
        return m[1].startsWith("c/")
          ? PUB + "creatives/" + enc(m[1].slice(2))
          : "/_blob/" + m[1];
      }
      const r = ref(s);
      return r && r.b === "os-assets" && /^[A-Za-z0-9]+$/.test(r.k)
        ? "/_blob/" + r.k
        : s;
    },
    /* imena verzija jednog originala u os-assets (za brisanje zajedno sa originalom) */
    keys(src) {
      const r = ref(src);
      if (!r) return [];
      const b = "v/" + vk(r) + ".";
      return [b + "t.webp", b + "p.webp", b + "a.webp", b + "p.mp4"];
    },
    ref,
  };

  /* ---------- pravljenje verzija u pregledaču (OS, pri otpremanju) ---------- */
  async function decode(blob) {
    if (window.createImageBitmap) {
      try {
        return await createImageBitmap(blob, {
          imageOrientation: "from-image",
        });
      } catch (e) {}
      try {
        return await createImageBitmap(blob);
      } catch (e) {}
    }
    const u = URL.createObjectURL(blob);
    try {
      return await loadImg(u);
    } catch (e) {
      return null;
    } finally {
      setTimeout(() => URL.revokeObjectURL(u), 1000);
    }
  }
  let webpOk = null;
  function encode(c, q) {
    return new Promise((res) => {
      const jpg = () => {
        /* Safari ne pravi WebP: JPEG na beloj podlozi (providni PNG ne postaje crn) */
        const w = document.createElement("canvas");
        w.width = c.width;
        w.height = c.height;
        const x = w.getContext("2d");
        x.fillStyle = "#fff";
        x.fillRect(0, 0, w.width, w.height);
        x.drawImage(c, 0, 0);
        w.toBlob((j) => res(j), "image/jpeg", q);
      };
      if (webpOk === false) return jpg();
      c.toBlob(
        (b) => {
          webpOk = !!(b && b.type === "image/webp");
          if (webpOk) res(b);
          else jpg();
        },
        "image/webp",
        q,
      );
    });
  }
  /* smanjivanje u koracima po pola: oštrije od jednog drawImage sa 6000 na 480 px */
  async function scaled(src, w, h, s, q) {
    const tw = Math.max(1, Math.round(w * s)),
      th = Math.max(1, Math.round(h * s));
    let cur = src,
      cw = w,
      ch = h;
    while (cw / 2 > tw * 1.05 && ch / 2 > th * 1.05) {
      const c = document.createElement("canvas");
      c.width = Math.round(cw / 2);
      c.height = Math.round(ch / 2);
      const x = c.getContext("2d");
      x.imageSmoothingQuality = "high";
      x.drawImage(cur, 0, 0, c.width, c.height);
      cur = c;
      cw = c.width;
      ch = c.height;
    }
    const c = document.createElement("canvas");
    c.width = tw;
    c.height = th;
    const x = c.getContext("2d");
    x.imageSmoothingQuality = "high";
    x.drawImage(cur, 0, 0, tw, th);
    return encode(c, q);
  }
  const SHOWABLE = /^image\/(jpeg|png|webp|avif)$/;
  /* {w, h, t, p}: Blob-ovi za v/<k>.t.webp i v/<k>.p.webp. Ako je original manji, ide on. */
  M.make = async (blob, { t = true, p = true } = {}) => {
    if (!blob) return null;
    const bm = await decode(blob);
    if (!bm) return null;
    const w = bm.width || bm.naturalWidth,
      h = bm.height || bm.naturalHeight;
    if (!w || !h) return null;
    const keep = (b) =>
      SHOWABLE.test(blob.type || "") && (!b || b.size >= blob.size) ? blob : b;
    const out = { w, h };
    try {
      if (t)
        out.t = keep(
          await scaled(
            bm,
            w,
            h,
            Math.min(1, 480 / Math.min(w, h), 1280 / Math.max(w, h)),
            0.78,
          ),
        );
      if (p)
        out.p = keep(
          await scaled(bm, w, h, Math.min(1, 2048 / Math.max(w, h)), 0.82),
        );
    } finally {
      if (bm.close) bm.close();
    }
    return out;
  };
  /* otpremi napravljene verzije za original src (os-db.js: OS.variants); greška ne ruši upload */
  M.store = async (src, v) => {
    const r = ref(src),
      st = window.OS && window.OS.variants;
    if (!r || !st || !v) return;
    const b = "v/" + vk(r) + ".",
      jobs = [];
    if (v.t) jobs.push(st.put(b + "t.webp", v.t));
    if (v.p) jobs.push(st.put(b + "p.webp", v.p));
    if (v.a) jobs.push(st.put(b + "a.webp", v.a));
    if (v.mp4) jobs.push(st.put(b + "p.mp4", v.mp4, v.onProgress));
    const res = await Promise.allSettled(jobs);
    res.forEach((x) => {
      if (x.status === "rejected") console.warn("[media] verzija", x.reason);
    });
    /* ovaj uređaj je možda ranije zapamtio promašaj za isto ime */
    for (const n of ["t.webp", "p.webp", "a.webp", "p.mp4"])
      delete miss[vurl(r, n)];
  };
  /* 720p H.264 verzija videa za gledanje (v/<k>.p.mp4), pravi je pregledač preko WebCodecs-a
     (Mediabunny, učitava se tek kad zatreba). null = pregledač ne ume; ostaje original. */
  let MB = null;
  M.transcode = async (file, onProgress) => {
    if (!window.VideoEncoder || !window.VideoDecoder || !file) return null;
    try {
      MB = MB || import("/os-app/vendor/mediabunny.min.js");
      const mb = await MB;
      const input = new mb.Input({
        source: new mb.BlobSource(file),
        formats: mb.ALL_FORMATS,
      });
      const output = new mb.Output({
        format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }),
        target: new mb.BufferTarget(),
      });
      const even = (n) => Math.max(2, Math.round(n / 2) * 2);
      const conv = await mb.Conversion.init({
        input,
        output,
        tracks: "primary",
        video: async (t) => {
          const w = t.displayWidth,
            h = t.displayHeight,
            s = Math.min(1, 720 / Math.max(1, Math.min(w, h))),
            o = w <= h ? { width: even(w * s) } : { height: even(h * s) };
          if (
            !(await mb.canEncodeVideo("avc", {
              width: even(w * s),
              height: even(h * s),
            }))
          )
            return { discard: true };
          return {
            ...o,
            codec: "avc",
            bitrate: 2_500_000,
            forceTranscode: true,
            keyFrameInterval: 2,
          };
        },
      });
      if (!conv.isValid || !conv.utilizedTracks.some((t) => t.isVideoTrack()))
        return null;
      if (onProgress) conv.onProgress = (p) => onProgress(p);
      await conv.execute();
      const buf = output.target.buffer;
      if (!buf || !buf.byteLength) return null;
      const out = new Blob([buf], { type: "video/mp4" });
      /* mali MP4 original je bolji od sopstvene kopije */
      return out.size >= file.size && /^video\/mp4$/.test(file.type)
        ? file
        : out;
    } catch (e) {
      console.warn("[media] video verzija", e);
      return null;
    }
  };
  /* video verzija u pozadini, posle otpremanja originala (jedna po jedna; kreativa se ne čeka).
     Zatvoren tab = nema verzije, ostaje original dok je ne napravi scripts/media-variants.mjs. */
  let vq = Promise.resolve();
  M.videoLater = (src, file) => {
    if (!ref(src) || !file || !window.VideoEncoder) return;
    vq = vq
      .then(async () => {
        const b = await M.transcode(file);
        if (b) await M.store(src, { mp4: b });
      })
      .catch(() => {});
  };
  /* src originala pre otpremanja (da verzije idu paralelno sa originalom) */
  M.srcOf = (bucket, key) =>
    bucket === "os-assets" ? "/_blob/" + key : PUB + bucket + "/" + enc(key);

  window.SkeyloMedia = M;
})();
