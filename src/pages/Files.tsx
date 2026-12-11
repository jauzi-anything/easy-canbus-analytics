// Step 1 · Files: F03 scanning, F04 ready, F06 DBC error, F07 over limit, F08 low coverage, F09 DBC missing.
import { AlertTriangle, BookOpen, CheckCircle2, ChevronDown, Circle, CloudUpload, Folder, Loader2, Plus, Trash2, XCircle } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { send } from "../app/engineClient";
import { continueBlocker, type IntakeState } from "../app/intakeState";
import { useApp } from "../app/store";
import { useSavedDbcs } from "../app/library";
import { env, type DayCoverage, type SourceInput } from "../core/events";
import { EFF_ROLE_LABEL, type EffRole } from "../engine/config";
import { SKIP_TEXT } from "../engine/intake";
import { useWindowDrop } from "../ui/fileDrop";
import { fmtBytes, fmtCount, fmtDateRange, fmtInt, monthName } from "../ui/format";
import { FilePickerButton } from "../ui/pickers";
import { DropOverlay, TopBar } from "../ui/shell";

const add = (sources: SourceInput[]) => send(env("files.add", { sources }));
const card = "rounded-card border border-line bg-surface p-6 shadow-[0_1px_2px_rgba(16,17,21,0.04)]";
const btn =
  "inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-[13px] font-medium hover:bg-subtle focus-visible:outline-2 focus-visible:outline-accent";

