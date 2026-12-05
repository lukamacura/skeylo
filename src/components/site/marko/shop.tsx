"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  BadgeCheck,
  ChevronRight,
  ExternalLink,
  Images,
  Menu,
  Search,
  Star,
  X,
} from "lucide-react";
import { BRAND, CATEGORIES, PRODUCTS, cny, eur, type Product } from "./data";
import { QcPhoto, Tile } from "./art";
import { DISPLAY, INK, LIME, MONO } from "./kit";

/* The catalogue itself, drawn in em so it fits any phone frame: 1em is
   1/44 of the phone's height. The same pieces play on the cover, in the
   customer's path, in the speed race and in the tryable demo. */

export const SPRING = { type: "spring" as const, stiffness: 380, damping: 36 };

export function StatusBar({
  time = "9:41",
  color = "#F5F5F0",
}: {
  time?: string;
  color?: string;
}) {
  return (
    <div
      className="relative z-40 flex h-[2.7em] items-end justify-between px-[1.6em] pb-[0.35em] text-[0.78em] font-semibold"
      style={{ color }}
    >
      <span>{time}</span>
      <span className="flex items-center gap-[0.3em]">
        <span className="flex items-end gap-[0.12em]">
          {[0.45, 0.65, 0.85, 1].map((h) => (
            <span
              key={h}
              className="block w-[0.22em] rounded-[0.05em] bg-current"
              style={{ height: `${h * 0.75}em` }}
            />
          ))}
        </span>
        <span className="ml-[0.2em] block h-[0.72em] w-[1.5em] rounded-[0.22em] border border-current p-[0.1em]">
          <span className="block h-full w-[78%] rounded-[0.1em] bg-current" />
        </span>
      </span>
    </div>
  );
}

export function Logo({ size = 1 }: { size?: number }) {
  return (
    <span
      className="whitespace-nowrap font-bold tracking-[0.04em]"
      style={{ fontSize: `${size * 1.05}em`, color: "#F5F5F0" }}
    >
      {BRAND.name}
      <span style={{ color: LIME }}>.</span>
    </span>
  );
}

export function ShopTop({ right }: { right?: ReactNode }) {
  return (
    <div
      className="relative z-30 flex h-[3em] items-center justify-between px-[1.1em]"
      style={{
        background: INK,
        borderBottom: "1px solid rgba(255,255,255,0.08)",
      }}
    >
      <Logo />
      {right ?? (
        <span className="flex items-center gap-[0.9em] text-[#BDBDB5]">
          <Star size="1em" />
          <Menu size="1.3em" />
        </span>
      )}
      {/* the thin rainbow line of the reference site, in our lime */}
      <span
        aria-hidden
        className="absolute inset-x-0 bottom-[-1px] h-[1px]"
        style={{
          background: `linear-gradient(90deg, transparent, ${LIME}, transparent)`,
          opacity: 0.6,
        }}
      />
    </div>
  );
}

export function Hero() {
  return (
    <div className="px-[1.1em] pt-[0.9em]">
      <span
        className="inline-flex items-center gap-[0.5em] px-[0.6em] py-[0.32em] text-[0.62em] uppercase tracking-[0.2em]"
        style={{
          border: `1.5px solid ${LIME}`,
          color: LIME,
          fontFamily: MONO,
        }}
      >
        <span
          className="block h-[0.55em] w-[0.55em] rounded-full"
          style={{ background: LIME }}
        />
        Novo svaki dan
      </span>
      <p
        className="mt-[0.35em] text-[2.55em] uppercase leading-[0.92]"
        style={{ fontFamily: DISPLAY, color: "#F5F5F0" }}
      >
        Nađi. Proveri.
        <br />
        Kupi <span style={{ color: LIME }}>pametno.</span>
      </p>
      <div
        className="mt-[0.7em] flex items-center justify-between px-[0.8em] py-[0.62em] text-[0.66em] font-bold uppercase tracking-[0.16em]"
        style={{ background: LIME, color: INK, fontFamily: MONO }}
      >
        <span>Kod za agenta: {BRAND.code}</span>
        <ChevronRight size="1.2em" />
      </div>
    </div>
  );
}

