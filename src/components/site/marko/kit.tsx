"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  AnimatePresence,
  MotionConfig,
  animate,
  motion,
  useMotionValue,
  useTransform,
} from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  MessageCircle,
} from "lucide-react";

/* --- Palette -------------------------------------------------------------
   The look of the catalogue it pitches: near-black, bone white and one
   acid lime. Lime is for the one thing that matters on a slide (a word, a
   button, the active step), never for decoration. */
export const INK = "#0A0A0A";
export const CARD = "#151515";
export const BONE = "#F2F2EC";
export const LIME = "#CCFF00";
export const LIME_SOFT = "rgba(204,255,0,0.14)";

export const DISPLAY = "var(--font-mr-display), Impact, sans-serif";
export const BODY = "var(--font-mr-body), system-ui, sans-serif";
export const MONO = "var(--font-mr-mono), ui-monospace, monospace";

export type Theme = "dark" | "light";

type Palette = {
  bg: string;
  fg: string;
  muted: string;
  line: string;
  card: string;
  /* A highlighted word: its colour, and the marker behind it. */
  hl: string;
  mark: string;
};

export const THEMES: Record<Theme, Palette> = {
  dark: {
    bg: INK,
    fg: "#F5F5F0",
    muted: "#9C9C94",
    line: "rgba(255,255,255,0.1)",
    card: CARD,
    hl: LIME,
    mark: "transparent",
  },
  light: {
    bg: BONE,
    fg: INK,
    muted: "#5E5E57",
    line: "#DADAD2",
    card: "#ffffff",
    hl: INK,
    mark: LIME,
  },
};

/* --- Motion -------------------------------------------------------------- */
export const EASE_OUT = [0.2, 0.8, 0.2, 1] as const;

export const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.03 } },
};

export const item = {
  hidden: { opacity: 0, y: 20 },
  show: {
    opacity: 1,
    y: 0,
    transition: { type: "spring" as const, stiffness: 170, damping: 24 },
  },
};

export const pop = {
  hidden: { opacity: 0, y: 24, scale: 0.95 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { type: "spring" as const, stiffness: 210, damping: 22 },
  },
};

/* --- Contexts ------------------------------------------------------------ */
const ActiveContext = createContext(false);
export const useSlideActive = () => useContext(ActiveContext);

const ThemeContext = createContext<Theme>("dark");
export const useTheme = () => THEMES[useContext(ThemeContext)];

const GoContext = createContext<(id: string) => void>(() => {});
export const useDeckGo = () => useContext(GoContext);

export function useIsPhone() {
  const [phone, setPhone] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 767px)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setPhone(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return phone;
}

/* A loop that ticks only while its slide is on screen. Every autoplaying
   scene in the deck runs on one of these, so leaving a slide stops it and
   coming back starts it from the top. */
export function useBeat(count: number, ms: number | number[], run = true) {
  const active = useSlideActive();
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  /* An inline array is a new array every render: key on its values. */
  const key = Array.isArray(ms) ? ms.join(",") : String(ms);
  useEffect(() => {
    if (!active || !run || paused) return;
    const list = key.split(",").map(Number);
    const wait = list[step % list.length];
    const t = setTimeout(() => setStep((s) => (s + 1) % count), wait);
    return () => clearTimeout(t);
  }, [active, run, paused, step, count, key]);
  return {
    step,
    /* A tap picks a step and stops the loop there. */
    pick: (i: number) => {
      setPaused(true);
      setStep(i);
    },
    /* Jumps without stopping the loop. */
    jump: (i: number) => {
      setPaused(false);
      setStep(i);
    },
    paused,
  };
}

/* --- Slide ---------------------------------------------------------------
   A slide never scrolls: a column taller than the stage is zoomed out
   until it fits (the same trick as the other offer decks). */
const MIN_FIT = 0.6;