export default function Files() {
  const s = useApp((st) => st.intake);
  const navigate = useNavigate();
  const dragging = useWindowDrop(add);
  const blocker = continueBlocker(s);
  const lowCoverage = !!s.sample?.lowCoverage;

  return (
    <div className="flex min-h-screen flex-col">
      <TopBar step={1} />
      <DropOverlay show={dragging} />
      <div className="flex flex-1">
        <main className="min-w-0 flex-1 px-10 py-10">
          <div className="mx-auto flex max-w-[920px] flex-col gap-6">
            <h1 className="text-2xl font-bold tracking-[-0.4px]">Files</h1>
            <div className="flex items-center justify-between rounded-card border border-dashed border-line bg-surface px-4 py-3">
              <span className="flex items-center gap-2 text-sm text-ink-2">
                <CloudUpload size={18} className="text-accent" aria-hidden="true" />
                Drop more DBC, ASC files, folders, or .zip here
              </span>
              <FilePickerButton onFiles={add} className={btn}>
                <Plus size={14} aria-hidden="true" /> Add more files
              </FilePickerButton>
            </div>

            {lowCoverage && s.sample && (
              <div role="alert" className="flex items-start justify-between gap-4 rounded-card border border-warning/40 bg-warning-tint p-4">
                <p className="flex gap-2 text-sm text-warning-text">
                  <AlertTriangle size={18} className="shrink-0" aria-hidden="true" />
                  Only {s.sample.known} of {s.sample.ids} CAN IDs in your logs are in this DBC. Is this the right DBC?
                </p>
                <FilePickerButton onFiles={add} className={btn}>
                  Choose another DBC
                </FilePickerButton>
              </div>
            )}

            <DbcCard s={s} />
            <LogsCard s={s} />

            {s.sample && s.sample.unknownIds.length > 0 && !lowCoverage && (
              <p className="flex items-center gap-2 rounded-card border border-warning/40 bg-warning-tint px-4 py-3 text-sm text-warning-text">
                <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
                <span>
                  {s.sample.unknownIds.length} CAN ID{s.sample.unknownIds.length > 1 ? "s" : ""} in your logs {s.sample.unknownIds.length > 1 ? "are" : "is"} not in this DBC:{" "}
                  <code className="font-mono text-xs">{s.sample.unknownIds.slice(0, 6).join(", ")}</code>
                  {s.sample.unknownIds.length > 6 ? " …" : ""}. Their signals will be skipped.
                </span>
              </p>
            )}

            {s.skipped.length > 0 && <Skipped items={s.skipped} />}
          </div>
        </main>

        <aside className="sticky top-16 flex h-[calc(100vh-64px)] w-[360px] shrink-0 flex-col border-l border-line bg-surface p-6">
          <h2 className="text-lg font-semibold">Summary</h2>
          <dl className="mt-5 flex flex-col gap-4 text-sm">
            <SummaryRow
              state={s.dbc ? "ok" : s.dbcError ? "error" : s.status === "scanning" && s.dbcName ? "busy" : "empty"}
              label="DBC"
              value={s.dbc ? <code className="font-mono text-[13px]">{s.dbc.fileName}</code> : s.dbcError ? "Not readable" : "Missing"}
              sub={s.dbc ? `${fmtInt(s.dbc.signals)} signals` : undefined}
            />
            <SummaryRow
              state={s.status === "scanning" ? "busy" : s.logs?.limit.blocked ? "error" : s.logs ? "ok" : "empty"}
              label="Logs"
              value={s.status === "scanning" ? "Scanning…" : s.logs ? `${fmtInt(s.logs.files)} files · ${fmtBytes(s.logs.bytes)}` : "Missing"}
              sub={s.logs && s.logs.days.length ? `${s.logs.days.length} day${s.logs.days.length > 1 ? "s" : ""} (${fmtDateRange(s.logs.days[0].date, s.logs.days.at(-1)!.date)})` : undefined}
            />
          </dl>
          <div className="mt-auto border-t border-line pt-4">
            <Link to="/" className="mb-3 block text-center text-sm text-ink-2 hover:text-ink">
              Back
            </Link>
            {blocker && <p className="mb-2 text-center text-xs text-ink-2">{blocker}</p>}
            <button
              type="button"
              disabled={!!blocker}
              onClick={() => navigate("/new/signals")}
              className="h-[52px] w-full rounded-lg bg-primary text-base font-semibold text-white transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:bg-subtle disabled:text-ink-3"
            >
              {lowCoverage ? "Continue anyway" : "Continue"}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}

function SummaryRow(p: { state: "ok" | "error" | "busy" | "empty"; label: string; value: React.ReactNode; sub?: string }) {
  const icon = {
    ok: <CheckCircle2 size={18} className="text-success" aria-label="Ready" />,
    error: <XCircle size={18} className="text-danger" aria-label="Problem" />,
    busy: <Loader2 size={18} className="animate-spin text-accent" aria-label="Working" />,
    empty: <Circle size={18} className="text-ink-3" aria-label="Missing" />,
  }[p.state];
  return (
    <div className="flex gap-3">
      <span className="mt-0.5">{icon}</span>
      <div>
        <dt className="text-ink-2">{p.label}</dt>
        <dd className="font-medium">{p.value}</dd>
        {p.sub && <dd className="text-xs text-ink-2">{p.sub}</dd>}
      </div>
    </div>
  );
}

function DbcCard({ s }: { s: IntakeState }) {
  const [showUnsupported, setShowUnsupported] = useState(false);
  const saved = useSavedDbcs();
  if (s.dbcError) {
    return (
      <section className="rounded-card border border-danger/40 bg-danger-tint p-6" aria-live="polite">
        <div className="flex items-start gap-4">
          <XCircle className="mt-0.5 shrink-0 text-danger" size={22} aria-hidden="true" />
          <div className="flex-1">
            <code className="font-mono text-sm font-medium">{s.dbcError.fileName}</code>
            <p className="mt-1 text-sm">Could not read this DBC. {s.dbcError.message}</p>
            <div className="mt-3">
              <FilePickerButton onFiles={add} className={btn}>
                Choose another DBC
              </FilePickerButton>
            </div>
          </div>
        </div>
      </section>
    );
  }
  if (!s.dbc) {
    const loading = s.status === "scanning" && !!s.dbcName;
    return (
      <section className="flex items-center gap-4 rounded-card border border-dashed border-line bg-surface p-6">
        <span className="grid h-11 w-11 place-items-center rounded-lg bg-tint text-accent">
          {loading ? <Loader2 className="animate-spin" size={20} aria-hidden="true" /> : <BookOpen size={20} aria-hidden="true" />}
        </span>
        <div className="flex-1">
          <p className="font-semibold">{loading ? `Reading ${s.dbcName}…` : "Add a DBC file"}</p>
          <p className="text-sm text-ink-2">The DBC decodes the signals in your logs</p>
        </div>
        {!loading && (
          <div className="flex flex-col items-end gap-2">
            <FilePickerButton onFiles={add} className={btn}>
              Select DBC
            </FilePickerButton>
            {saved.length > 0 && (
              <div className="flex flex-wrap justify-end gap-1.5 text-xs text-ink-2">
                Or use a saved DBC:
                {saved.map((d) => (
                  <button key={d.sha256} type="button" onClick={() => send(env("dbc.useSaved", { sha256: d.sha256 }))} className="rounded-chip border border-line px-2 py-0.5 font-mono hover:bg-subtle">
                    {d.fileName}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    );
  }
  const d = s.dbc;
  const roles = Object.entries(d.roles).filter(([r]) => ["speed", "soc", "volt", "curr"].includes(r)) as [EffRole, string][];
  return (
    <section className={card}>
      <div className="flex items-start gap-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-tint text-accent">
          <BookOpen size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <code className="font-mono text-sm font-medium">{d.fileName}</code>
            <span className="rounded-chip bg-subtle px-2 py-0.5 text-xs text-ink-2">{d.encoding}</span>
            {d.efficiencyReady ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-success-tint px-2 py-0.5 text-xs font-medium text-success-text">
                <CheckCircle2 size={12} aria-hidden="true" /> Efficiency-ready
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-warning-tint px-2 py-0.5 text-xs font-medium text-warning-text">
                <AlertTriangle size={12} aria-hidden="true" /> Efficiency signals not found
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-ink-2">
            {fmtInt(d.signals)} signals · {fmtInt(d.messages)} messages
            {d.unsupported.length > 0 && (
              <>
                {" · "}
                <button type="button" className="text-primary hover:underline" onClick={() => setShowUnsupported((v) => !v)}>
                  {d.unsupported.length} unsupported
                </button>
              </>
            )}
            {d.idsFixed > 0 && ` · ${d.idsFixed} IDs read as 29-bit`}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <FilePickerButton onFiles={add} className={btn}>
            Replace
          </FilePickerButton>
          <button type="button" className={btn} aria-label="Remove DBC" onClick={() => send(env("dbc.remove", {}))}>
            <Trash2 size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {showUnsupported && (
        <ul className="mt-4 max-h-40 overflow-auto rounded-lg border border-line bg-subtle p-3 text-xs">
          {d.unsupported.map((u) => (
            <li key={u.name} className="py-0.5">
              <code className="font-mono">{u.name}</code> <span className="text-ink-2">— {u.reason}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-5 rounded-lg border border-line bg-page p-4">
        {d.efficiencyReady ? (
          <dl className="grid grid-cols-2 gap-x-8 gap-y-2 text-sm">
            {roles.map(([role, name]) => (
              <div key={role} className="flex justify-between gap-4 border-b border-line pb-1.5 last:border-0">
                <dt className="text-ink-2">{EFF_ROLE_LABEL[role]}</dt>
                <dd className="font-mono text-[13px]">{name}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-ink-2">
            Missing: {d.missingRoles.map((r) => EFF_ROLE_LABEL[r]).join(", ")}. You can still decode and chart signals; km/kWh needs all four.
          </p>
        )}
        <p className={`mt-3 flex items-center gap-1.5 text-[13px] ${d.breakdownAvailable ? "text-success-text" : "text-ink-2"}`}>
          {d.breakdownAvailable ? <CheckCircle2 size={14} aria-hidden="true" /> : <Circle size={14} aria-hidden="true" />}
          Energy breakdown: {d.breakdownAvailable ? "available" : `not available. ${d.breakdownReason}`}
        </p>
      </div>
    </section>
  );
}

function LogsCard({ s }: { s: IntakeState }) {
  if (s.status === "scanning" && s.progress) {
    const pct = s.progress.total ? Math.round((s.progress.done / s.progress.total) * 100) : 0;
    return (
      <section className={card} aria-live="polite">
        <p className="font-semibold">
          Scanning logs… {fmtInt(s.progress.done)} of {fmtInt(s.progress.total)} files
        </p>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-subtle" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-sm text-ink-2">Reading file headers to find dates. Nothing is decoded yet.</p>
      </section>
    );
  }
  const l = s.logs;
  if (!l) {
    return (
      <section className="flex items-center gap-4 rounded-card border border-dashed border-line bg-surface p-6">
        <span className="grid h-11 w-11 place-items-center rounded-lg bg-tint text-accent">
          <Folder size={20} aria-hidden="true" />
        </span>
        <div className="flex-1">
          <p className="font-semibold">Add ASC logs</p>
          <p className="text-sm text-ink-2">Vector ASC files, folders with subfolders</p>
        </div>
        <FilePickerButton onFiles={add} className={btn}>
          Select files
        </FilePickerButton>
        <FilePickerButton folder onFiles={add} className={btn}>
          Select folder
        </FilePickerButton>
      </section>
    );
  }
  const range = l.days.length ? fmtDateRange(l.days[0].date, l.days.at(-1)!.date) : "dates unknown";
  return (
    <section className={l.limit.blocked ? "rounded-card border border-danger/40 bg-danger-tint p-6" : card}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-lg font-semibold tabular">
            {fmtInt(l.files)} ASC files · {fmtBytes(l.bytes)} · ≈ {fmtCount(l.estLines)} lines
          </p>
          <p className="text-sm text-ink-2">
            Classic CAN · {l.folders.length} folder{l.folders.length > 1 ? "s" : ""} · {range}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <FilePickerButton folder onFiles={add} className={btn}>
            Add more
          </FilePickerButton>
          <button type="button" className={btn} onClick={() => send(env("files.clear", {}))}>
            Clear all
          </button>
        </div>
      </div>

      {l.limit.blocked && (
        <p role="alert" className="mt-4 flex items-center gap-2 text-sm font-medium text-danger">
          <XCircle size={16} aria-hidden="true" /> {l.limit.reason} Remove a folder to continue.
        </p>
      )}
      {(l.unreadableHeader > 0 || l.relativeTimestamps > 0) && (
        <p className="mt-4 flex items-center gap-2 text-sm text-warning-text">
          <AlertTriangle size={16} aria-hidden="true" />
          {l.unreadableHeader > 0 && `${l.unreadableHeader} file(s) with an unreadable date header. `}
          {l.relativeTimestamps > 0 && `${l.relativeTimestamps} file(s) with relative timestamps (not supported). `}
          They will be skipped.
        </p>
      )}

      <div className="mt-5 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Calendar days={l.days} />
        <div>
          <p className="mb-2 text-sm font-medium">Folders</p>
          <ul className="divide-y divide-line rounded-lg border border-line">
            {l.folders.map((f) => (
              <li key={f.folder} className="flex items-center gap-2 px-3 py-2 text-[13px]">
                <Folder size={15} className="shrink-0 text-accent" aria-hidden="true" />
                <code className="min-w-0 flex-1 truncate font-mono">{f.folder}</code>
                <span className="tabular text-ink-2">{fmtInt(f.files)} files</span>
                <button
                  type="button"
                  aria-label={`Remove ${f.folder}`}
                  className="rounded p-1 text-ink-3 hover:bg-subtle hover:text-danger"
                  onClick={() => send(env("files.removeFolder", { folder: f.folder }))}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Calendar({ days }: { days: DayCoverage[] }) {
  if (!days.length) return <p className="text-sm text-ink-2">No dates found in the file headers.</p>;
  const byDate = new Map(days.map((d) => [d.date, d]));
  const maxH = Math.max(...days.map((d) => d.hours));
  const months = [...new Set(days.map((d) => d.date.slice(0, 7)))].slice(0, 3);
  return (
    <div className="flex flex-col gap-4">
      {months.map((ym) => {
        const [y, m] = ym.split("-").map(Number);
        const first = new Date(Date.UTC(y, m - 1, 1));
        const lead = (first.getUTCDay() + 6) % 7; // Monday first
        const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
        return (
          <div key={ym} className="rounded-lg border border-line p-4">
            <div className="mb-3 flex items-center justify-between text-sm">
              <span className="font-medium">
                {monthName(m - 1)} {y}
              </span>
              <span className="flex items-center gap-1.5 text-xs text-ink-2">
                Hours recorded: fewer <i className="h-2.5 w-2.5 rounded-sm bg-[#A9C1FF]" /> <i className="h-2.5 w-2.5 rounded-sm bg-primary" /> more
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-xs">
              {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                <span key={i} className="pb-1 text-ink-3">
                  {d}
                </span>
              ))}
              {Array.from({ length: lead }, (_, i) => (
                <span key={`b${i}`} />
              ))}
              {Array.from({ length: count }, (_, i) => {
                const date = `${ym}-${String(i + 1).padStart(2, "0")}`;
                const d = byDate.get(date);
                const strong = d && d.hours >= maxH * 0.6;
                return (
                  <span
                    key={date}
                    title={d ? `${d.hours.toFixed(1)} h recorded · ${d.files} files` : undefined}
                    className={`rounded py-1 tabular ${d ? (strong ? "bg-primary font-medium text-white" : "bg-[#A9C1FF] font-medium") : "text-ink-2"}`}
                  >
                    {i + 1}
                  </span>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Skipped({ items }: { items: IntakeState["skipped"] }) {
  return (
    <details className="rounded-card border border-line bg-surface px-4 py-3 text-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-ink-2">
        <ChevronDown size={14} aria-hidden="true" /> {items.length} file{items.length > 1 ? "s" : ""} skipped
      </summary>
      <ul className="mt-2 max-h-48 overflow-auto">
        {items.map((it, i) => (
          <li key={`${it.relPath}-${i}`} className="py-0.5 text-[13px]">
            <code className="font-mono">{it.relPath}</code> <span className="text-ink-2">— {SKIP_TEXT[it.reason]}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
