// Data quality tab (F25): health score, checks, coverage, run details (FR-46, CBW-BR-22).
import { AlertTriangle, CheckCircle2, Copy, XCircle } from "lucide-react";
import { shortDate, useGrid } from "../../app/analysisData";
import type { AnalysisRecord } from "../../core/model";
import { EFF_ROLE_LABEL, MS_PER_DAY, type EffRole } from "../../engine/config";
import { Legend, WindowStrips, type WindowSeg } from "../../ui/charts";
import { btn, card } from "../../ui/kit";

export const APP_VERSION = "0.2.0";
type Tone = "ok" | "warn" | "bad";

export function checks(rec: AnalysisRecord): { title: string; tone: Tone; text: React.ReactNode }[] {
  const q = rec.quality;
  const skipped = q.files_bad_header + q.files_relative + q.files_open_failed;
  const broken = q.frames_corrupt + q.frames_short;
  const pct = q.frame_lines ? (broken / q.frame_lines) * 100 : 0;
  const nSel = rec.setup.signalKeys.length;
  const out: { title: string; tone: Tone; text: React.ReactNode }[] = [
    { title: "Files", tone: skipped ? "warn" : "ok", text: `${(q.files_read - skipped).toLocaleString("en-US")} of ${q.files_read.toLocaleString("en-US")} read · ${skipped} skipped${q.files_no_frames ? ` · ${q.files_no_frames} without usable frames` : ""}` },
    { title: "Frames", tone: pct > 1 ? "warn" : "ok", text: `${(q.lines_total / 1e6).toFixed(2)} M lines · ${broken.toLocaleString("en-US")} broken frames (${pct.toFixed(3)} %)` },
    {
      title: "Timestamps",
      tone: q.frames_bad_time ? "warn" : "ok",
      text: q.frames_bad_time ? `${q.frames_bad_time.toLocaleString("en-US")} frames with bad timestamps. Not used in results${rec.hasRaw ? "; kept in Raw Data with a note" : ""}.` : "All timestamps are consistent.",
    },
    {
      title: "DBC coverage",
      tone: rec.unknownIds.length ? "warn" : "ok",
      text: rec.unknownIds.length ? <>CAN IDs in the sample file that are not in the DBC: <code className="font-mono text-xs">{rec.unknownIds.join(", ")}</code>. Update the DBC to decode them.</> : "Every CAN ID in the sample file is in the DBC.",
    },
    { title: "Signals with data", tone: rec.cols.length < nSel ? "warn" : "ok", text: `${rec.cols.length} of ${nSel} selected signals have data.` },
  ];
  if (q.values_na) out.push({ title: "Not-available values", tone: "ok", text: `${q.values_na.toLocaleString("en-US")} "not available" values (all bits 1) were dropped.` });
  return out;
}

export function healthScore(rec: AnalysisRecord): number {
  const c = checks(rec);
  return Math.max(0, 100 - c.filter((x) => x.tone === "warn").length - 5 * c.filter((x) => x.tone === "bad").length);
}

const icon = (t: Tone) =>
  t === "ok" ? <CheckCircle2 size={18} className="text-success" aria-label="OK" /> : t === "warn" ? <AlertTriangle size={18} className="text-warning" aria-label="Attention" /> : <XCircle size={18} className="text-danger" aria-label="Problem" />;