function Fit({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);

  useLayoutEffect(() => {
    const el = box.current;
    const stage = el?.closest<HTMLElement>("[data-stage]");
    const section = el?.closest<HTMLElement>("[data-slide]");
    if (!el || !stage || !section) return;
    let current = 1;
    let stageH = stage.clientHeight;

    const measure = () => {
      if (stage.clientHeight !== stageH) {
        stageH = stage.clientHeight;
        if (current !== 1) {
          current = 1;
          setZoom(1);
          return;
        }
      }
      const cs = getComputedStyle(section);
      const room =
        stageH - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const h = el.getBoundingClientRect().height;
      if (h <= room + 1) return;
      const next = Math.max(
        MIN_FIT,
        Math.floor(((current * room) / h) * 100) / 100,
      );
      if (next < current) {
        current = next;
        setZoom(next);
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(stage);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={box} data-fit className="w-full" style={{ zoom }}>
      {children}
    </div>
  );
}

/* The deck wraps each slide in this, so a slide component can read its
   theme and "active" before it renders <Slide>. */
function SlideScope({
  theme,
  children,
}: {
  theme: Theme;
  children: ReactNode;
}) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    const r = requestAnimationFrame(() => setActive(true));
    return () => cancelAnimationFrame(r);
  }, []);
  return (
    <ThemeContext.Provider value={theme}>
      <ActiveContext.Provider value={active}>{children}</ActiveContext.Provider>
    </ThemeContext.Provider>
  );
}

export function Slide({
  children,
  backdrop,
  wide = false,
  fit = true,
  className = "",
}: {
  children: ReactNode;
  backdrop?: ReactNode;
  wide?: boolean;
  /* Off for slides whose phone sizes itself from the viewport. */
  fit?: boolean;
  className?: string;
}) {
  const t = useTheme();
  const body = (
    <motion.div
      variants={stagger}
      initial="hidden"
      animate="show"
      className={`relative mx-auto flex w-full flex-col ${wide ? "max-w-[min(84rem,100%)]" : "max-w-6xl"}`}
    >
      {children}
    </motion.div>
  );
  return (
    <section
      data-slide
      className={`relative flex min-h-full flex-col justify-center overflow-hidden px-5 py-5 md:px-10 md:py-10 ${className}`}
      style={{ background: t.bg, color: t.fg, fontFamily: BODY }}
    >
      {backdrop}
      {fit ? <Fit>{body}</Fit> : body}
    </section>
  );
}

/* The faint grid the reference site sits on. */
export function Grid({ fade = "50% 0%" }: { fade?: string }) {
  const t = useTheme();
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0"
      style={{
        backgroundImage: `linear-gradient(${t.line} 1px, transparent 1px), linear-gradient(90deg, ${t.line} 1px, transparent 1px)`,
        backgroundSize: "56px 56px",
        maskImage: `radial-gradient(120% 80% at ${fade}, #000 10%, transparent 70%)`,
        WebkitMaskImage: `radial-gradient(120% 80% at ${fade}, #000 10%, transparent 70%)`,
        opacity: 0.55,
      }}
    />
  );
}

/* --- Type ----------------------------------------------------------------
   Headlines: Anton, uppercase, word by word. Words in [[ ]] turn lime on
   black, or get a lime marker on bone. */
export const HEADLINE_XL =
  "text-[length:clamp(2.5rem,min(12.4vw,8.4svh),5.6rem)] leading-[0.94]";

export function Headline({
  children,
  size = "xl",
  center = false,
  className = "",
}: {
  children: string;
  size?: "lg" | "xl";
  center?: boolean;
  className?: string;
}) {
  const active = useSlideActive();
  const t = useTheme();
  const parts = children.split(/(\[\[.*?\]\])/g).filter(Boolean);
  const cls =
    size === "xl"
      ? HEADLINE_XL
      : "text-[length:clamp(2.1rem,min(10vw,7svh),4.4rem)] leading-[0.95]";

  let n = 0;
  return (
    <h1
      className={`max-w-5xl uppercase tracking-[0.005em] ${center ? "mx-auto text-center" : ""} ${cls} ${className}`}
      style={{ fontFamily: DISPLAY, fontWeight: 400 }}
    >
      {parts.map((part, p) => {
        const hit = part.startsWith("[[");
        const text = hit ? part.slice(2, -2) : part;
        /* split on plain spaces only: a no-break space ("30\u00a0sekundi")
           keeps a pair on one line */
        return text.split(/([ \t\n]+)/).map((word, w) => {
          if (!word.trim()) return <span key={`${p}-${w}`}>{word}</span>;
          const i = n++;
          return (
            <span
              key={`${p}-${w}`}
              className="relative -mt-[0.16em] inline-block overflow-hidden pr-[0.04em] pt-[0.16em] align-bottom"
            >
              <motion.span
                className="relative inline-block px-[0.04em]"
                initial={{ y: "110%" }}
                animate={{ y: active ? 0 : "110%" }}
                transition={{
                  delay: 0.05 + i * 0.035,
                  type: "spring",
                  stiffness: 220,
                  damping: 26,
                }}
                style={hit ? { color: t.hl } : undefined}
              >
                {hit && t.mark !== "transparent" && (
                  <motion.span
                    aria-hidden
                    className="absolute inset-x-0 bottom-[0.06em] top-[0.08em] -z-10 origin-left"
                    style={{ background: t.mark }}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: active ? 1 : 0 }}
                    transition={{
                      delay: 0.38 + i * 0.03,
                      duration: 0.4,
                      ease: EASE_OUT,
                    }}
                  />
                )}
                {word}
              </motion.span>
            </span>
          );
        });
      })}
    </h1>
  );
}

