// Analysis page: processing (F17), outcomes (F18-F21), and the report tabs (F00, F22-F27).
import { AlertTriangle, Bus, Calendar, CheckCircle2, ChevronDown, Circle, Clock, Download, FileText, Loader2, Octagon, RotateCw, SlidersHorizontal, X, XCircle } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, NavLink, useBlocker, useNavigate, useParams } from "react-router";
import { useAnalysis } from "../../app/analysisData";
import { send } from "../../app/engineClient";
import { percent, useRuns, type LiveRun } from "../../app/runStore";
import { patchSetup, useSetup } from "../../app/setupStore";
import { deleteAnalysis, db } from "../../core/db";
import { env } from "../../core/events";
import type { AnalysisRecord } from "../../core/model";
import { AppShell } from "../../ui/appShell";
import { fmtDateRange, fmtInt } from "../../ui/format";
import { Badge, Modal, btn, btnPrimary, card, input } from "../../ui/kit";
import type { InspectSlice } from "./SignalsTab";
import Overview from "./Overview";

const EfficiencyTab = lazy(() => import("./EfficiencyTab"));
const EnergyTab = lazy(() => import("./EnergyTab"));
const SignalsTab = lazy(() => import("./SignalsTab"));
const BriefingTab = lazy(() => import("./BriefingTab"));
const QualityTab = lazy(() => import("./QualityTab"));
const ExportsTab = lazy(() => import("./ExportsTab"));
const ExportDialog = lazy(() => import("./ExportDialog"));

const TABS = [
  ["overview", "Overview"],
  ["efficiency", "Efficiency"],
  ["energy", "Energy"],
  ["signals", "Signals"],
  ["briefing", "Briefing"],
  ["quality", "Data quality"],
  ["exports", "Exports"],
] as const;

const fmtSec = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export default function Analysis() {
  const { id = "", tab = "overview" } = useParams();
  const { rec, reload } = useAnalysis(id);
  const live = useRuns((s) => s.runs[id]);
  const crumbs = [{ label: "Analyses", to: "/analyses" }, { label: rec?.name ?? live?.name ?? "Analysis" }];

  if (live && (live.status === "running" || !rec)) {
    if (live.status === "running") return <AppShell crumbs={crumbs}><Processing run={live} /></AppShell>;
    return <AppShell crumbs={crumbs}><Outcome run={live} rec={rec ?? null} /></AppShell>;
  }
  if (rec === undefined) return <AppShell crumbs={crumbs}><p className="text-ink-2">Loading…</p></AppShell>;
  if (rec === null)
    return (
      <AppShell crumbs={crumbs}>
        <div className="mx-auto max-w-md pt-20 text-center">
          <h1 className="text-xl font-semibold">Analysis not found</h1>
          <p className="mt-2 text-ink-2">It may have been deleted, or it was saved in another browser.</p>
          <Link to="/analyses" className={`${btnPrimary} mt-6`}>
            Go to analyses
          </Link>
        </div>
      </AppShell>
    );
  if (rec.status === "running")
    return (
      <AppShell crumbs={crumbs}>
        <Outcome run={{ id: rec.id, name: rec.name, status: "failed", reason: "Interrupted: the tab was closed or reloaded while processing." } as LiveRun} rec={rec} />
      </AppShell>
    );
  if (rec.status !== "completed" && rec.status !== "completed_notes")
    return <AppShell crumbs={crumbs}><Outcome run={{ id: rec.id, name: rec.name, status: rec.status, reason: rec.statusReason } as LiveRun} rec={rec} /></AppShell>;

  return (
    <AppShell crumbs={crumbs}>
      <Report rec={rec} tab={tab} reload={reload} />
    </AppShell>
  );
}

