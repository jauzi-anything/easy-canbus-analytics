// Step 2 · Signals: F10 workspace, F11 efficiency warning, F12 detail drawer (FR-15 to FR-22).
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Lock, Search, User, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Navigate, useNavigate } from "react-router";
import { applyTemplate, saveTemplate, setSignals, templateKeys, toggleSignal, useSetup, patchSetup } from "../app/setupStore";
import type { SignalInfo } from "../core/model";
import { EFF_ROLE_LABEL, EFF_ROLES, type EffRole } from "../engine/config";
import { fmtDuration, fmtMb } from "../engine/estimate";
import { Badge, FlowLayout, Modal, Sparkline, btn, btnPrimary, input } from "../ui/kit";

const CATEGORY_ORDER = ["Battery", "Vehicle and motor", "Air compressor", "Steering pump", "VCU commands", "Thermal", "Chassis and ABS", "Other"];

const ROW_H = 60;
const VIEW_H = 560;
const OVERSCAN = 6;

export default function Signals() {
  const { catalog, previews, setup, templates, estimate, modified, dbc } = useSetup();
  const navigate = useNavigate();
  const [cat, setCat] = useState<string>("All");
  const [query, setQuery] = useState("");
  const [unitFilter, setUnitFilter] = useState("");
  const [rateFilter, setRateFilter] = useState("");
  const [onlyFound, setOnlyFound] = useState(true);
  const [hideUnsupported, setHideUnsupported] = useState(true);
  const [detail, setDetail] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const resetScroll = () => {
    setScrollTop(0);
    if (listRef.current) listRef.current.scrollTop = 0;
  };
  const selected = useMemo(() => new Set(setup.signalKeys), [setup.signalKeys]);

  const effNames = useMemo(() => new Set([...Object.values(dbc?.roles ?? {}), ...Object.values(setup.vehicle.roleOverrides ?? {})].filter(Boolean)), [dbc, setup.vehicle.roleOverrides]);
  const units = useMemo(() => [...new Set(catalog.map((s) => s.unit).filter((u) => u && u !== "-"))].sort(), [catalog]);
  const baseCatalog = useMemo(
    () =>
      catalog.filter((s) => {
        if (hideUnsupported && s.problem) return false;
        if (onlyFound && !previews[s.key] && !s.problem) return false;
        return true;
      }),
    [catalog, previews, onlyFound, hideUnsupported],
  );
  const visible = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return baseCatalog.filter((s) => {
      if (cat === "Selected" && !selected.has(s.key)) return false;
      if (cat !== "All" && cat !== "Selected" && s.category !== cat) return false;
      if (unitFilter && s.unit !== unitFilter) return false;
      if (rateFilter) {
        const hz = previews[s.key]?.rateHz;
        if (rateFilter === "fast" && !(hz !== undefined && hz >= 10)) return false;
        if (rateFilter === "medium" && !(hz !== undefined && hz >= 1 && hz < 10)) return false;
        if (rateFilter === "slow" && !(hz !== undefined && hz < 1)) return false;
        if (rateFilter === "none" && hz !== undefined) return false;
      }
      if (!words.length) return true;
      const hay = `${s.name} ${s.msgName} ${s.unit} ${s.idHex}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [baseCatalog, previews, query, cat, unitFilter, rateFilter, selected]);

  if (!catalog.length) return <Navigate to="/new/files" replace />;

  const dbcCats = new Set<string>();
  for (const s of catalog) if (!hideUnsupported || !s.problem) dbcCats.add(s.category);
  const counts = new Map<string, number>();
  for (const s of baseCatalog) counts.set(s.category, (counts.get(s.category) ?? 0) + 1);
  const cats = CATEGORY_ORDER.filter((c) => dbcCats.has(c) || c === cat);
  const selectedInView = baseCatalog.reduce((n, s) => n + (selected.has(s.key) ? 1 : 0), 0);
  const msgCount = new Set(setup.signalKeys.map((k) => catalog.find((s) => s.key === k)?.msgName)).size;

  // Efficiency needs one signal per role (FR-20).
  const missingRoles = (Object.keys(EFF_ROLES) as EffRole[]).filter((r) => {
    const name = setup.vehicle.roleOverrides?.[r] || dbc?.roles[r];
    const s = catalog.find((x) => x.name === name);
    return name && s && !selected.has(s.key);
  });

  const totalH = visible.length * ROW_H;
  const clampedTop = Math.min(scrollTop, Math.max(0, totalH - VIEW_H));
  const vStart = Math.max(0, Math.floor(clampedTop / ROW_H) - OVERSCAN);
  const vEnd = Math.min(visible.length, Math.ceil((clampedTop + VIEW_H) / ROW_H) + OVERSCAN);

  const tplCards = templates.map((t) => ({ t, n: templateKeys(t, catalog).length })).filter((x) => x.n > 0 || !x.t.builtIn);
  const detailSig = detail ? catalog.find((s) => s.key === detail) : undefined;

  return (
    <FlowLayout
      step={2}
      back="/new/files"
      action="Continue"
      blocker={setup.signalKeys.length ? null : "Select at least one signal"}
      onAction={() => navigate("/new/settings")}
      extra={
        <button type="button" className={`${btn} mb-3 w-full py-2`} disabled={!setup.signalKeys.length} onClick={() => setSaving(true)}>
          Save as template
        </button>
      }
      main={
        <div className="mx-auto flex max-w-[1100px] flex-col gap-5">
          <div>
            <h1 className="text-2xl font-bold tracking-[-0.4px]">Choose signals</h1>
            <p className="text-sm text-ink-2">Start from a template, then fine-tune. Only the selected signals are decoded.</p>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
            {tplCards.map(({ t, n }) => {
              const active = setup.templateId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => applyTemplate(t)}
                  className={`rounded-card border p-4 text-left transition-colors ${active ? "border-accent bg-tint" : "border-line bg-surface hover:bg-subtle"}`}
                >
                  <span className="flex items-center justify-between gap-2 font-medium">
                    {t.name}
                    {!t.builtIn && <User size={14} className="text-ink-3" aria-label="Your template" />}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-2">
                    {n} signals
                    {t.id === "builtin-efficiency" && <Badge tone="info">Recommended</Badge>}
                    {active && modified && <Badge tone="warn">Modified</Badge>}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex min-h-[520px] overflow-hidden rounded-card border border-line bg-surface">
            <nav aria-label="Categories" className="flex w-52 shrink-0 flex-col border-r border-line bg-page p-3 text-sm">
              <p className="px-2 pb-2 text-xs font-semibold tracking-wide text-ink-3">CATEGORIES</p>
              {[["All", baseCatalog.length], ["Selected", selectedInView], ...cats.map((c) => [c, counts.get(c) ?? 0])].map(
                ([c, n]) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setCat(String(c));
                      resetScroll();
                    }}
                    className={`flex justify-between rounded-lg px-2 py-1.5 text-left ${cat === c ? "bg-tint font-medium text-primary" : "hover:bg-subtle"}`}
                  >
                    <span>{c}</span>
                    <span className={`tabular ${c === "Selected" ? "text-primary" : "text-ink-3"}`}>{n}</span>
                  </button>
                ),
              )}
              <div className="mt-auto flex flex-col gap-2 border-t border-line pt-3 text-[13px]">
                <Toggle
                  label="Only signals found in logs"
                  checked={onlyFound}
                  onChange={(v) => {
                    setOnlyFound(v);
                    resetScroll();
                  }}
                />
                <Toggle
                  label="Hide unsupported"
                  checked={hideUnsupported}
                  onChange={(v) => {
                    setHideUnsupported(v);
                    resetScroll();
                  }}
                />
              </div>
            </nav>
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
                <label className="relative min-w-48 flex-1">
                  <Search size={16} className="absolute left-3 top-2.5 text-ink-3" aria-hidden="true" />
                  <input
                    className={`${input} pl-9`}
                    placeholder="Search name, message, unit, or CAN ID"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      resetScroll();
                    }}
                  />
                </label>
                <select
                  aria-label="Filter by unit"
                  className={`${input} sm:!w-32`}
                  value={unitFilter}
                  onChange={(e) => {
                    setUnitFilter(e.target.value);
                    resetScroll();
                  }}
                >
                  <option value="">All units</option>
                  {units.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
                <select
                  aria-label="Filter by rate"
                  className={`${input} sm:!w-36`}
                  value={rateFilter}
                  onChange={(e) => {
                    setRateFilter(e.target.value);
                    resetScroll();
                  }}
                >
                  <option value="">All rates</option>
                  <option value="fast">≥ 10 Hz</option>
                  <option value="medium">1 – 10 Hz</option>
                  <option value="slow">&lt; 1 Hz</option>
                  <option value="none">No sample</option>
                </select>
              </div>
              <div className="flex items-center justify-between border-b border-line bg-page px-4 py-2 text-[13px]">
                <span>
                  {cat} · {visible.filter((s) => selected.has(s.key)).length} of {visible.length} selected
                </span>
                <span className="flex gap-3">
                  <button type="button" className="text-primary hover:underline" onClick={() => setSignals([...new Set([...setup.signalKeys, ...visible.filter((s) => !s.problem).map((s) => s.key)])])}>
                    Select all shown
                  </button>
                  <button type="button" className="text-ink-2 hover:underline" onClick={() => setSignals(setup.signalKeys.filter((k) => !visible.some((s) => s.key === k)))}>
                    Clear shown
                  </button>
                </span>
              </div>
              <ul
                ref={listRef}
                onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
                className="max-h-[560px] overflow-auto"
                aria-label="Signals"
              >
                {vStart > 0 && <li aria-hidden="true" style={{ height: vStart * ROW_H }} />}
                {visible.slice(vStart, vEnd).map((s) => (
                  <SignalRow
                    key={s.key}
                    s={s}
                    on={selected.has(s.key)}
                    eff={effNames.has(s.name)}
                    preview={previews[s.key]}
                    onDetail={() => setDetail(s.key)}
                  />
                ))}
                {vEnd < visible.length && <li aria-hidden="true" style={{ height: (visible.length - vEnd) * ROW_H }} />}
                {visible.length === 0 && <li className="p-8 text-center text-sm text-ink-2">No signals match. Clear the search or turn off a filter.</li>}
              </ul>
            </div>
          </div>
        </div>
      }
      panel={
        <div className="flex flex-col gap-4">
          <div>
            <h2 className="text-lg font-semibold">Your selection</h2>
            <p className="text-sm text-ink-2">
              {setup.signalKeys.length} signals · {msgCount} messages
            </p>
          </div>
          {estimate && (
            <div className="rounded-lg border border-line p-3 text-[13px]">
              <p className="text-ink-2">Estimated for your data</p>
              <p className="font-medium tabular">
                Memory ≈ {fmtMb(estimate.memMb)} · Time ≈ {fmtDuration(estimate.secs)}
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-subtle">
                <div
                  className={`h-full ${estimate.level === "bad" ? "bg-danger" : estimate.level === "warn" ? "bg-warning" : "bg-success"}`}
                  style={{ width: `${Math.min(100, (estimate.memMb / useSetup.getState().settings.memoryBudgetMb) * 100)}%` }}
                />
              </div>
            </div>
          )}
          {dbc?.efficiencyReady &&
            (missingRoles.length ? (
              <div className="rounded-lg border border-warning/40 bg-warning-tint p-3 text-[13px] text-warning-text" role="alert">
                <p className="flex gap-2">
                  <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
                  <span>
                    Efficiency needs {missingRoles.map((r) => `${EFF_ROLE_LABEL[r].toLowerCase()} (${dbc.roles[r]})`).join(", ")}. Without{" "}
                    {missingRoles.length > 1 ? "them" : "it"}, km/kWh cannot be calculated.
                  </span>
                </p>
                <button
                  type="button"
                  className={`${btn} mt-2`}
                  onClick={() => missingRoles.forEach((r) => {
                    const name = setup.vehicle.roleOverrides?.[r] || dbc.roles[r];
                    const sig = catalog.find((s) => s.name === name);
                    if (sig) toggleSignal(sig.key, true);
                  })}
                >
                  Add it back
                </button>
              </div>
            ) : (
              <p className="flex items-center gap-1.5 text-[13px] text-success-text">
                <CheckCircle2 size={15} aria-hidden="true" /> Efficiency: ready
              </p>
            ))}
          <SelectedList catalog={catalog} keys={setup.signalKeys} />
          {saving && (
            <SaveTemplate
              onClose={() => setSaving(false)}
              onSave={async (name) => {
                await saveTemplate(name);
                setSaving(false);
              }}
            />
          )}
          {detailSig && (
            <Drawer
              s={detailSig}
              on={selected.has(detailSig.key)}
              avg={setup.avgKeys.includes(detailSig.key)}
              eff={effNames.has(detailSig.name)}
              preview={previews[detailSig.key]}
              onClose={() => setDetail(null)}
              onNav={(dir) => {
                const i = visible.findIndex((x) => x.key === detailSig.key);
                const n = visible[i + dir];
                if (n) setDetail(n.key);
              }}
              onAvg={(v) => patchSetup({ avgKeys: v ? [...setup.avgKeys, detailSig.key] : setup.avgKeys.filter((k) => k !== detailSig.key) })}
            />
          )}
        </div>
      }
    />
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-2">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-7 accent-[var(--color-primary)]" />
    </label>
  );
}

function SignalRow(p: { s: SignalInfo; on: boolean; eff: boolean; preview?: { rateHz: number; spark: number[] }; onDetail: () => void }) {
  const { s } = p;
  const disabled = !!s.problem;
  return (
    <li className={`group flex h-[60px] items-center gap-3 border-b border-line px-4 ${p.on ? "bg-tint/40" : ""} ${disabled ? "opacity-60" : ""}`}>
      {disabled ? (
        <Lock size={16} className="shrink-0 text-ink-3" aria-label={`Cannot be decoded: ${s.problem}`} />
      ) : (
        <input
          type="checkbox"
          checked={p.on}
          onChange={() => toggleSignal(s.key)}
          aria-label={`Include ${s.name}`}
          className="h-4 w-4 shrink-0 rounded accent-[var(--color-primary)]"
        />
      )}
      <div className="min-w-0 flex-1" title={disabled ? `Cannot be decoded: ${s.problem}` : s.comment}>
        <p className={`flex items-center gap-2 font-mono text-[13px] ${p.on ? "font-semibold" : ""}`}>
          {s.key}
          {p.eff && <Badge tone="info">Used for efficiency</Badge>}
        </p>
        <p className="truncate text-xs text-ink-2">{disabled ? `Cannot be decoded: ${s.problem}` : s.comment}</p>
      </div>
      <code className="hidden shrink-0 rounded-chip bg-subtle px-2 py-0.5 font-mono text-[11px] text-ink-2 lg:inline">{s.msgName}</code>
      <span className="w-12 shrink-0 rounded-chip border border-line px-1.5 py-0.5 text-center text-xs">{s.unit === "-" ? "—" : s.unit}</span>
      <span className="w-14 shrink-0 text-right text-xs text-ink-2 tabular">{p.preview ? `${p.preview.rateHz} Hz` : ""}</span>
      <span className="w-20 shrink-0">
        {p.preview ? <Sparkline data={p.preview.spark} /> : !disabled && <span className="text-[11px] text-ink-3">No data in sample</span>}
      </span>
      {!disabled && (
        <button type="button" onClick={p.onDetail} className="shrink-0 text-xs font-medium text-primary opacity-0 group-hover:opacity-100 focus:opacity-100">
          Details
        </button>
      )}
    </li>
  );
}

function SelectedList({ catalog, keys }: { catalog: SignalInfo[]; keys: string[] }) {
  const groups = new Map<string, SignalInfo[]>();
  for (const k of keys) {
    const s = catalog.find((x) => x.key === k);
    if (!s) continue;
    groups.set(s.category, [...(groups.get(s.category) ?? []), s]);
  }
  return (
    <div className="flex flex-col gap-3">
      {[...groups.entries()].map(([g, list]) => (
        <div key={g}>
          <p className="mb-1 text-xs text-ink-2">
            {g} ({list.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {list.map((s) => (
              <span key={s.key} className="inline-flex items-center gap-1 rounded-chip bg-subtle px-2 py-0.5 font-mono text-[11px]">
                {s.key}
                <button type="button" aria-label={`Remove ${s.key}`} onClick={() => toggleSignal(s.key, false)} className="text-ink-3 hover:text-danger">
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function SaveTemplate({ onClose, onSave }: { onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState("");
  const valid = name.trim().length > 0;
  return (
    <Modal
      title="Save as template"
      sub="Saved in this browser. Templates store signal names, so they also work with other DBC files."
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btn} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={btnPrimary} disabled={!valid} onClick={() => onSave(name.trim())}>
            Save template
          </button>
        </>
      }
    >
      <label className="text-sm font-medium" htmlFor="tpl-name">
        Template name
      </label>
      <input id="tpl-name" className={`${input} mt-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Route test" />
      {!valid && name.length > 0 && <p className="mt-1 text-xs text-danger">Enter a name.</p>}
    </Modal>
  );
}

function Drawer(p: {
  s: SignalInfo;
  on: boolean;
  avg: boolean;
  eff: boolean;
  preview?: { rateHz: number; frames: number; min: number; avg: number; max: number; spark: number[] };
  onClose: () => void;
  onNav: (dir: -1 | 1) => void;
  onAvg: (v: boolean) => void;
}) {
  const { s, preview } = p;
  const f = (v: number) => (Number.isFinite(v) ? v.toLocaleString("en-US", { maximumFractionDigits: 3 }) : "—");
  const rows: [string, string][] = [
    ["Message", s.msgName],
    ["CAN ID", `${s.idHex} (${s.extended ? "29-bit extended" : "11-bit standard"})`],
    ["Start bit", String(s.start)],
    ["Length", `${s.length} bits`],
    ["Byte order", s.big ? "Motorola (big-endian)" : "Intel (little-endian)"],
    ["Value type", s.isFloat ? "float" : s.signed ? "signed" : "unsigned"],
    ["Factor", f(s.scale)],
    ["Offset", f(s.offset)],
    ["Unit", s.unit],
    ["Range", `${f(s.min)} to ${f(s.max)}`],
  ];
  return createPortal(
    <div className="fixed inset-0 z-40 bg-ink/40" onClick={p.onClose}>
      <aside
        role="dialog"
        aria-label={`Signal ${s.key}`}
        onClick={(e) => e.stopPropagation()}
        className="absolute right-0 top-0 flex h-full w-[480px] flex-col bg-surface shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line p-6">
          <div>
            <h2 className="font-mono text-xl font-semibold">{s.key}</h2>
            <p className="text-sm text-ink-2">{s.comment}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {p.eff && <Badge tone="info">Used for efficiency</Badge>}
              {preview && <Badge tone="neutral">{preview.rateHz} Hz</Badge>}
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <button type="button" aria-label="Close" className={btn} onClick={p.onClose}>
              <X size={16} />
            </button>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={p.on} onChange={() => toggleSignal(s.key)} className="h-4 w-4 accent-[var(--color-primary)]" />
              Include in analysis
            </label>
          </div>
        </div>
        <div className="flex-1 space-y-4 overflow-auto p-6">
          <section className="rounded-card border border-line p-4">
            <h3 className="mb-2 font-medium">Preview</h3>
            {preview ? (
              <>
                <Sparkline data={preview.spark} width={400} height={90} />
                <dl className="mt-3 grid grid-cols-4 gap-2 rounded-lg border border-line p-2 text-center text-xs">
                  {[["Min", preview.min], ["Avg", preview.avg], ["Max", preview.max], ["Frames", preview.frames]].map(([k, v]) => (
                    <div key={k as string}>
                      <dt className="text-ink-2">{k}</dt>
                      <dd className="font-medium tabular">{f(v as number)}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 text-xs text-ink-2">Preview from one sample file.</p>
              </>
            ) : (
              <p className="text-sm text-ink-2">No data for this signal in the sample file.</p>
            )}
          </section>
          <section className="rounded-card border border-line p-4">
            <h3 className="mb-2 font-medium">Definition</h3>
            <dl className="text-sm">
              {rows.map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-line py-1.5 last:border-0">
                  <dt className="text-ink-2">{k}</dt>
                  <dd className="font-mono text-[13px]">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="rounded-card border border-line p-4 text-sm">
            <h3 className="mb-2 font-medium">Value table</h3>
            {s.choices ? (
              <ul className="font-mono text-[13px]">
                {Object.entries(s.choices).map(([k, v]) => (
                  <li key={k}>
                    {k} = {v}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-2">None</p>
            )}
          </section>
          <section className="rounded-card border border-line p-4 text-sm">
            <h3 className="mb-2 font-medium">Chart options</h3>
            <Toggle label="Average line on charts" checked={p.avg} onChange={p.onAvg} />
          </section>
        </div>
        <div className="flex justify-between border-t border-line p-4">
          <button type="button" className={btn} onClick={() => p.onNav(-1)}>
            <ChevronLeft size={14} /> Previous signal
          </button>
          <button type="button" className={btn} onClick={() => p.onNav(1)}>
            Next signal <ChevronRight size={14} />
          </button>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
