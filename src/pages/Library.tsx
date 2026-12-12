// Workspace pages: Analyses (F29), Vehicles (F31, F32), Settings and storage (F34, F35).
import { AlertTriangle, Bus, CheckCircle2, Plus, Search, X, XCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { loadLibrary, useSetup } from "../app/setupStore";
import { applyTheme } from "../app/theme";
import { bus } from "../core/bus";
import { db, deleteAnalysis, getDbStatus, getSettings, putSettings } from "../core/db";
import type { AnalysisRecord, Settings, Vehicle } from "../core/model";
import { AppShell } from "../ui/appShell";
import { fmtBytes, fmtDateRange, setFormatPrefs } from "../ui/format";
import { Badge, Modal, Sparkline, btn, btnPrimary, card, fmtNum, input } from "../ui/kit";
import { APP_VERSION } from "./analysis/QualityTab";
import { NewVehicle } from "./Settings";

function useDbStatus() {
  const [st, setSt] = useState(getDbStatus);
  useEffect(() => {
    const sync = () => setSt(getDbStatus());
    sync();
    window.addEventListener("cbw:db-status", sync);
    return () => window.removeEventListener("cbw:db-status", sync);
  }, []);
  return st;
}

function DbBanner() {
  const st = useDbStatus();
  if (!st.blocked && !st.error) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning-tint px-4 py-3 text-sm text-warning-text">
      <span className="flex items-center gap-2">
        <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
        {st.blocked
          ? "Local database is waiting on another open tab or window of CANBus Processor. Your saved data is still safe — close other tabs of this app and reload."
          : `Could not open local browser database (${st.error}).`}
      </span>
      <button type="button" className={btn} onClick={() => location.reload()}>
        Reload
      </button>
    </div>
  );
}

function useAnalyses(): [AnalysisRecord[], () => void] {
  const [list, setList] = useState<AnalysisRecord[]>([]);
  const [n, setN] = useState(0);
  useEffect(() => {
    void db()
      .then((d) => d.getAll("analyses"))
      .then((l) => setList(l.sort((a, b) => b.createdAt - a.createdAt)))
      .catch(() => {});
    const offs = [bus.on("analysis.completed", () => setN((x) => x + 1)), bus.on("analysis.started", () => setN((x) => x + 1))];
    return () => offs.forEach((o) => o());
  }, [n]);
  return [list, () => setN((x) => x + 1)];
}

const STATUS: Record<AnalysisRecord["status"], [string, "ok" | "warn" | "bad" | "info" | "neutral"]> = {
  completed: ["Completed", "ok"],
  completed_notes: ["Completed with notes", "warn"],
  running: ["Processing", "info"],
  stopped: ["Stopped", "bad"],
  nodata: ["No data", "warn"],
  cancelled: ["Cancelled", "neutral"],
  failed: ["Failed", "bad"],
};

