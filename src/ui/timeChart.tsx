// Time-series chart on uPlot (canvas). Loaded only when a report shows time series.
import { useEffect, useMemo, useRef } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { useSetup } from "../app/setupStore";
import { meanGrid, type Grid } from "../engine/aggregate";
import { MS_PER_DAY, RESAMPLE_STEPS_MS } from "../engine/config";
import { useWidth } from "./charts";

export interface SeriesDef {
  key: string;
  label: string;
  unit: string;
  color: string;
  avg?: number | null;
  derive?: { a: string; b: string; k: number; sign: 1 | -1 }; // value = a * b * k (* sign)
}

export interface Extra {
  t: number[]; // epoch seconds
  v: number[];
}

/** Pick an averaging step so one day has at most ~maxPts points. */
export function stepFor(g: Grid, spanMs: number, maxPts = 3000): number {
  const want = spanMs / maxPts;
  return RESAMPLE_STEPS_MS.find((s) => s >= Math.max(want, g.binMs) && s % g.binMs === 0) ?? Math.max(g.binMs, want);
}

export function seriesData(g: Grid, day: string, defs: SeriesDef[], range?: [number, number] | null) {
  const d0 = Math.floor(Date.parse(day + "T00:00:00Z") / MS_PER_DAY);
  const span = range ? (range[1] - range[0]) * 1000 : MS_PER_DAY;
  const m = meanGrid(g, stepFor(g, span), d0);
  const idx = (k: string) => g.cols.indexOf(k);
  const xs: number[] = [];
  const cols = defs.map(() => [] as (number | null)[]);
  for (let r = 0; r < m.t.length; r++) {
    const t = m.t[r] / 1000;
    if (range && (t < range[0] || t > range[1])) continue;
    xs.push(t);
    defs.forEach((d, j) => {
      let v: number;
      if (d.derive) v = m.values[r * m.nc + idx(d.derive.a)] * m.values[r * m.nc + idx(d.derive.b)] * d.derive.k * d.derive.sign;
      else v = m.values[r * m.nc + idx(d.key)];
      cols[j].push(Number.isFinite(v) ? v : null);
    });
  }
  return { xs, cols };
}

