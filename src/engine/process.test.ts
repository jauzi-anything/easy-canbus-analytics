import { describe, expect, it } from "vitest";
import { Aggregator, fitStep, goodTimeRanges, meanGrid } from "./aggregate";
import { loadDbc } from "./dbc";
import { DAILY_ROWS, dailyTable, fileMetrics, integrateTrapz, summarizeEfficiency, type FileMetrics } from "./efficiency";
import { estimate, pickBin } from "./estimate";
import { packGrid, unpackGrid } from "./pack";

const DBC = `BO_ 100 SPD: 8 VCU
 SG_ VCU_VehicleSpeed : 0|16@1+ (0.1,0) [0|250] "km/h" VCU
BO_ 2566001395 BMS: 8 BMS
 SG_ BMS_SOC : 0|8@1+ (0.5,0) [0|100] "%" BMS
 SG_ BMS_Current : 8|16@1+ (0.1,-3200) [-3200|3353.5] "A" BMS
 SG_ BMS_Voltage : 24|16@1+ (0.1,0) [0|1000] "V" BMS
`;
const dbc = loadDbc(new TextEncoder().encode(DBC), "t.dbc");

const hex = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");
function asc(lines: [number, string, number[]][]): string {
  const head = "date Sat Sep 12 08:00:00.000 2026\nbase hex  timestamps absolute\n";
  return head + lines.map(([t, id, b]) => `${t.toFixed(6)} 1  ${id}  Rx   d 8 ${b.map(hex).join(" ")}`).join("\n") + "\n";
}
const spd = (kmh: number) => {
  const r = Math.round(kmh * 10);
  return [r & 255, r >> 8, 0, 0, 0, 0, 0, 0];
};
const bms = (soc: number, amps: number, volts: number) => {
  const c = Math.round((amps + 3200) * 10);
  const v = Math.round(volts * 10);
  return [Math.round(soc / 0.5), c & 255, c >> 8, v & 255, v >> 8, 0, 0, 0];
};

function plan(keys = ["VCU_VehicleSpeed", "BMS_SOC"], binMs = 1000, eff = true) {
  const by = new Map<string, ReturnType<typeof dbc.sigs.get>[]>();
  for (const k of ["VCU_VehicleSpeed", "BMS_SOC", "BMS_Current", "BMS_Voltage"]) {
    const s = dbc.sigs.get(k)!;
    by.set(s.msgKey, [...(by.get(s.msgKey) ?? []), s]);
  }
  return {
    bySig: by as Map<string, NonNullable<ReturnType<typeof dbc.sigs.get>>[]>,
    outKeys: keys,
    binMs,
    eff: eff ? { speed: "VCU_VehicleSpeed", soc: "BMS_SOC", volt: "BMS_Voltage", curr: "BMS_Current" } : null,
    breakdown: null,
    currentSign: 1 as const,
    wantRaw: true,
  };
}

describe("aggregation", () => {
  it("averages per bin weighted by sample count and keeps exact stats", () => {
    const a = new Aggregator(plan());
    a.add(asc([[0.1, "64", spd(10)], [0.6, "64", spd(20)], [1.2, "64", spd(30)]]), "a.asc");
    a.finalize();
    expect(a.cols).toEqual(["VCU_VehicleSpeed"]); // BMS_SOC selected but never received: no column
    const m = meanGrid({ bins: a.bins, cols: a.cols, S: a.S, C: a.C, binMs: 1000 });
    expect(Array.from(m.values)).toEqual([15, 30]);
    expect(a.stats.get("VCU_VehicleSpeed")).toEqual([3, 60, 10, 30]);
    const coarse = meanGrid({ bins: a.bins, cols: a.cols, S: a.S, C: a.C, binMs: 1000 }, 2000);
    expect(coarse.values[0]).toBe(20); // (10 + 20 + 30) / 3, not mean of means
  });

  it("drops a small far-away group of frames as bad timestamps and fixes time zero", () => {
    const rows: [number, string, number[]][] = [[99000, "64", spd(5)]];
    for (let i = 0; i < 200; i++) rows.push([12000 + i * 0.1, "64", spd(10)]);
    const a = new Aggregator(plan());
    a.add(asc(rows), "b.asc");
    expect(a.q.frames_bad_time).toBe(1);
    expect(a.q.files_t0_fixed).toBe(1);
    a.finalize();
    // time zero = first good frame, so data starts at the header time 08:00:00
    expect(a.bins[0]).toBe(Date.UTC(2026, 8, 12, 8, 0, 0));
  });

  it("finds good ranges", () => {
    const t = new Float64Array([1, 2, 3, ...Array.from({ length: 1000 }, (_, i) => 500 + i * 0.1)]);
    expect(goodTimeRanges(t)).toEqual([[500, 500 + 999 * 0.1]]);
    // a small group is kept when it is at least 1 % of the frames (same as desktop)
    expect(goodTimeRanges(new Float64Array([1, 2, 3, ...Array.from({ length: 100 }, (_, i) => 500 + i)])).length).toBe(2);
  });

  it("round-trips the grid blob", () => {
    const g = { bins: new Float64Array([1000, 2000]), cols: ["x", "y"], S: new Float64Array([1, 2, 3, 4]), C: new Float64Array([1, 1, 1, 2]), binMs: 1000 };
    const u = unpackGrid(packGrid(g), g.cols);
    expect(Array.from(u.S)).toEqual([1, 2, 3, 4]);
    expect(Array.from(u.C)).toEqual([1, 1, 1, 2]);
    expect(u.binMs).toBe(1000);
  });

  it("computes distance and V x I energy per file", () => {
    const rows: [number, string, number[]][] = [];
    for (let i = 0; i <= 100; i++) {
      rows.push([i, "64", spd(36)]); // 36 km/h for 100 s = 1 km
      rows.push([i, "18F212F3x", bms(80, 100, 600)]); // 60 kW for 100 s
    }
    const a = new Aggregator(plan());
    a.add(asc(rows), "c.asc");
    const f = a.files[0];
    expect(f.distanceKm).toBeCloseTo(1, 6);
    expect(f.maxSpeed).toBeCloseTo(36, 6);
    expect(f.eDischarge).toBeCloseTo((60 * 101) / 3600, 3); // last frame uses the nominal step
    expect(f.eRegen).toBe(0);
  });
});

