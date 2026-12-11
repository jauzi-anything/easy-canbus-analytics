// Compare two completed analyses (F30, CBW-FR-55).
import { ArrowLeftRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { daySummary, shortDate } from "../app/analysisData";
import { db } from "../core/db";
import type { AnalysisRecord } from "../core/model";
import type { DaySummary } from "../engine/efficiency";
import { AppShell } from "../ui/appShell";
import { ChartMenu } from "../ui/chartExport";
import { Legend } from "../ui/charts";
import { fmtDateRange } from "../ui/format";
import { btn, btnPrimary, card, fmtNum, input } from "../ui/kit";

function pctDiff(a: number, b: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(b) < 1e-9) return NaN;
  return ((a - b) / Math.abs(b)) * 100;
}

const fmtDelta = (v: number, digits = 2) => {
  if (!Number.isFinite(v)) return "—";
  const sign = v > 0 ? "+" : "";
  return `${sign}${fmtNum(v, digits)}`;
};

const ROWS: { label: string; get: (d: DaySummary) => number; unit?: string; digits?: number }[] = [
  { label: "Efficiency V × I", get: (d) => d.kmKwhVxi, unit: "km/kWh", digits: 3 },
  { label: "Efficiency SOC", get: (d) => d.kmKwhSoc, unit: "km/kWh", digits: 3 },
  { label: "Distance", get: (d) => d.distanceKm, unit: "km", digits: 2 },
  { label: "Driving hours", get: (d) => d.movingH, unit: "h", digits: 2 },
  { label: "Discharge V × I", get: (d) => d.eDischargeKwh, unit: "kWh", digits: 2 },
  { label: "Regen", get: (d) => d.eRegenKwh, unit: "kWh", digits: 2 },
  { label: "Net energy", get: (d) => d.eNetKwh, unit: "kWh", digits: 2 },
  { label: "Motor energy", get: (d) => d.eMotorKwh, unit: "kWh", digits: 2 },
  { label: "Accessories + losses", get: (d) => d.eAccKwh, unit: "kWh", digits: 2 },
  { label: "Motor share", get: (d) => d.pctMotor, unit: "%", digits: 0 },
  { label: "Accessories share", get: (d) => d.pctAcc, unit: "%", digits: 0 },
  { label: "Avg accessories power", get: (d) => d.pAccAvgKw, unit: "kW", digits: 2 },
  { label: "Air compressor running", get: (d) => d.hComp, unit: "h", digits: 2 },
  { label: "Steering pump running", get: (d) => d.hPump, unit: "h", digits: 2 },
  { label: "AC enabled", get: (d) => d.hAc, unit: "h", digits: 2 },
  { label: "DC-DC enabled", get: (d) => d.hDcdc, unit: "h", digits: 2 },
];

function GroupedBars({
  labels,
  aVals,
  bVals,
  aName,
  bName,
  unit,
}: {
  labels: string[];
  aVals: number[];
  bVals: number[];
  aName: string;
  bName: string;
  unit: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const w = 720, h = 220, padL = 48, padB = 28, padT = 12;
  const max = Math.max(...aVals.filter(Number.isFinite), ...bVals.filter(Number.isFinite), 1e-6) * 1.15;
  const ih = h - padB - padT;
  const iw = w - padL - 12;
  const y = (v: number) => padT + ih - (Math.max(v, 0) / max) * ih;
  const slot = iw / Math.max(labels.length, 1);
  const bw = Math.min(28, slot * 0.32);
  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label={`Comparison chart, ${unit}`}>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const val = max * f;
          const yy = y(val);
          return (
            <g key={f}>
              <line x1={padL} x2={w - 12} y1={yy} y2={yy} stroke="#E7E8EC" />
              <text x={padL - 6} y={yy + 4} textAnchor="end" fontSize="11" fill="#6B7280">{val >= 10 ? Math.round(val) : val.toFixed(2)}</text>
            </g>
          );
        })}
        <text x={12} y={padT + ih / 2} transform={`rotate(-90 12 ${padT + ih / 2})`} textAnchor="middle" fontSize="11" fill="#6B7280">{unit}</text>
        {labels.map((l, i) => {
          const cx = padL + slot * (i + 0.5);
          const va = Number.isFinite(aVals[i]) ? aVals[i] : 0;
          const vb = Number.isFinite(bVals[i]) ? bVals[i] : 0;
          return (
            <g key={l} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} opacity={hover === null || hover === i ? 1 : 0.65}>
              <rect x={cx - bw - 4} y={padT} width={bw * 2 + 8} height={ih} fill="transparent" />
              <rect x={cx - bw - 1.5} y={y(va)} width={bw} height={Math.max(0, y(0) - y(va))} rx="3" fill="#2F6BFF" />
              <rect x={cx + 1.5} y={y(vb)} width={bw} height={Math.max(0, y(0) - y(vb))} rx="3" fill="#14B8A6" />
              <text x={cx} y={h - 8} textAnchor="middle" fontSize="11" fill="#6B7280">{l}</text>
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute right-2 top-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow">
          <p className="font-medium">{labels[hover]}</p>
          <p className="tabular">{aName}: {fmtNum(aVals[hover])} {unit}</p>
          <p className="tabular">{bName}: {fmtNum(bVals[hover])} {unit}</p>
        </div>
      )}
    </div>
  );
}

