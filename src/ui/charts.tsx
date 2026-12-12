// Lightweight SVG/canvas charts. Bars start at 0; every chart has labelled axes and a legend (design rules).
import { useEffect, useRef, useState } from "react";

export const SERIES = ["#2F6BFF", "#14B8A6", "#F59E0B", "#EC4899", "#8B5CF6", "#64748B", "#22C55E", "#EF4444"];
const AXIS = "var(--color-ink-3)";
const GRID = "var(--color-line)";
const INK = "var(--color-ink)";

function niceMax(v: number): number {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
const ticks = (max: number, n = 4) => Array.from({ length: n + 1 }, (_, i) => (max * i) / n);
const fmt = (v: number) => (Math.abs(v) >= 100 ? Math.round(v).toLocaleString("en-US") : +v.toFixed(2) + "");

export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(280);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((e) => setW(Math.max(200, Math.floor(e[0].contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** Bars (V x I) with dot markers (SOC) and a dashed average line. */
export function BarDots(p: { labels: string[]; bars: number[]; dots: number[]; avg: number; unit: string; height?: number; onBarClick?: (i: number) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const h = p.height ?? 240;
  const padL = 44, padB = 26, padT = 12;
  const vals = [...p.bars, ...p.dots].filter(Number.isFinite);
  const max = niceMax(Math.max(...vals, 0) * 1.1);
  const ih = h - padB - padT;
  const iw = w - padL - 8;
  const bw = Math.min(56, (iw / Math.max(p.labels.length, 1)) * 0.55);
  const x = (i: number) => padL + (iw / p.labels.length) * (i + 0.5);
  const y = (v: number) => padT + ih - (v / max) * ih;
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div ref={ref} className="relative w-full overflow-hidden">
      <svg width={w} height={h} role="img" aria-label={`Bar chart, ${p.unit}`}>
        {ticks(max).map((t) => (
          <g key={t}>
            <line x1={padL} x2={w - 8} y1={y(t)} y2={y(t)} stroke={GRID} />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={AXIS}>
              {fmt(t)}
            </text>
          </g>
        ))}
        <text x={12} y={padT + ih / 2} transform={`rotate(-90 12 ${padT + ih / 2})`} textAnchor="middle" fontSize="11" fill={AXIS}>
          {p.unit}
        </text>
        {p.bars.map((v, i) =>
          Number.isFinite(v) ? (
            <rect
              key={i}
              x={x(i) - bw / 2}
              y={y(v)}
              width={bw}
              height={Math.max(0, y(0) - y(v))}
              rx="4"
              fill="#2F6BFF"
              opacity={hover === null || hover === i ? 1 : 0.6}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onClick={() => p.onBarClick?.(i)}
              className={p.onBarClick ? "cursor-pointer" : ""}
            />
          ) : null,
        )}
        {p.dots.map((v, i) => (Number.isFinite(v) ? <circle key={i} cx={x(i)} cy={y(v)} r="4.5" fill="var(--color-surface)" stroke={INK} strokeWidth="1.5" /> : null))}
        {Number.isFinite(p.avg) && (
          <g>
            <line x1={padL} x2={w - 8} y1={y(p.avg)} y2={y(p.avg)} stroke={INK} strokeDasharray="4 4" opacity="0.6" />
            <text x={w - 10} y={y(p.avg) - 5} textAnchor="end" fontSize="11" fill={INK}>
              Avg {fmt(p.avg)}
            </text>
          </g>
        )}
        {p.labels.map((l, i) => (
          <text key={i} x={x(i)} y={h - 8} textAnchor="middle" fontSize="11" fill={AXIS}>
            {l}
          </text>
        ))}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute top-0 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow" style={{ left: Math.min(x(hover) + 10, w - 170) }}>
          <p className="font-medium">{p.labels[hover]}</p>
          <p>V × I: {Number.isFinite(p.bars[hover]) ? p.bars[hover].toFixed(3) : "—"}</p>
          <p>SOC: {Number.isFinite(p.dots[hover]) ? p.dots[hover].toFixed(3) : "—"}</p>
        </div>
      )}
    </div>
  );
}

/** Horizontal bars with labels and values. */
export function HBars({ items, unit, color = "#2F6BFF" }: { items: { label: string; value: number; color?: string }[]; unit: string; color?: string }) {
  const max = Math.max(...items.map((i) => (Number.isFinite(i.value) ? i.value : 0)), 1e-9);
  return (
    <ul className="flex flex-col gap-3">
      {items.map((i) => (
        <li key={i.label}>
          <div className="mb-1 flex justify-between text-sm">
            <span>{i.label}</span>
            <span className="font-medium tabular">{Number.isFinite(i.value) ? `${i.value.toFixed(1)} ${unit}` : "—"}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-subtle">
            <div className="h-full rounded-full" style={{ width: `${Number.isFinite(i.value) ? (i.value / max) * 100 : 0}%`, background: i.color ?? color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

const fmtKwh = (v: number) => (Math.abs(v) < 10 ? v.toFixed(1) : v.toFixed(0));

/** Two-level energy flow (simple Sankey): source -> a, b; b -> parts. */
export function EnergyFlow(p: { total: number; a: { label: string; value: number }; b: { label: string; value: number }; parts: { label: string; value: number; color: string }[]; regen?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ label: string; value: number; pct: number; x: number; y: number } | null>(null);
  const h = 220;
  // Measured motor energy can exceed battery energy in short or noisy data; draw non-negative parts only.
  const av = Math.max(p.a.value, 0);
  const bv = Math.max(p.b.value, 0);
  const tot = Math.max(p.total, av + bv, 1e-9);
  const colX = [8, w * 0.42, w * 0.7];
  const nodeW = 10;
  const top = 16;
  const ih = h - 40;
  const aH = (av / tot) * ih;
  const bH = (bv / tot) * ih;
  const gap = 12;
  const flow = (x1: number, y1a: number, y1b: number, x2: number, y2a: number, y2b: number, color: string, label: string, value: number) => {
    const mx = (x1 + x2) / 2;
    const active = hover?.label === label;
    return (
      <path
        d={`M${x1},${y1a} C${mx},${y1a} ${mx},${y2a} ${x2},${y2a} L${x2},${y2b} C${mx},${y2b} ${mx},${y1b} ${x1},${y1b} Z`}
        fill={color}
        opacity={active ? 0.45 : 0.25}
        onMouseEnter={() => setHover({ label, value, pct: (Math.max(value, 0) / tot) * 100, x: mx, y: (y1a + y2b) / 2 })}
        onMouseLeave={() => setHover(null)}
      />
    );
  };
  let py = top + aH + gap;
  const partsLayout = p.parts.map((pt) => {
    const hh = (Math.max(pt.value, 0) / tot) * ih;
    const r = { ...pt, y: py, h: hh };
    py += hh + 4;
    return r;
  });
  let by = top + aH + gap;
  return (
    <div ref={ref} className="relative w-full overflow-hidden">
      <svg width={w} height={h + 20} role="img" aria-label="Energy flow">
        <rect x={colX[0]} y={top} width={nodeW} height={ih} fill={INK} rx="2" />
        {flow(colX[0] + nodeW, top, top + aH, colX[1], top, top + aH, "#2F6BFF", p.a.label, p.a.value)}
        {flow(colX[0] + nodeW, top + aH, top + aH + bH, colX[1], top + aH + gap, top + aH + gap + bH, "#14B8A6", p.b.label, p.b.value)}
        <rect x={colX[1]} y={top} width={nodeW} height={aH} fill="#2F6BFF" rx="2" onMouseEnter={() => setHover({ label: p.a.label, value: p.a.value, pct: (av / tot) * 100, x: colX[1], y: top })} onMouseLeave={() => setHover(null)} />
        <rect x={colX[1]} y={top + aH + gap} width={nodeW} height={bH} fill="#14B8A6" rx="2" onMouseEnter={() => setHover({ label: p.b.label, value: p.b.value, pct: (bv / tot) * 100, x: colX[1], y: top + aH + gap })} onMouseLeave={() => setHover(null)} />
        <text x={colX[1] + 16} y={top + 14} fontSize="12" fontWeight="600" fill={INK}>
          {p.a.label}
        </text>
        <text x={colX[1] + 16} y={top + 30} fontSize="11" fill={AXIS}>
          {fmtKwh(p.a.value)} kWh ({((av / tot) * 100).toFixed(0)} %)
        </text>
        {partsLayout.map((pt) => {
          const seg = flow(colX[1] + nodeW, by, by + pt.h, colX[2], pt.y, pt.y + pt.h, pt.color, pt.label, pt.value);
          by += pt.h;
          return (
            <g key={pt.label} onMouseEnter={() => setHover({ label: pt.label, value: pt.value, pct: (Math.max(pt.value, 0) / tot) * 100, x: colX[2] - 20, y: pt.y })} onMouseLeave={() => setHover(null)}>
              {seg}
              <rect x={colX[2]} y={pt.y} width={nodeW} height={Math.max(pt.h, 2)} fill={pt.color} rx="2" />
              <text x={colX[2] + 16} y={pt.y + Math.max(pt.h, 10) / 2 + 4} fontSize="11" fill={INK}>
                {pt.label} · {fmtKwh(pt.value)} kWh
              </text>
            </g>
          );
        })}
        <text x={colX[0]} y={h + 14} fontSize="11" fill={AXIS}>
          Battery discharge · {fmtKwh(p.total)} kWh{p.regen !== undefined ? ` · Regen ${fmtKwh(p.regen)} kWh returned` : ""}
        </text>
      </svg>
      {hover && (
        <div className="pointer-events-none absolute rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow" style={{ left: Math.min(Math.max(8, hover.x - 60), Math.max(8, w - 190)), top: Math.max(0, hover.y - 38) }}>
          <p className="font-medium">{hover.label}</p>
          <p className="tabular">{hover.value.toFixed(2)} kWh · {hover.pct.toFixed(1)} %</p>
        </div>
      )}
    </div>
  );
}

export type WindowSeg = { startMs: number; endMs: number; kind: "moving" | "parked" | "charging" | "idle"; label?: string };
const SEG_COLOR = { moving: "#2F6BFF", parked: "#A9C1FF", charging: "#DC2626", idle: "#D1D5DB" };
const SEG_TITLE = { moving: "Moving", parked: "Parked", charging: "Charging (excluded)", idle: "Idle (outside window)" };
const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16);

/** Efficiency window strips per day on a 00:00-24:00 axis. */
export function WindowStrips({
  days,
  onSegClick,
}: {
  days: { label: string; date?: string; dayStartMs: number; segs: WindowSeg[] }[];
  onSegClick?: (date: string, seg: WindowSeg) => void;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ seg: WindowSeg; dayLabel: string; x: number; y: number } | null>(null);
  const padL = 56;
  const iw = w - padL - 8;
  const x = (ms: number, d0: number) => padL + ((ms - d0) / 86_400_000) * iw;
  const h = days.length * 22 + 26;
  return (
    <div ref={ref} className="relative w-full overflow-hidden">
      <svg width={w} height={h} role="img" aria-label="Efficiency window per day">
        {days.map((d, i) => (
          <g key={d.label}>
            <text x={0} y={i * 22 + 13} fontSize="11" fill={AXIS}>
              {d.label}
            </text>
            <rect x={padL} y={i * 22 + 2} width={iw} height={14} fill="var(--color-subtle)" rx="2" />
            {d.segs.map((s, j) => {
              const sx = x(s.startMs, d.dayStartMs);
              const sw = Math.max(3, x(s.endMs, d.dayStartMs) - sx);
              return (
                <rect
                  key={j}
                  x={sx}
                  y={i * 22 + 2}
                  width={sw}
                  height={14}
                  fill={SEG_COLOR[s.kind]}
                  opacity={hover?.seg === s ? 1 : 0.9}
                  className={onSegClick && d.date ? "cursor-pointer" : ""}
                  onMouseEnter={() => setHover({ seg: s, dayLabel: d.label, x: sx, y: i * 22 })}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => d.date && onSegClick?.(d.date, s)}
                />
              );
            })}
          </g>
        ))}
        {[0, 4, 8, 12, 16, 20, 24].map((hh) => (
          <text key={hh} x={padL + (hh / 24) * iw} y={h - 4} textAnchor="middle" fontSize="10" fill={AXIS}>
            {String(hh).padStart(2, "0")}:00
          </text>
        ))}
      </svg>
      {hover && (
        <div className="pointer-events-none absolute z-10 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow" style={{ left: Math.min(Math.max(8, hover.x), Math.max(8, w - 210)), top: Math.max(0, hover.y - 54) }}>
          <p className="font-medium">{hover.dayLabel} · {SEG_TITLE[hover.seg.kind]}</p>
          <p className="tabular">{hhmm(hover.seg.startMs)} – {hhmm(hover.seg.endMs)} ({Math.max(1, Math.round((hover.seg.endMs - hover.seg.startMs) / 60_000))} min)</p>
          {hover.seg.label && <p className="font-mono text-[11px] text-ink-2">{hover.seg.label}</p>}
          {onSegClick && <p className="text-[11px] text-primary">Click to inspect in Signals</p>}
        </div>
      )}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; dot?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-4 text-xs text-ink-2">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span className={i.dot ? "h-2.5 w-2.5 rounded-full border-2" : "h-2.5 w-2.5 rounded-sm"} style={i.dot ? { borderColor: i.color } : { background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

export function Donut({ parts, center }: { parts: { label: string; value: number; color: string }[]; center: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const tot = parts.reduce((s, p) => s + Math.max(p.value, 0), 0) || 1;
  let a0 = -Math.PI / 2;
  const R = 56, r = 36;
  const hp = hover !== null ? parts[hover] : null;
  return (
    <div className="relative">
      <svg viewBox="0 0 140 140" className="mx-auto h-36 w-36" role="img" aria-label="Donut chart">
        {parts.map((p, idx) => {
          const a1 = a0 + (Math.max(p.value, 0) / tot) * Math.PI * 2;
          const large = a1 - a0 > Math.PI ? 1 : 0;
          const d = `M${70 + R * Math.cos(a0)},${70 + R * Math.sin(a0)} A${R},${R} 0 ${large} 1 ${70 + R * Math.cos(a1)},${70 + R * Math.sin(a1)} L${70 + r * Math.cos(a1)},${70 + r * Math.sin(a1)} A${r},${r} 0 ${large} 0 ${70 + r * Math.cos(a0)},${70 + r * Math.sin(a0)} Z`;
          a0 = a1;
          return (
            <path
              key={p.label}
              d={d}
              fill={p.color}
              opacity={hover === null || hover === idx ? 1 : 0.55}
              onMouseEnter={() => setHover(idx)}
              onMouseLeave={() => setHover(null)}
            />
          );
        })}
        <text x="70" y="70" textAnchor="middle" fontSize="16" fontWeight="600" fill={INK}>
          {hp ? hp.value.toFixed(1) : center}
        </text>
        <text x="70" y="86" textAnchor="middle" fontSize="10" fill={AXIS}>
          {hp ? `${((Math.max(hp.value, 0) / tot) * 100).toFixed(0)} %` : "kWh"}
        </text>
      </svg>
      {hp && (
        <div className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 py-1 text-xs shadow">
          {hp.label}: {hp.value.toFixed(2)} kWh ({((Math.max(hp.value, 0) / tot) * 100).toFixed(1)} %)
        </div>
      )}
    </div>
  );
}

/** Stacked bars per category with an optional negative series below zero. */
export function StackedBars(p: {
  labels: string[];
  series: { label: string; color: string; values: number[] }[];
  negative?: { label: string; color: string; values: number[] };
  unit: string;
  onBarClick?: (i: number) => void;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const h = 260, padL = 48, padB = 26, padT = 10;
  const pos = p.labels.map((_, i) => p.series.reduce((s, se) => s + (Number.isFinite(se.values[i]) ? Math.max(se.values[i], 0) : 0), 0));
  const neg = p.negative ? p.negative.values.map((v) => (Number.isFinite(v) ? v : 0)) : [];
  const max = niceMax(Math.max(...pos, 1e-9) * 1.1);
  const minV = neg.length ? -niceMax(Math.max(...neg, 1e-9) * 1.1) : 0;
  const ih = h - padB - padT;
  const y = (v: number) => padT + ((max - v) / (max - minV)) * ih;
  const iw = w - padL - 8;
  const bw = Math.min(48, (iw / Math.max(p.labels.length, 1)) * 0.55);
  const x = (i: number) => padL + (iw / p.labels.length) * (i + 0.5);
  const tk = [...ticks(max), ...(minV < 0 ? [minV] : [])];
  return (
    <div ref={ref} className="relative w-full overflow-hidden">
      <svg width={w} height={h} role="img" aria-label={`Stacked bars, ${p.unit}`}>
        {tk.map((t) => (
          <g key={t}>
            <line x1={padL} x2={w - 8} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#9CA3AF" : GRID} />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={AXIS}>
              {fmt(t)}
            </text>
          </g>
        ))}
        <text x={12} y={padT + ih / 2} transform={`rotate(-90 12 ${padT + ih / 2})`} textAnchor="middle" fontSize="11" fill={AXIS}>
          {p.unit}
        </text>
        {p.labels.map((l, i) => {
          let acc = 0;
          return (
            <g
              key={l}
              opacity={hover === null || hover === i ? 1 : 0.65}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onClick={() => p.onBarClick?.(i)}
              className={p.onBarClick ? "cursor-pointer" : ""}
            >
              <rect x={x(i) - bw / 2 - 4} y={padT} width={bw + 8} height={ih} fill="transparent" />
              {p.series.map((se) => {
                const v = Number.isFinite(se.values[i]) ? Math.max(se.values[i], 0) : 0;
                const r = <rect key={se.label} x={x(i) - bw / 2} y={y(acc + v)} width={bw} height={Math.max(0, y(acc) - y(acc + v))} fill={se.color} />;
                acc += v;
                return r;
              })}
              {p.negative && neg[i] > 0 && <rect x={x(i) - bw / 2} y={y(0)} width={bw} height={y(-neg[i]) - y(0)} fill={p.negative.color} />}
              <text x={x(i)} y={h - 8} textAnchor="middle" fontSize="11" fill={AXIS}>
                {l}
              </text>
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute top-0 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow" style={{ left: Math.min(x(hover) + 12, Math.max(8, w - 180)) }}>
          <p className="font-medium">{p.labels[hover]}</p>
          {p.series.map((se) => (
            <p key={se.label} className="tabular">{se.label}: {Number.isFinite(se.values[hover]) ? se.values[hover].toFixed(1) : "—"} {p.unit}</p>
          ))}
          {p.negative && <p className="tabular">{p.negative.label}: {Number.isFinite(neg[hover]) ? neg[hover].toFixed(1) : "—"} {p.unit}</p>}
        </div>
      )}
    </div>
  );
}

export interface ScatterPoint<T = unknown> {
  x: number;
  y: number;
  c: number;
  label?: string;
  sub?: string;
  payload?: T;
}

/** Scatter plot on canvas (thousands of points) with nearest-point hover tooltip and click callback. */
export function Scatter<T = unknown>(p: {
  points: ScatterPoint<T>[];
  xLabel: string;
  yLabel: string;
  refSlope?: number;
  colors: string[];
  height?: number;
  onPointClick?: (pt: ScatterPoint<T>) => void;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const cv = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<{ pt: ScatterPoint<T>; px: number; py: number } | null>(null);
  const h = p.height ?? 300;
  const padL = 48, padB = 36, padT = 10;
  const xs = p.points.map((q) => q.x).filter(Number.isFinite);
  const ys = p.points.map((q) => q.y).filter(Number.isFinite);
  const xmax = niceMax(Math.max(...xs, 1e-9));
  const ymax = niceMax(Math.max(...ys, 1e-9));
  const iw = w - padL - 10;
  const ih = h - padB - padT;

  const findNearest = (mx: number, my: number) => {
    let best: { pt: ScatterPoint<T>; px: number; py: number; d2: number } | null = null;
    for (const q of p.points) {
      if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) continue;
      const px = padL + (q.x / xmax) * iw;
      const py = padT + ih - (q.y / ymax) * ih;
      const d2 = (px - mx) ** 2 + (py - my) ** 2;
      if (d2 <= 144 && (!best || d2 < best.d2)) best = { pt: q, px, py, d2 };
    }
    return best ? { pt: best.pt, px: best.px, py: best.py } : null;
  };

  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = w * dpr;
    c.height = h * dpr;
    const g = c.getContext("2d")!;
    g.scale(dpr, dpr);
    g.clearRect(0, 0, w, h);
    const cs = getComputedStyle(document.documentElement);
    const axisClr = cs.getPropertyValue("--color-ink-3").trim() || "#6B7280";
    const gridClr = cs.getPropertyValue("--color-line").trim() || "#E7E8EC";
    const inkClr = cs.getPropertyValue("--color-ink").trim() || "#0F1115";
    g.font = "11px sans-serif";
    g.fillStyle = axisClr;
    for (const t of ticks(ymax)) {
      const yy = padT + ih - (t / ymax) * ih;
      g.strokeStyle = gridClr;
      g.beginPath();
      g.moveTo(padL, yy);
      g.lineTo(w - 10, yy);
      g.stroke();
      g.textAlign = "right";
      g.fillText(fmt(t), padL - 6, yy + 4);
    }
    for (const t of ticks(xmax)) {
      const xx = padL + (t / xmax) * iw;
      g.textAlign = "center";
      g.fillText(fmt(t), xx, h - padB + 14);
    }
    g.fillText(p.xLabel, padL + iw / 2, h - 4);
    g.save();
    g.translate(11, padT + ih / 2);
    g.rotate(-Math.PI / 2);
    g.fillText(p.yLabel, 0, 0);
    g.restore();
    if (p.refSlope && Number.isFinite(p.refSlope)) {
      g.strokeStyle = inkClr;
      g.setLineDash([4, 4]);
      g.beginPath();
      g.moveTo(padL, padT + ih);
      const xe = Math.min(xmax, ymax / p.refSlope);
      g.lineTo(padL + (xe / xmax) * iw, padT + ih - ((xe * p.refSlope) / ymax) * ih);
      g.stroke();
      g.setLineDash([]);
    }
    for (const q of p.points) {
      if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) continue;
      g.fillStyle = p.colors[q.c % p.colors.length];
      g.globalAlpha = hover?.pt === q ? 1 : 0.7;
      g.beginPath();
      g.arc(padL + (q.x / xmax) * iw, padT + ih - (q.y / ymax) * ih, hover?.pt === q ? 5 : 2.5, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }, [p, w, h, xmax, ymax, iw, ih, hover]);
  return (
    <div ref={ref} className="relative w-full overflow-hidden">
      <canvas
        ref={cv}
        style={{ width: w, height: h }}
        className={hover && p.onPointClick ? "cursor-pointer" : ""}
        role="img"
        aria-label={`Scatter: ${p.yLabel} vs ${p.xLabel}`}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setHover(findNearest(e.clientX - r.left, e.clientY - r.top));
        }}
        onMouseLeave={() => setHover(null)}
        onClick={(e) => {
          if (!p.onPointClick) return;
          const r = e.currentTarget.getBoundingClientRect();
          const hit = findNearest(e.clientX - r.left, e.clientY - r.top);
          if (hit) p.onPointClick(hit.pt);
        }}
      />
      {hover && (
        <div className="pointer-events-none absolute z-10 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow" style={{ left: Math.min(hover.px + 10, Math.max(8, w - 210)), top: Math.max(0, hover.py - 48) }}>
          {hover.pt.label && <p className="font-mono text-[11px] font-medium">{hover.pt.label}</p>}
          <p className="tabular">{hover.pt.x.toFixed(2)} kWh · {hover.pt.y.toFixed(2)} km{hover.pt.x > 0 ? ` (${(hover.pt.y / hover.pt.x).toFixed(2)} km/kWh)` : ""}</p>
          {hover.pt.sub && <p className="text-ink-2">{hover.pt.sub}</p>}
          {p.onPointClick && <p className="text-[11px] text-primary">Click to inspect in Signals</p>}
        </div>
      )}
    </div>
  );
}
