// Efficiency tab (F22): daily table like sheet Efficiency_Daily, per-file table, scatter (FR-42, FR-47).
import { ArrowDown, ArrowUp, Copy, Download, Search } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { filesOf, shortDate } from "../../app/analysisData";
import type { AnalysisRecord } from "../../core/model";
import { DAILY_ROWS, SECTIONS, type FileMetrics } from "../../engine/efficiency";
import { ChartMenu } from "../../ui/chartExport";
import { Legend, SERIES, Scatter } from "../../ui/charts";
import { downloadCsv } from "../../ui/format";
import { btn, btnPrimary, card, fmtNum, input } from "../../ui/kit";

const FILE_COLS: [string, (f: FileMetrics) => string, (f: FileMetrics) => string | number][] = [
  ["File", (f) => f.file, (f) => f.file],
  ["Start", (f) => new Date(f.startMs).toISOString().slice(0, 19).replace("T", " "), (f) => f.startMs],
  ["Duration (s)", (f) => fmtNum(f.durationS, 0), (f) => f.durationS],
  ["Distance (km)", (f) => fmtNum(f.distanceKm, 3), (f) => f.distanceKm],
  ["Max speed (km/h)", (f) => fmtNum(f.maxSpeed, 1), (f) => f.maxSpeed],
  ["SOC start (%)", (f) => fmtNum(f.socStart, 1), (f) => f.socStart ?? -Infinity],
  ["SOC end (%)", (f) => fmtNum(f.socEnd, 1), (f) => f.socEnd ?? -Infinity],
  ["Discharge (kWh)", (f) => fmtNum(f.eDischarge, 3), (f) => f.eDischarge ?? -Infinity],
  ["Regen (kWh)", (f) => fmtNum(f.eRegen, 3), (f) => f.eRegen ?? -Infinity],
  ["Net energy (kWh)", (f) => fmtNum(f.eNet, 3), (f) => f.eNet ?? -Infinity],
  ["km/kWh (V x I)", (f) => fmtNum(f.kmKwhVxi, 3), (f) => f.kmKwhVxi ?? -Infinity],
  ["Moving", (f) => (f.moving ? "yes" : "no"), (f) => (f.moving ? 1 : 0)],
  ["Used in total", (f) => (f.used ? "yes" : "no"), (f) => (f.used ? 1 : 0)],
];

type FileFilter = "all" | "moving" | "parked" | "charging" | "excluded";