export default function Compare() {
  const [params, setParams] = useSearchParams();
  const [list, setList] = useState<AnalysisRecord[]>([]);
  const effRef = useRef<HTMLElement>(null);
  const energyRef = useRef<HTMLElement>(null);

  useEffect(() => {
    void db()
      .then((d) => d.getAll("analyses"))
      .then((all) =>
        setList(
          all
            .filter((x) => x.status === "completed" || x.status === "completed_notes")
            .sort((a, b) => b.createdAt - a.createdAt),
        ),
      );
  }, []);

  const idA = params.get("a") ?? list[0]?.id ?? "";
  const idB = params.get("b") ?? list.find((x) => x.id !== idA)?.id ?? "";
  const recA = list.find((x) => x.id === idA) ?? null;
  const recB = list.find((x) => x.id === idB) ?? null;
  const sumA = useMemo(() => (recA ? daySummary(recA, null) : null), [recA]);
  const sumB = useMemo(() => (recB ? daySummary(recB, null) : null), [recB]);

  const setPair = (a: string, b: string) => {
    const next = new URLSearchParams();
    if (a) next.set("a", a);
    if (b) next.set("b", b);
    setParams(next, { replace: true });
  };

  const dayComp = useMemo(() => {
    const da = recA?.eff?.days ?? [];
    const dbDays = recB?.eff?.days ?? [];
    const n = Math.max(da.length, dbDays.length);
    return Array.from({ length: n }, (_, i) => ({
      label: da[i]?.date && dbDays[i]?.date && da[i].date === dbDays[i].date ? shortDate(da[i].date) : `Day ${i + 1}`,
      a: da[i]?.kmKwhVxi ?? NaN,
      b: dbDays[i]?.kmKwhVxi ?? NaN,
    }));
  }, [recA, recB]);

  return (
    <AppShell crumbs={[{ label: "Analyses", to: "/analyses" }, { label: "Compare" }]}>
      <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-[-0.4px]">Compare analyses</h1>
            <p className="text-sm text-ink-2">Compare efficiency, energy breakdown, and running hours side by side.</p>
          </div>
          <Link to="/analyses" className={btn}>Back to analyses</Link>
        </div>

        {list.length < 2 ? (
          <section className={`${card} text-center`}>
            <p className="text-sm text-ink-2">You need at least two completed analyses to compare.</p>
            <Link to="/" className={`${btnPrimary} mt-4`}>Start a new analysis</Link>
          </section>
        ) : (
          <>
            <section className={`${card} flex flex-wrap items-end gap-3`}>
              <label className="min-w-60 flex-1">
                <span className="text-xs font-medium text-ink-2">Analysis A (primary)</span>
                <select className={`${input} mt-1`} value={idA} onChange={(e) => setPair(e.target.value, idB)}>
                  {list.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} ({x.setup.vehicle.name}{x.days.length ? ` · ${fmtDateRange(x.days[0], x.days.at(-1)!)}` : ""})
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className={btn} aria-label="Swap A and B" onClick={() => setPair(idB, idA)}>
                <ArrowLeftRight size={15} aria-hidden="true" /> Swap
              </button>
              <label className="min-w-60 flex-1">
                <span className="text-xs font-medium text-ink-2">Analysis B (baseline)</span>
                <select className={`${input} mt-1`} value={idB} onChange={(e) => setPair(idA, e.target.value)}>
                  {list.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} ({x.setup.vehicle.name}{x.days.length ? ` · ${fmtDateRange(x.days[0], x.days.at(-1)!)}` : ""})
                    </option>
                  ))}
                </select>
              </label>
            </section>

            {recA && recB && sumA && sumB ? (
              <>
                <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                  {[
                    { label: "Efficiency (V × I)", a: sumA.kmKwhVxi, b: sumB.kmKwhVxi, unit: "km/kWh", digits: 2, goodUp: true },
                    { label: "Distance", a: sumA.distanceKm, b: sumB.distanceKm, unit: "km", digits: 0 },
                    { label: "Net energy", a: sumA.eNetKwh, b: sumB.eNetKwh, unit: "kWh", digits: 0 },
                    {
                      label: "Regen share",
                      a: sumA.eDischargeKwh > 0 ? (sumA.eRegenKwh / sumA.eDischargeKwh) * 100 : NaN,
                      b: sumB.eDischargeKwh > 0 ? (sumB.eRegenKwh / sumB.eDischargeKwh) * 100 : NaN,
                      unit: "%",
                      digits: 1,
                      goodUp: true,
                    },
                  ].map((k) => {
                    const p = pctDiff(k.a, k.b);
                    const tone = !Number.isFinite(p) || !k.goodUp ? "text-ink-2" : p >= 0 ? "text-success-text" : "text-danger";
                    return (
                      <div key={k.label} className={card}>
                        <p className="text-sm text-ink-2">{k.label}</p>
                        <p className="mt-2 text-2xl font-semibold tabular">
                          {fmtNum(k.a, k.digits)} <span className="text-xs font-normal text-ink-2">{k.unit}</span>
                        </p>
                        <p className="mt-2 flex items-center justify-between text-xs">
                          <span className="text-ink-2">B: {fmtNum(k.b, k.digits)} {k.unit}</span>
                          <span className={`font-medium tabular ${tone}`}>{Number.isFinite(p) ? `${p >= 0 ? "+" : ""}${p.toFixed(1)} %` : "—"}</span>
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div className="grid gap-5 xl:grid-cols-2">
                  <section ref={effRef} className={card}>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-semibold">Efficiency per day (A vs B)</h2>
                      <div className="flex items-center gap-3">
                        <Legend items={[{ label: recA.name, color: "#2F6BFF" }, { label: recB.name, color: "#14B8A6" }]} />
                        <ChartMenu title="Efficiency comparison" fileName={`Compare_${recA.name}_vs_${recB.name}_eff`} containerRef={effRef} />
                      </div>
                    </div>
                    <GroupedBars
                      labels={dayComp.map((x) => x.label)}
                      aVals={dayComp.map((x) => x.a)}
                      bVals={dayComp.map((x) => x.b)}
                      aName={recA.name}
                      bName={recB.name}
                      unit="km/kWh"
                    />
                  </section>

                  <section ref={energyRef} className={card}>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-semibold">Energy breakdown (A vs B)</h2>
                      <div className="flex items-center gap-3">
                        <Legend items={[{ label: recA.name, color: "#2F6BFF" }, { label: recB.name, color: "#14B8A6" }]} />
                        <ChartMenu title="Energy comparison" fileName={`Compare_${recA.name}_vs_${recB.name}_energy`} containerRef={energyRef} />
                      </div>
                    </div>
                    <GroupedBars
                      labels={["Discharge", "Traction", "Accessories", "Regen", "Net"]}
                      aVals={[sumA.eDischargeKwh, sumA.eMotorKwh, sumA.eAccKwh, sumA.eRegenKwh, sumA.eNetKwh]}
                      bVals={[sumB.eDischargeKwh, sumB.eMotorKwh, sumB.eAccKwh, sumB.eRegenKwh, sumB.eNetKwh]}
                      aName={recA.name}
                      bName={recB.name}
                      unit="kWh"
                    />
                  </section>
                </div>

                <section className={`${card} overflow-hidden p-0`}>
                  <div className="px-6 py-4">
                    <h2 className="font-semibold">Summary metrics</h2>
                  </div>
                  <div className="overflow-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-y border-line bg-page text-left text-xs text-ink-2">
                          <th className="px-4 py-2.5 font-medium">Metric</th>
                          <th className="px-4 py-2.5 text-right font-medium text-primary">{recA.name}</th>
                          <th className="px-4 py-2.5 text-right font-medium text-ink">{recB.name}</th>
                          <th className="px-4 py-2.5 text-right font-medium">Diff (A − B)</th>
                          <th className="px-4 py-2.5 text-right font-medium">% Diff</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ROWS.map((r) => {
                          const va = r.get(sumA);
                          const vb = r.get(sumB);
                          const diff = Number.isFinite(va) && Number.isFinite(vb) ? va - vb : NaN;
                          const pd = pctDiff(va, vb);
                          return (
                            <tr key={r.label} className="border-b border-line">
                              <td className="px-4 py-2">{r.label}{r.unit ? <span className="text-xs text-ink-2"> ({r.unit})</span> : ""}</td>
                              <td className="px-4 py-2 text-right tabular font-medium">{fmtNum(va, r.digits ?? 2)}</td>
                              <td className="px-4 py-2 text-right tabular">{fmtNum(vb, r.digits ?? 2)}</td>
                              <td className="px-4 py-2 text-right tabular text-ink-2">{fmtDelta(diff, r.digits ?? 2)}</td>
                              <td className="px-4 py-2 text-right tabular text-ink-2">{Number.isFinite(pd) ? `${pd >= 0 ? "+" : ""}${pd.toFixed(1)} %` : "—"}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            ) : (
              <section className={`${card} text-sm text-ink-2`}>
                Efficiency summaries are required on both analyses to compare them.
              </section>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
