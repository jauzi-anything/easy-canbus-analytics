// Shared UI building blocks (design tokens in src/index.css).
import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { getNumLocale } from "./format";
import { TopBar } from "./shell";

export const card = "rounded-card border border-line bg-surface p-6 shadow-[0_1px_2px_rgba(16,17,21,0.04)]";
export const btn =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-[13px] font-medium hover:bg-subtle focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50";
export const btnPrimary =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:bg-subtle disabled:text-ink-3";
export const input =
  "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm focus:border-accent focus:outline-2 focus:outline-accent/30";

/** Step layout of the new-analysis flow: main area + sticky right panel with the primary action. */
export function FlowLayout(p: {
  step: number;
  main: ReactNode;
  panel: ReactNode;
  back?: string;
  action: string;
  blocker?: string | null;
  onAction: () => void;
  extra?: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <TopBar step={p.step} />
      <div className="flex flex-1">
        <main className="min-w-0 flex-1 px-8 py-8">{p.main}</main>
        <aside className="sticky top-16 flex h-[calc(100vh-64px)] w-[360px] shrink-0 flex-col border-l border-line bg-surface p-6">
          <div className="min-h-0 flex-1 overflow-auto">{p.panel}</div>
          <div className="border-t border-line pt-4">
            {p.extra}
            {p.back && (
              <Link to={p.back} className="mb-3 block text-center text-sm text-ink-2 hover:text-ink">
                Back
              </Link>
            )}
            {p.blocker && <p className="mb-2 text-center text-xs text-ink-2">{p.blocker}</p>}
            <button type="button" disabled={!!p.blocker} onClick={p.onAction} className={`${btnPrimary} h-[52px] w-full text-base`}>
              {p.action}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}

export function Sparkline({ data, width = 64, height = 20, color = "#2F6BFF" }: { data: number[]; width?: number; height?: number; color?: string }) {
  const pts = data.filter((v) => Number.isFinite(v));
  if (pts.length < 2) return <span className="inline-block" style={{ width, height }} />;
  const mn = Math.min(...pts);
  const mx = Math.max(...pts);
  const span = mx - mn || 1;
  const d = data
    .map((v, i) => (Number.isFinite(v) ? `${(i / (data.length - 1)) * width},${height - 2 - ((v - mn) / span) * (height - 4)}` : null))
    .filter(Boolean)
    .join(" ");
  return (
    <svg width={width} height={height} aria-hidden="true" className="shrink-0">
      <polyline points={d} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

/** Modal dialog with a flat overlay (no blur). Closes on Escape. */
export function Modal(p: { title: string; sub?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && p.onClose();
    window.addEventListener("keydown", k);
    ref.current?.querySelector<HTMLElement>("input,button,select")?.focus();
    return () => window.removeEventListener("keydown", k);
  }, [p]);
  return createPortal(
    <div className="fixed inset-0 z-40 grid place-items-center bg-ink/40 p-6" role="dialog" aria-modal="true" aria-label={p.title}>
      <div ref={ref} className="flex max-h-[85vh] w-full flex-col rounded-card bg-surface shadow-xl" style={{ maxWidth: p.width ?? 560 }}>
        <div className="flex items-start justify-between border-b border-line px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold">{p.title}</h2>
            {p.sub && <p className="text-sm text-ink-2">{p.sub}</p>}
          </div>
          <button type="button" aria-label="Close" className={btn} onClick={p.onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="overflow-auto px-6 py-5">{p.children}</div>
        {p.footer && <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-4">{p.footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Badge({ tone, children }: { tone: "ok" | "warn" | "bad" | "info" | "neutral"; children: ReactNode }) {
  const c = {
    ok: "bg-success-tint text-success-text",
    warn: "bg-warning-tint text-warning-text",
    bad: "bg-danger-tint text-danger",
    info: "bg-tint text-primary",
    neutral: "bg-subtle text-ink-2",
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${c}`}>{children}</span>;
}

export const fmtNum = (v: number | null | undefined, digits = 2) =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toLocaleString(getNumLocale(), { maximumFractionDigits: digits, minimumFractionDigits: 0 });
