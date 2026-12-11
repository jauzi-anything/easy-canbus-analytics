// Exports tab (F27, FR-52): export history with file trees.
import { ChevronDown, Download, FileArchive, FileSpreadsheet, FileText, Folder, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { bus } from "../../core/bus";
import { db } from "../../core/db";
import type { AnalysisRecord, ExportRecord } from "../../core/model";
import { fmtBytes } from "../../ui/format";
import { Badge, btn, btnPrimary, card } from "../../ui/kit";

const SHEETS: [string, string][] = [
  ["Info", "settings and data quality"],
  ["Summary", "avg, min, max, samples per signal"],
  ["Efficiency_Daily", "main efficiency report"],
  ["Efficiency_PerFile", "rough numbers per file"],
  ["TimeSeries", "values per time step"],
  ["Raw Data", "every frame at its original timestamp"],
];

const iconFor = (p: string) =>
  p.endsWith(".xlsx") ? <FileSpreadsheet size={14} className="text-success" /> : p.endsWith(".zip") ? <FileArchive size={14} className="text-accent" /> : <FileText size={14} className="text-ink-2" />;

export default function ExportsTab({ rec, onExport }: { rec: AnalysisRecord; onExport: () => void }) {
  const [list, setList] = useState<ExportRecord[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    void db()
      .then((d) => d.getAllFromIndex("exports", "byAnalysis", rec.id))
      .then((l) => {
        const s = l.sort((a, b) => b.createdAt - a.createdAt);
        setList(s);
        setOpen((o) => o ?? s[0]?.id ?? null);
      });
    return bus.on("export.completed", () => setN((x) => x + 1));
  }, [rec.id, n]);

  return (
    <div className="grid gap-5 xl:grid-cols-3">
      <section className={`${card} xl:col-span-2`}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Export history</h2>
          <button type="button" className={btnPrimary} onClick={onExport}>
            <Download size={14} aria-hidden="true" /> New export
          </button>
        </div>
        {!list.length && <p className="text-sm text-ink-2">No exports yet. Use Export to create the Excel report, charts, and CSV files.</p>}
        <ul className="divide-y divide-line">
          {list.map((x) => (
            <li key={x.id} className="py-3">
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" aria-expanded={open === x.id} onClick={() => setOpen(open === x.id ? null : x.id)} className="flex items-center gap-2 text-sm font-medium">
                  <ChevronDown size={15} className={open === x.id ? "" : "-rotate-90"} aria-hidden="true" />
                  {new Date(x.createdAt).toLocaleString("en-GB")}
                </button>
                {x.contents.map((c) => <Badge key={c} tone="neutral">{c}</Badge>)}
                {x.status !== "completed" && <Badge tone="warn">With notes</Badge>}
                <span className="text-sm text-ink-2 tabular">{fmtBytes(x.bytes)}</span>
                <span className="ml-auto flex gap-2">
                  <button type="button" className={btn} onClick={onExport} title="Exports are saved where you chose. Run the export again to get the files.">
                    Download again
                  </button>
                  <button
                    type="button"
                    className={btn}
                    aria-label="Delete from history"
                    onClick={async () => {
                      await (await db()).delete("exports", x.id);
                      setN((v) => v + 1);
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </span>
              </div>
              {open === x.id && (
                <ul className="mt-3 rounded-lg border border-line bg-page p-3 font-mono text-xs">
                  {x.files.map((f) => {
                    const depth = f.path.split("/").length - 2;
                    const name = f.path.split("/").pop();
                    return (
                      <li key={f.path} className="flex items-center gap-2 py-0.5" style={{ paddingLeft: depth * 16 }}>
                        {depth > 0 && <Folder size={12} className="text-ink-3" aria-hidden="true" />}
                        {iconFor(f.path)}
                        <span className="flex-1">{depth > 0 ? `${f.path.split("/").slice(1, -1).join("/")}/` : ""}{name}</span>
                        <span className="text-ink-2">{fmtBytes(f.bytes)}</span>
                      </li>
                    );
                  })}
                  {x.notes.map((t) => <li key={t} className="mt-2 font-sans text-warning-text">{t}</li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section className={`${card} self-start`}>
        <h2 className="mb-3 font-semibold">Inside the Excel report</h2>
        <dl className="space-y-2 text-sm">
          {SHEETS.map(([k, v]) => (
            <div key={k}>
              <dt className="font-mono text-xs font-medium">{k}</dt>
              <dd className="text-ink-2">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
