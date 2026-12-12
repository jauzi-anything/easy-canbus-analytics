// New-analysis setup. Engine facts (catalog, previews, estimate) come from events; user choices are local state.
import { create } from "zustand";
import { bus } from "../core/bus";
import { db, DEFAULT_SETTINGS, getSettings } from "../core/db";
import { env, type DbcSummary, type EstimateView } from "../core/events";
import type { AnalysisSetup, SamplePreview, Settings, SignalInfo, Template, Vehicle } from "../core/model";
import { PRESET_EFFICIENCY_REPORT } from "../engine/config";
import { setFormatPrefs } from "../ui/format";
import { send } from "./engineClient";
import { useRuns } from "./runStore";
import { applyTheme } from "./theme";

export const BUILTIN_TEMPLATES: Template[] = [
  {
    id: "builtin-efficiency",
    name: "Efficiency report",
    builtIn: true,
    description: "km/kWh, energy flow, and running hours.",
    signals: PRESET_EFFICIENCY_REPORT,
    createdAt: 0,
  },
  { id: "builtin-all", name: "All signals", builtIn: true, description: "Every signal that can be decoded.", signals: [], createdAt: 0 },
];

export const defaultSetup = (): AnalysisSetup => ({
  name: "",
  signalKeys: [],
  avgKeys: [],
  templateId: null,
  vehicle: { id: null, name: "Unnamed vehicle", capacityKwh: 210, currentSign: 1, roleOverrides: {} },
  resampleMs: 0,
  doEff: true,
  doBreakdown: true,
  splitByDay: true,
  keepRaw: false,
  skipConstCharts: true,
  maxDays: null,
});

interface SetupState {
  catalog: SignalInfo[];
  previews: Record<string, SamplePreview>;
  dbc: DbcSummary | null;
  setup: AnalysisSetup;
  templates: Template[];
  vehicles: Vehicle[];
  settings: Settings;
  estimate: EstimateView | null;
  modified: boolean;
  returnTo: string | null;
}

export const useSetup = create<SetupState>(() => ({
  catalog: [],
  previews: {},
  dbc: null,
  setup: defaultSetup(),
  templates: BUILTIN_TEMPLATES,
  vehicles: [],
  settings: DEFAULT_SETTINGS,
  estimate: null,
  modified: false,
  returnTo: null,
}));

export function setReturnTo(returnTo: string | null): void {
  if (useSetup.getState().returnTo !== returnTo) useSetup.setState({ returnTo });
}

export const decodable = (c: SignalInfo[]) => c.filter((s) => !s.problem);

export function templateKeys(t: Template, catalog: SignalInfo[]): string[] {
  const ok = decodable(catalog);
  if (t.id === "builtin-all") return ok.map((s) => s.key);
  const names = new Set(t.signals);
  return ok.filter((s) => names.has(s.name) || names.has(s.key)).map((s) => s.key);
}

export function patchSetup(p: Partial<AnalysisSetup>): void {
  useSetup.setState((s) => ({ setup: { ...s.setup, ...p } }));
}

export function setSignals(keys: string[], fromTemplate: string | null = null): void {
  useSetup.setState((s) => ({
    setup: { ...s.setup, signalKeys: keys, templateId: fromTemplate ?? s.setup.templateId, avgKeys: s.setup.avgKeys.filter((k) => keys.includes(k)) },
    modified: fromTemplate === null && s.setup.templateId !== null,
  }));
}

export function toggleSignal(key: string, on?: boolean): void {
  const cur = useSetup.getState().setup.signalKeys;
  const has = cur.includes(key);
  const want = on ?? !has;
  if (want === has) return;
  setSignals(want ? [...cur, key] : cur.filter((k) => k !== key));
}

export function applyTemplate(t: Template): void {
  setSignals(templateKeys(t, useSetup.getState().catalog), t.id);
  useSetup.setState({ modified: false });
}

export function applyVehicle(v: Vehicle): void {
  patchSetup({ vehicle: { id: v.id, name: v.name, capacityKwh: v.capacityKwh, currentSign: v.currentSign, roleOverrides: v.roleOverrides } });
}

