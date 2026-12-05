"use client";

import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import s from "./brosura.module.css";

/* Shared pieces of the four sheets. */

export const PAGES = 4;

export function Sheet({ children }: { children: ReactNode }) {
  return <section className={s.sheet}>{children}</section>;
}

/* The running head on sheets 2-4: what the sheet is about, and where. */
export function Run({ n, children }: { n: number; children: ReactNode }) {
  return (
    <div className={s.run}>
      <span>
        <b>{String(n).padStart(2, "0")}</b> · {children}
      </span>
      <span>Neto × Skeylo</span>
    </div>
  );
}

export function Foot({ n }: { n: number }) {
  return (
    <footer className={s.foot}>
      <span className={s.footBrand}>
        <span className={s.mini}>Neto</span>
        <span>×</span>
        {/* eslint-disable-next-line @next/next/no-img-element -- print: a plain img loads before the print dialog, next/image may wait */}
        <img src="/brand/logo-dark.webp" alt="Skeylo" />
      </span>
      <span>Ponuda · novembar 2026</span>
      <span>
        {String(n).padStart(2, "0")} / {String(PAGES).padStart(2, "0")}
      </span>
    </footer>
  );
}

/* The white "Neto OS · primer" window the decks use. */
export function Win({
  title = "Neto OS · primer",
  className = "",
  children,
}: {
  title?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`${s.win} ${className}`}>
      <div className={s.winBar}>
        <span className={s.dots}>
          {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => (
            <i key={c} style={{ background: c }} />
          ))}
        </span>
        <span className={s.winTitle}>
          <Lock size={8} />
          {title}
        </span>
      </div>
      {children}
    </div>
  );
}

export const C = {
  red: "#E2231A",
  green: "#16A34A",
  amber: "#D97706",
  muted: "#6B6B6B",
};

/* A coloured mono tag: "Otvoreno 07:02", "Sutra", "Plaćeno". */
export function Tag({
  color,
  children,
}: {
  color: string;
  children: ReactNode;
}) {
  return (
    <span className={s.tag} style={{ color, background: `${color}1A` }}>
      {children}
    </span>
  );
}

export function Bar({ value, color }: { value: number; color: string }) {
  return (
    <span className={s.bar}>
      <i style={{ width: `${Math.round(value * 100)}%`, background: color }} />
    </span>
  );
}
