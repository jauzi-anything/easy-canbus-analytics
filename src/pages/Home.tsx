// Home workspace page (F28, CBW-FR-60): 30-day KPIs, vehicle trends, recent analyses, sample report CTA.
import { Bus, Plus, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ensureSampleReport } from "../app/sampleReport";
import { loadLibrary, useSetup } from "../app/setupStore";
import { db } from "../core/db";
import type { AnalysisRecord } from "../core/model";
import { AppShell } from "../ui/appShell";
import { Sparkline } from "../ui/chartsCompat";
import { fmtDateRange } from "../ui/format";
import { Badge, btn, btnPrimary, card, fmtNum } from "../ui/kit";

export default function Home() {
  const vehicles = useSetup((s) => s.vehicles);
  const navigate = useNavigate();
  const [analyses, setAnalyses] = useState<AnalysisRecord[]>([]);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    void loadLibrary();
    void db()
      .then((d) => d.getAll("analyses"))
      .then((l) => setAnalyses(l.filter((a) => a.status === "completed" || a.status === "completed_notes").sort((a, b) => b.createdAt - a.createdAt)));
  }, []);

  const last30 = useMemo(() => {
    const cutoff = now - 30 * 86_400_000;
    const recent = analyses.filter((a) => a.createdAt >= cutoff);
    let dist = 0, net = 0, effSum = 0, effN = 0;
    for (const a of recent) {
      const t = a.eff?.total ?? a.eff?.days[0];
      if (!t) continue;
      if (Number.isFinite(t.distanceKm)) dist += t.distanceKm;
      if (Number.isFinite(t.eNetKwh)) net += t.eNetKwh;
      if (Number.isFinite(t.kmKwhVxi)) { effSum += t.kmKwhVxi; effN++; }
    }
    return { count: recent.length, dist, net, avgEff: effN ? effSum / effN : NaN };
  }, [analyses, now]);

  return (
    <AppShell crumbs={[{ label: "Home" }]}>
      <div className="mx-auto flex max-w-[1200px] flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-[-0.4px]">Workspace overview</h1>
            <p className="text-sm text-ink-2">Last 30 days across your local CAN analyses and vehicle profiles.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} onClick={() => void ensureSampleReport().then((id) => navigate(`/analyses/${id}`))}>
              <Sparkles size={15} className="text-accent" aria-hidden="true" /> Open sample report
            </button>
            <Link to="/" className={btnPrimary}>
              <Plus size={16} aria-hidden="true" /> New analysis
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <div className={card}>
            <p className="text-sm text-ink-2">Analyses (30 days)</p>
            <p className="mt-3 text-[32px] font-semibold leading-none tabular">{last30.count}</p>
          </div>
          <div className={card}>
            <p className="text-sm text-ink-2">Mean efficiency (30d)</p>
            <p className="mt-3 text-[32px] font-semibold leading-none tabular">
              {fmtNum(last30.avgEff)} <span className="text-sm font-normal text-ink-2">km/kWh</span>
            </p>
          </div>
          <div className={card}>
            <p className="text-sm text-ink-2">Distance covered (30d)</p>
            <p className="mt-3 text-[32px] font-semibold leading-none tabular">
              {fmtNum(last30.dist, 0)} <span className="text-sm font-normal text-ink-2">km</span>
            </p>
          </div>
          <div className={card}>
            <p className="text-sm text-ink-2">Net energy (30d)</p>
            <p className="mt-3 text-[32px] font-semibold leading-none tabular">
              {fmtNum(last30.net, 0)} <span className="text-sm font-normal text-ink-2">kWh</span>
            </p>
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <section className={card}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Vehicles</h2>
              <Link to="/vehicles" className="text-sm text-primary hover:underline">Manage</Link>
            </div>
            {vehicles.length ? (
              <ul className="divide-y divide-line">
                {vehicles.map((v) => {
                  const effs = analyses
                    .filter((a) => a.setup.vehicle.id === v.id)
                    .reverse()
                    .map((a) => a.eff?.total?.kmKwhVxi ?? a.eff?.days[0]?.kmKwhVxi ?? NaN)
                    .filter(Number.isFinite);
                  const latest = effs.at(-1);
                  return (
                    <li key={v.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                      <span className="flex items-center gap-2.5">
                        <Bus size={16} className="text-accent" aria-hidden="true" />
                        <span>
                          <span className="block font-medium">{v.name}</span>
                          <span className="text-xs text-ink-2">{v.type} · {v.capacityKwh} kWh</span>
                        </span>
                      </span>
                      <span className="flex items-center gap-3">
                        {effs.length > 1 && <Sparkline data={effs} width={72} height={22} />}
                        <span className="tabular font-medium">{fmtNum(latest)} km/kWh</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-ink-2">No saved vehicles yet. Add one in Settings during an analysis or on the Vehicles page.</p>
            )}
          </section>

          <section className={card}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Recent analyses</h2>
              <Link to="/analyses" className="text-sm text-primary hover:underline">View all</Link>
            </div>
            {analyses.length ? (
              <ul className="divide-y divide-line">
                {analyses.slice(0, 6).map((a) => {
                  const t = a.eff?.total ?? a.eff?.days[0];
                  return (
                    <li key={a.id}>
                      <Link to={`/analyses/${a.id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-primary">
                        <span>
                          <span className="flex items-center gap-2 font-medium">
                            {a.name}
                            {a.id === "sample" && <Badge tone="info">Sample</Badge>}
                          </span>
                          <span className="text-xs text-ink-2">
                            {a.setup.vehicle.name}
                            {a.days.length ? ` · ${fmtDateRange(a.days[0], a.days.at(-1)!)}` : ""}
                          </span>
                        </span>
                        <span className="tabular text-ink-2">{fmtNum(t?.kmKwhVxi)} km/kWh</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-ink-2">No completed analyses yet. Drop files on the start page or open the sample report.</p>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
