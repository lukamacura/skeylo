"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { DISPLAY, MONO, RED, useSlideActive } from "../primitives";
import {
  NETO,
  SKEYLO,
  type NetoId,
  type SkeyloId,
  type SketchInfo,
} from "./data";

/* Critically damped by default; a little bounce only where something was
   thrown or popped. */
export const SPRING = {
  type: "spring",
  bounce: 0,
  visualDuration: 0.35,
} as const;
export const SPRING_POP = {
  type: "spring",
  bounce: 0.25,
  visualDuration: 0.4,
} as const;

export type Who = NetoId | SkeyloId;

export const isNeto = (id: Who): id is NetoId => NETO.some((p) => p.id === id);
export const nameOf = (id: Who) =>
  (NETO.find((p) => p.id === id) ?? SKEYLO.find((p) => p.id === id))!.name;

/* "Bojan i Darko", "Mihajlo, Stefan i Kuzma" */
export function names(ids: Who[]) {
  const n = ids.map(nameOf);
  return n.length < 2
    ? n.join("")
    : `${n.slice(0, -1).join(", ")} i ${n.at(-1)}`;
}

/* A face: Skeylo's people by photo, Neto's by their initial on red. The
   size comes from the class, so a face can be em-sized inside a phone or a
   diagram. */
export function Face({
  id,
  className = "h-10 w-10",
  ring = "#fff",
  style,
}: {
  id: Who;
  className?: string;
  ring?: string;
  style?: CSSProperties;
}) {
  const sk = SKEYLO.find((p) => p.id === id);
  return (
    <span
      className={`relative block flex-none overflow-hidden rounded-full ${className}`}
      style={{ boxShadow: `0 0 0 0.14em ${ring}`, background: RED, ...style }}
    >
      {sk ? (
        <Image
          src={sk.img}
          alt={sk.name}
          fill
          sizes="96px"
          className="object-cover"
          draggable={false}
        />
      ) : (
        <svg viewBox="0 0 40 40" className="block h-full w-full" role="img">
          <title>{nameOf(id)}</title>
          <text
            x="20"
            y="27.5"
            textAnchor="middle"
            fontSize="21"
            fill="#fff"
            style={{
              fontFamily: DISPLAY,
              fontWeight: 900,
              fontStyle: "italic",
            }}
          >
            {nameOf(id)[0]}
          </text>
        </svg>
      )}
    </span>
  );
}

/* Overlapping faces, as in a group. */
export function Faces({
  ids,
  className = "h-7 w-7",
  ring = "#fff",
  bg,
}: {
  ids: Who[];
  className?: string;
  ring?: string;
  /* behind Neto's initials, where red would vanish (a red slide) */
  bg?: string;
}) {
  return (
    <span className="flex">
      {ids.map((id, i) => (
        <Face
          key={id}
          id={id}
          className={className}
          ring={ring}
          style={{
            marginLeft: i ? "-0.35em" : 0,
            zIndex: ids.length - i,
            ...(bg ? { background: bg } : {}),
          }}
        />
      ))}
    </span>
  );
}

/* Steps through `count` things every `ms` while the slide is on screen,
   until someone picks one. `pick` says which one they picked. */
export function useAutoStep(
  count: number,
  ms: number | ((i: number) => number),
) {
  const active = useSlideActive();
  const reduce = useReducedMotion();
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!active || held || reduce) return;
    const wait = typeof ms === "function" ? ms(at) : ms;
    const t = setTimeout(() => setAt((a) => (a + 1) % count), wait);
    return () => clearTimeout(t);
  }, [active, held, reduce, at, count, ms]);

  const pick = (i: number) => {
    setHeld(true);
    setAt(i);
  };
  return { at, held, pick, playing: active && !held && !reduce };
}

/* A diagram drawn in its own units (w x h), scaled to the width it gets
   and never taller than the screen allows: `reserve` is the height the
   rest of the slide needs. 1em = the width / `ems`, for the HTML laid over
   the drawing. The container is this box, the em scale its inner layer (a
   container can't measure itself). */
export function DiagramBox({
  w,
  h,
  ems,
  max,
  reserve,
  children,
}: {
  w: number;
  h: number;
  ems: number;
  max: number;
  reserve: number;
  children: React.ReactNode;
}) {
  return (
    <div
      className="relative mx-auto w-full"
      style={
        {
          aspectRatio: `${w} / ${h}`,
          maxWidth: `min(${max}px, calc((100svh - ${reserve}px) * ${(w / h).toFixed(4)}))`,
          containerType: "inline-size",
        } as CSSProperties
      }
    >
      <div
        className="absolute inset-0"
        style={{ fontSize: `calc(100cqw / ${ems})` }}
      >
        {children}
      </div>
    </div>
  );
}