function Report({ rec, tab, reload }: { rec: AnalysisRecord; tab: string; reload: () => void }) {
  const navigate = useNavigate();
  const [day, setDay] = useState<string | null>(null);
  const [inspect, setInspect] = useState<InspectSlice | null>(null);
  const [exporting, setExporting] = useState(false);
  const [menu, setMenu] = useState(false);
  const [rename, setRename] = useState(false);
  const [del, setDel] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const dr = rec.days.length ? fmtDateRange(rec.days[0], rec.days.at(-1)!) : "";
  const showDays = tab !== "quality" && tab !== "exports" && rec.days.length > 1;
  const onInspect = (d: string, range: [number, number]) => {
    setDay(d);
    setInspect((prev) => ({ day: d, range, nonce: (prev?.nonce ?? 0) + 1 }));
    navigate(`/analyses/${rec.id}/signals`);
  };

  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex flex-wrap items-center gap-3 text-2xl font-bold tracking-[-0.4px]">
            {rec.name}
            {rec.status === "completed" ? (
              <Badge tone="ok">
                <CheckCircle2 size={12} aria-hidden="true" /> Completed
              </Badge>
            ) : (
              <Badge tone="warn">
                <AlertTriangle size={12} aria-hidden="true" /> Completed with notes ({rec.notes.length})
              </Badge>
            )}
          </h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2">
            <span className="flex items-center gap-1.5"><Bus size={14} aria-hidden="true" />{rec.setup.vehicle.name} · {rec.setup.vehicle.capacityKwh} kWh</span>
            {dr && <span className="flex items-center gap-1.5"><Calendar size={14} aria-hidden="true" />{dr}</span>}
            <span className="flex items-center gap-1.5"><FileText size={14} aria-hidden="true" />{fmtInt(rec.input.files)} files</span>
            <span className="flex items-center gap-1.5"><SlidersHorizontal size={14} aria-hidden="true" />{rec.cols.length} signals</span>
            <span className="flex items-center gap-1.5"><Clock size={14} aria-hidden="true" />Processed in {fmtSec(rec.durationMs)}</span>
          </p>
        </div>
        <div className="relative flex gap-2">
          <button type="button" className={btnPrimary} onClick={() => setExporting(true)}>
            <Download size={16} aria-hidden="true" /> Export
          </button>
          <button
            type="button"
            className={btn}
            onClick={() => {
              patchSetup({ ...rec.setup });
              useSetup.setState({ modified: false });
              if (rec.dbc.sha256) send(env("dbc.useSaved", { sha256: rec.dbc.sha256 }));
              send(env("files.clear", {}));
              navigate("/new/files");
            }}
          >
            <RotateCw size={15} aria-hidden="true" /> Run again
          </button>
          <button type="button" className={btn} aria-label="More actions" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
            <ChevronDown size={16} />
          </button>
          {menu && (
            <div className="absolute right-0 top-11 z-20 w-40 rounded-lg border border-line bg-surface py-1 text-sm shadow-lg">
              <button type="button" className="block w-full px-3 py-2 text-left hover:bg-subtle" onClick={() => { setMenu(false); setRename(true); }}>
                Rename
              </button>
              <button type="button" className="block w-full px-3 py-2 text-left text-danger hover:bg-subtle" onClick={() => { setMenu(false); setDel(true); }}>
                Delete
              </button>
            </div>
          )}
        </div>
      </div>

      <nav aria-label="Report" className="flex gap-6 overflow-x-auto whitespace-nowrap border-b border-line text-sm">
        {TABS.map(([k, label]) => (
          <NavLink key={k} to={`/analyses/${rec.id}/${k}`} className={() => `-mb-px border-b-2 pb-2.5 ${tab === k ? "border-accent font-medium text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}>
            {label}
          </NavLink>
        ))}
      </nav>

      {rec.id === "sample" && (
        <div className="flex items-center justify-between gap-3 rounded-card border border-accent/30 bg-tint px-4 py-2.5 text-sm text-primary" role="status">
          <span>
            <strong>Sample report:</strong> synthetic 2-day EV route data for demonstration. Drop your own DBC and ASC files to analyze real logs.
          </span>
          <Link to="/" className="shrink-0 font-medium underline">Start your own</Link>
        </div>
      )}
      {rec.status === "completed_notes" && !dismissed && tab === "overview" && (
        <div className="flex items-start justify-between gap-3 rounded-card border border-warning/40 bg-warning-tint px-4 py-3 text-sm text-warning-text" role="status">
          <p className="flex gap-2">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              {rec.notes.join(" ")}{" "}
              <Link to={`/analyses/${rec.id}/quality`} className="font-medium underline">
                Review in Data quality
              </Link>
            </span>
          </p>
          <button type="button" aria-label="Dismiss" onClick={() => setDismissed(true)}>
            <X size={16} />
          </button>
        </div>
      )}

      {showDays && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Day">
          {(tab === "signals" ? rec.days : [null, ...rec.days]).map((d) => (
            <button
              key={d ?? "all"}
              type="button"
              aria-pressed={day === d || (tab === "signals" && !day && d === rec.days[0])}
              onClick={() => setDay(d)}
              className={`rounded-chip border px-3 py-1 text-[13px] ${day === d || (tab === "signals" && !day && d === rec.days[0]) ? "border-primary bg-primary text-white" : "border-line bg-surface hover:bg-subtle"}`}
            >
              {d ? `${Number(d.slice(8))} ${new Date(d).toLocaleString("en-US", { month: "short", timeZone: "UTC" })}` : "All days"}
            </button>
          ))}
        </div>
      )}

      <Suspense fallback={<div className={`${card} h-64 animate-pulse`} />}>
        {tab === "overview" && <Overview rec={rec} day={day} onDay={setDay} onInspect={onInspect} />}
        {tab === "efficiency" && <EfficiencyTab rec={rec} day={day} onExport={() => setExporting(true)} onInspect={onInspect} />}
        {tab === "energy" && <EnergyTab rec={rec} day={day} onDay={setDay} />}
        {tab === "signals" && <SignalsTab rec={rec} day={day ?? rec.days[0] ?? null} onDay={setDay} inspect={inspect} onReload={reload} />}
        {tab === "briefing" && <BriefingTab rec={rec} day={day} onReload={reload} />}
        {tab === "quality" && <QualityTab rec={rec} />}
        {tab === "exports" && <ExportsTab rec={rec} onExport={() => setExporting(true)} />}
        {exporting && <ExportDialog rec={rec} onClose={() => setExporting(false)} />}
      </Suspense>

      {rename && <Rename rec={rec} onClose={() => { setRename(false); reload(); }} />}
      {del && (
        <Modal
          title={`Delete ${rec.name}?`}
          sub="This removes its report and raw frames from this browser. Files you already exported are not affected."
          onClose={() => setDel(false)}
          footer={
            <>
              <button type="button" className={btn} onClick={() => setDel(false)}>Cancel</button>
              <button
                type="button"
                className={`${btnPrimary} bg-danger hover:bg-danger`}
                onClick={async () => {
                  await deleteAnalysis(rec.id);
                  window.dispatchEvent(new Event("cbw:storage"));
                  navigate("/analyses");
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
  );
}

function Rename({ rec, onClose }: { rec: AnalysisRecord; onClose: () => void }) {
  const [name, setName] = useState(rec.name);
  return (
    <Modal
      title="Rename analysis"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btn} onClick={onClose}>Cancel</button>
          <button
            type="button"
            className={btnPrimary}
            disabled={!name.trim()}
            onClick={async () => {
              await (await db()).put("analyses", { ...rec, name: name.trim() });
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <input className={input} value={name} onChange={(e) => setName(e.target.value)} aria-label="Analysis name" />
    </Modal>
  );
}

const STAGES: [LiveRun["stage"], string][] = [
  ["read", "Read and decode files"],
  ["combine", "Combine time series"],
  ["efficiency", "Calculate efficiency"],
  ["save", "Save report"],
];

function Processing({ run }: { run: LiveRun }) {
  const [confirm, setConfirm] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const notify = useRuns((s) => s.notify);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      currentLocation.pathname !== nextLocation.pathname && useRuns.getState().runs[run.id]?.status === "running",
  );
  const pct = percent(run);
  const cur = STAGES.findIndex(([k]) => k === run.stage);
  const left = run.stage === "read" && run.filesPerSec > 0 ? ((run.total - run.done) / run.filesPerSec) * 1000 : 0;
  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="flex items-center gap-3 text-2xl font-bold tracking-[-0.4px]">
            {run.name}
            <Badge tone="info">
              <Loader2 size={12} className="animate-spin" aria-hidden="true" /> Processing · {pct} %
            </Badge>
          </h1>
          <p className="mt-1 text-sm text-ink-2">{fmtInt(run.files)} files</p>
        </div>
        <button type="button" className={btn} onClick={() => setConfirm(true)}>Cancel</button>
      </div>
      <section className={`${card} overflow-hidden p-0`} aria-live="polite">
        <div className="h-1 bg-subtle" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${pct}%` }} />
        </div>
        <ol className="flex flex-col gap-1 p-5">
          {STAGES.map(([k, label], i) => {
            const state = i < cur ? "done" : i === cur ? "active" : "pending";
            return (
              <li key={k} className={`flex items-center justify-between rounded-lg px-3 py-2.5 ${state === "active" ? "border border-accent/30 bg-tint" : ""}`}>
                <span className="flex items-center gap-3 text-sm">
                  {state === "done" ? <CheckCircle2 size={18} className="text-success" aria-hidden="true" /> : state === "active" ? <Loader2 size={18} className="animate-spin text-accent" aria-hidden="true" /> : <Circle size={18} className="text-ink-3" aria-hidden="true" />}
                  <span>
                    {i + 1}. {label}
                    {state === "active" && k === "read" && (
                      <span className="block text-xs text-ink-2">
                        {fmtInt(run.done)} of {fmtInt(run.total)} files · {run.filesPerSec.toFixed(1)} files/s
                      </span>
                    )}
                  </span>
                </span>
                <span className="text-xs text-ink-2">{state === "pending" ? "Pending" : state === "done" ? fmtSec(run.stageTimes[k] ?? 0) : fmtSec(run.elapsedMs)}</span>
              </li>
            );
          })}
        </ol>
        <div className="flex flex-wrap items-center gap-6 border-t border-line px-6 py-3 text-sm">
          <span className="text-ink-2">Elapsed <strong className="font-medium text-ink tabular">{fmtSec(run.elapsedMs)}</strong></span>
          <span className="text-ink-2">Time left <strong className="font-medium text-ink tabular">{left ? `≈ ${fmtSec(left)}` : "—"}</strong></span>
          <span className="text-ink-2">Memory <strong className="font-medium text-ink tabular">{run.memMb} MB</strong></span>
          <button type="button" className="ml-auto text-sm text-ink-2 hover:text-ink" aria-expanded={showLog} onClick={() => setShowLog((v) => !v)}>
            {showLog ? "Hide log" : "Show log"}
          </button>
        </div>
        {showLog && <pre className="max-h-48 overflow-auto border-t border-line bg-page px-6 py-3 font-mono text-xs">{run.log.join("\n") || "…"}</pre>}
      </section>
      <div className="grid grid-cols-4 gap-4" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <div key={i} className={`${card} h-28 bg-subtle/40`} />)}
        <div className={`${card} col-span-3 grid h-56 place-items-center text-sm text-ink-2`}>Your report will appear here</div>
        <div className={`${card} h-56`} />
      </div>
      <div className="flex items-center justify-between rounded-card border border-line bg-surface px-4 py-3 text-sm">
        <span className="text-ink-2">Keep this tab open. Processing runs on this device.</span>
        <label className="flex items-center gap-2">
          Notify me when done
          <input
            type="checkbox"
            role="switch"
            checked={notify}
            className="h-4 w-8 accent-[var(--color-primary)]"
            onChange={async (e) => {
              const on = e.target.checked;
              if (on && typeof Notification !== "undefined" && Notification.permission === "default") await Notification.requestPermission();
              useRuns.setState({ notify: on && typeof Notification !== "undefined" && Notification.permission === "granted" });
            }}
          />
        </label>
      </div>
      {confirm && (
        <Modal
          title="Cancel this analysis?"
          sub="Progress will be lost. Your files are not changed."
          onClose={() => setConfirm(false)}
          footer={
            <>
              <button type="button" className={btn} onClick={() => setConfirm(false)}>Keep running</button>
              <button
                type="button"
                className={`${btnPrimary} bg-danger hover:bg-danger`}
                onClick={() => {
                  send(env("analysis.cancel", { analysisId: run.id }));
                  setConfirm(false);
                }}
              >
                Cancel analysis
              </button>
            </>
          }
        >
          <p className="text-sm text-ink-2">The analysis stops within a few seconds.</p>
        </Modal>
      )}
      {blocker.state === "blocked" && (
        <Modal
          title="Leave while processing?"
          sub="Processing is still running. Leaving this page will stop it."
          onClose={() => blocker.reset()}
          footer={
            <>
              <button type="button" className={btn} onClick={() => blocker.reset()}>Stay on page</button>
              <button
                type="button"
                className={`${btnPrimary} bg-danger hover:bg-danger`}
                onClick={() => {
                  send(env("analysis.cancel", { analysisId: run.id }));
                  blocker.proceed();
                }}
              >
                Stop and leave
              </button>
            </>
          }
        >
          <p className="text-sm text-ink-2">Partial results will not be saved.</p>
        </Modal>
      )}
    </div>
  );
}

