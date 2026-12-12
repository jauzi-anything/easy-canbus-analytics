// Global command palette (Cmd/Ctrl+K, F36, CBW-FR-64).
import { ArrowRight, BarChart3, Bus, Layers, Plus, Search, Settings, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router";
import { ensureSampleReport } from "../app/sampleReport";
import { useSetup } from "../app/setupStore";
import { db } from "../core/db";
import type { AnalysisRecord } from "../core/model";

interface CmdItem {
  id: string;
  group: string;
  label: string;
  sub?: string;
  run: () => void;
}

export function CommandPalette({ open, onClose, onHelp }: { open: boolean; onClose: () => void; onHelp: () => void }) {
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const [analyses, setAnalyses] = useState<AnalysisRecord[]>([]);
  const vehicles = useSetup((s) => s.vehicles);
  const templates = useSetup((s) => s.templates);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    void db().then((d) => d.getAll("analyses")).then((l) => setAnalyses(l.sort((a, b) => b.createdAt - a.createdAt)));
    setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  const activeId = pathname.match(/^\/analyses\/([^/]+)/)?.[1];
  const activeRec = activeId ? analyses.find((a) => a.id === activeId) : undefined;

  const items = useMemo<CmdItem[]>(() => {
    const out: CmdItem[] = [
      { id: "act-new", group: "Actions", label: "New analysis", sub: "Upload DBC and ASC logs", run: () => navigate("/") },
      { id: "act-sample", group: "Actions", label: "Open sample report", sub: "Synthetic 2-day EV route", run: () => void ensureSampleReport().then((id) => navigate(`/analyses/${id}`)) },
      { id: "act-home", group: "Workspace", label: "Home", sub: "30-day workspace overview", run: () => navigate("/home") },
      { id: "act-analyses", group: "Workspace", label: "Analyses", sub: "All saved reports", run: () => navigate("/analyses") },
      { id: "act-compare", group: "Actions", label: "Compare analyses", sub: "Side-by-side comparison", run: () => navigate("/compare") },
      { id: "act-vehicles", group: "Workspace", label: "Vehicles", sub: "Manage vehicle profiles", run: () => navigate("/vehicles") },
      { id: "act-templates", group: "Workspace", label: "Signal templates", sub: "Built-in and custom presets", run: () => navigate("/templates") },
      { id: "act-settings", group: "Workspace", label: "Settings", sub: "Theme, defaults, storage", run: () => navigate("/settings") },
      { id: "act-help", group: "Workspace", label: "Help and docs", sub: "Quick start and glossary", run: onHelp },
    ];
    if (activeRec) {
      for (const [tab, label] of [["overview", "Overview"], ["efficiency", "Efficiency"], ["energy", "Energy"], ["signals", "Signals"], ["briefing", "Briefing"], ["quality", "Data quality"], ["exports", "Exports"]] as const) {
        out.push({ id: `tab-${tab}`, group: `Report · ${activeRec.name}`, label: `Tab: ${label}`, run: () => navigate(`/analyses/${activeRec.id}/${tab}`) });
      }
      for (const col of activeRec.cols.slice(0, 60)) {
        out.push({ id: `sig-${col}`, group: `Signals · ${activeRec.name}`, label: col, sub: activeRec.signals[col]?.comment || activeRec.signals[col]?.msgName, run: () => navigate(`/analyses/${activeRec.id}/signals`) });
      }
    }
    for (const a of analyses.slice(0, 30)) {
      out.push({ id: `ana-${a.id}`, group: "Analyses", label: a.name, sub: a.setup.vehicle.name, run: () => navigate(`/analyses/${a.id}`) });
    }
    for (const v of vehicles) {
      out.push({ id: `veh-${v.id}`, group: "Vehicles", label: v.name, sub: `${v.type} · ${v.capacityKwh} kWh`, run: () => navigate("/vehicles") });
    }
    for (const t of templates) {
      out.push({ id: `tpl-${t.id}`, group: "Templates", label: t.name, sub: `${t.signals.length} signals`, run: () => navigate("/templates") });
    }
    const lq = q.trim().toLowerCase();
    if (!lq) return out.slice(0, 14);
    const words = lq.split(/\s+/).filter(Boolean);
    return out.filter((i) => words.every((w) => `${i.group} ${i.label} ${i.sub ?? ""}`.toLowerCase().includes(w))).slice(0, 20);
  }, [q, activeRec, analyses, vehicles, templates, navigate, onHelp]);

  if (!open) return null;
  const activeIdx = Math.min(idx, Math.max(0, items.length - 1));
  const exec = (item: CmdItem | undefined) => {
    if (!item) return;
    setQ("");
    onClose();
    item.run();
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/40 pt-20 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-card border border-line bg-surface shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <Search size={16} className="text-ink-3" aria-hidden="true" />
          <input
            ref={inputRef}
            className="flex-1 bg-transparent text-sm outline-none"
            placeholder="Search analyses, signals, vehicles, or actions…"
            value={q}
            onChange={(e) => { setQ(e.target.value); setIdx(0); }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(items.length - 1, i + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
              else if (e.key === "Enter") { e.preventDefault(); exec(items[activeIdx]); }
            }}
          />
          <kbd className="rounded bg-subtle px-1.5 py-0.5 text-[11px] text-ink-2">Esc</kbd>
        </div>
        <ul className="max-h-80 overflow-auto p-2 text-sm">
          {items.map((item, i) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => exec(item)}
                onMouseEnter={() => setIdx(i)}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left ${i === activeIdx ? "bg-tint text-primary" : "hover:bg-subtle"}`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  {item.group === "Actions" ? <Plus size={14} className="shrink-0" /> : item.group === "Vehicles" ? <Bus size={14} className="shrink-0" /> : item.group === "Templates" ? <Layers size={14} className="shrink-0" /> : item.id === "act-sample" ? <Sparkles size={14} className="shrink-0" /> : item.id === "act-settings" ? <Settings size={14} className="shrink-0" /> : <BarChart3 size={14} className="shrink-0" />}
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{item.label}</span>
                    {item.sub && <span className="block truncate text-xs text-ink-2">{item.sub}</span>}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-ink-3">
                  {item.group}
                  <ArrowRight size={12} />
                </span>
              </button>
            </li>
          ))}
          {!items.length && <li className="px-4 py-8 text-center text-ink-2">No matching commands or items.</li>}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
