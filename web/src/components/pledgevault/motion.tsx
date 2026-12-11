"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { formatToken } from "@/lib/pledgevault/config";

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Fade-and-rise when scrolled into view. Content is visible by default and is only hidden
 * after JavaScript confirms it is below the fold, so nothing can get stuck invisible.
 */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || !("IntersectionObserver" in window)) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;
    el.dataset.rv = "out";
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        el.dataset.rv = "in";
        io.disconnect();
      },
      { threshold: 0.12 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      delete el.dataset.rv;
    };
  }, []);
  return (
    <div ref={ref} className={className} style={{ "--d": delay } as CSSProperties}>
      {children}
    </div>
  );
}

/** Sets --q from 0 to 1 as the element scrolls up into view. CSS decides what that looks like. */
export function ScrollFocus({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const q = (window.innerHeight - el.getBoundingClientRect().top) / (window.innerHeight * 0.7);
      el.style.setProperty("--q", String(Math.max(0, Math.min(1, q))));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

/** Tilts its child a few degrees toward the pointer. Mouse only, and off for reduced motion. */
export function Tilt({ children, className = "", max = 5 }: { children: ReactNode; className?: string; max?: number }) {
  function move(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse" || reducedMotion()) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    e.currentTarget.style.setProperty("--mx", x.toFixed(3));
    e.currentTarget.style.setProperty("--my", y.toFixed(3));
    e.currentTarget.style.setProperty("--ry", `${(x * max).toFixed(2)}deg`);
    e.currentTarget.style.setProperty("--rx", `${(-y * max).toFixed(2)}deg`);
  }
  function leave(e: PointerEvent<HTMLDivElement>) {
    for (const p of ["--mx", "--my", "--rx", "--ry"]) e.currentTarget.style.removeProperty(p);
  }
  return (
    <div className={`pv-tilt ${className}`} onPointerMove={move} onPointerLeave={leave}>
      {children}
    </div>
  );
}

/**
 * Counts up to a token amount read from the chain. The exact formatted value is what renders
 * first, last, and to screen readers; the in-between frames are only animation.
 */
export function CountAmount({ amount, decimals }: { amount: bigint; decimals: number }) {
  const exact = formatToken(amount, decimals);
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  const [frame, setFrame] = useState<string | null>(null);
  useEffect(() => {
    const el = ref.current;
    const to = Number(amount) / 10 ** decimals;
    if (!el || reducedMotion() || !("IntersectionObserver" in window) || from.current === to) return;
    let raf = 0;
    const io = new IntersectionObserver((entries) => {
      if (!entries[0]?.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const origin = from.current;
      const step = (now: number) => {
        const p = Math.min(1, (now - start) / 1100);
        const value = origin + (to - origin) * (1 - Math.pow(1 - p, 3));
        from.current = value;
        setFrame(p < 1 ? value.toLocaleString("en-US", { maximumFractionDigits: 0 }) : null);
        if (p < 1) raf = requestAnimationFrame(step);
        else from.current = to;
      };
      raf = requestAnimationFrame(step);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      setFrame(null);
    };
  }, [amount, decimals]);
  return (
    <span ref={ref} className="num">
      <span aria-hidden="true">{frame ?? exact}</span>
      <span className="pv-sr">{exact}</span>
    </span>
  );
}