function fm(p: Partial<FileMetrics> & { startMs: number }): FileMetrics {
  return {
    file: "f", endMs: p.startMs + 60_000, durationS: 60, distanceKm: 0, maxSpeed: 0, movingS: 0,
    socStart: 80, socEnd: 80, eDischarge: 0.1, eRegen: 0, cntOut: NaN, cntChg: NaN,
    cntOut0: NaN, cntOut1: NaN, cntChg0: NaN, cntChg1: NaN, ...p,
  };
}

describe("efficiency window", () => {
  const day = Date.UTC(2026, 8, 12, 6, 0, 0);
  const min = 60_000;
  const files = [
    fm({ startMs: day, maxSpeed: 0 }), // parked before first movement: not counted
    fm({ startMs: day + min, maxSpeed: 30, distanceKm: 0.4, socStart: 80, socEnd: 79, eDischarge: 1 }),
    fm({ startMs: day + 2 * min, maxSpeed: 0, socStart: 79, socEnd: 79, eDischarge: 0.2 }), // parked: counted
    fm({ startMs: day + 3 * min, maxSpeed: 0, socStart: 79, socEnd: 85, eDischarge: 0, eRegen: 5 }), // charging: excluded
    fm({ startMs: day + 4 * min, maxSpeed: 40, distanceKm: 0.6, socStart: 85, socEnd: 84, eDischarge: 1 }),
    fm({ startMs: day + 5 * min, maxSpeed: 0 }), // after last movement: not counted
  ];
  const r = summarizeEfficiency(files, 200);

  it("counts files between first and last movement, without charging", () => {
    expect(r.files.map((f) => f.used)).toEqual([false, true, true, false, true, false]);
    expect(r.files[3].charging).toBe(true);
  });

  it("sums SOC drop only over used files and skips the charging rise", () => {
    const d = r.days[0];
    expect(d.distanceKm).toBeCloseTo(1, 9);
    expect(d.socUsedPct).toBeCloseTo(2, 9); // 1 % + 0 % + 1 %, the +6 % charge is not counted
    expect(d.eSocKwh).toBeCloseTo(4, 9);
    expect(d.eNetKwh).toBeCloseTo(2.2, 9);
    expect(d.kmKwhVxi).toBeCloseTo(1 / 2.2, 9);
  });

  it("builds the daily table without TOTAL for a single day", () => {
    const cols = dailyTable(r);
    expect(cols.length).toBe(1);
    expect(cols[0].length).toBe(DAILY_ROWS.length);
    expect(cols[0][0]).toBe("12 Sep 2026");
  });

  it("leaves SOC start and end empty in TOTAL", () => {
    const two = summarizeEfficiency([...files.map((f) => ({ ...f })), ...files.map((f) => fm({ ...f, startMs: f.startMs + 86_400_000 }))], 200);
    const cols = dailyTable(two);
    expect(cols.length).toBe(3);
    expect(cols[2][0]).toBe("TOTAL");
    expect(cols[2][6]).toBeNull();
    expect(cols[2][7]).toBeNull();
  });

  it("integrates with gaps over 2 s skipped", () => {
    const r2 = integrateTrapz(new Float64Array([0, 1, 10, 11]), new Float64Array([10, 10, 10, 10]));
    expect(r2.area).toBe(20);
    expect(r2.gaps).toBe(1);
  });

  it("returns NaN for missing values, never 0", () => {
    const f = fileMetrics({ speed: "s" }, null, new Map(), "x", 0, 1);
    expect(Number.isNaN(f.distanceKm)).toBe(true);
  });
});

