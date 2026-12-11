// Read analysis records and grids from IndexedDB. Reloads on events, never by polling.
import { useEffect, useState } from "react";
import { bus } from "../core/bus";
import { db } from "../core/db";
import type { AnalysisRecord } from "../core/model";
import type { Grid } from "../engine/aggregate";
import type { DaySummary, FileMetrics } from "../engine/efficiency";
import type { WindowSeg } from "../ui/charts";
import { unpackGrid } from "../engine/pack";

export function useAnalysis(id: string | undefined): { rec: AnalysisRecord | null | undefined; reload: () => void } {
  const [rec, setRec] = useState<AnalysisRecord | null | undefined>(undefined);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    void db()
      .then((d) => d.get("analyses", id))
      .then((r) => alive && setRec(r ?? null));
    const again = (e: { payload: { analysisId: string } }) => e.payload.analysisId === id && setN((x) => x + 1);
    const offs = [
      bus.on("analysis.started", again),
      bus.on("analysis.completed", again),
      bus.on("analysis.noData", again),
      bus.on("analysis.stopped", again),
      bus.on("analysis.failed", again),
      bus.on("analysis.cancelled", again),
    ];
    return () => {
      alive = false;
      offs.forEach((o) => o());
    };
  }, [id, n]);
  return { rec, reload: () => setN((x) => x + 1) };
}

const gridCache = new Map<string, Grid>();

export function useGrid(rec: AnalysisRecord | null | undefined): Grid | null {
  const [g, setG] = useState<Grid | null>(rec ? (gridCache.get(rec.id) ?? null) : null);
  useEffect(() => {
    if (!rec || rec.status === "running") return;
    const hit = gridCache.get(rec.id);
    if (hit) {
      setG(hit);
      return;
    }
    let alive = true;
    void db()
      .then((d) => d.get("blobs", `${rec.id}/grid`))
      .then((buf) => {
        if (!buf || !alive) return;
        const grid = unpackGrid(buf, rec.cols);
        gridCache.clear();
        gridCache.set(rec.id, grid);
        setG(grid);
      });
    return () => {
      alive = false;
    };
  }, [rec]);
  return g;
}

export function daySummary(rec: AnalysisRecord, date: string | null): DaySummary | null {
  if (!rec.eff) return null;
  if (!date) return rec.eff.days.length === 1 ? rec.eff.days[0] : rec.eff.total;
  return rec.eff.days.find((d) => d.date === date) ?? null;
}

export function filesOf(rec: AnalysisRecord, date: string | null): FileMetrics[] {
  if (!rec.eff) return [];
  return date ? rec.eff.files.filter((f) => f.date === date) : rec.eff.files;
}

/** Moving / parked / charging / idle segments per day from per-file efficiency flags. */
export function windowDays(rec: AnalysisRecord, date: string | null): { label: string; date: string; dayStartMs: number; segs: WindowSeg[] }[] {
  const days = (date ? [date] : rec.days).slice(0, 31);
  return days.map((d) => {
    const d0 = Date.parse(d + "T00:00:00Z");
    const segs: WindowSeg[] = filesOf(rec, d).map((f) => ({
      startMs: f.startMs,
      endMs: Math.min(f.endMs, d0 + 86_400_000),
      kind: f.charging ? "charging" : f.moving ? "moving" : f.used ? "parked" : "idle",
      label: f.file,
    }));
    return { label: shortDate(d), date: d, dayStartMs: d0, segs };
  });
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const shortDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MON[Number(iso.slice(5, 7)) - 1]}`;

export interface RangeStat {
  count: number;
  min: number;
  avg: number;
  max: number;
  delta: number;
}

/** Compute min/avg/max/delta over a visible time-series slice (ignoring nulls). */
export function rangeStats(values: (number | null)[]): RangeStat | null {
  let count = 0, sum = 0, min = Infinity, max = -Infinity;
  let first: number | null = null;
  let last: number | null = null;
  for (const v of values) {
    if (v === null || !Number.isFinite(v)) continue;
    if (first === null) first = v;
    last = v;
    count++;
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!count || first === null || last === null) return null;
  return { count, min, avg: sum / count, max, delta: last - first };
}

/** Rule-based insights (CBW-BR-20), optionally scoped to a single day, at most 5. */
export function insights(rec: AnalysisRecord, day?: string | null): { tone: "ok" | "warn" | "info"; text: string; link?: { label: string; tab: string } }[] {
  const out: { tone: "ok" | "warn" | "info"; text: string; link?: { label: string; tab: string } }[] = [];
  const days = rec.eff?.days ?? [];
  const scope = day ? days.filter((d) => d.date === day) : days;
  const valid = scope.filter((d) => Number.isFinite(d.kmKwhVxi));
  if (!day && valid.length > 1) {
    const best = valid.reduce((a, b) => (b.kmKwhVxi > a.kmKwhVxi ? b : a));
    const worst = valid.reduce((a, b) => (b.kmKwhVxi < a.kmKwhVxi ? b : a));
    out.push({
      tone: "ok",
      text: `${shortDate(best.date)} was the most efficient day (${best.kmKwhVxi.toFixed(2)} km/kWh over ${best.distanceKm.toFixed(0)} km); lowest was ${shortDate(worst.date)} (${worst.kmKwhVxi.toFixed(2)} km/kWh).`,
    });
  } else if (valid.length === 1) {
    const d0 = valid[0];
    out.push({
      tone: "ok",
      text: `${shortDate(d0.date)}: ${d0.kmKwhVxi.toFixed(2)} km/kWh over ${d0.distanceKm.toFixed(1)} km (${d0.movingH.toFixed(1)} h moving).`,
    });
  }
  for (const d of scope) {
    if (Number.isFinite(d.kmKwhVxi) && Number.isFinite(d.kmKwhSoc)) {
      const gap = Math.abs(d.kmKwhVxi - d.kmKwhSoc) / d.kmKwhVxi;
      if (gap > 0.05 && out.length < 4)
        out.push({ tone: "warn", text: `${shortDate(d.date)}: SOC and V × I differ by ${(gap * 100).toFixed(0)} %. Check the battery capacity of the vehicle.` });
    }
  }
  const t = day ? scope[0] : (rec.eff?.total ?? days[0]);
  if (t && Number.isFinite(t.eRegenKwh) && t.eDischargeKwh > 0)
    out.push({ tone: "info", text: `Regen returned ${t.eRegenKwh.toFixed(1)} kWh, ${((t.eRegenKwh / t.eDischargeKwh) * 100).toFixed(1)} % of discharge energy.` });
  if (t && Number.isFinite(t.pctAcc) && t.pctAcc >= 0) out.push({ tone: "info", text: `Accessories and losses used ${t.pctAcc.toFixed(0)} % of the energy.` });
  if (rec.unknownIds.length)
    out.push({ tone: "warn", text: `${rec.unknownIds.length} CAN ID${rec.unknownIds.length > 1 ? "s are" : " is"} not in the DBC.`, link: { label: "Data quality", tab: "quality" } });
  return out.slice(0, 5);
}
