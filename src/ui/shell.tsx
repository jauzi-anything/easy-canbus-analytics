import { Check, Upload } from "lucide-react";
import { useEffect } from "react";
import { Link, useLocation } from "react-router";
import { setReturnTo } from "../app/setupStore";

export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <rect width="28" height="28" rx="7" fill="#EEF3FF" />
      <path d="M5 16h3.5l2-6 3 8 3-6 2 4H23" fill="none" stroke="#2F6BFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const STEPS = ["Files", "Signals", "Settings", "Review"];

/** Tool shell top bar (landing and new-analysis flow). `step` is 1..4 inside the flow. */
export function TopBar({ step }: { step?: number }) {
  const { pathname } = useLocation();
  useEffect(() => {
    if (step && pathname.startsWith("/new/")) setReturnTo(pathname);
  }, [step, pathname]);
  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between border-b border-line bg-surface px-8">
      <Link to="/" className="flex items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-accent">
        <LogoMark />
        <span className="text-[15px] font-semibold">CANBus Processor</span>
      </Link>
      {step ? (
        <nav aria-label="Steps" className="flex items-center gap-2 text-sm">
          {STEPS.map((label, i) => {
            const n = i + 1;
            const done = n < step;
            const active = n === step;
            return (
              <span key={label} className="flex items-center gap-2">
                {i > 0 && <span className="text-ink-3">·</span>}
                <span
                  aria-current={active ? "step" : undefined}
                  className={
                    active
                      ? "flex items-center gap-1.5 rounded-full bg-tint px-3 py-1 font-medium text-primary"
                      : done
                        ? "flex items-center gap-1.5 px-1 text-success-text"
                        : "flex items-center gap-1.5 px-1 text-ink-2"
                  }
                >
                  {done ? (
                    <Check size={14} aria-hidden="true" />
                  ) : (
                    <span className={`grid h-4 w-4 place-items-center rounded-full text-[10px] ${active ? "bg-primary text-white" : "bg-subtle"}`}>
                      {n}
                    </span>
                  )}
                  {label}
                </span>
              </span>
            );
          })}
        </nav>
      ) : (
        <span />
      )}
      <nav aria-label="Main" className="flex items-center gap-6 text-[13px] font-medium text-ink-2">
        <Link to="/analyses" className="hover:text-ink">
          My analyses
        </Link>
        <Link to="/help" className="hover:text-ink">
          Help
        </Link>
      </nav>
    </header>
  );
}

/** Full-window overlay while files are dragged over the page (F02). */
export function DropOverlay({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-50 bg-page/80">
      <div className="absolute inset-4 grid place-items-center rounded-card border-2 border-dashed border-accent bg-tint">
        <div className="text-center">
          <Upload className="mx-auto text-accent" size={40} aria-hidden="true" />
          <p className="mt-3 text-xl font-semibold">Drop files to add them</p>
          <p className="mt-1 text-sm text-ink-2">DBC, ASC, folders, or .zip</p>
        </div>
      </div>
    </div>
  );
}

export function Placeholder({ title }: { title: string }) {
  return (
    <div className="min-h-screen">
      <TopBar />
      <main className="mx-auto max-w-xl px-8 pt-32 text-center">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="mt-2 text-ink-2">This screen is not built yet.</p>
        <Link to="/" className="mt-6 inline-block text-sm font-medium text-primary hover:underline">
          Go to the start page
        </Link>
      </main>
    </div>
  );
}
