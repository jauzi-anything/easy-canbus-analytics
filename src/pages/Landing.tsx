// F01 · Landing: tool-first, no marketing sections (CBW-FR-01, FR-02).
import { ArrowRight, Circle, FileSpreadsheet, FilePlus2, FolderOpen, ShieldCheck, SlidersHorizontal, Upload } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { useRecentAnalyses, useSavedDbcs } from "../app/library";
import { send } from "../app/engineClient";
import { ensureSampleReport } from "../app/sampleReport";
import { startNewAnalysis } from "../app/setupStore";
import { env, type SourceInput } from "../core/events";
import { useWindowDrop } from "../ui/fileDrop";
import { FilePickerButton } from "../ui/pickers";
import { DropOverlay, TopBar } from "../ui/shell";

export default function Landing() {
  const navigate = useNavigate();
  const addFiles = (sources: SourceInput[]) => {
    startNewAnalysis();
    send(env("files.clear", {}));
    send(env("files.add", { sources }));
    navigate("/new/files");
  };
  const dragging = useWindowDrop(addFiles);
  const saved = useSavedDbcs();
  const recent = useRecentAnalyses();
  const pickSaved = (sha256: string) => {
    startNewAnalysis();
    send(env("files.clear", {}));
    send(env("dbc.useSaved", { sha256 }));
    navigate("/new/files");
  };

  return (
    <div className="flex min-h-screen flex-col">
      <TopBar />
      <DropOverlay show={dragging} />
      <main className="flex flex-1 flex-col items-center justify-between px-6 pb-10 pt-14 lg:px-8 lg:pt-36">
        <div className="flex w-full max-w-[720px] flex-col items-center gap-6 text-center">
          <div className="rounded-lg border border-warning/40 bg-warning-tint px-4 py-2 text-xs text-warning-text lg:hidden">
            Processing large CAN logs works best on desktop Chrome or Edge. You can still browse saved reports and the sample report here.
          </div>
          <div className="flex flex-col items-center gap-4">
            <h1 className="text-[40px] font-bold leading-[48px] tracking-[-0.8px]">Process CAN bus data</h1>
            <p className="max-w-[640px] text-lg text-ink-2">
              Convert ASC log files and a DBC file into an Excel report, charts, and EV efficiency (km/kWh). Files are
              processed in your browser.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
            <FilePickerButton
              onFiles={addFiles}
              className="inline-flex h-16 w-full items-center justify-center gap-2 rounded-lg bg-primary text-base font-semibold text-white transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:w-80"
            >
              <Upload size={20} aria-hidden="true" />
              Select files
            </FilePickerButton>
            <FilePickerButton
              folder
              onFiles={addFiles}
              className="inline-flex h-16 items-center justify-center gap-2 rounded-lg border border-line bg-surface px-7 text-base font-semibold transition-colors duration-150 hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <FolderOpen size={20} className="text-ink-2" aria-hidden="true" />
              Select folder
            </FilePickerButton>
          </div>

          <p className="text-sm text-ink-2">or drop ASC, DBC, folders, or .zip anywhere on this page</p>

          <div className="flex flex-wrap justify-center gap-2">
            <Chip>
              DBC file · required · <code className="font-mono text-xs">.dbc</code>
            </Chip>
            <Chip>
              ASC logs · required · <code className="font-mono text-xs">.asc</code>, folders, or <code className="font-mono text-xs">.zip</code>
            </Chip>
          </div>

          {saved.length > 0 && (
            <p className="flex flex-wrap items-center justify-center gap-2 text-[13px] text-ink-2">
              Or use a saved DBC:
              {saved.map((d) => (
                <button key={d.sha256} type="button" onClick={() => pickSaved(d.sha256)} className="rounded-chip border border-line bg-surface px-2.5 py-1 hover:bg-subtle">
                  <code className="font-mono text-xs">{d.fileName}</code>
                  {d.vehicle && <span className="text-ink-2"> · {d.vehicle}</span>}
                </button>
              ))}
            </p>
          )}

          <p className="flex flex-wrap items-center justify-center gap-4 text-xs font-medium text-success-text">
            <span className="flex items-center gap-1.5">
              <ShieldCheck size={16} aria-hidden="true" />
              Files are not uploaded. Processing happens on this computer.
            </span>
            <button
              type="button"
              onClick={() => void ensureSampleReport().then((id) => navigate(`/analyses/${id}`))}
              className="text-primary hover:underline"
            >
              Try sample report →
            </button>
          </p>
        </div>

        {recent.length > 0 && (
          <section className="mt-10 w-full max-w-[880px] rounded-card border border-line bg-surface p-5 text-left">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-semibold">Recent analyses</h2>
              <Link to="/analyses" className="text-sm text-primary hover:underline">View all</Link>
            </div>
            <ul className="divide-y divide-line text-sm">
              {recent.map((a) => (
                <li key={a.id}>
                  <Link to={`/analyses/${a.id}`} className="flex items-center justify-between gap-4 py-2 hover:text-primary">
                    <span className="font-medium">{a.name}</span>
                    <span className="text-ink-2">
                      {a.setup.vehicle.name} · {a.eff?.total?.kmKwhVxi ? `${a.eff.total.kmKwhVxi.toFixed(2)} km/kWh` : "—"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <ol className="flex flex-wrap items-center justify-center gap-4 pt-16 text-[13px] font-medium">
          <li className="flex items-center gap-1">
            <FilePlus2 size={16} className="text-primary" aria-hidden="true" />1 Add DBC and ASC
          </li>
          <ArrowRight size={16} className="text-ink-3" aria-hidden="true" />
          <li className="flex items-center gap-1">
            <SlidersHorizontal size={16} className="text-primary" aria-hidden="true" />2 Choose signals
          </li>
          <ArrowRight size={16} className="text-ink-3" aria-hidden="true" />
          <li className="flex items-center gap-1">
            <FileSpreadsheet size={16} className="text-primary" aria-hidden="true" />3 Get Excel and charts
          </li>
        </ol>
      </main>
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-8 py-3 text-xs text-ink-2">
        <span>Vector ASC (Classic CAN) and DBC files, including GBK and GB18030 encodings. Up to 10,000 files or 8 GB per run.</span>
        <span>v0.2</span>
      </footer>
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[13px] font-medium">
      <Circle size={14} className="text-ink-3" aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
}