function Outcome({ run, rec }: { run: LiveRun; rec: AnalysisRecord | null }) {
  const navigate = useNavigate();
  useEffect(() => {
    if ((run.status === "completed" || run.status === "completed_notes") && rec) navigate(`/analyses/${run.id}/overview`, { replace: true });
  }, [run.status, rec, run.id, navigate]);
  const copyLog = () => navigator.clipboard.writeText((rec?.log ?? run.log ?? []).join("\n"));
  const panel = (icon: React.ReactNode, title: string, text: string, body: React.ReactNode) => (
    <div className="mx-auto mt-10 max-w-[640px] rounded-card border border-line bg-surface p-8 text-center" role="status">
      <div className="mx-auto mb-3 grid place-items-center">{icon}</div>
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-ink-2">{text}</p>
      {body}
    </div>
  );
  if (run.status === "stopped")
    return panel(
      <Octagon size={36} className="text-danger" />,
      "Processing stopped for safety",
      "This browser tab was close to its memory limit, so the app stopped before the tab could crash. Your files were not changed.",
      <>
        <ul className="mx-auto mt-5 max-w-md space-y-2 text-left text-sm">
          {["Use the Efficiency report template (fewer signals)", "Choose a lower detail level", "Analyze fewer days at a time", "Close other browser tabs"].map((t) => (
            <li key={t} className="rounded-lg border border-line px-3 py-2">{t}</li>
          ))}
        </ul>
        <div className="mt-6 flex justify-center gap-2">
          <Link to="/new/review" className={btnPrimary}>Back to setup</Link>
          <button type="button" className={btn} onClick={copyLog}>Copy log</button>
        </div>
      </>,
    );
  if (run.status === "nodata")
    return panel(
      <AlertTriangle size={36} className="text-warning" />,
      "No data matched your selected signals",
      "The files were read, but none of the selected signals appeared in them.",
      <>
        <ul className="mx-auto mt-5 max-w-md list-disc space-y-1 pl-5 text-left text-sm text-ink-2">
          <li>The DBC does not match these logs</li>
          <li>The selected signals never appear in the logs</li>
          <li>The log files are empty or in an unsupported format</li>
        </ul>
        <div className="mt-6 flex justify-center gap-2">
          <Link to="/new/signals" className={btnPrimary}>Change signals</Link>
          <Link to="/new/files" className={btn}>Choose another DBC</Link>
        </div>
      </>,
    );
  if (run.status === "cancelled")
    return panel(
      <XCircle size={36} className="text-ink-3" />,
      `Analysis cancelled${run.atPercent !== undefined ? ` at ${run.atPercent} %` : ""}`,
      "Nothing was saved. Your files were not changed.",
      <div className="mt-6 flex justify-center gap-2">
        <Link to="/new/review" className={btnPrimary}>Run again</Link>
        <Link to="/new/settings" className={btn}>Edit setup</Link>
      </div>,
    );
  if (run.status === "failed")
    return panel(
      <XCircle size={36} className="text-danger" />,
      "The analysis could not finish",
      run.reason ?? "An unexpected error happened.",
      <div className="mt-6 flex justify-center gap-2">
        <Link to="/new/review" className={btnPrimary}>Back to setup</Link>
        <button type="button" className={btn} onClick={copyLog}>Copy log</button>
        {rec && (
          <button type="button" className={btn} onClick={async () => { await deleteAnalysis(rec.id); navigate("/analyses"); }}>
            Delete
          </button>
        )}
      </div>,
    );
  return <p className="text-ink-2">Loading…</p>;
}
