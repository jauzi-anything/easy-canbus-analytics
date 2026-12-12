// Reusable Briefing dashboard widgets: KPI, Time-Series, Scatter, Histogram, Summary, Note.
import { AlertTriangle, ArrowLeft, ArrowRight, X } from "lucide-react";
import { lazy, Suspense, useMemo, useRef, useState } from "react";
import { daySummary, rangeStats } from "../app/analysisData";
import { buildHistogram, resolveSignalKey } from "../app/briefing";
import type { AnalysisRecord, WidgetSpec } from "../core/model";
import type { Grid } from "../engine/aggregate";
import { ChartMenu } from "./chartExport";
import { EnergyFlow, HBars, Scatter, SERIES } from "./charts";
import { card, fmtNum, input } from "./kit";
import { seriesData, type SeriesDef } from "./timeChart";

const TimeChart = lazy(() => import("./timeChart"));

const SPAN_CLS: Record<WidgetSpec["colSpan"], string> = {
  3: "col-span-12 sm:col-span-6 xl:col-span-3",
  4: "col-span-12 sm:col-span-6 xl:col-span-4",
  6: "col-span-12 xl:col-span-6",
  8: "col-span-12 xl:col-span-8",
  12: "col-span-12",
};

function HistogramChart({ bins, unit }: { bins: ReturnType<typeof buildHistogram>; unit: string }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!bins.length) return <p className="text-sm text-ink-2">No samples in the selected range.</p>;
  const w = 480, h = 190, padL = 36, padB = 34, padT = 10;
  const max = Math.max(...bins.map((b) => b.pct), 1e-6) * 1.15;
  const ih = h - padB - padT;
  const iw = w - padL - 10;
  const bw = Math.max(8, (iw / bins.length) * 0.72);
  const x = (i: number) => padL + (iw / bins.length) * (i + 0.5);
  const y = (v: number) => padT + ih - (v / max) * ih;
  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label={`Distribution, ${unit}`}>
        {[0, 0.5, 1].map((f) => {
          const val = max * f;
          const yy = y(val);
          return (
            <g key={f}>
              <line x1={padL} x2={w - 10} y1={yy} y2={yy} stroke="var(--color-line)" />
              <text x={padL - 5} y={yy + 4} textAnchor="end" fontSize="10" fill="var(--color-ink-3)">{Math.round(val)}%</text>
            </g>
          );
        })}
        {bins.map((b, i) => (
          <g key={b.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} opacity={hover === null || hover === i ? 1 : 0.6}>
            <rect x={x(i) - bw / 2} y={y(b.pct)} width={bw} height={Math.max(1, y(0) - y(b.pct))} rx="3" fill="var(--color-accent)" />
            {(bins.length <= 8 || i % 2 === 0) && (
              <text x={x(i)} y={h - 10} textAnchor="middle" fontSize="9" fill="var(--color-ink-3)">{b.label}</text>
            )}
          </g>
        ))}
        {unit && unit !== "-" && (
          <text x={w / 2} y={h - 1} textAnchor="middle" fontSize="10" fill="var(--color-ink-3)">{unit}</text>
        )}
      </svg>
      {hover !== null && bins[hover] && (
        <div className="pointer-events-none absolute right-2 top-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs shadow">
          <p className="font-medium tabular">{bins[hover].label} {unit !== "-" ? unit : ""}</p>
          <p className="text-ink-2 tabular">{bins[hover].pct.toFixed(1)}% ({bins[hover].count.toLocaleString()} pts)</p>
        </div>
      )}
    </div>
  );
}

