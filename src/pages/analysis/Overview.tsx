// Overview tab (F00): KPIs, efficiency per day, insights, energy flow, running hours, efficiency window (FR-40, FR-41).
import { AlertTriangle, Info, TrendingUp, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { daySummary, insights, shortDate, windowDays } from "../../app/analysisData";
import { db } from "../../core/db";
import type { AnalysisRecord } from "../../core/model";
import { ChartMenu } from "../../ui/chartExport";
import { BarDots, EnergyFlow, HBars, Legend, WindowStrips } from "../../ui/charts";
import { downloadCsv } from "../../ui/format";
import { card, fmtNum, input } from "../../ui/kit";

function pctVs(a: number, b: number | undefined): number | null {
  if (b === undefined || !Number.isFinite(a) || !Number.isFinite(b) || Math.abs(b) < 1e-9) return null;
  return ((a - b) / Math.abs(b)) * 100;
}

export function Kpi({
  label,
  value,
  unit,
  sub,
  tip,
  delta,
  goodUp,
}: {
  label: string;
  value: string;
  unit?: string;
  sub?: React.ReactNode;
  tip?: string;
  delta?: number | null;
  goodUp?: boolean;
}) {
  return (
    <div className={card}>
      <p className="flex items-center justify-between text-sm text-ink-2">
        {label}
        {tip && (
          <span title={tip} aria-label={tip}>
            <Info size={15} className="text-ink-3" aria-hidden="true" />
          </span>
        )}
      </p>
      <p className="mt-3 text-[32px] font-semibold leading-none tracking-[-0.6px] tabular">
        {value} {unit && <span className="text-sm font-normal text-ink-2">{unit}</span>}
      </p>
      {delta !== null && delta !== undefined && Number.isFinite(delta) && (
        <p className={`mt-2 inline-block rounded-full px-2 py-0.5 text-xs font-medium tabular ${!goodUp ? "bg-subtle text-ink-2" : delta >= 0 ? "bg-success-tint text-success-text" : "bg-danger-tint text-danger"}`}>
          {delta >= 0 ? "+" : ""}{delta.toFixed(1)} % vs baseline
        </p>
      )}
      {sub && <p className="mt-3 text-[13px] text-ink-2">{sub}</p>}
    </div>
  );
}

export default function Overview({
  rec,
  day,
  onDay,
  onInspect,
}: {
  rec: AnalysisRecord;
  day: string | null;
  onDay: (d: string) => void;
  onInspect?: (day: string, range: [number, number]) => void;
}) {
  const effRef = useRef<HTMLElement>(null);
  const flowRef = useRef<HTMLElement>(null);
  const winRef = useRef<HTMLElement>(null);
  const [others, setOthers] = useState<AnalysisRecord[]>([]);
  const [cmpId, setCmpId] = useState("");
  useEffect(() => {
    void db()
      .then((d) => d.getAll("analyses"))
      .then((all) =>
        setOthers(
          all
            .filter((x) => x.id !== rec.id && (x.status === "completed" || x.status === "completed_notes") && x.eff)
            .sort((a, b) => b.createdAt - a.createdAt),
        ),
      );
  }, [rec.id]);
  const cmpRec = cmpId ? others.find((x) => x.id === cmpId) ?? null : null;
  const cmpSum = cmpRec ? daySummary(cmpRec, null) : null;
  const d = daySummary(rec, day);
  const days = rec.eff?.days ?? [];
  if (!rec.eff || !d) {
    return (
      <div className={`${card} text-sm text-ink-2`}>
        Efficiency was not calculated for this analysis{rec.notes.length ? `: ${rec.notes.join(" ")}` : "."} Open the Signals tab to see the charts.
      </div>
    );
  }
  const perDay = rec.days.length > 0 ? d.distanceKm / (day ? 1 : Math.max(days.length, 1)) : NaN;
  const regenPct = d.eDischargeKwh > 0 ? (d.eRegenKwh / d.eDischargeKwh) * 100 : NaN;
  const gap = Number.isFinite(d.kmKwhSoc) && Number.isFinite(d.kmKwhVxi) ? Math.abs(d.kmKwhVxi - d.kmKwhSoc) / d.kmKwhVxi : NaN;
  const ins = insights(rec, day);
  const hasBk = Number.isFinite(d.eMotorKwh);

  return (
    <div className="flex flex-col gap-5">
      {others.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
          <label className="flex items-center gap-2 text-ink-2">
            Compare with
            <select aria-label="Compare with" className={`${input} !w-56 py-1 text-xs`} value={cmpId} onChange={(e) => setCmpId(e.target.value)}>
              <option value="">None</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </label>
          {cmpRec && (
            <Link to={`/compare?a=${rec.id}&b=${cmpRec.id}`} className="font-medium text-primary hover:underline">
              Full compare →
            </Link>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Kpi label="Efficiency (V × I)" value={fmtNum(d.kmKwhVxi)} unit="km/kWh" sub="Usually more accurate" tip="Distance divided by net battery energy from voltage × current" delta={pctVs(d.kmKwhVxi, cmpSum?.kmKwhVxi)} goodUp />
        <Kpi label="Distance" value={fmtNum(d.distanceKm, 0)} unit="km" sub={!day && days.length > 1 ? `${fmtNum(perDay, 0)} km per day` : `${fmtNum(d.movingH, 1)} h moving`} delta={pctVs(d.distanceKm, cmpSum?.distanceKm)} />
        <Kpi label="Net energy" value={fmtNum(d.eNetKwh, 0)} unit="kWh" sub={`Regen ${fmtNum(d.eRegenKwh, 0)} kWh · ${fmtNum(regenPct, 1)} %`} delta={pctVs(d.eNetKwh, cmpSum?.eNetKwh)} />
        <Kpi
          label="SoH estimate"
          value={fmtNum(d.sohPct, 1)}
          unit="%"
          tip="Net V × I energy divided by SOC-based energy"
          delta={pctVs(d.sohPct, cmpSum?.sohPct)}
          sub={<>SOC method {fmtNum(d.kmKwhSoc)} km/kWh{Number.isFinite(gap) ? `, within ${(gap * 100).toFixed(0)} %` : ""}</>}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <section ref={effRef} className={`${card} xl:col-span-2`}>
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-semibold">Efficiency per day</h2>
              <p className="text-[13px] text-ink-2">km/kWh from V × I integration and SOC drop</p>
            </div>
            <div className="flex items-center gap-3">
              <Legend items={[{ label: "V × I", color: "#2F6BFF" }, { label: "SOC", color: "#0F1115", dot: true }]} />
              {days.length > 0 && (
                <ChartMenu
                  title="Efficiency per day"
                  fileName={`${rec.name}_efficiency_per_day`}
                  containerRef={effRef}
                  onCsv={() => downloadCsv(`${rec.name}_efficiency_per_day.csv`, ["Date,Efficiency_VxI_km_kWh,Efficiency_SOC_km_kWh", ...days.map((x) => `${x.date},${x.kmKwhVxi},${x.kmKwhSoc}`)])}
                />
              )}
            </div>
          </div>
          {days.length ? (
            <BarDots
              labels={days.map((x) => shortDate(x.date))}
              bars={days.map((x) => x.kmKwhVxi)}
              dots={days.map((x) => x.kmKwhSoc)}
              avg={rec.eff.total?.kmKwhVxi ?? days[0].kmKwhVxi}
              unit="km/kWh"
              onBarClick={(i) => onDay(days[i].date)}
            />
          ) : (
            <p className="text-sm text-ink-2">No day had enough movement to calculate efficiency.</p>
          )}
        </section>
        <section className={card}>
          <h2 className="mb-3 font-semibold">Insights</h2>
          <ul className="flex flex-col gap-3 text-sm">
            {ins.map((i, k) => (
              <li key={k} className="flex gap-2.5">
                {i.tone === "warn" ? <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" /> : i.tone === "ok" ? <TrendingUp size={16} className="mt-0.5 shrink-0 text-success" aria-hidden="true" /> : <Zap size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />}
                <span>
                  {i.text}{" "}
                  {i.link && (
                    <Link to={`/analyses/${rec.id}/${i.link.tab}`} className="text-primary hover:underline">
                      {i.link.label}
                    </Link>
                  )}
                </span>
              </li>
            ))}
            {!ins.length && <li className="text-ink-2">Nothing stands out.</li>}
          </ul>
        </section>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <section ref={flowRef} className={card}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="font-semibold">Where the energy went</h2>
            {hasBk && <ChartMenu title="Where the energy went" fileName={`${rec.name}_energy_flow`} containerRef={flowRef} />}
          </div>
          {hasBk ? (
            <>
              <EnergyFlow
                total={d.eMotorKwh + d.eAccKwh}
                a={{ label: "Traction motor", value: d.eMotorKwh }}
                b={{ label: "Accessories and losses", value: d.eAccKwh }}
                parts={[
                  { label: "Air compressor", value: d.eCompKwh || 0, color: "#F59E0B" },
                  { label: "Steering pump", value: d.ePumpKwh || 0, color: "#8B5CF6" },
                  { label: "Other: AC, DC-DC, losses", value: d.eOtherKwh || 0, color: "#9CA3AF" },
                ].filter((p) => p.value > 0)}
                regen={d.eRegenKwh}
              />
              <p className="mt-2 text-xs text-ink-2">Accessory energy is estimated.</p>
            </>
          ) : (
            <p className="text-sm text-ink-2">Energy breakdown was not calculated for this analysis. It needs motor torque and RPM signals in the DBC.</p>
          )}
        </section>
        <section className={card}>
          <h2 className="mb-3 flex justify-between font-semibold">
            Running hours <span className="text-xs font-normal text-ink-2">{day ? shortDate(day) : `${days.length} days total`}</span>
          </h2>
          {hasBk ? (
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
            <p className="text-sm text-ink-2">Running hours need the energy breakdown signals.</p>
          )}
        </section>
      </div>

      <section ref={winRef} className={card}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Efficiency window</h2>
          <div className="flex items-center gap-3">
            <Legend items={[{ label: "Moving", color: "#2F6BFF" }, { label: "Parked", color: "#A9C1FF" }, { label: "Charging (excluded)", color: "#DC2626" }, { label: "Idle (outside window)", color: "#D1D5DB" }]} />
            <ChartMenu title="Efficiency window" fileName={`${rec.name}_efficiency_window`} containerRef={winRef} />
          </div>
        </div>
        <WindowStrips
          days={windowDays(rec, day)}
          onSegClick={onInspect ? (dIso, seg) => onInspect(dIso, [seg.startMs / 1000, seg.endMs / 1000]) : undefined}
        />
        <p className="mt-2 text-xs text-ink-2">Counted from the first to the last movement of each day. Parked time counts because accessories keep running. Charging is excluded.</p>
      </section>
    </div>
  );
}
