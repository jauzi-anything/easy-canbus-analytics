// Synthetic 2-day EV sample report (CBW-FR-71, CBW-A-11). Zero network requests, runs in-browser.
import { db } from "../core/db";
import type { AnalysisRecord, Stat } from "../core/model";
import { emptyQuality, type Grid } from "../engine/aggregate";
import { MS_PER_DAY, PRESET_EFFICIENCY_REPORT, UNIT_OVERRIDES } from "../engine/config";
import { dailyTable, summarizeEfficiency, type FileMetrics } from "../engine/efficiency";
import { packGrid } from "../engine/pack";

export const SAMPLE_ID = "sample";

const META: Record<string, [string, string, string]> = {
  BMS_SOC: ["BMS_Status", "%", "Battery state of charge"],
  BMS_Voltage: ["BMS_Power", "V", "Pack terminal voltage"],
  BMS_Current: ["BMS_Power", "A", "Pack current (+ discharge / - regen)"],
  BMS_TotalOutputEnergy: ["BMS_Energy", "kWh", "Cumulative discharge energy"],
  BMS_TotalchargeEnergy: ["BMS_Energy", "kWh", "Cumulative charge energy"],
  VCU_VehicleSpeed: ["VCU_Drive", "km/h", "Vehicle speed"],
  VCUA_MotRpm: ["MCU_Status", "rpm", "Traction motor speed"],
  VCUA_MotTorque_Scaled: ["MCU_Status", "Nm", "Traction motor torque"],
  AIRP_DCLinkV: ["AIRP_Power", "V", "Air compressor DC link voltage"],
  AIRP_Iout: ["AIRP_Power", "A", "Air compressor output current"],
  AIRP_MotRpm: ["AIRP_Status", "rpm", "Air compressor motor speed"],
  STP_DCLinkV: ["STP_Power", "V", "Steering pump DC link voltage"],
  STP_Iout: ["STP_Power", "A", "Steering pump output current"],
  STP_MotRpm: ["STP_Status", "rpm", "Steering pump motor speed"],
  VCU_AirPumpOn: ["VCU_Cmd", "-", "Air compressor enable flag"],
  VCU_STPOilPumpOn: ["VCU_Cmd", "-", "Steering oil pump enable flag"],
  VCU_LDCOn: ["VCU_Cmd", "-", "DC-DC converter enable flag"],
  VCU_HVACEN: ["VCU_Cmd", "-", "HVAC enable flag"],
};

