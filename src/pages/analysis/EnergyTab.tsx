// Energy tab (F23): KPIs, daily energy, accessories donut, battery power, running hours per day (FR-43).
import { RotateCcw } from "lucide-react";
import { lazy, Suspense, useRef, useState } from "react";
import { daySummary, shortDate, useGrid } from "../../app/analysisData";
import type { AnalysisRecord } from "../../core/model";
import { ChartMenu } from "../../ui/chartExport";
import { Donut, Legend, StackedBars } from "../../ui/charts";
import { downloadCsv } from "../../ui/format";
import { btn, card, fmtNum } from "../../ui/kit";
import { seriesData } from "../../ui/timeChart";
import { Kpi } from "./Overview";

const TimeChart = lazy(() => import("../../ui/timeChart"));

export default function EnergyTab({ rec, day, onDay }: { rec: AnalysisRecord; day: string | null; onDay?: (d: string) => void }) {
  const dailyRef = useRef<HTMLElement>(null);
  const donutRef = useRef<HTMLElement>(null);
  const powerRef = useRef<HTMLElement>(null);
  const [rangeState, setRangeState] = useState<{ day: string; range: [number, number] | null }>({ day: day ?? rec.days[0] ?? "", range: null });
  const d = daySummary(rec, day);
  const grid = useGrid(rec);
  if (!rec.eff || !d) return <div className={`${card} text-sm text-ink-2`}>Energy needs efficiency signals. It was not calculated for this analysis.</div>;
  const days = rec.eff.days;
  const hasBk = Number.isFinite(d.eMotorKwh);
  const vKey = Object.keys(rec.signals).find((k) => rec.signals[k].name === rec.effRoles.volt);
  const iKey = Object.keys(rec.signals).find((k) => rec.signals[k].name === rec.effRoles.curr);
  const powerDay = day ?? rec.days[0];
  const powerRange = rangeState.day === powerDay ? rangeState.range : null;
  const setPowerRange = (range: [number, number] | null) => setRangeState({ day: powerDay, range });
  const powerSeries = vKey && iKey ? [{ key: "__power", label: "Battery power", unit: "kW", color: "#2F6BFF", derive: { a: vKey, b: iKey, k: 1 / 1000, sign: rec.setup.vehicle.currentSign } }] : [];
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Kpi label="Discharge" value={fmtNum(d.eDischargeKwh, 0)} unit="kWh" />
        <Kpi label="Regen" value={fmtNum(d.eRegenKwh, 0)} unit="kWh" sub={`${fmtNum(d.eDischargeKwh > 0 ? (d.eRegenKwh / d.eDischargeKwh) * 100 : NaN, 1)} % of discharge`} />
        <Kpi label="Net energy" value={fmtNum(d.eNetKwh, 0)} unit="kWh" />
        <Kpi label="Energy per km" value={fmtNum(d.distanceKm > 0 ? d.eNetKwh / d.distanceKm : NaN)} unit="kWh/km" />
      </div>
      <div className="grid gap-5 xl:grid-cols-3">
        <section ref={dailyRef} className={`${card} xl:col-span-2`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Daily energy</h2>
            <div className="flex items-center gap-3">
              <Legend
                items={
                  hasBk
                    ? [{ label: "Traction", color: "#2F6BFF" }, { label: "Accessories", color: "#14B8A6" }, { label: "Regen", color: "#22C55E" }]
                    : [{ label: "Net energy", color: "#2F6BFF" }, { label: "Regen", color: "#22C55E" }]
                }
              />
              <ChartMenu
                title="Daily energy"
                fileName={`${rec.name}_daily_energy`}
                containerRef={dailyRef}
                onCsv={() => downloadCsv(`${rec.name}_daily_energy.csv`, ["Date,Traction_kWh,Accessories_kWh,Net_kWh,Regen_kWh", ...days.map((x) => `${x.date},${x.eMotorKwh},${x.eAccKwh},${x.eNetKwh},${x.eRegenKwh}`)])}
              />
            </div>
          </div>
          <StackedBars
            labels={days.map((x) => shortDate(x.date))}
            series={
              hasBk
                ? [
                    { label: "Traction", color: "#2F6BFF", values: days.map((x) => x.eMotorKwh) },
                    { label: "Accessories", color: "#14B8A6", values: days.map((x) => x.eAccKwh) },
                  ]
                : [{ label: "Net energy", color: "#2F6BFF", values: days.map((x) => x.eNetKwh) }]
            }
            negative={{ label: "Regen", color: "#22C55E", values: days.map((x) => x.eRegenKwh) }}
            unit="kWh"
            onBarClick={onDay ? (i) => onDay(days[i].date) : undefined}
          />
        </section>
        <section ref={donutRef} className={card}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="font-semibold">Accessories and losses</h2>
            {hasBk && <ChartMenu title="Accessories and losses" fileName={`${rec.name}_accessories`} containerRef={donutRef} />}
          </div>
          {hasBk ? (
            <>
              <Donut
                center={fmtNum(d.eAccKwh, 0)}
                parts={[
                  { label: "Air compressor", value: d.eCompKwh || 0, color: "#F59E0B" },
                  { label: "Steering pump", value: d.ePumpKwh || 0, color: "#8B5CF6" },
                  { label: "Other: AC, DC-DC, losses", value: d.eOtherKwh || 0, color: "#9CA3AF" },
                ]}
              />
              <ul className="mt-3 space-y-1.5 text-sm">
                {[["Air compressor", d.eCompKwh, "#F59E0B"], ["Steering pump", d.ePumpKwh, "#8B5CF6"], ["Other: AC, DC-DC, losses", d.eOtherKwh, "#9CA3AF"]].map(([l, v, c]) => (
                  <li key={l as string} className="flex items-center justify-between">
                    <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: c as string }} />{l as string}</span>
                    <span className="tabular">{fmtNum(v as number, 1)} kWh</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-ink-2">Estimated from V × I of each unit; the rest is AC, DC-DC, fans, and losses.</p>
            </>
          ) : (
            <p className="text-sm text-ink-2">Not available: the DBC has no motor torque and RPM signals, so traction and accessory energy cannot be separated.</p>
          )}
        </section>
      </div>
      <section ref={powerRef} className={card}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-semibold">Battery power · {powerDay ? shortDate(powerDay) : ""}</h2>
          <div className="flex items-center gap-3">
            <span className="text-xs text-ink-2">Drag to zoom · double-click to reset</span>
            {powerRange && (
              <button type="button" className={btn} onClick={() => setPowerRange(null)}>
                <RotateCcw size={13} aria-hidden="true" /> Reset zoom
              </button>
            )}
            {grid && powerSeries.length > 0 && powerDay && (
              <ChartMenu
                title={`Battery power (${powerDay})`}
                fileName={`${rec.name}_battery_power_${powerDay}`}
                containerRef={powerRef}
                getSvgData={() => ({ ...seriesData(grid, powerDay, powerSeries, powerRange), series: powerSeries })}
                onCsv={() => {
                  const { xs, cols } = seriesData(grid, powerDay, powerSeries, powerRange);
                  downloadCsv(`${rec.name}_battery_power_${powerDay}.csv`, ["Time,Battery_power_kW", ...xs.map((x, i) => `${new Date(x * 1000).toISOString().slice(0, 19)},${cols[0][i] ?? ""}`)]);
                }}
              />
            )}
          </div>
        </div>
        {grid && powerSeries.length > 0 && powerDay ? (
          <Suspense fallback={<div className="h-56" />}>
            <TimeChart grid={grid} day={powerDay} series={powerSeries} height={220} range={powerRange} onRange={setPowerRange} />
          </Suspense>
        ) : (
          <p className="text-sm text-ink-2">Select voltage and current signals to see battery power.</p>
        )}
      </section>
      {hasBk && (
        <section className={`${card} p-0`}>
          <h2 className="px-6 py-4 font-semibold">Running hours per day</h2>
          <div className="overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y border-line bg-page">
                  <th className="px-4 py-2 text-left font-medium">Unit</th>
                  {days.map((x) => <th key={x.date} className="px-3 py-2 text-right font-medium">{shortDate(x.date)}</th>)}
                  <th className="bg-tint px-3 py-2 text-right font-medium text-primary">Total</th>
                </tr>
              </thead>
              <tbody>
                {([["DC-DC", "hDcdc"], ["Steering pump", "hPump"], ["HVAC", "hAc"], ["Air compressor", "hComp"]] as const).map(([label, k]) => {
                  const max = Math.max(...days.map((x) => (Number.isFinite(x[k]) ? x[k] : 0)), 1e-9);
                  return (
                    <tr key={label} className="border-b border-line">
                      <td className="px-4 py-2">{label}</td>
                      {days.map((x) => (
                        <td key={x.date} className="px-3 py-2 text-right tabular" style={{ background: Number.isFinite(x[k]) ? `rgba(47,107,255,${0.08 + (x[k] / max) * 0.35})` : undefined }}>
                          {fmtNum(x[k], 1)} h
                        </td>
                      ))}
                      <td className="bg-tint/60 px-3 py-2 text-right font-medium tabular">{fmtNum(rec.eff!.total?.[k], 1)} h</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