export default function EfficiencyTab({
  rec,
  day,
  onExport,
  onInspect,
}: {
  rec: AnalysisRecord;
  day: string | null;
  onExport: () => void;
  onInspect?: (day: string, range: [number, number]) => void;
}) {
  const scatterRef = useRef<HTMLElement>(null);
  const [view, setView] = useState<"daily" | "file">("daily");
  const [limit, setLimit] = useState(300);
  const [filter, setFilter] = useState<FileFilter>("all");
  const [q, setQ] = useState("");
  const [sortCol, setSortCol] = useState<number>(1);
  const [sortDir, setSortDir] = useState<1 | -1>(1);
  const files = useMemo(() => filesOf(rec, day), [rec, day]);
  const filteredFiles = useMemo(() => {
    const lq = q.trim().toLowerCase();
    const list = files.filter((f) => {
      if (lq && !f.file.toLowerCase().includes(lq)) return false;
      if (filter === "moving") return f.moving;
      if (filter === "parked") return !f.moving && f.used && !f.charging;
      if (filter === "charging") return f.charging;
      if (filter === "excluded") return !f.used;
      return true;
    });
    const valOf = FILE_COLS[sortCol][2];
    return [...list].sort((a, b) => {
      const va = valOf(a);
      const vb = valOf(b);
      if (typeof va === "string" && typeof vb === "string") return va.localeCompare(vb) * sortDir;
      return (Number(va) - Number(vb)) * sortDir;
    });
  }, [files, q, filter, sortCol, sortDir]);
  if (!rec.eff) return <div className={`${card} text-sm text-ink-2`}>Efficiency was not calculated for this analysis.</div>;

  const dayIdx = new Map(rec.days.map((d, i) => [d, i]));
  const points = files
    .filter((f) => f.eNet! > 0 || f.distanceKm >= 0)
    .map((f) => ({
      x: Math.max(f.eNet ?? NaN, 0),
      y: f.distanceKm,
      c: dayIdx.get(f.date!) ?? 0,
      label: f.file,
      sub: `${new Date(f.startMs).toISOString().slice(11, 16)} · max ${fmtNum(f.maxSpeed, 0)} km/h${f.charging ? " · charging" : ""}`,
      payload: f,
    }));
  const cols = rec.eff.table;
  const tableColTitles = cols.map((c) => String(c[0]));
  const shownCols = day ? cols.filter((c) => c[0] !== "TOTAL" && rec.eff!.days[cols.indexOf(c)]?.date === day) : cols;

  const copy = () => {
    const rows = DAILY_ROWS.map((label, i) => [i === 0 ? "" : label, ...shownCols.map((c) => (c[i] === null ? "" : String(c[i])))].join("\t"));
    void navigator.clipboard.writeText(rows.join("\n"));
  };

  return (
    <div className="flex flex-col gap-5">
      <div role="group" aria-label="View" className="inline-flex w-fit rounded-lg border border-line bg-subtle p-1 text-sm">
        {(["daily", "file"] as const).map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`rounded-md px-4 py-1.5 ${view === v ? "bg-surface font-medium shadow-sm" : "text-ink-2"}`}>
            {v === "daily" ? "Daily" : "Per file"}
          </button>
        ))}
      </div>

      <section ref={scatterRef} className={card}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Distance vs energy per file</h2>
          <div className="flex items-center gap-3">
            <Legend items={rec.days.slice(0, 8).map((d, i) => ({ label: shortDate(d), color: SERIES[i % SERIES.length] }))} />
            <ChartMenu
              title="Distance vs energy per file"
              fileName={`${rec.name}_distance_vs_energy`}
              containerRef={scatterRef}
              onCsv={() => downloadCsv(`${rec.name}_distance_vs_energy.csv`, ["File,Date,Energy_kWh,Distance_km", ...files.map((f) => `${f.file},${f.date ?? ""},${f.eNet ?? ""},${f.distanceKm}`)])}
            />
          </div>
        </div>
        <Scatter
          points={points}
          xLabel="Energy per file (kWh)"
          yLabel="Distance per file (km)"
          refSlope={rec.eff.total?.kmKwhVxi}
          colors={SERIES}
          onPointClick={onInspect ? (pt) => pt.payload?.date && onInspect(pt.payload.date, [pt.payload.startMs / 1000, pt.payload.endMs / 1000]) : undefined}
        />
        <p className="mt-2 text-xs text-ink-2">Each file covers about 1 minute, so single dots are rough. Use daily values for decisions.</p>
      </section>

      {view === "daily" ? (
        <section className={`${card} p-0`}>
          <div className="flex items-center justify-between px-6 py-4">
            <h2 className="font-semibold">Daily efficiency</h2>
            <div className="flex gap-2">
              <button type="button" className={btn} onClick={copy}>
                <Copy size={14} aria-hidden="true" /> Copy table
              </button>
              <button type="button" className={btnPrimary} onClick={onExport}>
                <Download size={14} aria-hidden="true" /> Download Excel
              </button>
            </div>
          </div>
          <div className="overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y border-line bg-page text-left">
                  <th className="sticky left-0 bg-page px-4 py-2 font-medium">Metric</th>
                  {shownCols.map((c) => (
                    <th key={String(c[0])} className={`px-4 py-2 text-right font-medium ${c[0] === "TOTAL" ? "bg-tint text-primary" : ""}`}>
                      {c[0] === "TOTAL" ? "Total" : String(c[0])}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {DAILY_ROWS.slice(1).map((label, k) => {
                  const i = k + 1;
                  if (label === "") return null;
                  if (SECTIONS.includes(label))
                    return (
                      <tr key={label} className="border-b border-line bg-subtle/60">
                        <td colSpan={shownCols.length + 1} className="sticky left-0 px-4 py-1.5 text-xs font-semibold text-ink-2">
                          {label}
                        </td>
                      </tr>
                    );
                  return (
                    <tr key={label} className="border-b border-line">
                      <td className="sticky left-0 bg-surface px-4 py-2">{label.trim()}</td>
                      {shownCols.map((c) => {
                        const v = c[i];
                        return (
                          <td key={String(c[0])} className={`px-4 py-2 text-right tabular ${c[0] === "TOTAL" ? "bg-tint/50 font-medium" : ""}`} title={v === null ? "Not enough data (not zero)" : undefined}>
                            {v === null ? <span className="text-ink-3">—</span> : typeof v === "number" ? v.toLocaleString("en-US") : v}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="px-6 py-3 text-xs text-ink-2">
            Battery capacity used: {rec.setup.vehicle.capacityKwh} kWh. "—" means not enough data, not zero. In Total, SOC at start and end are not shown because the vehicle charges between days.
            {tableColTitles.length === 1 && " One day of data, so there is no Total column."}
          </p>
        </section>
      ) : (
        <section className={`${card} p-0`}>
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
            <div>
              <h2 className="font-semibold">Per file ({filteredFiles.length.toLocaleString("en-US")}{filteredFiles.length !== files.length ? ` of ${files.length.toLocaleString("en-US")}` : ""})</h2>
              <p className="text-xs text-ink-2">Click any column header to sort, or click a row to inspect its signals.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative">
                <Search size={14} className="absolute left-2.5 top-2.5 text-ink-3" aria-hidden="true" />
                <input className={`${input} !w-48 py-1.5 pl-8 text-xs`} placeholder="Search file…" value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
              <div role="group" aria-label="Filter files" className="inline-flex rounded-lg border border-line bg-subtle p-0.5 text-xs">
                {([["all", "All"], ["moving", "Moving"], ["parked", "Parked"], ["charging", "Charging"], ["excluded", "Excluded"]] as const).map(([k, l]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={filter === k}
                    onClick={() => setFilter(k)}
                    className={`rounded-md px-2.5 py-1 ${filter === k ? "bg-surface font-medium shadow-sm" : "text-ink-2 hover:text-ink"}`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="max-h-[560px] overflow-auto">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0">
                <tr className="border-y border-line bg-page text-left">
                  {FILE_COLS.map(([h], idx) => (
                    <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">
                      <button
                        type="button"
                        onClick={() => {
                          if (sortCol === idx) setSortDir((d) => (d === 1 ? -1 : 1));
                          else { setSortCol(idx); setSortDir(idx <= 1 ? 1 : -1); }
                        }}
                        className="inline-flex items-center gap-1 hover:text-primary"
                      >
                        {h}
                        {sortCol === idx && (sortDir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredFiles.slice(0, limit).map((f) => (
                  <tr
                    key={`${f.file}-${f.startMs}`}
                    onClick={() => onInspect && f.date && onInspect(f.date, [f.startMs / 1000, f.endMs / 1000])}
                    className={`border-b border-line ${f.charging ? "bg-danger-tint/50" : ""} ${onInspect ? "cursor-pointer hover:bg-tint/40" : ""}`}
                    title={onInspect ? "Click to inspect this file in Signals" : undefined}
                  >
                    {FILE_COLS.map(([h, fn], j) => (
                      <td key={h} className={`whitespace-nowrap px-3 py-1.5 tabular ${j === 0 ? "font-mono text-xs" : "text-right"}`}>{fn(f)}</td>
                    ))}
                  </tr>
                ))}
                {!filteredFiles.length && (
                  <tr>
                    <td colSpan={FILE_COLS.length} className="px-4 py-8 text-center text-xs text-ink-2">No files match the current filter.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {filteredFiles.length > limit && (
            <button type="button" className={`${btn} m-4`} onClick={() => setLimit((l) => l + 1000)}>
              Show more
            </button>
          )}
        </section>
      )}
    </div>
  );
}