export function buildSampleData(): { rec: AnalysisRecord; gridBuf: ArrayBuffer } {
  const cols = [...PRESET_EFFICIENCY_REPORT];
  const nc = cols.length;
  const days = ["2026-09-12", "2026-09-13"];
  const ptsPerDay = 120; // 2 hours at 60 s steps (08:00 - 10:00)
  const nb = days.length * ptsPerDay;
  const bins = new Float64Array(nb);
  const S = new Float64Array(nb * nc);
  const C = new Float64Array(nb * nc);
  const stats: Record<string, Stat> = {};
  const dayStats: Record<string, Record<string, Stat>> = {};
  cols.forEach((k) => {
    stats[k] = [0, 0, Infinity, -Infinity];
  });

  const upd = (st: Stat, v: number) => {
    st[0] += 1;
    st[1] += v;
    if (v < st[2]) st[2] = v;
    if (v > st[3]) st[3] = v;
  };

  for (let di = 0; di < days.length; di++) {
    const dStr = days[di];
    const d0 = Date.parse(`${dStr}T00:00:00Z`);
    const ds: Record<string, Stat> = {};
    cols.forEach((k) => {
      ds[k] = [0, 0, Infinity, -Infinity];
    });
    for (let i = 0; i < ptsPerDay; i++) {
      const row = di * ptsPerDay + i;
      const tMs = d0 + (8 * 3600 + i * 60) * 1000;
      bins[row] = tMs;
      const phase = (i % 30) / 30;
      const charging = di === 0 && i >= 55 && i < 65;
      const parked = !charging && i % 30 >= 24;
      const spd = charging || parked ? 0 : Math.max(0, 46 * Math.sin(phase * Math.PI * 1.25) + (di ? 4 : 0));
      const regen = !charging && !parked && phase > 0.62 && phase < 0.78;
      const curr = charging ? -65 : parked ? 8 : regen ? -55 : 40 + spd * 2.4;
      const volt = 618 - (i / ptsPerDay) * 8 - curr * 0.04;
      const socBase = 92 - di * 4;
      const soc = charging ? socBase - 8 + (i - 55) * 0.45 : socBase - (i / ptsPerDay) * (12 + di * 2);
      const rpm = spd * 42;
      const tq = spd === 0 ? 0 : regen ? -95 : 140 + spd * 2.2;
      const compOn = !charging && i % 10 < 4 ? 1 : 0;
      const pumpOn = spd > 0 ? 1 : 0;

      const vals: Record<string, number> = {
        BMS_SOC: +soc.toFixed(2),
        BMS_Voltage: +volt.toFixed(1),
        BMS_Current: +curr.toFixed(1),
        BMS_TotalOutputEnergy: 1200 + di * 65 + Math.floor(i * 0.52),
        BMS_TotalchargeEnergy: 180 + di * 9 + Math.floor(i * 0.08),
        VCU_VehicleSpeed: +spd.toFixed(1),
        VCUA_MotRpm: Math.round(rpm),
        VCUA_MotTorque_Scaled: +tq.toFixed(1),
        AIRP_DCLinkV: 615,
        AIRP_Iout: compOn ? 7.5 : 0.2,
        AIRP_MotRpm: compOn ? 1850 : 0,
        STP_DCLinkV: 615,
        STP_Iout: pumpOn ? 4.2 : 0.4,
        STP_MotRpm: pumpOn ? 1400 : 0,
        VCU_AirPumpOn: compOn,
        VCU_STPOilPumpOn: pumpOn,
        VCU_LDCOn: 1,
        VCU_HVACEN: di === 1 || i % 2 === 0 ? 1 : 0,
      };

      cols.forEach((k, c) => {
        const v = vals[k];
        S[row * nc + c] = v;
        C[row * nc + c] = 1;
        upd(stats[k], v);
        upd(ds[k], v);
      });
    }
    dayStats[dStr] = ds;
  }

  const files: FileMetrics[] = [];
  for (let di = 0; di < days.length; di++) {
    const dStr = days[di];
    const d0 = Date.parse(`${dStr}T00:00:00Z`);
    const segs: Omit<FileMetrics, "date">[] = [
      { file: `route3_${dStr}_0800.asc`, startMs: d0 + 8 * 3600_000, endMs: d0 + 8.5 * 3600_000, durationS: 1800, distanceKm: 18.4 + di * 1.4, maxSpeed: 54, movingS: 1520, socStart: 92 - di * 4, socEnd: 85 - di * 4, eDischarge: 15.8, eRegen: 2.3, cntOut: 16, cntChg: 2, cntOut0: 1200 + di * 65, cntOut1: 1216 + di * 65, cntChg0: 180, cntChg1: 182, eMotor: 9.8, eAcc: 3.7, eComp: 1.2, ePump: 0.6, hComp: 0.2, hPump: 0.45, hAc: 0.4, hDcdc: 0.5 },
      { file: `route3_${dStr}_0830.asc`, startMs: d0 + 8.5 * 3600_000, endMs: d0 + 8.9 * 3600_000, durationS: 1440, distanceKm: 14.2 + di * 1.1, maxSpeed: 51, movingS: 1210, socStart: 85 - di * 4, socEnd: 79 - di * 4, eDischarge: 12.6, eRegen: 1.8, cntOut: 13, cntChg: 2, cntOut0: 1216 + di * 65, cntOut1: 1229 + di * 65, cntChg0: 182, cntChg1: 184, eMotor: 7.7, eAcc: 3.1, eComp: 1.0, ePump: 0.5, hComp: 0.18, hPump: 0.35, hAc: 0.35, hDcdc: 0.4 },
      ...(di === 0
        ? [{ file: `route3_${dStr}_0855_chg.asc`, startMs: d0 + 8.9 * 3600_000, endMs: d0 + 9.08 * 3600_000, durationS: 600, distanceKm: 0, maxSpeed: 0, movingS: 0, socStart: 79, socEnd: 83.5, eDischarge: 0.1, eRegen: 9.5, cntOut: 0, cntChg: 9, cntOut0: 1229, cntOut1: 1229, cntChg0: 184, cntChg1: 193, eMotor: 0, eAcc: 0.2, eComp: 0, ePump: 0, hComp: 0, hPump: 0, hAc: 0, hDcdc: 0.15 }]
        : [{ file: `route3_${dStr}_0855_park.asc`, startMs: d0 + 8.9 * 3600_000, endMs: d0 + 9.08 * 3600_000, durationS: 600, distanceKm: 0, maxSpeed: 0, movingS: 0, socStart: 75, socEnd: 74.5, eDischarge: 1.1, eRegen: 0, cntOut: 1, cntChg: 0, cntOut0: 1294, cntOut1: 1295, cntChg0: 184, cntChg1: 184, eMotor: 0, eAcc: 1.1, eComp: 0.3, ePump: 0.1, hComp: 0.05, hPump: 0, hAc: 0.15, hDcdc: 0.17 }]),
      { file: `route3_${dStr}_0905.asc`, startMs: d0 + 9.08 * 3600_000, endMs: d0 + 10.0 * 3600_000, durationS: 3300, distanceKm: 28.6 + di * 0.8, maxSpeed: 58, movingS: 2800, socStart: di === 0 ? 83.5 : 74.5, socEnd: di === 0 ? 71.2 : 63.0, eDischarge: 24.4, eRegen: 3.6, cntOut: 24, cntChg: 4, cntOut0: di === 0 ? 1229 : 1295, cntOut1: di === 0 ? 1253 : 1319, cntChg0: 193, cntChg1: 197, eMotor: 15.1, eAcc: 5.7, eComp: 1.8, ePump: 0.9, hComp: 0.32, hPump: 0.8, hAc: 0.75, hDcdc: 0.9 },
    ];
    for (const s of segs) files.push({ ...s, date: dStr });
  }

  const eff = summarizeEfficiency(files, 210);
  const grid: Grid = { bins, cols, S, C, binMs: 1000 };
  const signals = Object.fromEntries(
    cols.map((k) => {
      const [msgName, unit, comment] = META[k] ?? ["CAN_Msg", UNIT_OVERRIDES[k] ?? "-", ""];
      return [k, { name: k, msgName, unit, comment }];
    }),
  );

  const q = emptyQuality();
  q.files_read = files.length;
  q.lines_total = 128_400;
  q.frame_lines = 124_200;
  q.frames_used = 124_200;

  const gridBuf = packGrid(grid);
  const rec: AnalysisRecord = {
    id: SAMPLE_ID,
    name: "Route 3 sample (synthetic)",
    createdAt: Date.now(),
    status: "completed",
    setup: {
      name: "Route 3 sample (synthetic)",
      signalKeys: cols,
      avgKeys: ["BMS_Current", "VCU_VehicleSpeed"],
      templateId: "builtin-efficiency",
      vehicle: { id: null, name: "8 m e-bus (sample)", capacityKwh: 210, currentSign: 1, roleOverrides: {} },
      resampleMs: 0,
      doEff: true,
      doBreakdown: true,
      splitByDay: true,
      keepRaw: false,
      skipConstCharts: true,
      maxDays: null,
    },
    dbc: { fileName: "sample_ev_bus.dbc", sha256: "sample", encoding: "UTF-8", idsFixed: 0 },
    input: { files: files.length, bytes: 6_840_000 },
    binMs: 1000,
    cols,
    signals,
    stats,
    dayStats,
    days,
    quality: q,
    eff: { ...eff, table: dailyTable(eff) },
    effRoles: {
      speed: "VCU_VehicleSpeed",
      soc: "BMS_SOC",
      volt: "BMS_Voltage",
      curr: "BMS_Current",
      out: "BMS_TotalOutputEnergy",
      chg: "BMS_TotalchargeEnergy",
    },
    unknownIds: [],
    notes: [],
    durationMs: 1420,
    peakMb: 192,
    storageBytes: gridBuf.byteLength,
    hasRaw: false,
    log: ["18:00:00 Loaded synthetic 2-day EV route sample (7 files, 18 signals)."],
  };

  // Sanity: keep MS_PER_DAY referenced cleanly if needed
  void MS_PER_DAY;
  return { rec, gridBuf };
}

export async function ensureSampleReport(): Promise<string> {
  const d = await db();
  const existing = await d.get("analyses", SAMPLE_ID);
  const hasGrid = await d.get("blobs", `${SAMPLE_ID}/grid`);
  if (!existing || !hasGrid) {
    const { rec, gridBuf } = buildSampleData();
    await d.put("blobs", gridBuf, `${SAMPLE_ID}/grid`);
    await d.put("analyses", rec);
  }
  return SAMPLE_ID;
}