export function SearchBar({
  value,
  onTap,
  onClear,
  caret = false,
}: {
  value: string;
  onTap?: () => void;
  onClear?: () => void;
  caret?: boolean;
}) {
  return (
    <div className="px-[1.1em] pt-[0.75em]">
      <div
        role={onTap ? "button" : undefined}
        tabIndex={onTap ? 0 : undefined}
        onClick={onTap}
        onKeyDown={(e) => {
          if (onTap && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            onTap();
          }
        }}
        aria-label={onTap ? "Pretraga" : undefined}
        className={`flex h-[2.4em] items-center gap-[0.55em] px-[0.75em] text-[0.82em] ${onTap ? "cursor-pointer" : ""}`}
        style={{
          background: "#151515",
          border: "1px solid rgba(255,255,255,0.12)",
          color: value ? "#F5F5F0" : "#77776F",
        }}
      >
        <Search size="1.05em" className="shrink-0 text-[#9C9C94]" />
        <span className="min-w-0 flex-1 truncate">
          {value || "Traži: hoodie, patike, torba…"}
          {caret && (
            <span
              className="ml-[0.05em] inline-block h-[1em] w-[0.08em] translate-y-[0.15em] animate-pulse"
              style={{ background: LIME }}
            />
          )}
        </span>
        {value && onClear && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onClear();
            }}
            aria-label="Obriši pretragu"
            className="grid h-[1.5em] w-[1.5em] place-items-center rounded-full bg-white/10"
          >
            <X size="0.9em" />
          </button>
        )}
      </div>
    </div>
  );
}

export function Chips({
  active,
  onPick,
}: {
  active: string;
  onPick?: (c: string) => void;
}) {
  return (
    <div className="flex gap-[0.4em] overflow-hidden px-[1.1em] pt-[0.65em]">
      {CATEGORIES.map((c) => {
        const on = c === active;
        const Tag = onPick ? "button" : "span";
        return (
          <Tag
            key={c}
            onClick={onPick ? () => onPick(c) : undefined}
            aria-pressed={onPick ? on : undefined}
            className="shrink-0 px-[0.75em] py-[0.42em] text-[0.62em] font-semibold uppercase tracking-[0.14em] transition-colors duration-200"
            style={{
              fontFamily: MONO,
              background: on ? LIME : "transparent",
              color: on ? INK : "#BDBDB5",
              border: `1px solid ${on ? LIME : "rgba(255,255,255,0.16)"}`,
            }}
          >
            {c}
          </Tag>
        );
      })}
    </div>
  );
}

export function Card({
  p,
  onOpen,
  fresh = false,
  pulse = false,
}: {
  p: Product;
  onOpen?: () => void;
  fresh?: boolean;
  pulse?: boolean;
}) {
  const Tag = onOpen ? "button" : "div";
  return (
    <Tag
      onClick={onOpen}
      aria-label={onOpen ? `${p.name}, ${eur(p.eur)}` : undefined}
      className="relative block w-full text-left"
      style={{
        background: "#121212",
        border: "1px solid rgba(255,255,255,0.07)",
      }}
    >
      <Tile p={p} className="aspect-square w-full" />
      <span
        className="absolute left-[0.45em] top-[0.45em] flex items-center gap-[0.25em] px-[0.4em] py-[0.18em] text-[0.55em] font-bold uppercase tracking-[0.12em]"
        style={{
          background: fresh ? LIME : "rgba(10,10,10,0.75)",
          color: fresh ? INK : LIME,
          fontFamily: MONO,
        }}
      >
        {fresh ? (
          "Novo"
        ) : (
          <>
            QC <BadgeCheck size="1.1em" />
          </>
        )}
      </span>
      {p.hot && !fresh && (
        <span
          className="absolute right-[0.45em] top-[0.45em] px-[0.4em] py-[0.18em] text-[0.55em] font-bold uppercase tracking-[0.12em]"
          style={{ background: "#F5F5F0", color: INK, fontFamily: MONO }}
        >
          Hit
        </span>
      )}
      {pulse && (
        <span
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-[38%] h-[2.6em] w-[2.6em] rounded-full"
          style={{
            border: `2px solid ${LIME}`,
            animation: "mr-ping 1.6s ease-out infinite",
          }}
        />
      )}
      <span className="block px-[0.6em] pb-[0.6em] pt-[0.45em]">
        <span
          className="block truncate text-[0.72em] font-semibold"
          style={{ color: "#F5F5F0" }}
        >
          {p.name}
        </span>
        <span className="mt-[0.15em] flex items-baseline justify-between gap-[0.3em]">
          <span className="text-[0.86em] font-bold" style={{ color: LIME }}>
            {eur(p.eur)}
          </span>
          <span
            className="text-[0.58em] text-[#8A8A82]"
            style={{ fontFamily: MONO }}
          >
            {cny(p.eur)}
          </span>
        </span>
      </span>
    </Tag>
  );
}