/* Small mono caption. */
export function Kicker({
  children,
  color = "#8A8A8A",
  className = "",
}: {
  children: React.ReactNode;
  color?: string;
  className?: string;
}) {
  return (
    <span
      className={`text-[10px] font-semibold uppercase tracking-[0.14em] md:text-[11px] ${className}`}
      style={{ fontFamily: MONO, color }}
    >
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------------ */
/* Luka's sketches: full screen on a tap                                     */
/* ------------------------------------------------------------------------ */

function useLightbox() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return { open, setOpen, mounted };
}

function Lightbox({
  sketch,
  open,
  close,
  tilt,
}: {
  sketch: SketchInfo;
  open: boolean;
  close: () => void;
  tilt: number;
}) {
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          data-demo
          role="dialog"
          aria-modal="true"
          aria-label={sketch.label}
          className="fixed inset-0 z-[400] flex cursor-zoom-out flex-col items-center justify-center gap-3 p-3"
          style={{ background: "rgba(0,0,0,0.88)", fontFamily: DISPLAY }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={close}
        >
          <motion.div
            className="relative overflow-hidden rounded-[6px] bg-white"
            style={{
              width: `min(96vw, calc(84svh * ${(sketch.w / sketch.h).toFixed(4)}))`,
              aspectRatio: `${sketch.w} / ${sketch.h}`,
            }}
            initial={{ scale: 0.9, y: 16, rotate: tilt }}
            animate={{ scale: 1, y: 0, rotate: 0 }}
            exit={{ scale: 0.94, y: 10, opacity: 0 }}
            transition={SPRING}
          >
            <Image
              src={sketch.src}
              alt={sketch.label}
              fill
              sizes="(min-width: 768px) 70svh, 96vw"
              className="object-contain"
            />
          </motion.div>
          <p className="flex items-center gap-3 text-[14px] font-bold text-white">
            {sketch.label}
            <span className="grid h-8 w-8 place-items-center rounded-full bg-white/15">
              <X size={16} />
            </span>
          </p>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* The sketch as a photo taped to the page. Small beside a diagram, or big
   on its own slide (`caption` and a size from the class). */
export function Sketch({
  sketch,
  tilt = 4,
  className = "",
  caption = false,
  width,
}: {
  sketch: SketchInfo;
  tilt?: number;
  className?: string;
  caption?: boolean;
  /* a CSS width, for a sketch sized from the screen height */
  width?: string;
}) {
  const { open, setOpen, mounted } = useLightbox();
  return (
    <>
      <motion.button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Otvori skicu: ${sketch.label}`}
        className={`group relative block flex-none cursor-zoom-in bg-white shadow-[0_18px_36px_-16px_rgba(0,0,0,0.55)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E2231A] ${caption ? "p-[3%] pb-[12%]" : "p-[5px] pb-[18px] md:p-[7px] md:pb-[24px]"} ${className}`}
        style={{ rotate: tilt, borderRadius: 3, width }}
        whileHover={{ rotate: tilt * 0.3, scale: 1.02 }}
        whileTap={{ scale: 0.97 }}
        transition={SPRING}
      >
        <span
          className="relative block w-full overflow-hidden bg-white"
          style={{ aspectRatio: `${sketch.w} / ${sketch.h}` }}
        >
          <Image
            src={sketch.src}
            alt={caption ? sketch.label : ""}
            fill
            sizes={caption ? "(min-width: 768px) 70vw, 90vw" : "200px"}
            className="object-cover object-top"
          />
        </span>
        {caption ? (
          <span className="absolute inset-x-[4%] bottom-[2.5%] flex items-center justify-between gap-2 text-left">
            <span className="text-[clamp(12px,1.9svh,17px)] font-extrabold italic leading-tight text-[#111]">
              {sketch.label}
            </span>
            <span
              className="flex-none text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8A8A8A]"
              style={{ fontFamily: MONO }}
            >
              Uvećaj
            </span>
          </span>
        ) : (
          <span
            className="absolute inset-x-0 bottom-[3px] text-center text-[9px] font-semibold uppercase tracking-[0.12em] text-[#555] md:bottom-[5px] md:text-[10px]"
            style={{ fontFamily: MONO }}
          >
            Skica
          </span>
        )}
        <span
          aria-hidden
          className="absolute -top-[7px] left-1/2 h-[14px] w-[40%] -translate-x-1/2 rotate-[-4deg]"
          style={{ background: "rgba(255,236,170,0.8)" }}
        />
      </motion.button>
      {mounted && (
        <Lightbox
          sketch={sketch}
          open={open}
          close={() => setOpen(false)}
          tilt={tilt}
        />
      )}
    </>
  );
}
