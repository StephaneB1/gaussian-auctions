import { useEffect, useRef, useState } from "react";

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Animate a number from 0 up to `target` with an ease-out, after an optional
 * delay. Honors prefers-reduced-motion (snaps straight to the target).
 */
export function useCountUp(
  target: number,
  {
    durationMs = 900,
    delayMs = 0,
    enabled = true,
  }: { durationMs?: number; delayMs?: number; enabled?: boolean } = {},
): number {
  const reduce = prefersReducedMotion();
  const [value, setValue] = useState(enabled && !reduce ? 0 : target);
  const raf = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled || reduce) {
      setValue(target);
      return;
    }
    let startTs: number | null = null;
    const tick = (ts: number) => {
      if (startTs === null) startTs = ts;
      const t = Math.min(1, (ts - startTs) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3); // easeOutCubic
      setValue(target * eased);
      if (t < 1) raf.current = requestAnimationFrame(tick);
    };
    const timer = window.setTimeout(() => {
      raf.current = requestAnimationFrame(tick);
    }, delayMs);
    // Guarantee the final value even if rAF never runs (e.g. the reveal loads in
    // a background tab, where requestAnimationFrame is paused). setTimeout still
    // fires, so the number always lands on its target.
    const settle = window.setTimeout(() => setValue(target), delayMs + durationMs + 60);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(settle);
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [target, durationMs, delayMs, enabled, reduce]);

  return value;
}