export function Analyses() {
  const [list, reload] = useAnalyses();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [veh, setVeh] = useState("");
  const [status, setStatus] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const vehicles = [...new Set(list.map((a) => a.setup.vehicle.name))];
  const shown = list.filter(
    (a) => (!q || a.name.toLowerCase().includes(q.toLowerCase())) && (!veh || a.setup.vehicle.name === veh) && (!status || a.status === status),
  );
  const maxEff = Math.max(...list.map((a) => a.eff?.total?.kmKwhVxi ?? a.eff?.days[0]?.kmKwhVxi ?? 0), 1e-9);
  return (
    <AppShell crumbs={[{ label: "Analyses" }]}>
      <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold tracking-[-0.4px]">Analyses</h1>
          <Link to="/" className={btnPrimary}>
            <Plus size={16} aria-hidden="true" /> New analysis
          </Link>
        </div>
        <DbBanner />
        <div className="flex flex-wrap gap-2">
          <label className="relative min-w-60 flex-1">
            <Search size={16} className="absolute left-3 top-2.5 text-ink-3" aria-hidden="true" />
            <input className={`${input} pl-9`} placeholder="Search analyses…" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <select aria-label="Vehicle" className={`${input} sm:!w-48`} value={veh} onChange={(e) => setVeh(e.target.value)}>
            <option value="">All vehicles</option>
            {vehicles.map((v) => <option key={v}>{v}</option>)}
          </select>
          <select aria-label="Status" className={`${input} sm:!w-48`} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <section className={`${card} overflow-hidden p-0`}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-page text-left text-xs text-ink-2">
                <th className="w-10 px-4 py-3">
                  <input type="checkbox" aria-label="Select all" checked={shown.length > 0 && shown.every((a) => sel.has(a.id))} onChange={(e) => setSel(new Set(e.target.checked ? shown.map((a) => a.id) : []))} className="accent-[var(--color-primary)]" />
                </th>
                <th className="py-3 font-medium">Name</th>
                <th className="py-3 font-medium">Vehicle</th>
                <th className="py-3 font-medium">Dates</th>
                <th className="py-3 text-right font-medium">Distance</th>
                <th className="py-3 pl-6 font-medium">Efficiency (km/kWh)</th>
                <th className="py-3 font-medium">Status</th>
                <th className="py-3 pr-4 text-right font-medium">Created</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((a) => {
                const t = a.eff?.total ?? a.eff?.days[0];
                const eff = t?.kmKwhVxi;
                const [label, tone] = STATUS[a.status];
                return (
                  <tr key={a.id} className={`cursor-pointer border-b border-line hover:bg-page ${sel.has(a.id) ? "bg-tint/50" : ""}`} onClick={() => navigate(`/analyses/${a.id}`)}>
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${a.name}`}
                        checked={sel.has(a.id)}
                        onChange={(e) => {
                          const s = new Set(sel);
                          if (e.target.checked) s.add(a.id);
                          else s.delete(a.id);
                          setSel(s);
                        }}
                        className="accent-[var(--color-primary)]"
                      />
                    </td>
                    <td className="py-3 font-medium">{a.name}</td>
                    <td className="py-3 text-ink-2">{a.setup.vehicle.name}</td>
                    <td className="py-3 text-ink-2">{a.days.length ? fmtDateRange(a.days[0], a.days.at(-1)!) : "—"}</td>
                    <td className="py-3 text-right tabular">{t ? `${fmtNum(t.distanceKm, 0)} km` : "—"}</td>
                    <td className="py-3 pl-6">
                      <span className="flex items-center gap-3">
                        <span className="w-10 tabular">{fmtNum(eff)}</span>
                        {eff !== undefined && Number.isFinite(eff) && (
                          <span className="h-1.5 w-16 overflow-hidden rounded-full bg-subtle">
                            <span className="block h-full bg-accent" style={{ width: `${(eff / maxEff) * 100}%` }} />
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-3"><Badge tone={tone}>{label}</Badge></td>
                    <td className="py-3 pr-4 text-right text-ink-2">{new Date(a.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
                  </tr>
                );
              })}
              {!shown.length && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-ink-2">
                    {list.length ? "No analyses match the filters." : <>No analyses yet. <Link to="/" className="text-primary hover:underline">Start a new analysis</Link>.</>}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
        {sel.size > 0 && (
          <div className="fixed bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-4 rounded-full bg-ink px-5 py-3 text-sm text-white shadow-xl">
            {sel.size} selected
            {sel.size === 2 && (
              <button
                type="button"
                className="font-medium text-blue-300 hover:text-blue-200"
                onClick={() => {
                  const [a, b] = [...sel];
                  navigate(`/compare?a=${a}&b=${b}`);
                }}
              >
                Compare
              </button>
            )}
            <button type="button" className="font-medium text-red-300 hover:text-red-200" onClick={() => setConfirm(true)}>Delete</button>
            <button type="button" aria-label="Clear selection" onClick={() => setSel(new Set())}><X size={16} /></button>
          </div>
        )}
        {confirm && (
          <Modal
            title={`Delete ${sel.size} analys${sel.size > 1 ? "es" : "is"}?`}
            sub="This removes the reports and raw frames from this browser. Files you already exported are not affected."
            onClose={() => setConfirm(false)}
            footer={
              <>
                <button type="button" className={btn} onClick={() => setConfirm(false)}>Cancel</button>
                <button
                  type="button"
                  className={`${btnPrimary} bg-danger hover:bg-danger`}
                  onClick={async () => {
                    for (const id of sel) await deleteAnalysis(id);
                    setSel(new Set());
                    setConfirm(false);
                    reload();
                    window.dispatchEvent(new Event("cbw:storage"));
                  }}
                >
                  Delete
                </button>
              </>
            }
          >
            <p className="text-sm text-ink-2">This cannot be undone.</p>
          </Modal>
        )}
      </div>
    </AppShell>
  );
}

export function Vehicles() {
  const vehicles = useSetup((s) => s.vehicles);
  const [list] = useAnalyses();
  const [edit, setEdit] = useState<Vehicle | null | "new">(null);
  const [del, setDel] = useState<Vehicle | null>(null);
  useEffect(() => {
    void loadLibrary();
  }, []);
  const stats = useMemo(() => {
    const m = new Map<string, { n: number; effs: number[]; last: number }>();
    for (const a of [...list].reverse()) {
      const id = a.setup.vehicle.id;
      if (!id) continue;
      const e = m.get(id) ?? { n: 0, effs: [], last: 0 };
      e.n++;
      const k = a.eff?.total?.kmKwhVxi ?? a.eff?.days[0]?.kmKwhVxi;
      if (k !== undefined && Number.isFinite(k)) e.effs.push(k);
      e.last = Math.max(e.last, a.createdAt);
      m.set(id, e);
    }
    return m;
  }, [list]);
  return (
    <AppShell crumbs={[{ label: "Vehicles" }]}>
      <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold tracking-[-0.4px]">Vehicles</h1>
          <button type="button" className={btnPrimary} onClick={() => setEdit("new")}>
            <Plus size={16} aria-hidden="true" /> Add vehicle
          </button>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {vehicles.map((v) => {
            const st = stats.get(v.id);
            const avg = st?.effs.length ? st.effs.reduce((a, b) => a + b, 0) / st.effs.length : NaN;
            return (
              <section key={v.id} className={card}>
                <div className="flex items-start gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-lg bg-tint text-accent"><Bus size={20} aria-hidden="true" /></span>
                  <div className="flex-1">
                    <h2 className="font-semibold">{v.name}</h2>
                    <p className="text-sm text-ink-2">{v.type}</p>
                  </div>
                  <button type="button" className={btn} onClick={() => setEdit(v)}>Edit</button>
                </div>
                <p className="mt-4 text-sm text-ink-2">
                  Battery {v.capacityKwh} kWh{v.dbcName ? <> · DBC <code className="font-mono text-xs">{v.dbcName}</code></> : ""} · {v.currentSign === 1 ? "positive current = discharge" : "positive current = charge"}
                </p>
                <div className="mt-4 flex items-center justify-between rounded-lg border border-line p-3">
                  <span className="text-sm">
                    <span className="text-ink-2">Average efficiency</span>
                    <span className="block font-semibold tabular">{fmtNum(avg)} km/kWh</span>
                  </span>
                  {st && st.effs.length > 1 && <Sparkline data={st.effs} width={120} height={28} />}
                </div>
                <p className="mt-3 text-xs text-ink-2">
                  {st ? `${st.n} analys${st.n > 1 ? "es" : "is"} · last ${new Date(st.last).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : "No analyses yet"}
                </p>
              </section>
            );
          })}
          <button type="button" onClick={() => setEdit("new")} className="grid min-h-48 place-items-center rounded-card border border-dashed border-line text-ink-2 hover:bg-subtle">
            <span className="flex flex-col items-center gap-1">
              <Plus size={20} aria-hidden="true" /> Add vehicle
              <span className="text-xs">Name, battery capacity, and current sign</span>
            </span>
          </button>
        </div>
        {edit && (
          <NewVehicle
            edit={edit === "new" ? undefined : edit}
            onDelete={edit === "new" ? undefined : () => { setDel(edit); setEdit(null); }}
            onClose={() => {
              setEdit(null);
              void loadLibrary();
            }}
          />
        )}
        {del && (
          <Modal
            title={`Delete ${del.name}?`}
            sub="Analyses keep their own copy of the vehicle settings, so their results do not change."
            onClose={() => setDel(null)}
            footer={
              <>
                <button type="button" className={btn} onClick={() => setDel(null)}>Cancel</button>
                <button
                  type="button"
                  className={`${btnPrimary} bg-danger hover:bg-danger`}
                  onClick={async () => {
                    await (await db()).delete("vehicles", del.id);
                    setDel(null);
                    await loadLibrary();
                  }}
                >
                  Delete
                </button>
              </>
            }
          >
            <p className="text-sm text-ink-2">This cannot be undone.</p>
          </Modal>
        )}
      </div>
    </AppShell>
  );
}

