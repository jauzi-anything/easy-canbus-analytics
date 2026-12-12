// Signals tab (F24): synchronized charts, zoom, averages, raw frames, downloads (FR-44, FR-45).
import { Columns2, Download, Eye, EyeOff, Pin, RotateCcw, Rows3, X } from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { rangeStats, useGrid } from "../../app/analysisData";
import { pinWidgetToBriefing } from "../../app/briefing";
import { dropToast, pushToast } from "../../app/exportClient";
import { db } from "../../core/db";
import type { AnalysisRecord } from "../../core/model";
import { categoryOf } from "../../engine/categories";
import { unpackRaw } from "../../engine/pack";
import { ChartMenu } from "../../ui/chartExport";
import { SERIES } from "../../ui/charts";
import { downloadCsv } from "../../ui/format";
import { btn, card } from "../../ui/kit";
import { seriesData, type Extra, type SeriesDef } from "../../ui/timeChart";

const TimeChart = lazy(() => import("../../ui/timeChart"));

const iso = (s: number) => new Date(s * 1000).toISOString().replace("T", " ").slice(0, 23);
const hms = (s: number) => new Date(s * 1000).toISOString().slice(11, 19);
const fmtSpan = (sec: number) => (sec < 60 ? `${Math.round(sec)} s` : sec < 3600 ? `${(sec / 60).toFixed(1)} min` : `${(sec / 3600).toFixed(1)} h`);

export interface InspectSlice {
  day: string;
  range: [number, number];
  nonce: number;
}