/** Fresh analysis from the landing page: apply user defaults, keep signal and vehicle choices. */
export function startNewAnalysis(): void {
  const s = useSetup.getState().settings;
  patchSetup({
    name: "",
    maxDays: null,
    resampleMs: s.defaultResampleMs,
    splitByDay: s.defaultSplitByDay,
    keepRaw: s.defaultKeepRaw,
  });
  setReturnTo(null);
}

export async function loadLibrary(): Promise<void> {
  const d = await db();
  const [templates, vehicles, settings] = await Promise.all([d.getAll("templates"), d.getAll("vehicles"), getSettings()]);
  setFormatPrefs(settings);
  applyTheme(settings.theme);
  useRuns.setState({ notify: settings.notify });
  useSetup.setState({
    templates: [...BUILTIN_TEMPLATES, ...templates.sort((a, b) => a.createdAt - b.createdAt)],
    vehicles: vehicles.sort((a, b) => a.createdAt - b.createdAt),
    settings,
  });
}

if (typeof indexedDB !== "undefined") void loadLibrary().catch(() => {});

export async function saveTemplate(name: string): Promise<Template> {
  const { setup, catalog } = useSetup.getState();
  const names = setup.signalKeys.map((k) => catalog.find((s) => s.key === k)?.name ?? k);
  const t: Template = { id: crypto.randomUUID(), name, builtIn: false, description: "", signals: names, createdAt: Date.now() };
  await (await db()).put("templates", t);
  await loadLibrary();
  patchSetup({ templateId: t.id });
  useSetup.setState({ modified: false });
  return t;
}

export async function saveVehicle(v: Vehicle): Promise<void> {
  await (await db()).put("vehicles", v);
  await loadLibrary();
}

// ---------- event subscriptions ----------

bus.on("dbc.parsed", (e) => {
  const d = e.payload;
  useSetup.setState((s) => ({ dbc: d, setup: { ...s.setup, doEff: d.efficiencyReady, doBreakdown: d.breakdownAvailable } }));
  void loadLibrary().then(() => {
    const st = useSetup.getState();
    const v = st.vehicles.find((x) => x.dbcSha === d.sha256);
    if (v) {
      applyVehicle(v);
      if (v.templateId && !st.modified && st.setup.templateId === "builtin-efficiency") {
        const tpl = st.templates.find((t) => t.id === v.templateId);
        if (tpl && st.catalog.length) applyTemplate(tpl);
      }
    }
  });
});

bus.on("dbc.removed", () => useSetup.setState({ dbc: null, catalog: [], previews: {}, estimate: null }));

bus.on("dbc.catalog", (e) => {
  useSetup.setState({ catalog: e.payload.signals });
  const { setup, templates } = useSetup.getState();
  // Keep the current choice (Run again, or a new DBC with the same signals) when its signals exist.
  const known = new Set(e.payload.signals.filter((s) => !s.problem).map((s) => s.key));
  const kept = setup.signalKeys.filter((k) => known.has(k));
  if (kept.length) {
    setSignals(kept, setup.templateId);
    return;
  }
  const tpl = templates.find((t) => t.id === (setup.templateId ?? "builtin-efficiency")) ?? BUILTIN_TEMPLATES[0];
  const keys = templateKeys(tpl, e.payload.signals);
  if (keys.length) applyTemplate(tpl);
  else setSignals([], null);
});

bus.on("sample.decoded", (e) => useSetup.setState({ previews: e.payload.previews }));
bus.on("estimate.updated", (e) => useSetup.setState({ estimate: e.payload }));
bus.on("scan.completed", () => requestEstimate());

// Ask the engine for a new estimate when relevant choices change (debounced, no polling).
let timer: ReturnType<typeof setTimeout> | null = null;
export function requestEstimate(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    const { setup, settings, catalog } = useSetup.getState();
    if (!catalog.length) return;
    send(env("estimate.request", { setup, budgetMb: settings.memoryBudgetMb }));
  }, 200);
}

let last = "";
useSetup.subscribe((s) => {
  const k = JSON.stringify([s.setup.signalKeys, s.setup.resampleMs, s.setup.maxDays, s.setup.doEff, s.setup.doBreakdown, s.settings.memoryBudgetMb]);
  if (k !== last) {
    last = k;
    requestEstimate();
  }
});