export default function QualityTab({ rec }: { rec: AnalysisRecord }) {
  const grid = useGrid(rec);
  const score = healthScore(rec);
  const c = checks(rec);
  const label = score >= 95 ? "Good" : score >= 80 ? "Fair" : "Poor";
  const attn = c.filter((x) => x.tone !== "ok").length;

  // Coverage: bins with data; gaps over 5 minutes are shown as missing.
  const cover = rec.days.slice(0, 31).map((d) => {
    const d0 = Date.parse(d + "T00:00:00Z");
    const segs: WindowSeg[] = [];
    let gaps = 0;
    if (grid) {
      let s0 = NaN, last = NaN;
      for (const b of grid.bins) {
        if (b < d0 || b >= d0 + MS_PER_DAY) continue;
        if (Number.isNaN(s0)) s0 = b;
        else if (b - last > 300_000) {
          segs.push({ startMs: s0, endMs: last + grid.binMs, kind: "moving" });
          gaps++;
          s0 = b;
        }
        last = b;
      }
      if (!Number.isNaN(s0)) segs.push({ startMs: s0, endMs: last + grid.binMs, kind: "moving" });
    }
    return { label: shortDate(d), dayStartMs: d0, segs, gaps, date: d };
  });
  const gapDays = cover.filter((x) => x.gaps > 0);

  const diag = () => {
    const lines = [
      `CANBus Processor Web ${APP_VERSION}`,
      `Browser: ${navigator.userAgent}`,
      `Analysis: ${rec.id}`,
      `Started: ${new Date(rec.createdAt).toISOString()}`,
      `Duration: ${(rec.durationMs / 1000).toFixed(1)} s · Peak memory ≈ ${rec.peakMb} MB`,
      `Files: ${rec.input.files} · ${(rec.input.bytes / 2 ** 20).toFixed(1)} MB · Days: ${rec.days.length}`,
      `DBC encoding: ${rec.dbc.encoding} · IDs fixed: ${rec.dbc.idsFixed}`,
      `Signals: ${rec.setup.signalKeys.length} selected, ${rec.cols.length} with data · base bin ${rec.binMs} ms`,
      `Settings: eff=${rec.setup.doEff} breakdown=${rec.setup.doBreakdown} split=${rec.setup.splitByDay} raw=${rec.setup.keepRaw}`,
      `Quality: ${JSON.stringify(rec.quality)}`,
      `Notes: ${rec.notes.join(" | ") || "-"}`,
    ];
    void navigator.clipboard.writeText(lines.join("\n"));
  };

  return (
    <div className="flex flex-col gap-5">
      <section className={`${card} flex items-center gap-6`}>
        <svg viewBox="0 0 80 80" className="h-20 w-20" aria-hidden="true">
          <circle cx="40" cy="40" r="32" fill="none" stroke="#E7E8EC" strokeWidth="8" />
          <circle cx="40" cy="40" r="32" fill="none" stroke={score >= 95 ? "#16A34A" : score >= 80 ? "#D97706" : "#DC2626"} strokeWidth="8" strokeDasharray={`${(score / 100) * 201} 201`} transform="rotate(-90 40 40)" strokeLinecap="round" />
          <text x="40" y="40" textAnchor="middle" fontSize="15" fontWeight="600" fill="#0F1115">{score} %</text>
          <text x="40" y="54" textAnchor="middle" fontSize="9" fill="#16A34A">{label}</text>
        </svg>
        <div>
          <h2 className="font-semibold">Data health</h2>
          <p className="text-sm text-ink-2">{attn ? `Results are ${score >= 95 ? "reliable" : "usable"}. ${attn} item${attn > 1 ? "s need" : " needs"} attention.` : "Results are reliable."}</p>
        </div>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        {c.map((x) => (
          <section key={x.title} className={card}>
            <h3 className="flex items-center gap-2 font-semibold">{icon(x.tone)}{x.title}</h3>
            <p className="mt-1.5 text-sm text-ink-2">{x.text}</p>
          </section>
        ))}
        <section className={card}>
          <h3 className="flex items-center gap-2 font-semibold">{icon(Object.keys(rec.effRoles).length >= 4 ? "ok" : "warn")}Efficiency inputs</h3>
          <dl className="mt-2 text-sm">
            {Object.entries(rec.effRoles).map(([r, n]) => (
              <div key={r} className="flex justify-between border-b border-line py-1 last:border-0">
                <dt className="text-ink-2">{EFF_ROLE_LABEL[r as EffRole]}</dt>
                <dd className="font-mono text-xs">{n}</dd>
              </div>
            ))}
            {!Object.keys(rec.effRoles).length && <p className="text-ink-2">No efficiency signals found.</p>}
          </dl>
        </section>
      </div>
      <section className={card}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Data coverage</h2>
          <Legend items={[{ label: "Data", color: "#2F6BFF" }, { label: "No data", color: "#F1F2F5" }]} />
        </div>
        <WindowStrips days={cover} />
        <p className="mt-2 text-xs text-ink-2">
          {gapDays.length ? gapDays.map((g) => `${g.gaps} gap${g.gaps > 1 ? "s" : ""} longer than 5 minutes on ${g.label}`).join(" · ") : "No gaps longer than 5 minutes."}
        </p>
      </section>
      <section className={card}>
        <h2 className="mb-2 font-semibold">Run details</h2>
        <dl className="grid gap-x-8 text-sm sm:grid-cols-2">
          {[
            ["Started", new Date(rec.createdAt).toLocaleString("en-GB")],
            ["Duration", `${(rec.durationMs / 1000).toFixed(1)} s`],
            ["Peak memory", `≈ ${rec.peakMb} MB`],
            ["Base resolution", rec.binMs >= 1000 ? `${rec.binMs / 1000} s` : `${rec.binMs} ms`],
            ["DBC", `${rec.dbc.fileName} (${rec.dbc.encoding})`],
            ["Engine", `v${APP_VERSION}`],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between border-b border-line py-1.5">
              <dt className="text-ink-2">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex items-center gap-3">
          <button type="button" className={btn} onClick={diag}><Copy size={14} aria-hidden="true" /> Copy diagnostics</button>
          <span className="text-xs text-ink-2">Paste this when you ask for help. It contains no signal values or file contents.</span>
        </div>
        {rec.log.length > 0 && (
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer text-ink-2">Show log</summary>
            <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-page p-3 font-mono text-xs">{rec.log.join("\n")}</pre>
          </details>
        )}
      </section>
    </div>
  );
}