export function Sub({
  children,
  center = false,
  className = "",
}: {
  children: ReactNode;
  center?: boolean;
  className?: string;
}) {
  const t = useTheme();
  return (
    <motion.p
      variants={item}
      className={`mt-3 max-w-xl text-[clamp(0.95rem,3.7vw,1.15rem)] leading-snug md:mt-4 ${center ? "mx-auto text-center" : ""} ${className}`}
      style={{ color: t.muted }}
    >
      {children}
    </motion.p>
  );
}

/* "[ PRO ]": the reference site's bracketed mono label. */
export function Label({
  children,
  className = "",
  dot = false,
}: {
  children: ReactNode;
  className?: string;
  dot?: boolean;
}) {
  const t = useTheme();
  return (
    <motion.p
      variants={item}
      className={`flex items-center gap-2 text-[10.5px] uppercase tracking-[0.2em] md:text-[11.5px] ${className}`}
      style={{ fontFamily: MONO, color: t.muted }}
    >
      {dot && (
        <span
          aria-hidden
          className="h-2 w-2 rounded-full"
          style={{
            background: t.hl === INK ? INK : LIME,
            boxShadow: `0 0 10px ${LIME}`,
          }}
        />
      )}
      <span>
        [ <span style={{ color: t.fg }}>{children}</span> ]
      </span>
    </motion.p>
  );
}

export function Count({
  to,
  suffix = "",
  prefix = "",
  duration = 1.4,
  delay = 0,
  decimals = 0,
}: {
  to: number;
  suffix?: string;
  prefix?: string;
  duration?: number;
  delay?: number;
  decimals?: number;
}) {
  const active = useSlideActive();
  const ref = useRef<HTMLSpanElement>(null);
  const format = useCallback(
    (v: number) =>
      prefix +
      v.toLocaleString("de-DE", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }) +
      suffix,
    [prefix, suffix, decimals],
  );

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (!active) {
      node.textContent = format(0);
      return;
    }
    const c = animate(0, to, {
      duration,
      delay,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        node.textContent = format(v);
      },
    });
    return () => c.stop();
  }, [active, to, duration, delay, format]);

  return (
    <span ref={ref} style={{ fontVariantNumeric: "tabular-nums" }}>
      {format(0)}
    </span>
  );
}

/* --- Devices -------------------------------------------------------------
   A phone whose height comes from the viewport (100svh minus what the
   slide needs around it) and whose insides are all in em, so the same
   screen reads the same on a 375px phone and a 27" monitor. `--ph-r` is
   that reserve; slides tune it with Tailwind arbitrary properties. */
export function Phone({
  children,
  reserve = "[--ph-r:300px] md:[--ph-r:280px]",
  max = 600,
  className = "",
  label,
  cap,
}: {
  children: ReactNode;
  reserve?: string;
  max?: number;
  className?: string;
  /* An interactive phone has a name; a playing one is decoration. */
  label?: string;
  /* A CSS length the phone's height may not pass, e.g. so two phones fit
     side by side on a narrow screen. */
  cap?: string;
}) {
  return (
    <div
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "group" : undefined}
      className={`relative mx-auto flex-none select-none ${reserve} ${className}`}
      style={
        {
          "--ph": cap
            ? `clamp(220px, min(calc(100svh - var(--ph-r)), ${cap}), ${max}px)`
            : `clamp(300px, calc(100svh - var(--ph-r)), ${max}px)`,
          height: "var(--ph)",
          width: "calc(var(--ph) * 0.49)",
          fontSize: "calc(var(--ph) / 44)",
          fontFamily: BODY,
        } as CSSProperties
      }
    >
      <div
        className="absolute inset-0 p-[0.5em]"
        style={{
          background: "#1a1a1a",
          borderRadius: "3.4em",
          boxShadow:
            "0 0 0 1.5px #5a5a5a, 0 0 0 3px #262626, 0 40px 80px -30px rgba(0,0,0,0.8)",
        }}
      >
        <div
          className="relative h-full w-full overflow-hidden"
          style={{
            borderRadius: "2.95em",
            isolation: "isolate",
            background: INK,
            color: "#F5F5F0",
          }}
        >
          {children}
          <span className="pointer-events-none absolute left-1/2 top-[0.6em] z-50 block h-[1.6em] w-[5.4em] -translate-x-1/2 rounded-full bg-black" />
        </div>
      </div>
    </div>
  );
}

