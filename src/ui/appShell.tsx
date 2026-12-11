// App shell: sidebar + content header (reports and workspace pages).
import { ArrowLeft, BarChart3, Bus, HardDrive, HelpCircle, Plus, Settings as SettingsIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router";
import { useSetup } from "../app/setupStore";
import { useApp } from "../app/store";
import { bus } from "../core/bus";
import { HelpPanel } from "./help";
import { fmtBytes } from "./format";
import { LogoMark } from "./shell";

const STEP_LABEL: Record<string, string> = {
  "/new/files": "Files",
  "/new/signals": "Signals",
  "/new/settings": "Settings",
  "/new/review": "Review",
};

function useStorage(): { used: number; quota: number } | null {
  const [v, setV] = useState<{ used: number; quota: number } | null>(null);
  useEffect(() => {
    const read = () =>
      navigator.storage?.estimate?.().then((e) => setV({ used: e.usage ?? 0, quota: e.quota ?? 0 }));
    void read();
    const offs = [bus.on("analysis.completed", read), bus.on("analysis.noData", read)];
    window.addEventListener("cbw:storage", read);
    return () => {
      offs.forEach((o) => o());
      window.removeEventListener("cbw:storage", read);
    };
  }, []);
  return v;
}

const navCls = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${isActive ? "border border-line bg-surface font-medium text-primary" : "border border-transparent text-ink-2 hover:bg-surface/70"}`;

export function AppShell({ crumbs, children }: { crumbs: { label: string; to?: string }[]; children: ReactNode }) {
  const storage = useStorage();
  const [help, setHelp] = useState(false);
  const navigate = useNavigate();
  const returnTo = useSetup((s) => s.returnTo);
  const intake = useApp((s) => s.intake);
  const hasSetup = !!(intake.dbc || intake.logs || intake.dbcError || intake.status === "scanning");
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key.toLowerCase() === "n" && !e.ctrlKey && !e.metaKey && !/INPUT|TEXTAREA|SELECT/.test(t.tagName)) navigate("/");
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [navigate]);
  const pct = storage && storage.quota ? Math.min(100, (storage.used / storage.quota) * 100) : 0;
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-line bg-sidebar p-4">
        <Link to="/" className="mb-5 flex items-center gap-2.5 px-1">
          <LogoMark size={32} />
          <span>
            <span className="block text-[15px] font-semibold leading-tight">CANBus Processor</span>
            <span className="block text-xs text-ink-2">Local workspace</span>
          </span>
        </Link>
        <Link to="/" className="mb-5 flex items-center justify-between rounded-lg bg-primary px-3 py-2.5 text-sm font-semibold text-white hover:bg-primary-hover">
          <span className="flex items-center gap-2">
            <Plus size={16} aria-hidden="true" /> New analysis
          </span>
          <kbd className="rounded bg-white/20 px-1.5 text-xs">N</kbd>
        </Link>
        <nav aria-label="Workspace" className="flex flex-col gap-1">
          <NavLink to="/analyses" className={navCls}>
            <BarChart3 size={16} aria-hidden="true" /> Analyses
          </NavLink>
          <NavLink to="/vehicles" className={navCls}>
            <Bus size={16} aria-hidden="true" /> Vehicles
          </NavLink>
          <NavLink to="/settings" className={navCls}>
            <SettingsIcon size={16} aria-hidden="true" /> Settings
          </NavLink>
        </nav>
        <div className="mt-auto flex flex-col gap-3">
          <button type="button" onClick={() => setHelp(true)} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-ink-2 hover:bg-surface/70">
            <HelpCircle size={16} aria-hidden="true" /> Help and docs
          </button>
          <Link to="/settings" className="rounded-lg border border-line bg-surface p-3 text-xs">
            <span className="flex justify-between">
              <span className="flex items-center gap-1.5 text-ink-2">
                <HardDrive size={13} aria-hidden="true" /> Browser storage
              </span>
              <span className="tabular">{storage ? `${fmtBytes(storage.used)} / ${fmtBytes(storage.quota)}` : "—"}</span>
            </span>
            <span className="mt-2 block h-1 overflow-hidden rounded-full bg-subtle">
              <span className={`block h-full ${pct > 80 ? "bg-warning" : "bg-accent"}`} style={{ width: `${Math.max(pct, 1)}%` }} />
            </span>
          </Link>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-line px-8">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm">
            {crumbs.map((c, i) => (
              <span key={i} className="flex items-center gap-2">
                {i > 0 && <span className="text-ink-3">/</span>}
                {c.to ? (
                  <Link to={c.to} className="text-ink-2 hover:text-ink">
                    {c.label}
                  </Link>
                ) : (
                  <span className="font-medium">{c.label}</span>
                )}
              </span>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            {returnTo && hasSetup && (
              <Link
                to={returnTo}
                className="inline-flex items-center gap-1.5 rounded-lg border border-accent/40 bg-tint px-3 py-1.5 text-[13px] font-medium text-primary hover:bg-tint/80 focus-visible:outline-2 focus-visible:outline-accent"
              >
                <ArrowLeft size={15} aria-hidden="true" />
                Back to {STEP_LABEL[returnTo] ?? "setup"}
              </Link>
            )}
            <button type="button" aria-label="Help" onClick={() => setHelp(true)} className="rounded-lg border border-line p-1.5 text-ink-2 hover:bg-subtle">
              <HelpCircle size={18} />
            </button>
          </div>
        </header>
        <main className="min-w-0 flex-1 px-8 py-6">{children}</main>
      </div>
      {help && <HelpPanel onClose={() => setHelp(false)} />}
    </div>
  );
}
