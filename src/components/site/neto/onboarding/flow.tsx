"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { animate, motion, useMotionValue, useTransform } from "framer-motion";

/* ------------------------------------------------------------------------
   The flow diagrams' geometry: every line is a cubic curve in the SVG's own
   units, drawn once as a path, and a "packet" is a small glyph that rides
   it. The packet moves by transform only (x/y on a <g>), computed from the
   curve, so it stays crisp at any zoom and costs nothing to lay out.
   ------------------------------------------------------------------------ */

export type Pt = [number, number];
export type Curve = [Pt, Pt, Pt, Pt];

export function curveAt([a, b, c, d]: Curve, t: number): Pt {
  const u = 1 - t;
  const k0 = u * u * u;
  const k1 = 3 * u * u * t;
  const k2 = 3 * u * t * t;
  const k3 = t * t * t;
  return [
    k0 * a[0] + k1 * b[0] + k2 * c[0] + k3 * d[0],
    k0 * a[1] + k1 * b[1] + k2 * c[1] + k3 * d[1],
  ];
}

export const curveD = ([a, b, c, d]: Curve) =>
  `M${a[0]} ${a[1]}C${b[0]} ${b[1]} ${c[0]} ${c[1]} ${d[0]} ${d[1]}`;

/* A straight-ish line from one point to another, bowed sideways by `bow`
   (a share of its length), so two lines between the same two nodes don't
   sit on top of each other. Both ends are pulled in by `trim`. */
export function link(
  from: Pt,
  to: Pt,
  bow = 0,
  trim: [number, number] = [0, 0],
): Curve {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const a: Pt = [from[0] + ux * trim[0], from[1] + uy * trim[0]];
  const d: Pt = [to[0] - ux * trim[1], to[1] - uy * trim[1]];
  const nx = -uy * bow * len;
  const ny = ux * bow * len;
  const b: Pt = [a[0] + (d[0] - a[0]) / 3 + nx, a[1] + (d[1] - a[1]) / 3 + ny];
  const c: Pt = [
    a[0] + ((d[0] - a[0]) * 2) / 3 + nx,
    a[1] + ((d[1] - a[1]) * 2) / 3 + ny,
  ];
  return [a, b, c, d];
}

/* The direction at the end of a curve, in degrees, for an arrowhead. */
export function endAngle([, , c, d]: Curve) {
  return (Math.atan2(d[1] - c[1], d[0] - c[0]) * 180) / Math.PI;
}

export function Arrowhead({
  c,
  color,
  size = 5,
}: {
  c: Curve;
  color: string;
  size?: number;
}) {
  const [x, y] = c[3];
  return (
    <path
      d={`M${-size * 1.5} ${-size}L0 0L${-size * 1.5} ${size}`}
      fill="none"
      stroke={color}
      strokeWidth={size * 0.42}
      strokeLinecap="round"
      strokeLinejoin="round"
      transform={`translate(${x} ${y}) rotate(${endAngle(c)})`}
    />
  );
}

/* Rides `c` once from start to end (or back), fading in and out at the
   ends unless `hold` keeps it at the end. */
export function Packet({
  c,
  ms = 1100,
  delay = 0,
  reverse = false,
  hold = false,
  span = [0, 1],
  onDone,
  children,
}: {
  c: Curve;
  ms?: number;
  delay?: number;
  reverse?: boolean;
  hold?: boolean;
  /* the stretch of the curve to ride, so a packet can stop short of a node */
  span?: [number, number];
  onDone?: () => void;
  children: ReactNode;
}) {
  const p = useMotionValue(0);
  const along = (t: number) => {
    const k = span[0] + (span[1] - span[0]) * t;
    return curveAt(c, reverse ? 1 - k : k);
  };
  const x = useTransform(p, (t) => along(t)[0]);
  const y = useTransform(p, (t) => along(t)[1]);
  const opacity = useTransform(
    p,
    hold ? [0, 0.08, 1] : [0, 0.08, 0.88, 1],
    hold ? [0, 1, 1] : [0, 1, 1, 0],
  );
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    const a = animate(p, 1, {
      duration: ms / 1000,
      delay: delay / 1000,
      ease: [0.45, 0, 0.25, 1],
      onComplete: () => done.current?.(),
    });
    return () => a.stop();
  }, [p, ms, delay]);

  return <motion.g style={{ x, y, opacity }}>{children}</motion.g>;
}