export function GridOf({
  items,
  onOpen,
  freshId,
  pulseId,
}: {
  items: Product[];
  onOpen?: (p: Product) => void;
  freshId?: string;
  pulseId?: string;
}) {
  return (
    <motion.div
      layout
      className="grid grid-cols-2 gap-[0.55em] px-[1.1em] pb-[1.2em] pt-[0.75em]"
    >
      <AnimatePresence initial={false} mode="popLayout">
        {items.map((p) => (
          <motion.div
            key={p.id}
            layout
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.92 }}
            transition={SPRING}
          >
            <Card
              p={p}
              onOpen={onOpen ? () => onOpen(p) : undefined}
              fresh={p.id === freshId}
              pulse={p.id === pulseId}
            />
          </motion.div>
        ))}
      </AnimatePresence>
    </motion.div>
  );
}

/* --- Product page --------------------------------------------------------- */

export function ProductView({
  p,
  photo,
  onPhoto,
  onBack,
  onBuy,
  zoom,
  onZoom,
  buyPressed = false,
}: {
  p: Product;
  photo: number;
  onPhoto?: (n: number) => void;
  onBack?: () => void;
  onBuy?: () => void;
  zoom?: { x: number; y: number } | null;
  onZoom?: (z: { x: number; y: number } | null) => void;
  buyPressed?: boolean;
}) {
  const Btn = onBack ? "button" : "span";
  return (
    <div className="h-full overflow-hidden">
      <div
        className="flex h-[2.6em] items-center gap-[0.6em] px-[1.1em] text-[0.62em] uppercase tracking-[0.16em] text-[#8A8A82]"
        style={{ fontFamily: MONO }}
      >
        <Btn
          onClick={onBack}
          aria-label={onBack ? "Nazad na katalog" : undefined}
          className="grid h-[2.2em] w-[2.2em] shrink-0 place-items-center"
          style={{
            border: "1px solid rgba(255,255,255,0.16)",
            color: "#F5F5F0",
          }}
        >
          <ArrowLeft size="1.3em" />
        </Btn>
        <span className="truncate">
          Katalog / {p.cat} / <span className="text-[#F5F5F0]">{p.name}</span>
        </span>
      </div>

      <div
        className="relative mx-[1.1em] h-[17em] overflow-hidden"
        style={{ border: "1px solid rgba(255,255,255,0.14)" }}
        onClick={
          onZoom
            ? (e) => {
                if (zoom) return onZoom(null);
                const r = e.currentTarget.getBoundingClientRect();
                onZoom({
                  x: ((e.clientX - r.left) / r.width) * 100,
                  y: ((e.clientY - r.top) / r.height) * 100,
                });
              }
            : undefined
        }
        role={onZoom ? "button" : undefined}
        aria-label={onZoom ? (zoom ? "Umanji" : "Uvećaj QC sliku") : undefined}
      >
        <AnimatePresence initial={false} mode="popLayout">
          <motion.div
            key={photo}
            className="absolute inset-0"
            initial={{ opacity: 0, x: "12%" }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: "-12%" }}
            transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <motion.div
              className="absolute inset-0"
              animate={{ scale: zoom ? 2.2 : 1 }}
              transition={SPRING}
              style={{
                transformOrigin: zoom ? `${zoom.x}% ${zoom.y}%` : "50% 50%",
              }}
            >
              <QcPhoto p={p} n={photo} className="absolute inset-0" />
            </motion.div>
          </motion.div>
        </AnimatePresence>
        <span
          className="absolute bottom-[0.6em] left-[0.6em] z-10 flex items-center gap-[0.3em] px-[0.45em] py-[0.2em] text-[0.55em] font-bold uppercase tracking-[0.14em]"
          style={{ background: INK, color: LIME, fontFamily: MONO }}
        >
          <Images size="1.1em" /> QC {photo + 1}/4
        </span>
      </div>

      <div className="mx-[1.1em] mt-[0.5em] grid grid-cols-4 gap-[0.4em]">
        {[0, 1, 2, 3].map((n) => {
          const Th = onPhoto ? "button" : "span";
          return (
            <Th
              key={n}
              onClick={onPhoto ? () => onPhoto(n) : undefined}
              aria-label={onPhoto ? `QC slika ${n + 1}` : undefined}
              className="relative block aspect-square overflow-hidden transition-opacity"
              style={{
                outline:
                  n === photo
                    ? `2px solid ${LIME}`
                    : "1px solid rgba(255,255,255,0.12)",
                outlineOffset: n === photo ? "-2px" : "-1px",
                opacity: n === photo ? 1 : 0.6,
                fontSize: "0.4em",
              }}
            >
              <QcPhoto p={p} n={n} className="absolute inset-0" />
            </Th>
          );
        })}
      </div>

      <div className="px-[1.1em] pt-[0.6em]">
        <div
          className="flex items-center gap-[0.5em] text-[0.56em] uppercase tracking-[0.16em]"
          style={{ fontFamily: MONO }}
        >
          <span
            className="px-[0.45em] py-[0.15em]"
            style={{ background: LIME, color: INK, fontWeight: 700 }}
          >
            Aktivno
          </span>
          <span className="text-[#8A8A82]">Seller: {p.seller}</span>
        </div>
        <div className="mt-[0.3em] flex items-end justify-between gap-[0.5em]">
          <p
            className="truncate text-[1.75em] uppercase leading-none"
            style={{ fontFamily: DISPLAY }}
          >
            {p.name}
          </p>
          <p className="shrink-0 text-right leading-none">
            <span
              className="block text-[1.05em] font-bold"
              style={{ color: LIME }}
            >
              {eur(p.eur)}
            </span>
            <span
              className="text-[0.6em] text-[#8A8A82]"
              style={{ fontFamily: MONO }}
            >
              {cny(p.eur)}
            </span>
          </p>
        </div>
        <p
          className="mt-[0.35em] text-[0.62em] text-[#9C9C94]"
          style={{ fontFamily: MONO }}
        >
          Veličine: {p.sizes}
        </p>
        <BuyButton p={p} onBuy={onBuy} pressed={buyPressed} />
        <div
          className="mt-[0.4em] flex h-[2.3em] items-center justify-center gap-[0.4em] text-[0.62em] font-bold uppercase tracking-[0.16em]"
          style={{
            border: "1px solid rgba(255,255,255,0.2)",
            fontFamily: MONO,
          }}
        >
          <Images size="1.1em" /> Otvori QC album
        </div>
      </div>
    </div>
  );
}

