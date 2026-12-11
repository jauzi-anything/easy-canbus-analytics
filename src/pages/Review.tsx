// Step 4 · Review: F15 ready, F16 blocked (FR-28 to FR-30).
import { AlertCircle, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Link, Navigate, useNavigate } from "react-router";
import { send } from "../app/engineClient";
import { acquireEngineLock, useEngineLock } from "../app/engineLock";
import { patchSetup, setReturnTo, useSetup } from "../app/setupStore";
import { useApp } from "../app/store";
import { env } from "../core/events";
import { fmtDuration, fmtMb, fmtMs } from "../engine/estimate";
import { fmtBytes, fmtDateRange, fmtInt } from "../ui/format";
import { FlowLayout, btn, card } from "../ui/kit";

export function Gauge({ value, max }: { value: number; max: number }) {
  const r = 60;
  const frac = Math.min(value / max, 1);
  const over = value > max;
  const a = Math.PI * (1 - frac);
  const x = 70 + r * Math.cos(a);
  const y = 70 - r * Math.sin(a);
  return (
    <svg viewBox="0 0 140 80" className="mx-auto h-24 w-44" aria-hidden="true">
      <path d="M10 70 A60 60 0 0 1 130 70" fill="none" stroke="#E7E8EC" strokeWidth="10" strokeLinecap="round" />
      <path d={`M10 70 A60 60 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`} fill="none" stroke={over ? "#DC2626" : frac > 0.5 ? "#D97706" : "#16A34A"} strokeWidth="10" strokeLinecap="round" />
    </svg>
  );
}

export default function Review() {
  const { setup, estimate: est, catalog, settings } = useSetup();
  const intake = useApp((s) => s.intake);
  const busyInOtherTab = useEngineLock((s) => s.busyInOtherTab);
  const navigate = useNavigate();
  if (!catalog.length) return <Navigate to="/new/files" replace />;

  const logs = intake.logs;
  const bad = est?.level === "bad";
  const msgCount = new Set(setup.signalKeys.map((k) => catalog.find((s) => s.key === k)?.msgName)).size;
  const rows: [string, string, string][] = [
    ["Name", setup.name, "/new/settings"],
    ["Vehicle", `${setup.vehicle.name} · ${setup.vehicle.capacityKwh} kWh`, "/new/settings"],
    ["Files", logs ? `${fmtInt(est?.files ?? logs.files)} files · ${fmtBytes(logs.bytes)} · ${logs.days.length ? fmtDateRange(logs.days[0].date, logs.days.at(-1)!.date) : ""}` : "—", "/new/files"],
    ["Signals", `${setup.signalKeys.length} signals · ${msgCount} messages`, "/new/signals"],
    ["Detail", setup.resampleMs ? fmtMs(setup.resampleMs) : "Standard · 1 s", "/new/settings"],
    ["Calculations", setup.doEff ? (setup.doBreakdown ? "Efficiency and energy breakdown" : "Efficiency") : "Signals only", "/new/settings"],
    ["Report", setup.splitByDay ? "Split by day" : "One report", "/new/settings"],
  ];
  if (setup.maxDays) rows.push(["Days", `First ${setup.maxDays} day${setup.maxDays > 1 ? "s" : ""} only`, "/new/settings"]);

  const run = async () => {
    const analysisId = crypto.randomUUID();
    if (!(await acquireEngineLock(analysisId))) return;
    setReturnTo(null);
    send(env("analysis.run", { analysisId, setup, budgetMb: settings.memoryBudgetMb }));
    navigate(`/analyses/${analysisId}`);
  };

  return (
    <FlowLayout
      step={4}
      back="/new/settings"
      action="Run analysis"
      blocker={busyInOtherTab ? "Processing in another tab" : !est ? "Estimating…" : bad ? "Too large for this browser. Apply a suggestion." : null}
      onAction={() => void run()}
      main={
        <div className="mx-auto flex max-w-[820px] flex-col gap-6">
          <h1 className="text-2xl font-bold tracking-[-0.4px]">Review and run</h1>
          <section className={card}>
            <h2 className="mb-2 text-lg font-semibold">Summary</h2>
            <dl>
              {rows.map(([k, v, to]) => (
                <div key={k} className="flex items-center justify-between border-t border-line py-3">
                  <div>
                    <dt className="text-xs text-ink-2">{k}</dt>
                    <dd className={`text-[15px] ${k === "Detail" && bad ? "flex items-center gap-1.5 text-warning-text" : ""}`}>
                      {k === "Detail" && bad && <AlertTriangle size={15} aria-hidden="true" />}
                      {v}
                    </dd>
                  </div>
                  <Link to={to} className="text-sm text-primary hover:underline">
                    Edit
                  </Link>
                </div>
              ))}
            </dl>
          </section>
        </div>
      }
      panel={
        <div className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">Feasibility check</h2>
          {est ? (
            <>
              <div className={`rounded-card border p-4 text-center ${bad ? "border-danger/30 bg-danger-tint" : "border-line"}`}>
                <Gauge value={est.memMb} max={settings.memoryBudgetMb} />
                <p className="text-lg font-semibold tabular">Memory ≈ {fmtMb(est.memMb)}</p>
                <p className="text-xs text-ink-2">of ≈ {fmtMb(settings.memoryBudgetMb)} available</p>
              </div>
              <p className="flex justify-between text-sm">
                <span className="text-ink-2">Estimated time</span>
                <span className="tabular">≈ {fmtDuration(est.secs)}</span>
              </p>
              {busyInOtherTab && (
                <p className="flex gap-2 rounded-lg bg-warning-tint p-3 text-[13px] text-warning-text" role="alert">
                  <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
                  Processing in another tab. Wait until it finishes before starting a new analysis.
                </p>
              )}
              {bad ? (
                <>
                  <p className="flex gap-2 rounded-lg bg-danger-tint p-3 text-[13px] text-danger" role="alert">
                    <AlertCircle size={16} className="shrink-0" aria-hidden="true" />
                    Too large for this browser. {est.reasons.join(" ")}
                  </p>
                  {est.suggestions.map((s) => (
                    <div key={s.label} className="flex items-center justify-between gap-2 rounded-lg border border-line p-3 text-[13px]">
                      <span>
                        {s.label} · fits, ≈ {fmtDuration(s.secs)}
                      </span>
                      <button type="button" className={btn} onClick={() => patchSetup(s.resampleMs ? { resampleMs: s.resampleMs } : { maxDays: s.maxDays ?? null })}>
                        Apply
                      </button>
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <p className="flex items-center gap-2 rounded-lg bg-success-tint p-3 text-[13px] text-success-text">
                    <CheckCircle2 size={16} aria-hidden="true" /> Ready to run on this device
                  </p>
                  <p className="text-xs text-ink-2">Keep this tab open while it runs. You can use other tabs.</p>
                </>
              )}
            </>
          ) : (
            <p className="text-sm text-ink-2">Estimating…</p>
          )}
        </div>
      }
    />
  );
}
