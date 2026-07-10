import { useRef } from "react";

/**
 * The lot plate with a vintage-scope magnifier: on hover the real cursor is
 * hidden and a brass loupe follows the pointer, magnifying only the circular
 * area of glass (the lens is a zoomed, circle-clipped copy of the artwork).
 * Only enabled for a real (fine, hovering) pointer; respects reduced-motion.
 */
// Click cycles through these magnifications. Each forward click also rotates the
// scope +45°; when the cycle wraps back to the first, it spins all the way back
// the other way.
const ZOOMS = [2.2, 3.3, 4.5, 6];
const STEP = 45; // degrees the ring turns per click

export function LotImage({ src, alt }: { src: string; alt: string }) {
  const holoRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLImageElement>(null);
  const loupeRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLImageElement>(null);
  const zoomIdx = useRef(0);
  const rot = useRef(0);
  const last = useRef<{ cw: number; ch: number; cx: number; cy: number } | null>(null);

  const fine =
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches &&
    !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  // Paint the lens from the last known pointer geometry at the current zoom.
  // `animate` eases the magnification on a click; plain moves track instantly.
  const paintLens = (animate = false) => {
    const lens = lensRef.current;
    const l = last.current;
    if (!lens || !l) return;
    const z = ZOOMS[zoomIdx.current] ?? ZOOMS[0]!;
    const half = lens.clientWidth / 2;
    lens.style.transition = animate
      ? "background-size 0.28s ease, background-position 0.28s ease"
      : "none";
    lens.style.backgroundImage = `url("${src}")`;
    lens.style.backgroundSize = `${l.cw * z}px ${l.ch * z}px`;
    lens.style.backgroundPosition = `${half - l.cx * z}px ${half - l.cy * z}px`;
  };

  // Advance to the next zoom; rotate the ring +45°, or unwind on wrap-around.
  const cycleZoom = () => {
    if (!fine) return;
    const n = ZOOMS.length;
    const next = (zoomIdx.current + 1) % n;
    rot.current += next === 0 ? -(n - 1) * STEP : STEP;
    zoomIdx.current = next;
    if (ringRef.current) ringRef.current.style.transform = `rotate(${rot.current}deg)`;
    paintLens(true);
  };

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const holo = holoRef.current;
    const art = artRef.current;
    const loupe = loupeRef.current;
    const lens = lensRef.current;
    if (!fine || !holo || !art || !loupe || !lens) return;

    const hr = holo.getBoundingClientRect();
    const px = (e.clientX - hr.left) / hr.width; // 0..1 within the plate
    const py = (e.clientY - hr.top) / hr.height;

    // ambient holo tilt + foil/glare (on the card, behind the loupe)
    holo.style.setProperty("--rx", `${(0.5 - py) * 12}deg`);
    holo.style.setProperty("--ry", `${(px - 0.5) * 12}deg`);
    holo.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
    holo.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
    holo.style.setProperty("--active", "1");

    if (!art.naturalWidth) return;
    // Magnifier math from the UNTRANSFORMED layout (.holo isn't transformed, so
    // it stays accurate while the card tilts). Card is inset 5%; art is
    // object-fit: contain within it.
    const cardX = hr.left + 0.05 * hr.width;
    const cardY = hr.top + 0.05 * hr.height;
    const cardW = 0.9 * hr.width;
    const cardH = 0.9 * hr.height;
    const nat = art.naturalWidth / art.naturalHeight;
    const boxA = cardW / cardH;
    let cw = cardW;
    let ch = cardH;
    if (nat > boxA) ch = cardW / nat;
    else cw = cardH * nat;
    const cx0 = cardX + (cardW - cw) / 2;
    const cy0 = cardY + (cardH - ch) / 2;
    const cx = e.clientX - cx0;
    const cy = e.clientY - cy0;

    // move the loupe (absolute within .holo), centred on the cursor
    loupe.style.left = `${e.clientX - hr.left}px`;
    loupe.style.top = `${e.clientY - hr.top}px`;

    // remember the geometry so a click can repaint at the new zoom, then paint
    last.current = { cw, ch, cx, cy };
    paintLens();
  };

  const show = () => {
    if (fine && loupeRef.current) loupeRef.current.style.opacity = "1";
  };
  const hide = () => {
    const holo = holoRef.current;
    if (holo) {
      holo.style.setProperty("--rx", "0deg");
      holo.style.setProperty("--ry", "0deg");
      holo.style.setProperty("--active", "0");
    }
    if (loupeRef.current) loupeRef.current.style.opacity = "0";
  };

  return (
    <div
      className={`holo${fine ? " holo--loupe" : ""}`}
      ref={holoRef}
      onPointerMove={onMove}
      onPointerEnter={show}
      onPointerLeave={hide}
      onClick={cycleZoom}
      style={{ "--art": `url("${src}")` } as React.CSSProperties}
    >
      <div className="holo-card">
        <img
          ref={artRef}
          className="holo-art"
          src={src}
          alt={alt}
          loading="lazy"
          draggable={false}
        />
        <div className="holo-foil" aria-hidden="true" />
        <div className="holo-glare" aria-hidden="true" />
      </div>
      <div className="loupe" ref={loupeRef} aria-hidden="true">
        <div className="lens" ref={lensRef} />
        <img className="loupe-ring" ref={ringRef} src="/loupe-ring.png" alt="" draggable={false} />
      </div>
    </div>
  );
}