function BuyButton({
  p,
  onBuy,
  pressed,
}: {
  p: Product;
  onBuy?: () => void;
  pressed: boolean;
}) {
  const Tag = onBuy ? "button" : "span";
  return (
    <motion.span
      className="relative mt-[0.55em] block"
      animate={{ scale: pressed ? 0.96 : 1 }}
      transition={SPRING}
    >
      <Tag
        onClick={onBuy}
        className="flex h-[2.7em] w-full items-center justify-center gap-[0.45em] text-[0.7em] font-bold uppercase tracking-[0.14em]"
        style={{ background: LIME, color: INK, fontFamily: MONO }}
      >
        Kupi preko agenta · {eur(p.eur)} <ExternalLink size="1.1em" />
      </Tag>
      {pressed && (
        <span
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 h-[3em] w-[3em] rounded-full"
          style={{
            border: `2px solid ${INK}`,
            animation: "mr-ping 0.9s ease-out infinite",
          }}
        />
      )}
    </motion.span>
  );
}

/* The sheet that slides up when someone taps "Kupi": the agent opens with
   Marko's code already in, which is the whole point of the catalogue. */
export function AgentSheet({
  p,
  open,
  onClose,
}: {
  p: Product;
  open: boolean;
  onClose?: () => void;
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="absolute inset-0 z-40 flex flex-col justify-end"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          style={{ background: "rgba(0,0,0,0.55)" }}
          onClick={onClose}
        >
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={SPRING}
            className="rounded-t-[1.4em] px-[1.2em] pb-[2em] pt-[0.7em]"
            style={{ background: "#F5F5F0", color: INK }}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="mx-auto block h-[0.3em] w-[3em] rounded-full bg-black/20" />
            <p
              className="mt-[0.9em] text-[0.6em] uppercase tracking-[0.18em] text-black/55"
              style={{ fontFamily: MONO }}
            >
              Otvaramo agenta
            </p>
            <div className="mt-[0.5em] flex items-center gap-[0.7em]">
              <Tile
                p={p}
                className="h-[3.6em] w-[3.6em] shrink-0"
                style={{ fontSize: "1em" }}
              />
              <div className="min-w-0">
                <p className="truncate text-[0.9em] font-bold">{p.name}</p>
                <p className="text-[0.75em] text-black/60">
                  {eur(p.eur)} · {cny(p.eur)}
                </p>
              </div>
            </div>
            <div
              className="mt-[0.8em] flex items-center justify-between px-[0.8em] py-[0.6em] text-[0.68em] font-bold uppercase tracking-[0.12em]"
              style={{ background: INK, color: LIME, fontFamily: MONO }}
            >
              <span>Kod {BRAND.code}</span>
              <span className="flex items-center gap-[0.3em]">
                <BadgeCheck size="1.1em" /> Unet
              </span>
            </div>
            <div className="mt-[0.6em] h-[0.35em] overflow-hidden rounded-full bg-black/10">
              <motion.span
                className="block h-full rounded-full"
                style={{ background: INK }}
                initial={{ width: "0%" }}
                animate={{ width: "100%" }}
                transition={{ duration: 1.6, ease: "easeInOut" }}
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* --- The tryable catalogue ------------------------------------------------ */

const QUERIES = ["hoodie", "runner", "torba"];

export function CatalogDemo({ onTouch }: { onTouch?: () => void }) {
  const [cat, setCat] = useState("Sve");
  const [query, setQuery] = useState("");
  const [typing, setTyping] = useState(false);
  const [open, setOpen] = useState<Product | null>(null);
  const [photo, setPhoto] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const [sheet, setSheet] = useState(false);
  const [touched, setTouched] = useState(false);
  const qn = useRef(0);
  const scroller = useRef<HTMLDivElement>(null);

  const touch = () => {
    if (!touched) {
      setTouched(true);
      onTouch?.();
    }
  };

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PRODUCTS.filter(
      (p) =>
        (cat === "Sve" || p.cat === cat) &&
        (!q ||
          p.name.toLowerCase().includes(q) ||
          p.cat.toLowerCase().includes(q) ||
          (q === "torba" && p.art === "bag")),
    );
  }, [cat, query]);

  /* A tap on the search types the next example, letter by letter: no
     keyboard pops up over the phone. */
  const typeNext = () => {
    touch();
    if (typing) return;
    const word = QUERIES[qn.current++ % QUERIES.length];
    setCat("Sve");
    setTyping(true);
    setQuery("");
    let i = 0;
    const tick = () => {
      i++;
      setQuery(word.slice(0, i));
      if (i < word.length) setTimeout(tick, 90);
      else setTyping(false);
    };
    setTimeout(tick, 120);
  };

  useEffect(() => {
    if (!sheet) return;
    const t = setTimeout(() => setSheet(false), 2600);
    return () => clearTimeout(t);
  }, [sheet]);

  return (
    <div
      data-demo
      className="absolute inset-0 flex flex-col"
      onPointerDown={touch}
    >
      <StatusBar />
      <ShopTop />
      <div className="relative min-h-0 flex-1">
        <div
          ref={scroller}
          className="absolute inset-0 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <Hero />
          <SearchBar
            value={query}
            caret={typing}
            onTap={typeNext}
            onClear={() => setQuery("")}
          />
          <Chips
            active={cat}
            onPick={(c) => {
              touch();
              setQuery("");
              setCat(c);
            }}
          />
          <GridOf
            items={items}
            pulseId={touched ? undefined : "hoodie"}
            onOpen={(p) => {
              touch();
              setPhoto(0);
              setZoom(null);
              setOpen(p);
            }}
          />
          {items.length === 0 && (
            <p className="px-[1.1em] pb-[2em] text-[0.75em] text-[#8A8A82]">
              Nema rezultata.
            </p>
          )}
        </div>
        <AnimatePresence>
          {open && (
            <motion.div
              className="absolute inset-0 z-20"
              style={{ background: INK }}
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={SPRING}
            >
              <ProductView
                p={open}
                photo={photo}
                onPhoto={(n) => {
                  setZoom(null);
                  setPhoto(n);
                }}
                zoom={zoom}
                onZoom={setZoom}
                onBack={() => {
                  setSheet(false);
                  setOpen(null);
                }}
                onBuy={() => setSheet(true)}
              />
              <AgentSheet
                p={open}
                open={sheet}
                onClose={() => setSheet(false)}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
