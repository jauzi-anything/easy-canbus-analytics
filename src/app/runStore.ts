// Live state of running analyses, derived from events. Also sets the tab title, the leave warning,
// and the optional browser notification (FR-31, FR-33, FR-34). No polling.
import { create } from "zustand";
import { bus } from "../core/bus";
import type { Stage } from "../core/events";
import type { AnalysisStatus } from "../core/model";
import { releaseEngineLock } from "./engineLock";

export interface LiveRun {
  id: string;
  name: string;
  files: number;
  status: AnalysisStatus | "cancelled";
  stage: Stage;
  done: number;
  total: number;
  elapsedMs: number;
  filesPerSec: number;
  memMb: number;
  log: string[];
  reason?: string;
  atPercent?: number;
  peakMb?: number;
  notes: string[];
  stageTimes: Partial<Record<Stage, number>>;
}

interface RunState {
  runs: Record<string, LiveRun>;
  notify: boolean;
}

export const useRuns = create<RunState>(() => ({ runs: {}, notify: false }));

const patch = (id: string, p: Partial<LiveRun>) =>
  useRuns.setState((s) => (s.runs[id] ? { runs: { ...s.runs, [id]: { ...s.runs[id], ...p } } } : s));

export const runningId = () => Object.values(useRuns.getState().runs).find((r) => r.status === "running")?.id ?? null;

const baseTitle = "CANBus Processor";
function title(r?: LiveRun) {
  document.title = r && r.status === "running" ? `${percent(r)}% · ${r.name}` : baseTitle;
}

export function percent(r: LiveRun): number {
  const order: Stage[] = ["read", "combine", "efficiency", "save"];
  const w = [0.9, 0.04, 0.03, 0.03];
  const i = order.indexOf(r.stage);
  const within = r.total ? r.done / r.total : 0;
  return Math.min(99, Math.round((w.slice(0, i).reduce((a, b) => a + b, 0) + w[i] * within) * 100));
}

function notifyDone(r: LiveRun, text: string) {
  if (!useRuns.getState().notify || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  if (document.visibilityState === "visible") return;
  new Notification(`${r.name}: ${text}`, { body: "CANBus Processor", tag: r.id });
}

bus.on("analysis.started", (e) => {
  const p = e.payload;
  useRuns.setState((s) => ({
    runs: {
      ...s.runs,
      [p.analysisId]: { id: p.analysisId, name: p.name, files: p.files, status: "running", stage: "read", done: 0, total: p.files, elapsedMs: 0, filesPerSec: 0, memMb: 0, log: [], notes: [], stageTimes: {} },
    },
  }));
});
bus.on("analysis.progressed", (e) => {
  const p = e.payload;
  const r = useRuns.getState().runs[p.analysisId];
  if (!r) return;
  const stageTimes = { ...r.stageTimes };
  if (p.stage !== r.stage) stageTimes[r.stage] = p.elapsedMs;
  patch(p.analysisId, { stage: p.stage, done: p.done, total: p.total, elapsedMs: p.elapsedMs, filesPerSec: p.filesPerSec || r.filesPerSec, memMb: p.memMb, stageTimes });
  title(useRuns.getState().runs[p.analysisId]);
});
bus.on("analysis.noteAdded", (e) => {
  const r = useRuns.getState().runs[e.payload.analysisId];
  if (r) patch(r.id, { log: [...r.log, `${new Date(e.ts).toLocaleTimeString("en-GB")} ${e.payload.text}`] });
});
const end = (id: string, p: Partial<LiveRun>, msg: string) => {
  releaseEngineLock(id);
  patch(id, p);
  const r = useRuns.getState().runs[id];
  title();
  if (r) notifyDone(r, msg);
};
bus.on("analysis.completed", (e) => end(e.payload.analysisId, { status: e.payload.status, notes: e.payload.notes }, "analysis finished"));
bus.on("analysis.noData", (e) => end(e.payload.analysisId, { status: "nodata", reason: e.payload.reason }, "no data matched"));
bus.on("analysis.stopped", (e) => end(e.payload.analysisId, { status: "stopped", reason: e.payload.reason, atPercent: e.payload.atPercent, peakMb: e.payload.peakMb }, "stopped for safety"));
bus.on("analysis.cancelled", (e) => end(e.payload.analysisId, { status: "cancelled", atPercent: e.payload.atPercent }, "cancelled"));
bus.on("analysis.failed", (e) => {
  const id = e.payload.analysisId;
  if (!useRuns.getState().runs[id]) {
    useRuns.setState((s) => ({
      runs: { ...s.runs, [id]: { id, name: "Analysis", files: 0, status: "failed", stage: "read", done: 0, total: 0, elapsedMs: 0, filesPerSec: 0, memMb: 0, log: [], notes: [], stageTimes: {} } },
    }));
  }
  end(id, { status: "failed", reason: e.payload.message }, "failed");
});

// Warn before the tab closes while an analysis runs (FR-33).
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (ev) => {
    if (runningId()) {
      ev.preventDefault();
      ev.returnValue = "";
    }
  });
}
