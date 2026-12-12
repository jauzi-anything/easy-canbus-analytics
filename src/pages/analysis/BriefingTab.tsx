// Briefing tab: BI-style dashboard builder with templates, custom widgets, Present mode, and JSON export/import.
import { Download, Maximize2, Minimize2, Plus, Printer, RotateCcw, Save, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useGrid } from "../../app/analysisData";
import {
  BUILTIN_DASHBOARDS,
  cloneWidgets,
  defaultBriefing,
  listDashboardTemplates,
  saveAnalysisBriefing,
  saveDashboardTemplate,
} from "../../app/briefing";
import { dropToast, pushToast } from "../../app/exportClient";
import type { AnalysisBriefing, AnalysisRecord, DashboardTemplate, WidgetSpec, WidgetType } from "../../core/model";
import { BriefingWidgetCard } from "../../ui/briefingWidgets";
import { downloadBlob } from "../../ui/format";
import { Badge, Modal, btn, btnPrimary, input } from "../../ui/kit";

export default function BriefingTab({
  rec,
  day,
  onReload,
}: {
  rec: AnalysisRecord;
  day: string | null;
  onReload: () => void;
}) {
  const grid = useGrid(rec);
  const [templates, setTemplates] = useState<DashboardTemplate[]>(BUILTIN_DASHBOARDS);
  const [briefing, setBriefing] = useState<AnalysisBriefing>(() => defaultBriefing(rec));
  const [range, setRange] = useState<[number, number] | null>(null);
  const [present, setPresent] = useState(false);
  const [adding, setAdding] = useState(false);
  const [savingTpl, setSavingTpl] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void listDashboardTemplates().then(setTemplates);
  }, []);

  const persist = async (next: AnalysisBriefing) => {
    setBriefing(next);
    await saveAnalysisBriefing(rec, next);
    onReload();
  };

  const activeTpl = templates.find((t) => t.id === briefing.templateId) ?? null;

  const applyTpl = (id: string) => {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    void persist({ templateId: t.id, modified: false, widgets: cloneWidgets(t.widgets) });
  };

  const updateWidget = (id: string, patch: Partial<WidgetSpec>) => {
    const widgets = briefing.widgets.map((w) => (w.id === id ? { ...w, ...patch } : w));
    void persist({ ...briefing, modified: true, widgets });
  };

  const removeWidget = (id: string) => {
    void persist({ ...briefing, modified: true, widgets: briefing.widgets.filter((w) => w.id !== id) });
  };

  const moveWidget = (id: string, dir: -1 | 1) => {
    const idx = briefing.widgets.findIndex((w) => w.id === id);
    const to = idx + dir;
    if (idx < 0 || to < 0 || to >= briefing.widgets.length) return;
    const copy = [...briefing.widgets];
    const [item] = copy.splice(idx, 1);
    copy.splice(to, 0, item);
    void persist({ ...briefing, modified: true, widgets: copy });
  };

  const theDay = day ?? rec.days[0];
  const dayStart = theDay ? Date.parse(`${theDay}T00:00:00Z`) / 1000 : 0;
  const firstTs = grid && theDay ? (() => {
    const i = grid.bins.findIndex((b) => b >= dayStart * 1000);
    return i >= 0 ? grid.bins[i] / 1000 : dayStart;
  })() : dayStart;

  const exportLayout = () => {
    const payload = JSON.stringify({ name: activeTpl?.name ?? rec.name, widgets: briefing.widgets }, null, 2);
    downloadBlob(`${rec.name.replace(/\s+/g, "_")}_briefing_layout.json`, new Blob([payload], { type: "application/json" }));
  };

  const importLayout = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as { widgets?: WidgetSpec[] };
      if (!Array.isArray(parsed.widgets)) throw new Error("Invalid layout file");
      await persist({ templateId: null, modified: true, widgets: cloneWidgets(parsed.widgets) });
      pushToast({ id: "dash-imp", kind: "ok", text: "Dashboard layout imported." });
      setTimeout(() => dropToast("dash-imp"), 3000);
    } catch {
      pushToast({ id: "dash-imp", kind: "error", text: "Could not read briefing layout JSON." });
      setTimeout(() => dropToast("dash-imp"), 4000);
    }
  };

  const content = (
    <div className="flex flex-col gap-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-surface p-3 text-[13px]">
        <div className="flex flex-wrap items-center gap-2">
          {present ? (
            <div>
              <h2 className="text-base font-bold">{rec.name}</h2>
              <p className="text-xs text-ink-2">{rec.setup.vehicle.name} · {rec.setup.vehicle.capacityKwh} kWh · {day ?? "All days"} · {activeTpl?.name ?? "Custom briefing"}</p>
            </div>
          ) : (
            <>
              <select
                aria-label="Briefing template"
                className={`${input} !w-52 py-1.5 text-xs`}
                value={briefing.templateId ?? ""}
                onChange={(e) => applyTpl(e.target.value)}
              >
                <option value="" disabled>Custom layout…</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              {briefing.modified && <Badge tone="warn">Modified</Badge>}
              <button type="button" className={btnPrimary} onClick={() => setAdding(true)}>
                <Plus size={14} aria-hidden="true" /> Add widget
              </button>
              <button type="button" className={btn} onClick={() => setSavingTpl(true)}>
                <Save size={14} aria-hidden="true" /> Save template
              </button>
              {activeTpl && briefing.modified && (
                <button type="button" className={btn} onClick={() => applyTpl(activeTpl.id)} title="Reset to template">
                  <RotateCcw size={13} aria-hidden="true" /> Reset
                </button>
              )}
              <button type="button" className={btn} onClick={exportLayout} title="Export layout JSON">
                <Download size={13} aria-hidden="true" /> JSON
              </button>
              <button type="button" className={btn} onClick={() => importRef.current?.click()} title="Import layout JSON">
                <Upload size={13} aria-hidden="true" /> Import
              </button>
              <input
                ref={importRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void importLayout(f);
                  e.target.value = "";
                }}
              />
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-line p-0.5 text-xs">
            {([["Full day", null], ["1 h", 3600], ["10 min", 600]] as const).map(([l, s]) => (
              <button
                key={l}
                type="button"
                onClick={() => setRange(s ? [firstTs, firstTs + s] : null)}
                className={`rounded-md px-2.5 py-1 ${(!range && s === null) || (range && s && Math.abs(range[1] - range[0] - s) < 1) ? "bg-subtle font-medium" : "text-ink-2"}`}
              >
                {l}
              </button>
            ))}
          </div>
          <button type="button" className={btn} onClick={() => window.print()}>
            <Printer size={14} aria-hidden="true" /> Print / PDF
          </button>
          <button type="button" className={btn} onClick={() => setPresent((v) => !v)}>
            {present ? <><Minimize2 size={14} aria-hidden="true" /> Exit present</> : <><Maximize2 size={14} aria-hidden="true" /> Present</>}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-4">
        {briefing.widgets.map((w) => (
          <BriefingWidgetCard
            key={w.id}
            w={w}
            rec={rec}
            grid={grid}
            day={day}
            range={range}
            onRange={setRange}
            present={present}
            onUpdate={(patch) => updateWidget(w.id, patch)}
            onRemove={() => removeWidget(w.id)}
            onMove={(dir) => moveWidget(w.id, dir)}
          />
        ))}
      </div>

      {!briefing.widgets.length && (
        <div className="rounded-card border border-dashed border-line bg-surface p-10 text-center text-sm text-ink-2">
          No widgets yet. Click <strong>Add widget</strong> or pick a starter template above.
        </div>
      )}

      {adding && (
        <AddWidgetModal
          rec={rec}
          onClose={() => setAdding(false)}
          onAdd={(w) => {
            void persist({ ...briefing, modified: true, widgets: [...briefing.widgets, { ...w, id: `w-${crypto.randomUUID().slice(0, 8)}` }] });
            setAdding(false);
          }}
        />
      )}

      {savingTpl && (
        <SaveDashboardModal
          onClose={() => setSavingTpl(false)}
          onSave={async (name) => {
            const tpl = await saveDashboardTemplate(name, briefing.widgets);
            setTemplates(await listDashboardTemplates());
            await persist({ templateId: tpl.id, modified: false, widgets: briefing.widgets });
            setSavingTpl(false);
          }}
        />
      )}
    </div>
  );

  if (present) {
    return (
      <div className="fixed inset-0 z-40 overflow-auto bg-page p-6 sm:p-8">
        <div className="mx-auto max-w-[1360px]">{content}</div>
      </div>
    );
  }

  return content;
}

