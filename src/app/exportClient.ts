// Command bus to the export worker (created on first export, lazy). Shows the progress toast from events.
import { create } from "zustand";
import { bus } from "../core/bus";
import type { EngineEvent, ExportCommand } from "../core/events";

let worker: Worker | null = null;

export function sendExport(cmd: ExportCommand): void {
  if (!worker) {
    worker = new Worker(new URL("../export/worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (ev: MessageEvent<EngineEvent>) => bus.publish(ev.data);
  }
  worker.postMessage(cmd);
}

export interface Toast {
  id: string;
  kind: "progress" | "ok" | "error" | "info";
  text: string;
  pct?: number;
  exportId?: string;
}

export const useToasts = create<{ toasts: Toast[] }>(() => ({ toasts: [] }));
export const pushToast = (t: Toast) => useToasts.setState((s) => ({ toasts: [...s.toasts.filter((x) => x.id !== t.id), t] }));
export const dropToast = (id: string) => useToasts.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }));

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

bus.on("export.started", (e) => pushToast({ id: e.payload.exportId, kind: "progress", text: "Preparing export…", pct: 0, exportId: e.payload.exportId }));
bus.on("export.progressed", (e) =>
  pushToast({ id: e.payload.exportId, kind: "progress", text: e.payload.label || "Building files…", pct: e.payload.total ? (e.payload.done / e.payload.total) * 100 : 0, exportId: e.payload.exportId }),
);
bus.on("export.completed", (e) => {
  if (e.payload.zip) save(e.payload.zip, e.payload.zipName ?? "export.zip");
  const n = e.payload.files.length;
  pushToast({ id: e.payload.exportId, kind: e.payload.status === "completed" ? "ok" : "info", text: e.payload.status === "completed" ? `Export saved: ${n} files.` : `Export saved with notes: ${e.payload.notes.join(" ")}` });
  setTimeout(() => dropToast(e.payload.exportId), 8000);
  window.dispatchEvent(new Event("cbw:storage"));
});
bus.on("export.failed", (e) => pushToast({ id: e.payload.exportId, kind: "error", text: `Export failed: ${e.payload.message}` }));
bus.on("export.cancelled", (e) => {
  pushToast({ id: e.payload.exportId, kind: "info", text: "Export cancelled. No partial files were kept." });
  setTimeout(() => dropToast(e.payload.exportId), 5000);
});
