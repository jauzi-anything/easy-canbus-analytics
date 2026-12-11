// Help panel (FR-65). Short guide adapted from the desktop USER_GUIDE.
import { ChevronDown, X } from "lucide-react";
import { useState } from "react";

const STEPS = [
  "Select a DBC file and your ASC logs (files, folders).",
  "Check the vehicle and its battery capacity.",
  "Choose a signal template, then fine-tune the signals.",
  "Check the feasibility estimate. Apply a suggestion if it is too large.",
  "Run the analysis and keep the tab open.",
  "Explore the report and export Excel, charts, or CSV.",
];

const FAQ: [string, string][] = [
  ["Why do the two km/kWh values differ?", "V × I integrates measured voltage times current and is usually more accurate. SOC uses the drop in state of charge times the battery capacity. Both should be close. If they differ a lot, check the battery capacity of the vehicle."],
  ["Why are some time-series cells empty?", "Signals are sent at different rates. A slow signal (for example an energy counter every 5 s) only has values in some time steps. Summary values and efficiency use every frame and are not affected."],
  ["What does 'Completed with notes' mean?", "The results are ready, but something needs your attention, for example frames with bad timestamps or files that could not be read. See the Data quality tab."],
  ["Why are some CAN IDs not decoded?", "They are in the logs but not in the DBC, so their signals cannot be read. This means the DBC is incomplete; it is not an app error."],
  ["Are my files uploaded?", "No. Files are read and processed by your browser on this computer. Nothing is sent to a server."],
  ["How is the efficiency window counted?", "Each day is counted from the first to the last movement (> 1 km/h). Parked time in between counts because accessories keep running. Parked files that are charging are excluded."],
];

const GLOSSARY: [string, string][] = [
  ["SOC", "State of charge, battery level in %."],
  ["SoH", "State of health estimate: net V × I energy divided by SOC-based energy."],
  ["Regen", "Energy returned to the battery while braking."],
  ["V × I", "Voltage times current = power; summed over time it becomes energy."],
  ["DBC", "The dictionary that explains every CAN message and signal."],
  ["ASC", "Vector log file with every CAN frame."],
  ["Frame", "One CAN message, one line in an ASC file."],
  ["Signal", "One value inside a message, for example speed."],
];

export function HelpPanel({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(0);
  const [q, setQ] = useState("");
  const match = (t: string) => t.toLowerCase().includes(q.toLowerCase());
  return (
    <aside role="dialog" aria-label="Help" className="fixed right-0 top-0 z-30 flex h-full w-[420px] flex-col border-l border-line bg-surface shadow-xl">
      <div className="flex items-center justify-between border-b border-line p-5">
        <h2 className="text-lg font-semibold">Help</h2>
        <button type="button" aria-label="Close help" onClick={onClose} className="rounded-lg border border-line p-1.5 hover:bg-subtle">
          <X size={16} />
        </button>
      </div>
      <div className="flex-1 space-y-6 overflow-auto p-5 text-sm">
        <input className="w-full rounded-lg border border-line px-3 py-2" placeholder="Search help" value={q} onChange={(e) => setQ(e.target.value)} />
        <section>
          <h3 className="mb-2 font-semibold">Quick start</h3>
          <ol className="list-decimal space-y-1 pl-5 text-ink-2">
            {STEPS.filter(match).map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </section>
        <section>
          <h3 className="mb-2 font-semibold">Common questions</h3>
          {FAQ.filter(([a, b]) => match(a) || match(b)).map(([a, b], i) => (
            <div key={a} className="border-b border-line">
              <button type="button" className="flex w-full items-center justify-between py-2.5 text-left" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>
                {a} <ChevronDown size={15} className={open === i ? "rotate-180" : ""} aria-hidden="true" />
              </button>
              {open === i && <p className="pb-3 text-ink-2">{b}</p>}
            </div>
          ))}
        </section>
        <section>
          <h3 className="mb-2 font-semibold">Glossary</h3>
          <dl className="space-y-1.5">
            {GLOSSARY.filter(([a, b]) => match(a) || match(b)).map(([a, b]) => (
              <div key={a}>
                <dt className="inline font-medium">{a}: </dt>
                <dd className="inline text-ink-2">{b}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </aside>
  );
}
