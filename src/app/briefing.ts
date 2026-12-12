// Briefing dashboard builder: starter templates, IndexedDB CRUD, and histogram/signal resolution helpers.
import { db } from "../core/db";
import type { AnalysisBriefing, AnalysisRecord, DashboardTemplate, WidgetSpec } from "../core/model";

export const BUILTIN_DASHBOARDS: DashboardTemplate[] = [
  {
    id: "dash-exec",
    name: "Executive EV Briefing",
    builtIn: true,
    description: "Headline efficiency KPIs, energy split, drive trace, and notes.",
    updatedAt: 0,
    widgets: [
      { id: "w-eff", type: "kpi", colSpan: 3, title: "Efficiency (V × I)", signals: [], metric: "kmKwhVxi" },
      { id: "w-dist", type: "kpi", colSpan: 3, title: "Distance", signals: [], metric: "distanceKm" },
      { id: "w-net", type: "kpi", colSpan: 3, title: "Net energy", signals: [], metric: "eNetKwh" },
      { id: "w-reg", type: "kpi", colSpan: 3, title: "Regen share", signals: [], metric: "regenPct" },
      { id: "w-flow", type: "summary", colSpan: 6, title: "Where the energy went", signals: [], summaryKind: "energy_flow" },
      { id: "w-hrs", type: "summary", colSpan: 6, title: "Running hours", signals: [], summaryKind: "running_hours" },
      { id: "w-ts", type: "timeseries", colSpan: 8, title: "Drive profile (Speed · Current · SOC)", signals: ["VCU_VehicleSpeed", "BMS_Current", "BMS_SOC"], normalize: true },
      { id: "w-note", type: "note", colSpan: 4, title: "Briefing notes", signals: [], note: "• Route efficiency summary:\n• Main energy consumers:\n• Recommended follow-up:" },
    ],
  },
  {
    id: "dash-powertrain",
    name: "Powertrain & Drive Check",
    builtIn: true,
    description: "Motor operating envelope, speed histogram, and pack response.",
    updatedAt: 0,
    widgets: [
      { id: "w-spd-max", type: "kpi", colSpan: 4, title: "Peak speed", signals: ["VCU_VehicleSpeed"], agg: "max" },
      { id: "w-cur-max", type: "kpi", colSpan: 4, title: "Peak discharge current", signals: ["BMS_Current"], agg: "max" },
      { id: "w-soc-d", type: "kpi", colSpan: 4, title: "SOC change", signals: ["BMS_SOC"], agg: "delta" },
      { id: "w-scat", type: "scatter", colSpan: 6, title: "Motor torque vs RPM", signals: ["VCUA_MotRpm", "VCUA_MotTorque_Scaled"] },
      { id: "w-hist", type: "histogram", colSpan: 6, title: "Speed distribution", signals: ["VCU_VehicleSpeed"] },
      { id: "w-pt-ts", type: "timeseries", colSpan: 12, title: "Motor & pack overlay", signals: ["VCUA_MotRpm", "VCUA_MotTorque_Scaled", "BMS_Voltage"], normalize: true },
    ],
  },
  {
    id: "dash-aux",
    name: "Auxiliary Loads",
    builtIn: true,
    description: "Compressor, steering pump, HVAC, and DC-DC utilization.",
    updatedAt: 0,
    widgets: [
      { id: "w-aux-hrs", type: "summary", colSpan: 6, title: "Running hours", signals: [], summaryKind: "running_hours" },
      { id: "w-aux-hist", type: "histogram", colSpan: 6, title: "Battery current distribution", signals: ["BMS_Current"] },
      { id: "w-aux-ts", type: "timeseries", colSpan: 8, title: "Auxiliary currents & enables", signals: ["AIRP_Iout", "STP_Iout", "VCU_HVACEN", "VCU_LDCOn"], normalize: true },
      { id: "w-aux-note", type: "note", colSpan: 4, title: "Auxiliary observations", signals: [], note: "Review HVAC and air compressor duty cycle during idle periods." },
    ],
  },
];

export function cloneWidgets(widgets: WidgetSpec[]): WidgetSpec[] {
  return widgets.map((w) => ({ ...w, signals: [...w.signals] }));
}

export function defaultBriefing(rec: AnalysisRecord): AnalysisBriefing {
  if (rec.briefing) return rec.briefing;
  const tpl = BUILTIN_DASHBOARDS[0];
  return { templateId: tpl.id, modified: false, widgets: cloneWidgets(tpl.widgets) };
}

/** Resolve a saved signal name to its column key inside `rec.cols`. */
export function resolveSignalKey(rec: AnalysisRecord, signalName: string): string | null {
  if (rec.cols.includes(signalName)) return signalName;
  const match = rec.cols.find((k) => rec.signals[k]?.name === signalName);
  return match ?? null;
}

export interface HistBin {
  label: string;
  from: number;
  to: number;
  count: number;
  pct: number;
}

/** Bucket finite numeric samples into evenly spaced histogram bins. */
export function buildHistogram(values: (number | null)[], numBins = 10): HistBin[] {
  const xs = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (!xs.length) return [];
  let mn = Infinity, mx = -Infinity;
  for (const x of xs) { if (x < mn) mn = x; if (x > mx) mx = x; }
  if (mn === mx) return [{ label: `${+mn.toPrecision(4)}`, from: mn, to: mx, count: xs.length, pct: 100 }];
  const n = Math.max(2, Math.min(numBins, 20));
  const step = (mx - mn) / n;
  const counts = new Array<number>(n).fill(0);
  for (const x of xs) {
    const idx = Math.min(n - 1, Math.floor((x - mn) / step));
    counts[idx]++;
  }
  const fmt = (v: number) => (Math.abs(v) >= 100 ? Math.round(v).toString() : +v.toFixed(1) + "");
  return counts.map((c, i) => {
    const a = mn + i * step;
    const b = a + step;
    return { label: `${fmt(a)}–${fmt(b)}`, from: a, to: b, count: c, pct: (c / xs.length) * 100 };
  });
}

export async function listDashboardTemplates(): Promise<DashboardTemplate[]> {
  const custom = await (await db()).getAll("dashboards");
  return [...BUILTIN_DASHBOARDS, ...custom.sort((a, b) => a.updatedAt - b.updatedAt)];
}

export async function saveDashboardTemplate(name: string, widgets: WidgetSpec[]): Promise<DashboardTemplate> {
  const tpl: DashboardTemplate = {
    id: crypto.randomUUID(),
    name: name.trim(),
    builtIn: false,
    description: `${widgets.length} widgets`,
    widgets: cloneWidgets(widgets),
    updatedAt: Date.now(),
  };
  await (await db()).put("dashboards", tpl);
  return tpl;
}

export async function deleteDashboardTemplate(id: string): Promise<void> {
  await (await db()).delete("dashboards", id);
}

export async function saveAnalysisBriefing(rec: AnalysisRecord, briefing: AnalysisBriefing): Promise<AnalysisRecord> {
  const next: AnalysisRecord = { ...rec, briefing };
  await (await db()).put("analyses", next);
  return next;
}

export async function pinWidgetToBriefing(rec: AnalysisRecord, widget: Omit<WidgetSpec, "id">): Promise<AnalysisRecord> {
  const cur = defaultBriefing(rec);
  const next: AnalysisBriefing = {
    templateId: cur.templateId,
    modified: true,
    widgets: [...cur.widgets, { ...widget, id: `w-${crypto.randomUUID().slice(0, 8)}` }],
  };
  return saveAnalysisBriefing(rec, next);
}