describe("estimate", () => {
  const base = { nFiles: 6710, totalBytes: 4.84 * 1024 ** 3, nsig: 18, nmsg: 7, framesPerFile: 2492, fileSeconds: 60, budgetMb: 1000, days: 7 };

  it("Standard never picks a sub-second bin", () => {
    expect(pickBin({ ...base, resampleMs: 0, nFiles: 3 })).toBe(1000);
  });

  it("blocks a sub-second request that does not fit and suggests a fit", () => {
    const e = estimate({ ...base, resampleMs: 100 });
    expect(e.level).toBe("bad");
    expect(e.suggestions.length).toBeGreaterThan(0);
    expect(e.suggestions[0].memMb).toBeLessThanOrEqual(1000);
  });

  it("raises the Excel step to fit the sheet", () => {
    expect(fitStep(100, 100, 2_000_000, 18).step).toBe(500); // 200 and 250 ms exceed 15 M cells
    expect(fitStep(1000, 1000, 50_000, 18).step).toBe(1000);
  });
});

describe("dashboard helpers", () => {
  it("computes min, avg, max, and delta for a visible slice", async () => {
    const { rangeStats } = await import("../app/analysisData");
    expect(rangeStats([null, 90, 88, null, 85])).toEqual({ count: 3, min: 85, avg: (90 + 88 + 85) / 3, max: 90, delta: -5 });
    expect(rangeStats([null, NaN])).toBeNull();
  });

  it("scopes insights to the selected day when provided", async () => {
    const { insights } = await import("../app/analysisData");
    const day = Date.UTC(2026, 8, 12, 8, 0, 0);
    const f1 = [fm({ startMs: day, maxSpeed: 30, distanceKm: 10, socStart: 90, socEnd: 85, eDischarge: 10, eRegen: 2 })];
    const f2 = [fm({ startMs: day + 86_400_000, maxSpeed: 30, distanceKm: 20, socStart: 90, socEnd: 85, eDischarge: 10, eRegen: 1 })];
    const eff = summarizeEfficiency([...f1, ...f2], 200);
    const fakeRec = {
      eff: { ...eff, table: [] },
      unknownIds: [],
      days: ["2026-09-12", "2026-09-13"],
    } as unknown as Parameters<typeof insights>[0];
    const allIns = insights(fakeRec, null);
    expect(allIns[0].text).toContain("most efficient day");
    const day1Ins = insights(fakeRec, "2026-09-12");
    expect(day1Ins[0].text).toContain("12 Sep");
    expect(day1Ins[0].text).not.toContain("13 Sep");
  });

  it("builds valid synthetic sample report data and grid", async () => {
    const { buildSampleData } = await import("../app/sampleReport");
    const { unpackGrid } = await import("./pack");
    const { rec, gridBuf } = buildSampleData();
    expect(rec.id).toBe("sample");
    expect(rec.days).toEqual(["2026-09-12", "2026-09-13"]);
    expect(rec.cols.length).toBe(18);
    expect(rec.eff?.total?.distanceKm).toBeGreaterThan(100);
    const grid = unpackGrid(gridBuf, rec.cols);
    expect(grid.bins.length).toBe(240);
  });

  it("buckets histogram values and resolves signal names", async () => {
    const { buildHistogram, resolveSignalKey } = await import("../app/briefing");
    const bins = buildHistogram([0, 10, 20, 30, 40, null], 4);
    expect(bins.length).toBe(4);
    expect(bins.reduce((s, b) => s + b.count, 0)).toBe(5);
    const rec = {
      cols: ["BMS_SOC@BMS_Status"],
      signals: { "BMS_SOC@BMS_Status": { name: "BMS_SOC", msgName: "BMS_Status", unit: "%", comment: "" } },
    } as unknown as Parameters<typeof resolveSignalKey>[0];
    expect(resolveSignalKey(rec, "BMS_SOC")).toBe("BMS_SOC@BMS_Status");
    expect(resolveSignalKey(rec, "MISSING_SIG")).toBeNull();
  });
});