function AddWidgetModal({
  rec,
  onClose,
  onAdd,
}: {
  rec: AnalysisRecord;
  onClose: () => void;
  onAdd: (w: Omit<WidgetSpec, "id">) => void;
}) {
  const sigNames = rec.cols.map((k) => rec.signals[k]?.name ?? k);
  const [type, setType] = useState<WidgetType>("timeseries");
  const [title, setTitle] = useState("");
  const [colSpan, setColSpan] = useState<WidgetSpec["colSpan"]>(6);
  const [sigs, setSigs] = useState<string[]>(sigNames.slice(0, 1));
  const [agg, setAgg] = useState<WidgetSpec["agg"]>("avg");
  const [metric, setMetric] = useState<WidgetSpec["metric"]>(undefined);
  const [summaryKind, setSummaryKind] = useState<WidgetSpec["summaryKind"]>("energy_flow");
  const [normalize, setNormalize] = useState(true);
  const [warnAbove, setWarnAbove] = useState("");
  const [note, setNote] = useState("");

  const toggleSig = (n: string) => setSigs((cur) => (cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n].slice(0, 4)));
  const resolvedTitle =
    title.trim() ||
    (type === "note"
      ? "Briefing note"
      : type === "summary"
        ? summaryKind === "running_hours"
          ? "Running hours"
          : "Where the energy went"
        : type === "kpi" && metric
          ? metric
          : sigs.join(" · ") || "Widget");

  return (
    <Modal
      title="Add widget"
      sub="Uses signals already decoded in this analysis."
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btn} onClick={onClose}>Cancel</button>
          <button
            type="button"
            className={btnPrimary}
            onClick={() =>
              onAdd({
                type,
                colSpan,
                title: resolvedTitle,
                signals: type === "note" || type === "summary" || (type === "kpi" && metric) ? [] : sigs,
                agg: type === "kpi" && !metric ? agg : undefined,
                metric: type === "kpi" ? metric : undefined,
                summaryKind: type === "summary" ? summaryKind : undefined,
                normalize: type === "timeseries" ? normalize : undefined,
                warnAbove: warnAbove !== "" && Number.isFinite(Number(warnAbove)) ? Number(warnAbove) : undefined,
                note: type === "note" ? note : undefined,
              })
            }
          >
            Add to briefing
          </button>
        </>
      }
    >
      <div className="grid gap-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            <span className="font-medium">Widget type</span>
            <select
              className={`${input} mt-1`}
              value={type}
              onChange={(e) => {
                const next = e.target.value as WidgetType;
                setType(next);
                setColSpan(next === "kpi" ? 3 : next === "note" ? 4 : 6);
                if (next === "scatter" && sigs.length < 2 && sigNames.length >= 2) setSigs(sigNames.slice(0, 2));
              }}
            >
              <option value="timeseries">Time-Series / Overlay</option>
              <option value="kpi">KPI / Stat card</option>
              <option value="scatter">XY Scatter</option>
              <option value="histogram">Distribution (Histogram)</option>
              <option value="summary">Built-in Summary</option>
              <option value="note">Briefing Note</option>
            </select>
          </label>
          <label>
            <span className="font-medium">Width</span>
            <select className={`${input} mt-1`} value={colSpan} onChange={(e) => setColSpan(Number(e.target.value) as WidgetSpec["colSpan"])}>
              <option value={3}>1/4 width</option>
              <option value={4}>1/3 width</option>
              <option value={6}>1/2 width</option>
              <option value={8}>2/3 width</option>
              <option value={12}>Full width</option>
            </select>
          </label>
        </div>

        <label>
          <span className="font-medium">Title (optional)</span>
          <input className={`${input} mt-1`} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Auto-filled if left blank" />
        </label>

        {type === "kpi" && (
          <div className="grid gap-3 sm:grid-cols-3">
            <label>
              <span className="font-medium">Source</span>
              <select className={`${input} mt-1`} value={metric ?? ""} onChange={(e) => setMetric((e.target.value || undefined) as WidgetSpec["metric"])}>
                <option value="">Signal</option>
                <option value="kmKwhVxi">Efficiency (V × I)</option>
                <option value="distanceKm">Distance</option>
                <option value="eNetKwh">Net energy</option>
                <option value="regenPct">Regen share</option>
                <option value="sohPct">SoH estimate</option>
              </select>
            </label>
            {!metric && (
              <label>
                <span className="font-medium">Aggregation</span>
                <select className={`${input} mt-1`} value={agg} onChange={(e) => setAgg(e.target.value as WidgetSpec["agg"])}>
                  <option value="avg">Average</option>
                  <option value="min">Minimum</option>
                  <option value="max">Maximum</option>
                  <option value="delta">Delta (end − start)</option>
                </select>
              </label>
            )}
            <label>
              <span className="font-medium">Warn above</span>
              <input type="number" step="any" className={`${input} mt-1`} value={warnAbove} onChange={(e) => setWarnAbove(e.target.value)} placeholder="Optional" />
            </label>
          </div>
        )}

        {type === "summary" && (
          <label>
            <span className="font-medium">Summary card</span>
            <select className={`${input} mt-1`} value={summaryKind} onChange={(e) => setSummaryKind(e.target.value as WidgetSpec["summaryKind"])}>
              <option value="energy_flow">Where the energy went</option>
              <option value="running_hours">Running hours</option>
            </select>
          </label>
        )}

        {type === "note" && (
          <label>
            <span className="font-medium">Notes</span>
            <textarea rows={4} className={`${input} mt-1`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Write talking points for briefing…" />
          </label>
        )}

        {(type === "timeseries" || type === "histogram" || type === "scatter" || (type === "kpi" && !metric)) && (
          <div>
            <p className="mb-1.5 font-medium">
              {type === "scatter" ? "Signals (X then Y)" : type === "timeseries" ? "Signals (up to 4)" : "Signal"}
            </p>
            <div className="max-h-40 overflow-auto rounded-lg border border-line p-2">
              {sigNames.map((n) => {
                const checked = sigs.includes(n);
                return (
                  <label key={n} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-subtle">
                    <input
                      type={type === "histogram" || (type === "kpi" && !metric) ? "radio" : "checkbox"}
                      checked={checked}
                      onChange={() => {
                        if (type === "histogram" || (type === "kpi" && !metric)) setSigs([n]);
                        else toggleSig(n);
                      }}
                      className="accent-[var(--color-primary)]"
                    />
                    <span className="font-mono">{n}</span>
                  </label>
                );
              })}
            </div>
            {type === "timeseries" && sigs.length > 1 && (
              <label className="mt-2 flex items-center gap-2 text-xs">
                <input type="checkbox" checked={normalize} onChange={(e) => setNormalize(e.target.checked)} className="accent-[var(--color-primary)]" />
                Normalize multi-unit scale (0–100%)
              </label>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

function SaveDashboardModal({ onClose, onSave }: { onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState("");
  return (
    <Modal
      title="Save briefing template"
      sub="Saved in this browser. Signal names are stored so this layout works on future analyses."
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btn} onClick={onClose}>Cancel</button>
          <button type="button" className={btnPrimary} disabled={!name.trim()} onClick={() => onSave(name.trim())}>
            Save template
          </button>
        </>
      }
    >
      <label className="text-sm font-medium">
        Template name
        <input className={`${input} mt-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Weekly route briefing" />
      </label>
    </Modal>
  );
}
