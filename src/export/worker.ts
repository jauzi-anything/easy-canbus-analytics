// Export worker: builds files on this device and writes them to a folder or a ZIP (FR-48 to FR-51).
import { db } from "../core/db";
import { env, type EngineEvent, type ExportCommand } from "../core/events";
import type { ExportRecord } from "../core/model";
import { buildExport, Cancelled, DirSink, ZipSink } from "./build";

const port = self as unknown as { postMessage(e: EngineEvent): void; onmessage: ((ev: MessageEvent<ExportCommand>) => void) | null };
const emit = (e: EngineEvent) => port.postMessage(e);
const cancelled = new Set<string>();
let queue: Promise<void> = Promise.resolve();

port.onmessage = (ev) => {
  const cmd = ev.data;
  if (cmd.type === "export.cancel") {
    cancelled.add(cmd.payload.exportId);
    return;
  }
  queue = queue.then(async () => {
    const { exportId, analysisId, options, dir, file } = cmd.payload;
    let last = 0;
    emit(env("export.started", { exportId, analysisId, total: 1 }));
    try {
      const writable = file ? await file.createWritable() : null;
      const res = await buildExport(
        analysisId,
        options,
        (root) => (options.target === "dir" && dir ? new DirSink(dir, root) : new ZipSink(root, writable)),
        () => cancelled.has(exportId),
        (label, done, total) => {
          const now = Date.now();
          if (now - last < 250 && done < total) return;
          last = now;
          emit(env("export.progressed", { exportId, done, total, label }));
        },
      );
      const bytes = res.files.reduce((s, f) => s + f.bytes, 0);
      const status: ExportRecord["status"] = res.notes.some((n) => n.includes("failed")) ? "partial" : "completed";
      const rec: ExportRecord = {
        id: exportId,
        analysisId,
        createdAt: Date.now(),
        contents: [options.excel && "Excel", options.charts && "Charts", options.tsCsv && "Time-series CSV", options.rawCsv && "Raw data CSV"].filter(Boolean) as string[],
        bytes,
        files: res.files.map((f) => ({ path: `${res.rootName}/${f.path}`, bytes: f.bytes })),
        status,
        notes: res.notes,
      };
      await (await db()).put("exports", rec);
      emit(env("export.completed", { exportId, analysisId, files: rec.files, bytes, notes: res.notes, status, zip: res.zip ?? undefined, zipName: `${res.rootName}.zip` }));
    } catch (e) {
      if (e instanceof Cancelled) emit(env("export.cancelled", { exportId }));
      else emit(env("export.failed", { exportId, message: e instanceof Error ? e.message : String(e) }));
    }
  });
};