export default function TimeChart(p: {
  grid: Grid;
  day: string;
  series: SeriesDef[];
  height?: number;
  syncKey?: string;
  range?: [number, number] | null;
  onRange?: (r: [number, number] | null) => void;
  extra?: Extra | null;
  normalize?: boolean;
}) {
  const [wrap, w] = useWidth<HTMLDivElement>();
  const el = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot | null>(null);
  const theme = useSetup((s) => s.settings.theme);
  const data = useMemo(() => seriesData(p.grid, p.day, p.series, p.range), [p.grid, p.day, p.series, p.range]);
  const onRange = useRef(p.onRange);
  useEffect(() => {
    onRange.current = p.onRange;
  }, [p.onRange]);

  useEffect(() => {
    if (!el.current) return;
    const rawCols = data.cols;
    const plotCols = p.normalize
      ? rawCols.map((col) => {
          let mn = Infinity, mx = -Infinity;
          for (const v of col) if (v !== null && Number.isFinite(v)) { if (v < mn) mn = v; if (v > mx) mx = v; }
          if (!Number.isFinite(mn)) return col;
          const span = mx - mn;
          return col.map((v) => (v === null || !Number.isFinite(v) ? null : span > 0 ? ((v - mn) / span) * 100 : 50));
        })
      : rawCols;
    const avgs = p.normalize ? [] : p.series.map((s) => s.avg).filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
    const cs = getComputedStyle(document.documentElement);
    const axisClr = cs.getPropertyValue("--color-ink-3").trim() || "#6B7280";
    const gridClr = cs.getPropertyValue("--color-line").trim() || "#E7E8EC";
    const opts: uPlot.Options = {
      width: w,
      height: p.height ?? 180,
      // Recording time is shown as UTC wall clock (CBW-BR-15).
      tzDate: (ts) => uPlot.tzDate(new Date(ts * 1e3), "Etc/UTC"),
      cursor: { sync: p.syncKey ? { key: p.syncKey } : undefined, drag: { x: true, y: false } },
      legend: { show: true, live: true },
      scales: { x: { time: true }, ...(p.normalize ? { y: { range: [0, 100] } } : {}) },
      axes: [
        {
          stroke: axisClr,
          grid: { stroke: gridClr, width: 1 },
          ticks: { stroke: gridClr },
          font: "11px sans-serif",
          values: (_u, splits) => splits.map((v) => new Date(v * 1000).toISOString().slice(11, splits.length > 1 && splits[1] - splits[0] < 60 ? 19 : 16)),
        },
        {
          stroke: axisClr,
          grid: { stroke: gridClr, width: 1 },
          ticks: { stroke: gridClr },
          font: "11px sans-serif",
          size: 56,
          label: p.normalize ? "% of range" : p.series.length === 1 ? p.series[0].unit : "",
          labelFont: "11px sans-serif",
        },
      ],
      series: [
        { label: "Time (UTC wall clock)", value: (_u, v) => (v == null ? "—" : new Date(v * 1000).toISOString().slice(11, 19)) },
        ...p.series.map((s, j) => ({
          label: `${s.label}${s.unit && s.unit !== "-" ? ` (${s.unit})` : ""}`,
          stroke: s.color,
          width: 1.5,
          spanGaps: false,
          value: (_u: uPlot, v: number | null, _si: number, idx: number | null) => {
            const orig = p.normalize && idx != null ? rawCols[j]?.[idx] : v;
            return orig == null ? "—" : orig.toLocaleString("en-US", { maximumFractionDigits: 3 });
          },
        })),
        ...(p.extra ? [{ label: "Raw frames", stroke: "#0F1115", width: 0, points: { show: true, size: 4, fill: "#0F1115" } }] : []),
      ],
      hooks: {
        setSelect: [
          (u) => {
            if (u.select.width > 5) {
              const a = u.posToVal(u.select.left, "x");
              const b = u.posToVal(u.select.left + u.select.width, "x");
              onRange.current?.([a, b]);
            }
          },
        ],
        draw: [
          (u) => {
            if (!avgs.length) return;
            const ctx = u.ctx;
            ctx.save();
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = "#EF4444";
            ctx.lineWidth = 1;
            for (const a of avgs) {
              const y = u.valToPos(a, "y", true);
              ctx.beginPath();
              ctx.moveTo(u.bbox.left, y);
              ctx.lineTo(u.bbox.left + u.bbox.width, y);
              ctx.stroke();
              ctx.fillStyle = "#EF4444";
              ctx.font = `${11 * devicePixelRatio}px sans-serif`;
              ctx.fillText(`avg ${a.toFixed(2)}`, u.bbox.left + 6, y - 4);
            }
            ctx.restore();
          },
        ],
      },
    };
    let d: uPlot.AlignedData = [data.xs, ...plotCols] as uPlot.AlignedData;
    if (p.extra) {
      // merge raw points onto the x axis
      const xs = [...new Set([...data.xs, ...p.extra.t])].sort((a, b) => a - b);
      const pos = new Map(xs.map((x, i) => [x, i]));
      const cols = plotCols.map((c) => {
        const out = new Array<number | null>(xs.length).fill(null);
        data.xs.forEach((x, i) => (out[pos.get(x)!] = c[i]));
        return out;
      });
      const rawCol = new Array<number | null>(xs.length).fill(null);
      p.extra.t.forEach((x, i) => (rawCol[pos.get(x)!] = p.extra!.v[i]));
      d = [xs, ...cols, rawCol] as uPlot.AlignedData;
    }
    plot.current?.destroy();
    plot.current = new uPlot(opts, d, el.current);
    return () => {
      plot.current?.destroy();
      plot.current = null;
    };
  }, [data, w, p.height, p.series, p.syncKey, p.extra, p.normalize, theme]);

  return (
    <div ref={wrap} className="w-full" onDoubleClick={() => p.onRange?.(null)}>
      <div ref={el} />
    </div>
  );
}

