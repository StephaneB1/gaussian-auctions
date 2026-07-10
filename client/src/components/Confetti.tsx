import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { prefersReducedMotion } from "../lib/useCountUp.js";

// House palette — gold, deep gold, bordeaux, ink, brass, paper.
const COLORS = ["#9a7b3f", "#7c6231", "#7B2233", "#211d14", "#c9a24b", "#e9dfca"];

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  size: number;
  color: string;
  round: boolean;
}

/**
 * A one-shot confetti burst on a fixed, non-interactive canvas portaled to
 * <body> (so it always covers the whole viewport, above everything). Two cannons
 * fire up-and-inward from the bottom corners; gravity arcs the pieces back down.
 * Self-contained (no libraries), and a no-op under prefers-reduced-motion.
 */
export function Confetti({ big = false }: { big?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = 0;
    let h = 0;
    const resize = () => {
      w = canvas.width = Math.floor(window.innerWidth * dpr);
      h = canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
    };
    resize();
    window.addEventListener("resize", resize);

    const count = big ? 260 : 140;
    const parts: Piece[] = [];
    for (let i = 0; i < count; i++) {
      // Alternate the two bottom-corner cannons; each fires up and toward center.
      const fromLeft = i % 2 === 0;
      const side = fromLeft ? 1 : -1;
      const power = 12 + Math.random() * 12; // varied so pieces reach different heights
      parts.push({
        x: (fromLeft ? 0.04 : 0.96) * w,
        y: h * 0.99,
        vx: side * (2 + Math.random() * 8) * dpr,
        vy: -(power + Math.random() * 4) * dpr,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.34,
        size: (5 + Math.random() * 6) * dpr,
        color: COLORS[i % COLORS.length]!,
        round: Math.random() < 0.4,
      });
    }

    const grav = 0.22 * dpr;
    const dur = 3200;
    let start: number | null = null;
    let raf = 0;
    const frame = (ts: number) => {
      if (start === null) start = ts;
      const elapsed = ts - start;
      // Hold full opacity, then fade over the last third.
      const fade = Math.max(0, Math.min(1, (dur - elapsed) / (dur * 0.35)));
      ctx.clearRect(0, 0, w, h);
      for (const p of parts) {
        p.vy += grav;
        p.vx *= 0.995;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.62);
        }
        ctx.restore();
      }
      if (elapsed < dur) raf = requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [big]);

  return createPortal(
    <canvas ref={ref} className="confetti-canvas" aria-hidden="true" />,
    document.body,
  );
}