/* A box of a fixed shape (w × h in em) that is as big as the column allows
   and never taller than the viewport minus `reserve`. Everything inside is
   in em: 1em = 1/w of its width. */
export function Stage({
  w,
  h,
  reserve = 300,
  maxW = 9999,
  children,
  className = "",
  style,
}: {
  w: number;
  h: number;
  reserve?: number;
  maxW?: number;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      className={`relative mx-auto ${className}`}
      style={{
        width: `min(100%, ${maxW}px, calc((100svh - ${reserve}px) * ${w / h}))`,
        containerType: "inline-size",
        ...style,
      }}
    >
      <div
        className="relative"
        style={{
          fontSize: `calc(100cqw / ${w})`,
          height: `${h}em`,
          fontFamily: BODY,
        }}
      >
        {children}
      </div>
    </div>
  );
}

/* --- Deck ----------------------------------------------------------------
   One slide at a time. Swipe on touch (a swipe that starts on a demo,
   [data-demo], belongs to the demo), arrows and the black bar elsewhere.
   #5 in the address opens the fifth slide. */
export type DeckSlide = {
  id: string;
  label: string;
  theme: Theme;
  Component: () => React.JSX.Element;
};

const enter = {
  hidden: (dir: number) => ({ opacity: 0, x: dir * 28 }),
  show: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.28, ease: [0.2, 0.7, 0.3, 1] as const },
  },
  exit: (dir: number) => ({
    opacity: 0,
    x: dir * -20,
    transition: { duration: 0.13, ease: "easeIn" as const },
  }),
};

const SWIPE_START = 10;
const SWIPE_COMMIT = 0.28;
const SWIPE_FLICK = 0.55;

type Swipe = {
  id: number;
  x: number;
  y: number;
  lastX: number;
  lastT: number;
  vx: number;
  mode: "pending" | "swiping" | "off";
};

/* What the bar offers on the last slide: payment links, the main one
   lime, plus a small WhatsApp icon for questions. */
export type DeckAction = {
  label: string;
  /* shown from sm up, before the label */
  prefix?: string;
  href: string;
  primary?: boolean;
};