const CAPS: [string, () => boolean][] = [
  ["WebAssembly", () => typeof WebAssembly === "object"],
  ["Web Workers", () => typeof Worker === "function"],
  ["IndexedDB", () => typeof indexedDB === "object"],
  ["Folder access", () => "showDirectoryPicker" in window],
  ["Persistent storage", () => !!navigator.storage?.persist],
  ["Notifications", () => typeof Notification === "function"],
];
export const REQUIRED_CAPS = ["WebAssembly", "Web Workers", "IndexedDB"];

export function SettingsPage() {
  const [s, setS] = useState<Settings | null>(null);
  const [list, reload] = useAnalyses();
  const dbSt = useDbStatus();
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [wipe, setWipe] = useState(false);
  useEffect(() => {
    void getSettings().then(setS).catch(() => {});
    void navigator.storage?.estimate?.().then((e) => setUsage({ used: e.usage ?? 0, quota: e.quota ?? 0 }));
    void navigator.storage?.persisted?.().then(setPersisted);
  }, [list]);
  const update = async (p: Partial<Settings>) => {
    const n = { ...s!, ...p };
    setS(n);
    setFormatPrefs(n);
    applyTheme(n.theme);
    await putSettings(n);
    useSetup.setState({ settings: n });
  };
  const total = list.reduce((a, b) => a + b.storageBytes, 0);
  return (
    <AppShell crumbs={[{ label: "Settings" }]}>
      <div className="mx-auto flex max-w-[900px] flex-col gap-6">
        <h1 className="text-2xl font-bold tracking-[-0.4px]">Settings</h1>
        <DbBanner />
        {!s && !dbSt.blocked && !dbSt.error && <p className="text-sm text-ink-2">Loading settings…</p>}
        {s && (
          <>
            <section className={card}>
              <h2 className="mb-3 font-semibold">Appearance &amp; formatting</h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="text-sm">
                  <span className="text-ink-2">Theme</span>
                  <select className={`${input} mt-1`} value={s.theme} onChange={(e) => void update({ theme: e.target.value as Settings["theme"] })}>
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                    <option value="system">System</option>
                  </select>
                </label>
                <label className="text-sm">
                  <span className="text-ink-2">Number format</span>
                  <select className={`${input} mt-1`} value={s.numberFormat} onChange={(e) => void update({ numberFormat: e.target.value as Settings["numberFormat"] })}>
                    <option value="en">1,234.56 (US)</option>
                    <option value="id">1.234,56 (ID/EU)</option>
                  </select>
                </label>
                <label className="text-sm">
                  <span className="text-ink-2">Date format</span>
                  <select className={`${input} mt-1`} value={s.dateFormat} onChange={(e) => void update({ dateFormat: e.target.value as Settings["dateFormat"] })}>
                    <option value="dmy">12 Sep 2026</option>
                    <option value="iso">2026-09-12</option>
                  </select>
                </label>
              </div>
            </section>
            <section className={card}>
              <h2 className="mb-3 font-semibold">Processing &amp; defaults</h2>
              <label className="block text-sm">
                Memory budget for processing: <strong>{s.memoryBudgetMb.toLocaleString("en-US")} MB</strong>
                <input type="range" min={500} max={3000} step={100} value={s.memoryBudgetMb} onChange={(e) => void update({ memoryBudgetMb: Number(e.target.value) })} className="mt-2 w-full accent-[var(--color-primary)]" />
                <span className="text-xs text-ink-2">The app stops a run before it goes far above this. Default 1,000 MB.</span>
              </label>
              <div className="mt-4 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
                <label className="text-sm">
                  <span className="text-ink-2">Default detail level</span>
                  <select className={`${input} mt-1`} value={s.defaultResampleMs} onChange={(e) => void update({ defaultResampleMs: Number(e.target.value) })}>
                    <option value={0}>Standard · 1 s (Auto)</option>
                    <option value={100}>High detail · 100 ms</option>
                    <option value={1000}>1 s fixed</option>
                    <option value={5000}>5 s</option>
                  </select>
                </label>
                <div className="flex flex-col justify-center gap-2 text-sm">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={s.defaultSplitByDay} onChange={(e) => void update({ defaultSplitByDay: e.target.checked })} className="accent-[var(--color-primary)]" />
                    Split report by day by default
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={s.defaultKeepRaw} onChange={(e) => void update({ defaultKeepRaw: e.target.checked })} className="accent-[var(--color-primary)]" />
                    Keep raw frames by default
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={s.notify} onChange={(e) => void update({ notify: e.target.checked })} className="accent-[var(--color-primary)]" />
                    Notify when done by default
                  </label>
                </div>
              </div>
            </section>
          </>
        )}
        <section className={card}>
          <h2 className="mb-3 font-semibold">Storage</h2>
          {usage && (
            <>
              <p className="text-sm">
                {fmtBytes(usage.used)} of {fmtBytes(usage.quota)} used in this browser
              </p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-subtle">
                <div className={`h-full ${usage.used / usage.quota > 0.8 ? "bg-warning" : "bg-accent"}`} style={{ width: `${Math.max(1, (usage.used / usage.quota) * 100)}%` }} />
              </div>
              {usage.used / usage.quota > 0.8 && (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-warning-text"><AlertTriangle size={13} aria-hidden="true" /> Storage is almost full. Delete raw frames or old analyses.</p>
              )}
            </>
          )}
          <p className="mt-2 text-xs text-ink-2">
            Analyses: {fmtBytes(total)} · {persisted ? "Storage is persistent." : "The browser may clear this data when space is low."}{" "}
            {!persisted && (
              <button type="button" className="text-primary hover:underline" onClick={() => navigator.storage.persist().then(setPersisted)}>
                Ask to keep it
              </button>
            )}
          </p>
          <table className="mt-4 w-full text-sm">
            <tbody>
              {list.map((a) => (
                <tr key={a.id} className="border-t border-line">
                  <td className="py-2">{a.name}</td>
                  <td className="py-2 text-right text-ink-2 tabular">{fmtBytes(a.storageBytes)}</td>
                  <td className="py-2 pl-4 text-right">
                    <button
                      type="button"
                      className={btn}
                      onClick={async () => {
                        await deleteAnalysis(a.id);
                        reload();
                        window.dispatchEvent(new Event("cbw:storage"));
                      }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className={`${btn} mt-4 border-danger/40 text-danger`} onClick={() => setWipe(true)}>
            Delete all local data
          </button>
        </section>
        <section className={card}>
          <h2 className="mb-3 font-semibold">About</h2>
          <p className="text-sm">Version {APP_VERSION}</p>
          <ul className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">
            {CAPS.map(([name, test]) => (
              <li key={name} className="flex items-center gap-2">
                {test() ? <CheckCircle2 size={15} className="text-success" aria-label="Available" /> : <XCircle size={15} className="text-danger" aria-label="Not available" />}
                {name}
              </li>
            ))}
          </ul>
        </section>
        {wipe && (
          <Modal
            title="Delete all local data?"
            sub="Analyses, vehicles, templates, saved DBC files, and settings are removed from this browser."
            onClose={() => setWipe(false)}
            footer={
              <>
                <button type="button" className={btn} onClick={() => setWipe(false)}>Cancel</button>
                <button
                  type="button"
                  className={`${btnPrimary} bg-danger hover:bg-danger`}
                  onClick={async () => {
                    const d = await db();
                    for (const st of ["analyses", "blobs", "vehicles", "templates", "dashboards", "dbcs", "exports", "settings"] as const) await d.clear(st);
                    location.href = "/";
                  }}
                >
                  Delete everything
                </button>
              </>
            }
          >
            <p className="text-sm text-ink-2">This cannot be undone.</p>
          </Modal>
        )}
      </div>
    </AppShell>
  );
}

export function missingCaps(): string[] {
  return CAPS.filter(([n, t]) => REQUIRED_CAPS.includes(n) && !t()).map(([n]) => n);
}

export function Unsupported({ missing }: { missing: string[] }) {
  return (
    <div className="grid min-h-screen place-items-center p-6">
      <div className={`${card} w-[520px] text-center`}>
        <h1 className="text-xl font-semibold">This browser can't run the local engine</h1>
        <ul className="mx-auto mt-4 w-64 space-y-1.5 text-left text-sm">
          {CAPS.filter(([n]) => REQUIRED_CAPS.includes(n)).map(([n]) => (
            <li key={n} className="flex items-center gap-2">
              {missing.includes(n) ? <XCircle size={15} className="text-danger" aria-hidden="true" /> : <CheckCircle2 size={15} className="text-success" aria-hidden="true" />}
              {n} {missing.includes(n) && <span className="text-xs text-ink-2">— not available</span>}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-ink-2">Use the latest Chrome or Edge on a desktop computer.</p>
      </div>
    </div>
  );
}

