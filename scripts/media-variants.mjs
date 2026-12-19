#!/usr/bin/env node
/* Manje verzije za prikaz u OS-u i CRM-u (vidi public/os-app/media.js) za fajlove koji ih nemaju:
   stare slike i video, i sve što je otpremljeno mimo OS-a (MCP, stari OS pre ove izmene).
     v/<k>.t.webp  sličica (kraća strana 480, duža najviše 1280)
     v/<k>.p.webp  pregled (duža strana najviše 2048)
     v/<k>.a.webp  animirani pregled GIF-a
     v/<k>.p.mp4   video za gledanje (kraća strana 720, H.264, faststart)
   <k> = ime u os-assets ili "c/" + ime u bucketu creatives. Samo dodaje fajlove u os-assets/v/;
   original, dokumenti i postojeće verzije ostaju netaknuti, pa skripta sme da se pusti ponovo.

   node scripts/media-variants.mjs [--dry] [--images] [--videos] [--limit N]
   Treba .env.local (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY), sharp iz node_modules i
   za video ffmpeg: FFMPEG=/putanja/do/ffmpeg (npr. iz pip paketa imageio-ffmpeg). */
import { readFile, mkdtemp, rm, stat } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import sharp from "sharp";

const args = process.argv.slice(2);
const DRY = args.includes("--dry");
const ONLY_I = args.includes("--images"),
  ONLY_V = args.includes("--videos");
const DO_I = ONLY_I || !ONLY_V,
  DO_V = ONLY_V || !ONLY_I;
const LI = args.indexOf("--limit");
const LIMIT = LI >= 0 ? Math.max(0, Number(args[LI + 1]) || 0) : Infinity;
const FFMPEG = process.env.FFMPEG || "ffmpeg";