export function BriefingWidgetCard({
  w,
  rec,
  grid,
  day,
  range,
  onRange,
  present,
  onUpdate,
  onRemove,
  onMove,
}: {
  w: WidgetSpec;
  rec: AnalysisRecord;
  grid: Grid | null;
  day: string | null;
  range: [number, number] | null;
  onRange: (r: [number, number] | null) => void;
  present: boolean;
  onUpdate: (patch: Partial<WidgetSpec>) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const theDay = day ?? rec.days[0];
  const d = daySummary(rec, day);
  const resolved = w.signals.map((name) => ({ name, key: resolveSignalKey(rec, name) }));
  const validKeys = resolved.filter((x): x is { name: string; key: string } => x.key !== null);
  const missingNames = resolved.filter((x) => x.key === null).map((x) => x.name);

  const seriesDefs: SeriesDef[] = useMemo(
    () =>
      validKeys.map((x, i) => ({
        key: x.key,
        label: x.name,
        unit: rec.signals[x.key]?.unit ?? "",
        color: SERIES[i % SERIES.length],
        avg: w.avgLine && rec.dayStats[theDay]?.[x.key] ? rec.dayStats[theDay][x.key][1] / rec.dayStats[theDay][x.key][0] : null,
      })),
    [validKeys, rec, theDay, w.avgLine],
  );

  const tsData = useMemo(() => {
    if (!grid || !theDay || !seriesDefs.length || (w.type !== "timeseries" && w.type !== "histogram" && w.type !== "scatter" && w.type !== "kpi")) return null;
    if (w.type === "kpi" && w.metric) return null;
    if (w.type === "kpi" && !range) return null;
    return seriesData(grid, theDay, seriesDefs, range);
  }, [grid, theDay, seriesDefs, range, w.type, w.metric]);

  const kpiReadout = (() => {
    if (w.type !== "kpi") return null;
    if (w.metric) {
      if (!d) return { val: NaN, unit: "", sub: "Efficiency not available" };
      if (w.metric === "kmKwhVxi") return { val: d.kmKwhVxi, unit: "km/kWh", sub: "V × I method" };
      if (w.metric === "distanceKm") return { val: d.distanceKm, unit: "km", sub: `${fmtNum(d.movingH, 1)} h moving` };
      if (w.metric === "eNetKwh") return { val: d.eNetKwh, unit: "kWh", sub: `Discharge ${fmtNum(d.eDischargeKwh, 0)} kWh` };
      if (w.metric === "regenPct") return { val: d.eDischargeKwh > 0 ? (d.eRegenKwh / d.eDischargeKwh) * 100 : NaN, unit: "%", sub: `${fmtNum(d.eRegenKwh, 1)} kWh returned` };
      return { val: d.sohPct, unit: "%", sub: `SOC ${fmtNum(d.kmKwhSoc)} km/kWh` };
    }
    const k = validKeys[0]?.key;
    if (!k) return null;
    const unit = rec.signals[k]?.unit === "-" ? "" : (rec.signals[k]?.unit ?? "");
    const agg = w.agg ?? "avg";
    if (tsData && range) {
      const rs = rangeStats(tsData.cols[0] ?? []);
      if (!rs) return { val: NaN, unit, sub: "No data in range" };
      const val = agg === "min" ? rs.min : agg === "max" ? rs.max : agg === "delta" ? rs.delta : rs.avg;
      return { val, unit, sub: `${agg} · visible range` };
    }
    const st = (day ? rec.dayStats[day]?.[k] : rec.stats[k]) ?? rec.stats[k];
    if (agg === "delta" && grid && theDay) {
      const full = seriesData(grid, theDay, seriesDefs.slice(0, 1), null);
      const rs = rangeStats(full.cols[0] ?? []);
      return { val: rs?.delta ?? NaN, unit, sub: `Δ across ${theDay}` };
    }
    if (!st || !st[0]) return { val: NaN, unit, sub: "No samples" };
    const val = agg === "min" ? st[2] : agg === "max" ? st[3] : st[1] / st[0];
    return { val, unit, sub: `${agg} · ${day ?? "all days"}` };
  })();

  const kpiWarn =
    kpiReadout &&
    Number.isFinite(kpiReadout.val) &&
    ((w.warnAbove !== undefined && kpiReadout.val > w.warnAbove) || (w.warnBelow !== undefined && kpiReadout.val < w.warnBelow));

  const scatterPts = useMemo(() => {
    if (w.type !== "scatter" || !tsData || tsData.cols.length < 2) return [];
    const c0 = tsData.cols[0];
    const c1 = tsData.cols[1];
    const pts: { x: number; y: number; c: number }[] = [];
    const step = Math.max(1, Math.floor(c0.length / 1200));
    for (let i = 0; i < c0.length; i += step) {
      const x = c0[i], y = c1[i];
      if (x !== null && y !== null && Number.isFinite(x) && Number.isFinite(y)) pts.push({ x, y, c: 0 });
    }
    return pts;
  }, [w.type, tsData]);

  const histBins = useMemo(() => {
    if (w.type !== "histogram" || !tsData || !tsData.cols[0]) return [];
    return buildHistogram(tsData.cols[0], 10);
  }, [w.type, tsData]);

  return (
    <section ref={ref} className={`${card} ${SPAN_CLS[w.colSpan]} flex flex-col ${kpiWarn ? "border-danger/50 bg-danger-tint/40" : ""}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          {kpiWarn && <AlertTriangle size={15} className="text-danger" aria-hidden="true" />}
          {w.title}
        </h3>
        <div className="no-print flex items-center gap-1.5">
          {!present && (
            <>
              <select
                aria-label={`Width for ${w.title}`}
                className="rounded border border-line bg-page px-1.5 py-0.5 text-[11px] text-ink-2"
                value={w.colSpan}
                onChange={(e) => onUpdate({ colSpan: Number(e.target.value) as WidgetSpec["colSpan"] })}
              >
                <option value={3}>1/4</option>
                <option value={4}>1/3</option>
                <option value={6}>1/2</option>
                <option value={8}>2/3</option>
                <option value={12}>Full</option>
              </select>
              <button type="button" aria-label="Move earlier" onClick={() => onMove(-1)} className="rounded p-1 text-ink-3 hover:bg-subtle hover:text-ink">
                <ArrowLeft size={13} />
              </button>
              <button type="button" aria-label="Move later" onClick={() => onMove(1)} className="rounded p-1 text-ink-3 hover:bg-subtle hover:text-ink">
                <ArrowRight size={13} />
              </button>
              <button type="button" aria-label={`Remove ${w.title}`} onClick={onRemove} className="rounded p-1 text-ink-3 hover:bg-subtle hover:text-danger">
                <X size={13} />
              </button>
            </>
          )}
          {(w.type === "timeseries" || w.type === "scatter" || w.type === "histogram" || w.type === "summary") && (
            <ChartMenu
              title={w.title}
              fileName={`${rec.name}_${w.title.replace(/\s+/g, "_")}`}
              containerRef={ref}
              getSvgData={w.type === "timeseries" && tsData ? () => ({ ...tsData, series: seriesDefs }) : undefined}
            />
          )}
        </div>
      </div>

      {missingNames.length > 0 && validKeys.length === 0 && w.type !== "note" && w.type !== "summary" && !w.metric ? (
        <p className="text-xs text-ink-2">Signal not included in this analysis: <code className="font-mono">{missingNames.join(", ")}</code>.</p>
      ) : w.type === "kpi" && kpiReadout ? (
        <div>
          <p className="text-[32px] font-semibold leading-none tracking-[-0.6px] tabular">
            {fmtNum(kpiReadout.val, kpiReadout.unit === "km" || kpiReadout.unit === "kWh" ? 1 : 2)}{" "}
            {kpiReadout.unit && <span className="text-sm font-normal text-ink-2">{kpiReadout.unit}</span>}
          </p>
          <p className="mt-2 text-xs text-ink-2">{kpiReadout.sub}</p>
        </div>
      ) : w.type === "timeseries" ? (
        grid && theDay ? (
          <>
            {missingNames.length > 0 && <p className="mb-1 text-[11px] text-ink-2">Skipped (not in analysis): {missingNames.join(", ")}</p>}
            <Suspense fallback={<div className="h-44" />}>
              <TimeChart
                grid={grid}
                day={theDay}
                series={seriesDefs}
                syncKey={`brief-${rec.id}`}
                range={range}
                onRange={onRange}
                height={200}
                normalize={w.normalize}
              />
            </Suspense>
          </>
        ) : (
          <div className="h-44 animate-pulse rounded bg-subtle/40" />
        )
      ) : w.type === "scatter" ? (
        validKeys.length >= 2 ? (
          <Scatter
            points={scatterPts}
            xLabel={`${validKeys[0].name}${rec.signals[validKeys[0].key]?.unit ? ` (${rec.signals[validKeys[0].key].unit})` : ""}`}
            yLabel={`${validKeys[1].name}${rec.signals[validKeys[1].key]?.unit ? ` (${rec.signals[validKeys[1].key].unit})` : ""}`}
            colors={SERIES}
            height={220}
          />
        ) : (
          <p className="text-xs text-ink-2">Select 2 signals available in this analysis.</p>
        )
      ) : w.type === "histogram" ? (
        <HistogramChart bins={histBins} unit={validKeys[0] ? rec.signals[validKeys[0].key]?.unit ?? "" : ""} />
      ) : w.type === "summary" ? (
        !d || !Number.isFinite(d.eMotorKwh) ? (
          <p className="text-xs text-ink-2">Energy breakdown is not available for this analysis.</p>
        ) : w.summaryKind === "running_hours" ? (
          <HBars
            unit="h"
            items={[
              { label: "DC-DC", value: d.hDcdc },
              { label: "Steering pump", value: d.hPump },
              { label: "HVAC", value: d.hAc, color: "#14B8A6" },
              { label: "Air compressor", value: d.hComp, color: "#14B8A6" },
            ]}
          />
        ) : (
          <EnergyFlow
            total={d.eMotorKwh + d.eAccKwh}
            a={{ label: "Traction motor", value: d.eMotorKwh }}
            b={{ label: "Accessories and losses", value: d.eAccKwh }}
            parts={[
              { label: "Air compressor", value: d.eCompKwh || 0, color: "#F59E0B" },
              { label: "Steering pump", value: d.ePumpKwh || 0, color: "#8B5CF6" },
              { label: "Other: AC, DC-DC, losses", value: d.eOtherKwh || 0, color: "#9CA3AF" },
            ].filter((pt) => pt.value > 0)}
            regen={d.eRegenKwh}
          />
        )
      ) : present ? (
        <div className="whitespace-pre-wrap text-sm leading-relaxed text-ink-2">{w.note || "—"}</div>
      ) : (
        <textarea
          rows={5}
          aria-label={w.title}
          className={`${input} flex-1 resize-y text-sm`}
          value={w.note ?? ""}
          onChange={(e) => onUpdate({ note: e.target.value })}
          placeholder="Write key observations or briefing talking points…"
        />
      )}
    </section>
  );
}
