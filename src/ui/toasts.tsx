// Toasts for export progress and results (bottom right).
import { CheckCircle2, Info, Loader2, X, XCircle } from "lucide-react";
import { sendExport, dropToast, useToasts } from "../app/exportClient";
import { env } from "../core/events";

export function Toasts() {
  const toasts = useToasts((s) => s.toasts);
  return (
    <div className="fixed bottom-5 right-5 z-50 flex w-[360px] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="rounded-card border border-line bg-surface p-3 text-sm shadow-lg">
          <div className="flex items-start gap-2">
            {t.kind === "progress" ? <Loader2 size={16} className="mt-0.5 animate-spin text-accent" /> : t.kind === "ok" ? <CheckCircle2 size={16} className="mt-0.5 text-success" /> : t.kind === "error" ? <XCircle size={16} className="mt-0.5 text-danger" /> : <Info size={16} className="mt-0.5 text-accent" />}
            <p className="flex-1">{t.text}</p>
            {t.kind === "progress" && t.exportId ? (
              <button type="button" className="text-xs text-primary hover:underline" onClick={() => sendExport(env("export.cancel", { exportId: t.exportId! }))}>
                Cancel
              </button>
            ) : (
              <button type="button" aria-label="Dismiss" onClick={() => dropToast(t.id)}>
                <X size={14} />
              </button>
            )}
          </div>
          {t.kind === "progress" && (
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-subtle">
              <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${Math.max(3, t.pct ?? 0)}%` }} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