export function Deck({
  slides,
  fontClass = "",
  contact,
  actions,
}: {
  slides: DeckSlide[];
  fontClass?: string;
  contact: string;
  actions: DeckAction[];
}) {
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const [ready, setReady] = useState(false);
  const stageBox = useRef<HTMLDivElement>(null);
  const sx = useMotionValue(0);
  const sop = useTransform(sx, (v) => {
    const w = stageBox.current?.clientWidth ?? 400;
    return 1 - Math.min(0.5, Math.abs(v) / (w * 1.4));
  });
  const swipe = useRef<Swipe | null>(null);

  const goTo = useCallback(
    (i: number) => {
      setIndex((prev) => {
        const next = Math.max(0, Math.min(i, slides.length - 1));
        if (next !== prev) setDir(next > prev ? 1 : -1);
        return next;
      });
    },
    [slides.length],
  );

  const go = useCallback(
    (id: string) => {
      const i = slides.findIndex((s) => s.id === id);
      if (i >= 0) goTo(i);
    },
    [slides, goTo],
  );

  useEffect(() => {
    const m = /^#(\d+)$/.exec(window.location.hash);
    if (m) setIndex(Math.max(0, Math.min(Number(m[1]) - 1, slides.length - 1)));
    setReady(true);
  }, [slides.length]);

  useEffect(() => {
    if (ready) window.history.replaceState(null, "", `#${index + 1}`);
  }, [index, ready]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName ?? "";
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
      if (["ArrowRight", "PageDown", " "].includes(e.key)) {
        e.preventDefault();
        goTo(index + 1);
      } else if (["ArrowLeft", "PageUp"].includes(e.key)) {
        e.preventDefault();
        goTo(index - 1);
      } else if (e.key === "Home") goTo(0);
      else if (e.key === "End") goTo(slides.length - 1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, goTo, slides.length]);

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse") return;
    const target = e.target as HTMLElement;
    if (target.closest("[data-demo], input, textarea, select")) return;
    swipe.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastT: performance.now(),
      vx: 0,
      mode: "pending",
    };
  };

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId || s.mode === "off") return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (s.mode === "pending") {
      if (Math.abs(dx) < SWIPE_START && Math.abs(dy) < SWIPE_START) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.3) {
        s.mode = "swiping";
        e.currentTarget.setPointerCapture(e.pointerId);
      } else {
        s.mode = "off";
        return;
      }
    }
    const now = performance.now();
    const dt = now - s.lastT;
    if (dt > 0) s.vx = s.vx * 0.6 + ((e.clientX - s.lastX) / dt) * 0.4;
    s.lastX = e.clientX;
    s.lastT = now;
    const atEdge =
      (dx > 0 && index === 0) || (dx < 0 && index === slides.length - 1);
    const w = stageBox.current?.clientWidth ?? 400;
    const give = w * 0.18;
    sx.set(
      atEdge ? Math.sign(dx) * give * (1 - give / (give + Math.abs(dx))) : dx,
    );
  };

  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId) return;
    swipe.current = null;
    if (s.mode !== "swiping") return;
    const w = stageBox.current?.clientWidth ?? 400;
    const raw = e.clientX - s.x;
    const step = raw < 0 ? 1 : -1;
    const target = index + step;
    const far = Math.abs(raw) > w * SWIPE_COMMIT;
    const flick = Math.abs(s.vx) > SWIPE_FLICK && Math.sign(s.vx) === -step;
    if ((far || flick) && target >= 0 && target < slides.length) {
      animate(sx, -step * w * 0.55, {
        duration: 0.2,
        ease: [0.2, 0.7, 0.3, 1],
      });
      goTo(target);
    } else {
      animate(sx, 0, { type: "spring", stiffness: 520, damping: 42 });
    }
  };

  if (!ready)
    return (
      <div
        className={`fixed inset-0 z-[200] ${fontClass}`}
        style={{ background: INK }}
      />
    );

  const last = index === slides.length - 1;
  const current = slides[index];
  const Current = current.Component;
  const t = THEMES[current.theme];
  const light = current.theme === "light";

  return (
    <MotionConfig reducedMotion="user">
      <div
        lang="sr-Latn"
        className={`fixed inset-0 z-[200] flex flex-col overflow-hidden ${fontClass}`}
        style={{ fontFamily: BODY, background: INK }}
      >
        <div
          aria-hidden
          className="absolute inset-x-0 top-0 z-30 h-[3px]"
          style={{
            background: light ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)",
          }}
        >
          <div
            className="h-full transition-[width] duration-500 ease-out"
            style={{
              width: `${((index + 1) / slides.length) * 100}%`,
              background: light ? INK : LIME,
              boxShadow: light ? "none" : `0 0 12px ${LIME}`,
            }}
          />
        </div>

        <nav
          aria-label="Slajdovi"
          className="absolute right-4 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-end gap-1.5 lg:flex"
        >
          {slides.map((s, i) => (
            <button
              key={s.id}
              onClick={() => goTo(i)}
              aria-label={`Idi na ${s.label}`}
              aria-current={i === index ? "true" : undefined}
              className="group flex items-center gap-2 py-0.5 pl-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#CCFF00]"
            >
              <span
                className="whitespace-nowrap text-[10px] uppercase opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                style={{
                  fontFamily: MONO,
                  letterSpacing: "0.14em",
                  color: t.muted,
                }}
              >
                {s.label}
              </span>
              <span
                className="h-[3px] transition-all duration-300"
                style={{
                  width: i === index ? 22 : 10,
                  background:
                    i === index
                      ? light
                        ? INK
                        : LIME
                      : light
                        ? "rgba(0,0,0,0.18)"
                        : "rgba(255,255,255,0.28)",
                }}
              />
            </button>
          ))}
        </nav>

        <div
          ref={stageBox}
          className="relative min-h-0 flex-1 transition-colors duration-300"
          style={{ background: t.bg, touchAction: "pan-y pinch-zoom" }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          <motion.div
            className="absolute inset-0"
            style={{ x: sx, opacity: sop }}
          >
            <AnimatePresence
              mode="wait"
              initial={false}
              custom={dir}
              onExitComplete={() => sx.jump(0)}
            >
              <motion.div
                key={current.id}
                custom={dir}
                variants={enter}
                initial="hidden"
                animate="show"
                exit="exit"
                data-stage
                className="absolute inset-0 overflow-y-auto overflow-x-hidden overscroll-contain lg:pr-10"
              >
                <GoContext.Provider value={go}>
                  <SlideScope theme={current.theme}>
                    <Current />
                  </SlideScope>
                </GoContext.Provider>
              </motion.div>
            </AnimatePresence>
          </motion.div>
        </div>

        <div
          className="relative z-40 shrink-0 border-t"
          style={{
            background: INK,
            borderColor: "rgba(255,255,255,0.1)",
            paddingBottom: "env(safe-area-inset-bottom)",
          }}
        >
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-3 md:px-10">
            {!last && (
              <div className="min-w-0 flex-1">
                <p
                  className="truncate text-[10px] uppercase md:text-[11px]"
                  style={{
                    fontFamily: MONO,
                    letterSpacing: "0.16em",
                    color: "#7A7A72",
                  }}
                >
                  {String(index + 1).padStart(2, "0")} / {slides.length}
                </p>
                <p className="truncate text-[13px] font-bold text-white md:text-sm">
                  {current.label}
                </p>
              </div>
            )}
            <button
              onClick={() => goTo(index - 1)}
              disabled={index === 0}
              aria-label="Prethodni slajd"
              className="inline-flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#CCFF00] disabled:pointer-events-none disabled:opacity-25"
              style={{
                border: "1px solid rgba(255,255,255,0.22)",
                fontFamily: MONO,
              }}
            >
              <ArrowLeft size={14} />
              <span className="hidden sm:inline">Nazad</span>
            </button>
            {last ? (
              <>
                <a
                  href={contact}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Pitanja na WhatsApp"
                  title="Pitanja na WhatsApp"
                  className="inline-flex shrink-0 items-center justify-center px-2.5 py-2.5 text-white transition-colors hover:bg-white/10 sm:px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#CCFF00] md:py-3.5"
                  style={{ border: "1px solid rgba(255,255,255,0.22)" }}
                >
                  <MessageCircle size={16} />
                </a>
                {actions.map((a) => (
                  <a
                    key={a.href}
                    href={a.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex min-w-0 items-center justify-center gap-1 whitespace-nowrap px-2 py-3.5 text-[11.5px] font-bold uppercase tracking-[0.05em] transition-transform sm:gap-1.5 sm:px-3 sm:text-[12px] sm:tracking-[0.12em] hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-[0.98] md:px-6 md:py-4 md:text-[14px] ${a.primary ? "flex-1 sm:flex-[1.4]" : "flex-none px-3 sm:flex-1"}`}
                    style={
                      a.primary
                        ? { background: LIME, color: INK, fontFamily: MONO }
                        : {
                            color: "#fff",
                            border: "1px solid rgba(255,255,255,0.3)",
                            fontFamily: MONO,
                          }
                    }
                  >
                    {a.prefix && (
                      <span className="hidden sm:inline">{a.prefix} ·</span>
                    )}
                    {a.label}
                    <ArrowUpRight size={14} className="shrink-0" />
                  </a>
                ))}
              </>
            ) : (
              <button
                onClick={() => goTo(index + 1)}
                className="group inline-flex shrink-0 items-center gap-2 px-5 py-2.5 text-[12px] font-bold uppercase tracking-[0.16em] transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-[0.98] md:py-3 md:text-[13px]"
                style={{ background: LIME, color: INK, fontFamily: MONO }}
              >
                Dalje
                <ArrowRight
                  size={15}
                  className="transition-transform group-hover:translate-x-0.5"
                />
              </button>
            )}
          </div>
        </div>
      </div>
    </MotionConfig>
  );
}
