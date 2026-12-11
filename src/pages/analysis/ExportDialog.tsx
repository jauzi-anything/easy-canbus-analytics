// Export dialog (F26, FR-48, FR-49, CBW-BR-26, CBW-BR-27).
import { BarChart3, FileSpreadsheet, FileText, Rows3 } from "lucide-react";
import { useState } from "react";
import { shortDate, useGrid } from "../../app/analysisData";
import { sendExport } from "../../app/exportClient";
import { env, type ExportOptions } from "../../core/events";
import type { AnalysisRecord } from "../../core/model";
import { fmtBytes } from "../../ui/format";
import { Badge, Modal, btn, btnPrimary } from "../../ui/kit";

const hasDirPicker = typeof window !== "undefined" && "showDirectoryPicker" in window;
const hasSavePicker = typeof window !== "undefined" && "showSaveFilePicker" in window;
const ZIP_BLOB_LIMIT = 2 * 1024 ** 3;

export default function ExportDialog({ rec, onClose }: { rec: AnalysisRecord; onClose: () => void }) {
  const grid = useGrid(rec);
  const [o, setO] = useState<ExportOptions>({ excel: true, charts: true, tsCsv: false, rawCsv: false, days: null, target: hasDirPicker ? "dir" : "zip" });
  const [error, setError] = useState("");
  const nb = grid?.bins.length ?? 0;
  const nc = rec.cols.length;
  const nDays = o.days ? o.days.length : rec.days.length;
  const dayFrac = rec.days.length ? nDays / rec.days.length : 1;
  const gridBytes = 8 * (3 + nb + 2 * nb * nc);
  const size = {
    excel: (nb * dayFrac * (nc + 2) * 9 + (rec.eff?.files.length ?? 0) * 200) * 0.35 + 20_000 * (nDays + 1),
    charts: nc * Math.max(nDays, 1) * 45_000,
    tsCsv: nb * dayFrac * (nc * 9 + 32) * 0.4,
    rawCsv: Math.max(rec.storageBytes - gridBytes, 0) * dayFrac * 0.6,
  };
  const total = (o.excel ? size.excel : 0) + (o.charts ? size.charts : 0) + (o.tsCsv ? size.tsCsv : 0) + (o.rawCsv ? size.rawCsv : 0);
  const any = o.excel || o.charts || o.tsCsv || o.rawCsv;
  const tooBigForZip = o.target === "zip" && !hasSavePicker && total > ZIP_BLOB_LIMIT;

  const items: { k: keyof typeof size; title: string; desc: string; icon: React.ReactNode; disabled?: string }[] = [
    { k: "excel", title: "Excel report", desc: "Summary, daily and per-file efficiency, time series. One workbook per day and an all-days summary.", icon: <FileSpreadsheet size={18} /> },
    { k: "charts", title: "Charts (PNG)", desc: "One chart per signal per day, report style, in a ZIP.", icon: <BarChart3 size={18} /> },
    { k: "tsCsv", title: "Time-series CSV", desc: "Values per time step at the chosen detail level.", icon: <FileText size={18} /> },
    { k: "rawCsv", title: "Raw data CSV", desc: "Every CAN frame at its original timestamp.", icon: <Rows3 size={18} />, disabled: rec.hasRaw ? undefined : "Not available: raw frames were not kept for this analysis (Settings > Advanced)." },
  ];

  const run = async () => {
    setError("");
    const exportId = crypto.randomUUID();
    try {
      if (o.target === "dir") {
        const dir = await (window as unknown as { showDirectoryPicker(o: object): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({ mode: "readwrite" });
        sendExport(env("export.run", { exportId, analysisId: rec.id, options: o, dir }));
      } else if (hasSavePicker && total > 50 * 1024 ** 2) {
        const file = await (window as unknown as { showSaveFilePicker(o: object): Promise<FileSystemFileHandle> }).showSaveFilePicker({
          suggestedName: `CAN_Result_${rec.name.replace(/[^\w-]+/g, "_")}.zip`,
          types: [{ description: "ZIP archive", accept: { "application/zip": [".zip"] } }],
        });
        sendExport(env("export.run", { exportId, analysisId: rec.id, options: o, file }));
      } else {
        sendExport(env("export.run", { exportId, analysisId: rec.id, options: o }));
      }
      onClose();
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    }
  };

  return (
    <Modal
      title="Export report"
      sub="Files are generated on this device."
      width={640}
      onClose={onClose}
      footer={
        <>
          <span className="mr-auto text-sm">Total ≈ {fmtBytes(total)}</span>
          <button type="button" className={btn} onClick={onClose}>Cancel</button>
          <button type="button" className={btnPrimary} disabled={!any || tooBigForZip || !grid} onClick={run}>Export</button>
        </>
      }
    >
      <p className="mb-2 text-sm font-medium">What to export</p>
      <div className="flex flex-col gap-2">
        {items.map((it) => {
          const on = o[it.k] && !it.disabled;
          return (
            <label key={it.k} className={`flex gap-3 rounded-lg border p-3 ${on ? "border-accent bg-tint" : "border-line"} ${it.disabled ? "opacity-60" : "cursor-pointer"}`}>
              <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--color-primary)]" disabled={!!it.disabled} checked={on} onChange={(e) => setO({ ...o, [it.k]: e.target.checked })} />
              <span className="text-accent">{it.icon}</span>
              <span className="flex-1">
                <span className="flex items-center gap-2 text-sm font-medium">
                  {it.title} {it.k === "rawCsv" && size.rawCsv > 500 * 1024 ** 2 && <Badge tone="warn">Large</Badge>}
                </span>
                <span className="block text-xs text-ink-2">{it.disabled ?? it.desc}</span>
              </span>
              <span className="text-xs text-ink-2 tabular">≈ {fmtBytes(size[it.k])}</span>
            </label>
          );
        })}
      </div>
      {rec.days.length > 1 && (
        <>
          <p className="mb-2 mt-5 text-sm font-medium">Days</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={!o.days} onClick={() => setO({ ...o, days: null })} className={`rounded-chip border px-3 py-1 text-[13px] ${!o.days ? "border-primary bg-primary text-white" : "border-line"}`}>
              All days
            </button>
            {rec.days.map((d) => {
              const on = !!o.days?.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    const cur = o.days ?? [];
                    const next = on ? cur.filter((x) => x !== d) : [...cur, d];
                    setO({ ...o, days: next.length ? next.sort() : null });
                  }}
                  className={`rounded-chip border px-3 py-1 text-[13px] ${on ? "border-primary bg-primary text-white" : "border-line"}`}
                >
                  {shortDate(d)}
                </button>
              );
            })}
          </div>
        </>
      )}
      <p className="mb-2 mt-5 text-sm font-medium">Save as</p>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <label className={`flex items-center gap-2 rounded-lg border p-3 ${o.target === "dir" ? "border-accent bg-tint" : "border-line"} ${hasDirPicker ? "cursor-pointer" : "opacity-60"}`} title={hasDirPicker ? "" : "Not available in this browser"}>
          <input type="radio" name="target" disabled={!hasDirPicker} checked={o.target === "dir"} onChange={() => setO({ ...o, target: "dir" })} className="accent-[var(--color-primary)]" />
          Save to a folder {hasDirPicker ? <Badge tone="info">Fastest</Badge> : <span className="text-xs text-ink-2">(not in this browser)</span>}
        </label>
        <label className={`flex cursor-pointer items-center gap-2 rounded-lg border p-3 ${o.target === "zip" ? "border-accent bg-tint" : "border-line"}`}>
          <input type="radio" name="target" checked={o.target === "zip"} onChange={() => setO({ ...o, target: "zip" })} className="accent-[var(--color-primary)]" />
          Download as ZIP
        </label>
      </div>
      {tooBigForZip && <p className="mt-3 text-xs text-danger">This export is larger than 2 GB. Use "Save to a folder" in Chrome or Edge, or export fewer days.</p>}
      {error && <p className="mt-3 text-xs text-danger">{error}</p>}
    </Modal>
  );
}