const env = Object.fromEntries(
  (await readFile(new URL("../.env.local", import.meta.url), "utf8"))
    .split("\n")
    .map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l.trim()))
    .filter(Boolean)
    .map((m) => [m[1], m[2].replace(/^["']|["']$/g, "")]),
);
const URL_ = String(env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !KEY) throw new Error("Nema Supabase URL-a ili service ključa u .env.local");
const H = { authorization: "Bearer " + KEY, apikey: KEY };
const enc = (k) => k.split("/").map(encodeURIComponent).join("/");

/* ---------- Storage ---------- */
async function list(bucket, prefix = "") {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await fetch(`${URL_}/storage/v1/object/list/${bucket}`, {
      method: "POST",
      headers: { ...H, "content-type": "application/json" },
      body: JSON.stringify({
        prefix,
        limit: 1000,
        offset,
        sortBy: { column: "name", order: "asc" },
      }),
    });
    if (!r.ok) throw new Error(`list ${bucket}/${prefix}: ${r.status} ${await r.text()}`);
    const rows = await r.json();
    for (const x of rows) {
      const name = prefix ? prefix + "/" + x.name : x.name;
      if (x.id === null) out.push({ folder: true, name });
      else
        out.push({
          name,
          size: Number(x.metadata && x.metadata.size) || 0,
          type: String((x.metadata && x.metadata.mimetype) || "").toLowerCase(),
        });
    }
    if (rows.length < 1000) break;
  }
  return out;
}
async function walk(bucket, prefix = "", skip = () => false) {
  const files = [];
  for (const x of await list(bucket, prefix)) {
    if (x.folder) {
      if (!skip(x.name)) files.push(...(await walk(bucket, x.name, skip)));
    } else if (x.name !== ".emptyFolderPlaceholder") files.push(x);
  }
  return files;
}
const pub = (bucket, key) => `${URL_}/storage/v1/object/public/${bucket}/${enc(key)}`;
async function download(bucket, key) {
  const r = await fetch(pub(bucket, key));
  if (!r.ok) throw new Error(`download ${bucket}/${key}: ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
async function downloadTo(bucket, key, file) {
  const r = await fetch(pub(bucket, key));
  if (!r.ok) throw new Error(`download ${bucket}/${key}: ${r.status}`);
  await pipeline(Readable.fromWeb(r.body), createWriteStream(file));
}
async function upload(key, buf, type) {
  const r = await fetch(`${URL_}/storage/v1/object/os-assets/${enc(key)}`, {
    method: "POST",
    headers: {
      ...H,
      "content-type": type,
      "cache-control": "max-age=31536000",
      "x-upsert": "false",
    },
    body: buf,
  });
  if (r.ok) return;
  const t = await r.text();
  if (r.status === 409 || /duplicate|already exists/i.test(t)) return;
  throw new Error(`upload ${key}: ${r.status} ${t}`);
}

/* ---------- slike ---------- */
const RASTER = /^image\/(jpeg|jpg|png|webp|avif|tiff|bmp|heic|heif)$/;
const SHOWABLE = /^image\/(jpeg|png|webp|avif)$/;
async function webp(buf, w, h, s, q, animated = false) {
  if (animated)
    return sharp(buf, { failOn: "none", limitInputPixels: false, animated: true })
      .resize({ width: Math.max(1, Math.round(w * s)) })
      .webp({ quality: q, effort: 4 })
      .toBuffer();
  return sharp(buf, { failOn: "none", limitInputPixels: false })
    .rotate()
    .resize(Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)), { fit: "fill" })
    .webp({ quality: q, effort: 5 })
    .toBuffer();
}
async function imageJobs(src, buf, need) {
  const m = await sharp(buf, { failOn: "none", limitInputPixels: false }).metadata();
  let w = m.width,
    h = m.pageHeight || m.height;
  if (m.orientation >= 5) [w, h] = [h, w];
  if (!w || !h) throw new Error("bez dimenzija");
  const out = [];
  const keep = (b) =>
    SHOWABLE.test(src.type) && b.length >= buf.length ? [buf, src.type] : [b, "image/webp"];
  if (need.t) {
    const s = Math.min(1, 480 / Math.min(w, h), 1280 / Math.max(w, h));
    out.push(["t.webp", ...keep(await webp(buf, w, h, s, 78))]);
  }
  if (need.p) {
    const s = Math.min(1, 2048 / Math.max(w, h));
    out.push(["p.webp", ...keep(await webp(buf, w, h, s, 82))]);
  }
  if (need.a) {
    /* animiran GIF: animirani WebP, veliki se smanjuju dok ne postanu razumni */
    for (const max of [1080, 720, 480]) {
      const s = Math.min(1, max / Math.max(w, h));
      const b = await webp(buf, w, h, s, 72, true);
      if (b.length < 25 * 1048576 || max === 480) {
        out.push(["a.webp", ...(b.length < buf.length ? [b, "image/webp"] : [buf, "image/gif"])]);
        break;
      }
    }
  }
  return out;
}

/* ---------- video ---------- */
function ff(argv) {
  return new Promise((res, rej) => {
    const p = spawn(FFMPEG, ["-hide_banner", "-v", "error", "-y", ...argv]);
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("error", rej);
    p.on("close", (c) => (c === 0 ? res() : rej(new Error(err.trim().slice(-400)))));
  });
}
async function videoJobs(src, file, dir, need) {
  const out = [];
  if (need.t) {
    const png = join(dir, "f.png");
    try {
      await ff(["-ss", "1", "-i", file, "-frames:v", "1", png]);
      await stat(png);
    } catch (e) {
      await ff(["-i", file, "-frames:v", "1", png]);
    }
    const buf = await readFile(png),
      m = await sharp(buf).metadata();
    const s = Math.min(1, 480 / Math.min(m.width, m.height), 1280 / Math.max(m.width, m.height));
    out.push(["t.webp", await webp(buf, m.width, m.height, s, 78), "image/webp"]);
  }
  if (need.v) {
    const mp4 = join(dir, "p.mp4");
    const even = (e) => `trunc(${e}/2)*2`;
    await ff([
      "-i", file,
      "-map", "0:v:0", "-map", "0:a:0?",
      "-vf", `scale=w='if(lte(iw,ih),${even("min(720,iw)")},-2)':h='if(lte(iw,ih),-2,${even("min(720,ih)")})',format=yuv420p`,
      "-c:v", "libx264", "-preset", "medium", "-crf", "23",
      "-maxrate", "3000k", "-bufsize", "6000k", "-profile:v", "high",
      "-c:a", "aac", "-b:a", "128k", "-ac", "2",
      "-movflags", "+faststart",
      mp4,
    ]);
    let buf = await readFile(mp4);
    if (buf.length >= src.size && src.type === "video/mp4") {
      /* original je već mali: isti fajl, samo sa moov na početku */
      await ff(["-i", file, "-map", "0", "-c", "copy", "-movflags", "+faststart", mp4]);
      buf = await readFile(mp4);
    }
    out.push(["p.mp4", buf, "video/mp4"]);
  }
  return out;
}

/* ---------- glavni tok ---------- */
const t0 = Date.now();
const have = new Set(
  (await walk("os-assets", "v")).map((x) => x.name),
);
const sources = [
  ...(await walk("os-assets", "", (n) => n === "v")).map((x) => ({ ...x, bucket: "os-assets" })),
  ...(await walk("creatives")).map((x) => ({ ...x, bucket: "creatives" })),
];
const vkey = (x) => "v/" + (x.bucket === "creatives" ? "c/" : "") + x.name + ".";
const todo = [];
for (const x of sources) {
  const b = vkey(x),
    isGif = x.type === "image/gif",
    isImg = RASTER.test(x.type) || isGif,
    isVid = /^video\/(mp4|quicktime|webm)$/.test(x.type);
  const need = {
    t: (isImg || isVid) && !have.has(b + "t.webp"),
    p: RASTER.test(x.type) && !have.has(b + "p.webp"),
    a: isGif && !have.has(b + "a.webp"),
    v: isVid && !have.has(b + "p.mp4"),
  };
  if (!(need.t || need.p || need.a || need.v)) continue;
  if (isVid ? !DO_V : !DO_I) continue;
  todo.push({ x, need, isVid });
}
const imgs = todo.filter((j) => !j.isVid).slice(0, LIMIT),
  vids = todo.filter((j) => j.isVid).slice(0, LIMIT);
const mb = (n) => (n / 1048576).toFixed(1) + " MB";
console.log(
  `izvora ${sources.length}, postojećih verzija ${have.size}; treba: ${imgs.length} slika (${mb(imgs.reduce((a, j) => a + j.x.size, 0))}), ${vids.length} videa (${mb(vids.reduce((a, j) => a + j.x.size, 0))})${DRY ? " [--dry]" : ""}`,
);

if (DRY) {
  /* samo plan: ništa se ne preuzima ni ne otprema */
  for (const j of [...imgs, ...vids])
    console.log(
      `  ${j.x.bucket}/${j.x.name} ${j.x.type} ${mb(j.x.size)} → ${Object.keys(j.need)
        .filter((k) => j.need[k])
        .join(" ")}`,
    );
  process.exit(0);
}
let inB = 0,
  outB = 0,
  ok = 0,
  bad = 0;
async function runImage({ x, need }) {
  try {
    const buf = await download(x.bucket, x.name);
    const jobs = await imageJobs(x, buf, need);
    for (const [name, b, type] of jobs) {
      await upload(vkey(x) + name, b, type);
      outB += b.length;
    }
    inB += x.size;
    ok++;
    console.log(`✓ ${x.bucket}/${x.name} ${mb(x.size)} → ${jobs.map(([n, b]) => `${n} ${(b.length / 1024).toFixed(0)} KB`).join(", ")}`);
  } catch (e) {
    bad++;
    console.warn(`✗ ${x.bucket}/${x.name}: ${e.message}`);
  }
}
async function runVideo({ x, need }) {
  const dir = await mkdtemp(join(tmpdir(), "skeylo-mv-"));
  try {
    const file = join(dir, "in");
    await downloadTo(x.bucket, x.name, file);
    const jobs = await videoJobs(x, file, dir, need);
    for (const [name, b, type] of jobs) {
      await upload(vkey(x) + name, b, type);
      outB += b.length;
    }
    inB += x.size;
    ok++;
    console.log(`✓ ${x.bucket}/${x.name} ${mb(x.size)} → ${jobs.map(([n, b]) => `${n} ${mb(b.length)}`).join(", ")}`);
  } catch (e) {
    bad++;
    console.warn(`✗ ${x.bucket}/${x.name}: ${e.message}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
/* slike po 4 odjednom, video jedan po jedan (ffmpeg koristi sva jezgra) */
const q = [...imgs];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (q.length) await runImage(q.shift());
  }),
);
for (const j of vids) await runVideo(j);
console.log(
  `gotovo za ${Math.round((Date.now() - t0) / 1000)} s: ${ok} ok, ${bad} grešaka; originali ${mb(inB)} → verzije ${mb(outB)}`,
);