export default function SignalsTab({
  rec,
  day,
  onDay,
  inspect,
  onReload,
}: {
  rec: AnalysisRecord;
  day: string | null;
  onDay: (d: string) => void;
  inspect?: InspectSlice | null;
  onReload?: () => void;
}) {
  const grid = useGrid(rec);
  const [shown, setShown] = useState<string[]>(() => rec.cols.slice(0, 4));
  const [rangeState, setRangeState] = useState<{ day: string; nonce: number; range: [number, number] | null }>({
    day: day ?? rec.days[0],
    nonce: inspect?.nonce ?? 0,
    range: inspect && inspect.day === (day ?? rec.days[0]) ? inspect.range : null,
  });
  const [overlay, setOverlay] = useState(false);
  const [cols2, setCols2] = useState(false);
  const [chartLimit, setChartLimit] = useState(8);
  const [normMode, setNormMode] = useState<"auto" | "on" | "off">("auto");
  const [avgOn, setAvgOn] = useState<Set<string>>(() => new Set(rec.setup.avgKeys));
  const [showRaw, setShowRaw] = useState(false);
  const [raw, setRaw] = useState<Record<string, Extra>>({});
  const [q, setQ] = useState("");
  const theDay = day ?? rec.days[0];
  const inspectNonce = inspect?.nonce ?? 0;
  const range =
    rangeState.day === theDay && rangeState.nonce === inspectNonce
      ? rangeState.range
      : inspect && inspect.day === theDay
        ? inspect.range
        : null;
  const setRange = (r: [number, number] | null) => setRangeState({ day: theDay, nonce: inspectNonce, range: r });

  const colorOf = (k: string) => SERIES[rec.cols.indexOf(k) % SERIES.length];
  const unitOf = (k: string) => rec.signals[k]?.unit ?? "";
  const stat = rec.dayStats[theDay] ?? {};

  // raw frames when zoomed in to 2 minutes or less
  const zoomedIn = !!range && range[1] - range[0] <= 120;
  useEffect(() => {
    if (!showRaw || !zoomedIn || !rec.rawIndex || !range) {
      setRaw({});
      return;
    }
    let alive = true;
    void (async () => {
      const d = await db();
      const out: Record<string, Extra> = {};
      for (const b of rec.rawIndex!.filter((x) => x.t1 >= range[0] && x.t0 <= range[1])) {
        const buf = await d.get("blobs", b.key);
        if (!buf) continue;
        const r = unpackRaw(buf);
        const outKeys = rec.setup.signalKeys;
        for (const k of shown) {
          const c = outKeys.indexOf(k);
          if (c < 0) continue;
          const e = (out[k] ??= { t: [], v: [] });
          for (let i = 0; i < r.t.length; i++) {
            const v = r.vals[i * r.nc + c];
            if (!r.bad[i] && Number.isFinite(v) && r.t[i] >= range[0] && r.t[i] <= range[1]) {
              e.t.push(r.t[i]);
              e.v.push(v);
            }
          }
        }
      }
      if (alive) setRaw(out);
    })();
    return () => {
      alive = false;
    };
  }, [showRaw, zoomedIn, range, rec, shown]);

  const groups = useMemo(() => {
    const g = new Map<string, string[]>();
    for (const k of rec.cols) {
      if (q && !k.toLowerCase().includes(q.toLowerCase())) continue;
      const c = categoryOf(rec.signals[k]?.name ?? k);
      g.set(c, [...(g.get(c) ?? []), k]);
    }
    return [...g.entries()];
  }, [rec, q]);

  const dayStart = Date.parse(theDay + "T00:00:00Z") / 1000;
  const first = grid ? (() => {
    const i = grid.bins.findIndex((b) => b >= dayStart * 1000);
    return i >= 0 ? grid.bins[i] / 1000 : dayStart;
  })() : dayStart;
  const chip = (span: number | null) => setRange(span ? [first, first + span] : null);

  if (!grid) return <div className={`${card} h-64 animate-pulse`} />;
  const distinctUnits = new Set(shown.map((k) => unitOf(k)).filter((u) => u && u !== "-")).size;
  const normalize = overlay && shown.length > 1 && (normMode === "on" || (normMode === "auto" && distinctUnits > 1));
  const defsFor = (keys: string[]): SeriesDef[] =>
    keys.map((k) => ({ key: k, label: k, unit: unitOf(k), color: colorOf(k), avg: avgOn.has(k) && stat[k] ? stat[k][1] / stat[k][0] : null }));

  const csv = (keys: string[]) => {
    const { xs, cols } = seriesData(grid, theDay, defsFor(keys), range);
    const head = ["Time", "Elapsed (s)", ...keys.map((k) => (unitOf(k) && unitOf(k) !== "-" ? `${k} [${unitOf(k)}]` : k))].join(",");
    const rows = xs.map((x, i) => [iso(x), (x - xs[0]).toFixed(3), ...cols.map((c) => (c[i] === null ? "" : String(c[i])))].join(","));
    downloadCsv(`${rec.name}_${keys.join("+")}_${theDay}.csv`, [head, ...rows]);
  };

  const chartCard = (keys: string[]) => (
    <SignalChartCard
      key={keys.join()}
      keys={keys}
      rec={rec}
      grid={grid}
      theDay={theDay}
      range={range}
      onRange={setRange}
      defs={defsFor(keys)}
      stat={stat[keys[0]]}
      avgOn={keys.length === 1 && avgOn.has(keys[0])}
      onToggleAvg={(on) => {
        const n = new Set(avgOn);
        if (on) n.add(keys[0]);
        else n.delete(keys[0]);
        setAvgOn(n);
      }}
      extra={keys.length === 1 && raw[keys[0]]?.t.length ? raw[keys[0]] : null}
      normalize={keys.length > 1 && normalize}
      onCsv={() => csv(keys)}
      onPin={async () => {
        const names = keys.map((k) => rec.signals[k]?.name ?? k);
        const title = keys.length === 1 ? names[0] : `Overlay (${names.slice(0, 2).join(", ")}${names.length > 2 ? "…" : ""})`;
        await pinWidgetToBriefing(rec, {
          type: "timeseries",
          colSpan: keys.length > 1 ? 12 : 6,
          title,
          signals: names,
          normalize: keys.length > 1 ? normalize : undefined,
          avgLine: keys.length === 1 ? avgOn.has(keys[0]) : undefined,
        });
        onReload?.();
        pushToast({ id: "pin-brief", kind: "ok", text: `Pinned "${title}" to Briefing.` });
        setTimeout(() => dropToast("pin-brief"), 3000);
      }}
      onHide={keys.length === 1 ? () => setShown((cur) => cur.filter((x) => x !== keys[0])) : undefined}
    />
  );

  const effKeys = Object.values(rec.effRoles)
    .map((name) => rec.cols.find((k) => rec.signals[k]?.name === name || k === name))
    .filter((k): k is string => !!k);

  return (
    <div className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className={`${card} self-start p-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-8rem)] lg:overflow-auto`}>
        <input className="mb-2 w-full rounded-lg border border-line px-3 py-1.5 text-sm" placeholder={`Search ${rec.cols.length} signals…`} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="mb-3 flex flex-wrap gap-1.5 text-[11px]">
          {effKeys.length > 0 && (
            <button type="button" className="rounded-chip border border-line bg-page px-2 py-0.5 text-ink-2 hover:text-ink" onClick={() => setShown(effKeys)}>
              Efficiency
            </button>
          )}
          <button type="button" className="rounded-chip border border-line bg-page px-2 py-0.5 text-ink-2 hover:text-ink" onClick={() => setShown(rec.cols.slice(0, 4))}>
            Top 4
          </button>
          <button type="button" className="rounded-chip border border-line bg-page px-2 py-0.5 text-ink-2 hover:text-ink" onClick={() => setShown([])}>
            Clear
          </button>
          <span className="ml-auto self-center text-ink-3 tabular">{shown.length} on</span>
        </div>
        {groups.map(([g, keys]) => (
          <div key={g} className="mb-3">
            <p className="mb-1 text-xs text-ink-2">{g}</p>
            {keys.map((k) => {
              const on = shown.includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setShown(on ? shown.filter((x) => x !== k) : [...shown, k])}
                  className={`mb-1 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left font-mono text-xs ${on ? "bg-tint" : "hover:bg-subtle"}`}
                >
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colorOf(k) }} />
                  <span className="min-w-0 flex-1 truncate">{k}</span>
                  {on ? <Eye size={13} className="text-accent" aria-hidden="true" /> : <EyeOff size={13} className="text-ink-3" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        ))}
      </aside>
      <div className="flex min-w-0 flex-col gap-4">
        <div className={`${card} flex flex-wrap items-center gap-2 p-3 text-[13px]`}>
          <div role="group" aria-label="Layout" className="inline-flex rounded-lg border border-line p-0.5">
            {(["Stacked", "Overlay"] as const).map((l) => (
              <button key={l} type="button" aria-pressed={(l === "Overlay") === overlay} onClick={() => setOverlay(l === "Overlay")} className={`rounded-md px-3 py-1 ${(l === "Overlay") === overlay ? "bg-subtle font-medium" : ""}`}>
                {l}
              </button>
            ))}
          </div>
          {!overlay && shown.length > 1 && (
            <button
              type="button"
              aria-pressed={cols2}
              title={cols2 ? "Switch to 1 column" : "Switch to 2 columns"}
              onClick={() => setCols2((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${cols2 ? "border-accent bg-tint text-primary" : "border-line bg-surface hover:bg-subtle"}`}
            >
              {cols2 ? <Columns2 size={13} aria-hidden="true" /> : <Rows3 size={13} aria-hidden="true" />}
              {cols2 ? "2 col" : "1 col"}
            </button>
          )}
          {([["Full day", null], ["1 h", 3600], ["10 min", 600]] as const).map(([l, s]) => (
            <button
              key={l}
              type="button"
              aria-pressed={(!range && s === null) || !!(range && s && Math.abs(range[1] - range[0] - s) < 1)}
              className={`rounded-lg border px-3 py-1.5 text-[13px] font-medium ${(!range && s === null) || (range && s && Math.abs(range[1] - range[0] - s) < 1) ? "border-primary bg-primary text-white" : "border-line bg-surface hover:bg-subtle"}`}
              onClick={() => chip(s)}
            >
              {l}
            </button>
          ))}
          {overlay && shown.length > 1 && (
            <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-line px-2.5 py-1 text-xs">
              <input
                type="checkbox"
                checked={normalize}
                onChange={(e) => setNormMode(e.target.checked ? "on" : "off")}
                className="accent-[var(--color-primary)]"
              />
              Normalize (0–100%)
            </label>
          )}
          <span className="rounded-chip bg-subtle px-2 py-1 text-xs text-ink-2">{grid.binMs >= 1000 ? `${grid.binMs / 1000} s` : `${grid.binMs} ms`} averages</span>
          {range && (
            <span className="rounded-chip bg-tint px-2.5 py-1 text-xs font-medium text-primary tabular">
              {hms(range[0])} – {hms(range[1])} · {fmtSpan(range[1] - range[0])}
            </span>
          )}
          <label className={`flex items-center gap-1.5 ${rec.hasRaw ? "" : "opacity-50"}`} title={rec.hasRaw ? "Shown when the visible range is 2 minutes or less" : "Raw frames were not kept for this analysis"}>
            <input type="checkbox" disabled={!rec.hasRaw} checked={showRaw} onChange={(e) => setShowRaw(e.target.checked)} className="accent-[var(--color-primary)]" />
            Show raw frames when zoomed in
          </label>
          <button type="button" className={`${btn} ml-auto`} onClick={() => setRange(null)}>
            <RotateCcw size={13} aria-hidden="true" /> Reset zoom
          </button>
          <button type="button" className={btn} onClick={() => csv(shown)} disabled={!shown.length}>
            <Download size={13} aria-hidden="true" /> CSV
          </button>
        </div>
        {rec.days.length > 1 && !day && (
          <p className="text-xs text-ink-2">
            Showing {theDay}. Pick another day above, or{" "}
            <button type="button" className="text-primary hover:underline" onClick={() => onDay(theDay)}>
              pin this day
            </button>
            .
          </p>
        )}
        <p className="text-xs text-ink-2">Drag across a chart to zoom. Double-click to reset. Time is the recorded wall-clock time.</p>
        {!shown.length && <div className={`${card} text-sm text-ink-2`}>Select a signal on the left to show its chart.</div>}
        {overlay && shown.length ? (
          chartCard(shown)
        ) : (
          <>
            <div className={cols2 ? "grid gap-4 xl:grid-cols-2" : "flex flex-col gap-4"}>
              {shown.slice(0, chartLimit).map((k) => chartCard([k]))}
            </div>
            {shown.length > chartLimit && (
              <button type="button" className={`${btn} self-center`} onClick={() => setChartLimit((n) => n + 8)}>
                Show more ({shown.length - chartLimit} hidden)
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function SignalChartCard(p: {
  keys: string[];
  rec: AnalysisRecord;
  grid: NonNullable<ReturnType<typeof useGrid>>;
  theDay: string;
  range: [number, number] | null;
  onRange: (r: [number, number] | null) => void;
  defs: SeriesDef[];
  stat?: [number, number, number, number];
  avgOn: boolean;
  onToggleAvg: (on: boolean) => void;
  extra: Extra | null;
  normalize?: boolean;
  onCsv: () => void;
  onPin?: () => void;
  onHide?: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const unit = p.rec.signals[p.keys[0]]?.unit ?? "";
  const title = p.keys.length === 1 ? `${p.keys[0]}${unit && unit !== "-" ? ` (${unit})` : ""}` : "Overlay";
  const zoomedStat = useMemo(() => {
    if (!p.range || p.keys.length !== 1) return null;
    const { cols } = seriesData(p.grid, p.theDay, p.defs, p.range);
    return rangeStats(cols[0] ?? []);
  }, [p.grid, p.theDay, p.defs, p.range, p.keys.length]);
  return (
    <section ref={ref} className={card}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="font-mono text-sm font-semibold">{title}</h3>
          {zoomedStat && <span className="rounded-chip bg-tint px-2 py-0.5 text-[11px] font-medium text-primary">Visible range</span>}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-2">
          {p.keys.length === 1 && (zoomedStat || p.stat) && (
            <span className="tabular">
              {zoomedStat
                ? `min ${zoomedStat.min.toFixed(2)} · avg ${zoomedStat.avg.toFixed(2)} · max ${zoomedStat.max.toFixed(2)} · Δ ${zoomedStat.delta >= 0 ? "+" : ""}${zoomedStat.delta.toFixed(2)} · ${zoomedStat.count.toLocaleString("en-US")} pts`
                : `min ${p.stat![2].toFixed(2)} · avg ${(p.stat![1] / p.stat![0]).toFixed(2)} · max ${p.stat![3].toFixed(2)} · ${p.stat![0].toLocaleString("en-US")} samples`}
            </span>
          )}
          {p.keys.length === 1 && (
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={p.avgOn}
                onChange={(e) => p.onToggleAvg(e.target.checked)}
                className="accent-[var(--color-primary)]"
              />
              Avg line
            </label>
          )}
          {p.onPin && (
            <button type="button" title="Pin to Briefing" aria-label={`Pin ${title} to Briefing`} onClick={() => void p.onPin!()} className="rounded-lg border border-line bg-surface p-1.5 text-ink-2 hover:bg-subtle hover:text-primary">
              <Pin size={14} aria-hidden="true" />
            </button>
          )}
          <ChartMenu
            title={title}
            fileName={`Chart_${p.keys.join("+")}_${p.theDay}`}
            containerRef={ref}
            onCsv={p.onCsv}
            getSvgData={() => ({ ...seriesData(p.grid, p.theDay, p.defs, p.range), series: p.defs })}
          />
          {p.onHide && (
            <button type="button" aria-label={`Hide ${p.keys[0]}`} onClick={p.onHide} className="rounded-lg p-1 text-ink-3 hover:bg-subtle hover:text-ink">
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      <Suspense fallback={<div className="h-44" />}>
        <TimeChart
          grid={p.grid}
          day={p.theDay}
          series={p.defs}
          syncKey={`sig-${p.rec.id}`}
          range={p.range}
          onRange={p.onRange}
          height={p.keys.length > 1 ? 280 : 170}
          extra={p.extra}
          normalize={p.normalize}
        />
      </Suspense>
    </section>
  );
}
