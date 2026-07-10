import { useId } from "react";
import type { CrowdStats } from "@nga/shared";
import { formatMoney } from "../lib/format.js";
import { useCountUp } from "../lib/useCountUp.js";

const W = 360;
const H = 200;
const PAD = { l: 10, r: 10, t: 34, b: 28 };
const plotW = W - PAD.l - PAD.r;
const plotH = H - PAD.t - PAD.b;

/** Catmull-Rom through the points, emitted as smooth cubic béziers. */
function smoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length < 2) return "";
  let d = `M ${pts[0]!.x.toFixed(2)} ${pts[0]!.y.toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

/**
 * The reveal graph: a smooth density curve over the eligible bids, drawn on a
 * log-price axis. Every bid is one faint black ink stroke; where bids pile up,
 * the strokes stack into the darker, taller regions of the curve.
 */
export function Histogram({
  amounts,
  stats,
  symbol,
  yourBid,
  animate = false,
}: {
  amounts: number[];
  stats: CrowdStats;
  symbol: string;
  yourBid?: number | null;
  animate?: boolean;
}) {
  const clip = useId().replace(/:/g, "");
  // The crowd price ticks up to its value once the curve has drawn in.
  const shownPrice = useCountUp(stats.crowdPrice, {
    delayMs: 1100,
    durationMs: 700,
    enabled: animate,
  });
  const positives = amounts.filter((a) => a > 0);
  if (!positives.length) return null;

  const lgMin = Math.log10(stats.min);
  const lgMax = Math.log10(stats.max);
  const span = lgMax - lgMin || 1;
  const tFor = (v: number) => Math.max(0, Math.min(1, (Math.log10(v) - lgMin) / span));
  const xFor = (v: number) => PAD.l + tFor(v) * plotW;
  const y0 = PAD.t + plotH;

  // Fit a single Gaussian to the bids in normalized log-price space (fitting the
  // house style) and draw its smooth bell — for log-normal bids its peak sits at
  // the median. `sigma` is floored so a tight crowd still reads as a curve.
  const ts = positives.map(tFor);
  const mu = ts.reduce((s, t) => s + t, 0) / ts.length;
  const variance = ts.reduce((s, t) => s + (t - mu) ** 2, 0) / ts.length;
  const sigma = Math.max(Math.sqrt(variance), 0.06);
  const N = 72;
  const pts: { x: number; y: number }[] = [];
  let maxD = 0;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const d = Math.exp(-0.5 * ((t - mu) / sigma) ** 2);
    pts.push({ x: PAD.l + t * plotW, y: d });
    if (d > maxD) maxD = d;
  }
  const norm = maxD || 1;
  const curve = pts.map((p) => ({ x: p.x, y: y0 - (p.y / norm) * plotH }));
  const linePath = smoothPath(curve);
  const areaPath = `${linePath} L ${curve[curve.length - 1]!.x.toFixed(2)} ${y0} L ${curve[0]!.x.toFixed(2)} ${y0} Z`;

  const medianX = xFor(stats.crowdPrice);

  return (
    <div>
      <svg
        className={`histogram${animate ? " hist-animate" : ""}`}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Distribution of bids"
      >
        <defs>
          <clipPath id={clip}>
            <path d={areaPath} />
          </clipPath>
        </defs>

        {/* one faint ink stroke per bid, contained within the density curve */}
        <g className="hist-ink" clipPath={`url(#${clip})`}>
          {positives.map((a, i) => (
            <line
              key={i}
              x1={xFor(a)}
              y1={PAD.t}
              x2={xFor(a)}
              y2={y0}
              stroke="#000"
              strokeOpacity="0.1"
              strokeWidth="3"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>

        {/* the curve itself */}
        <path
          className="hist-curve"
          pathLength={1}
          d={linePath}
          fill="none"
          stroke="rgba(33,29,20,.5)"
          strokeWidth="1.25"
          vectorEffect="non-scaling-stroke"
        />
        {/* baseline */}
        <line
          x1={PAD.l}
          y1={y0}
          x2={W - PAD.r}
          y2={y0}
          stroke="rgba(33,29,20,.22)"
          strokeWidth="1"
        />

        {/* median marker (bordeaux, solid) — the crowd price, shown big */}
        <line
          className="hist-median"
          x1={medianX}
          y1={PAD.t - 4}
          x2={medianX}
          y2={y0}
          stroke="#7B2233"
          strokeWidth="2.25"
        />
        <text
          className="hist-price"
          x={medianX}
          y={PAD.t - 11}
          textAnchor="middle"
          fontFamily="'Space Mono', ui-monospace, Menlo, monospace"
          fontSize="24"
          fontWeight="700"
          fill="#7B2233"
        >
          {formatMoney(symbol, shownPrice)}
        </text>

        {/* your bid tick */}
        {yourBid != null && (
          <polygon
            className="hist-you"
            points={`${xFor(yourBid)},${y0 + 2} ${xFor(yourBid) - 5},${y0 + 12} ${xFor(yourBid) + 5},${y0 + 12}`}
            fill="#211d14"
          />
        )}

        {/* axis min/max */}
        <text
          x={PAD.l}
          y={H - 8}
          textAnchor="start"
          fontFamily="'Space Mono', ui-monospace, Menlo, monospace"
          fontSize="10"
          fill="#8a7f66"
        >
          {formatMoney(symbol, stats.min)}
        </text>
        <text
          x={W - PAD.r}
          y={H - 8}
          textAnchor="end"
          fontFamily="'Space Mono', ui-monospace, Menlo, monospace"
          fontSize="10"
          fill="#8a7f66"
        >
          {formatMoney(symbol, stats.max)}
        </text>
      </svg>
      <div className="hist-legend">
        <span>
          <span className="swatch" style={{ background: "#7B2233" }} />
          median (crowd price)
        </span>
        {yourBid != null && (
          <span>
            <span className="swatch" style={{ background: "#211d14" }} />
            your bid
          </span>
        )}
      </div>
    </div>
  );
}
