// Efficiency metrics, ported from desktop file_metrics / breakdown_metrics / summarize_efficiency / daily_column.
// Missing values are NaN and never shown as 0 (CBW-BR-16).
import { GAP_MAX_S, MOVE_KMH } from "./config";

export const CHARGE_REGEN_KWH = 0.2;
export const CHARGE_SOC_RISE = 0.4;
export const RPM_ON = 100;
export const FLAG_ON = 0.5;
export const MIN_ACC_SECONDS = 60;

export type Series = { t: Float64Array; v: Float64Array }; // t in epoch seconds
export type Decoded = Map<string, Series>;

export interface EffKeys {
  speed?: string;
  soc?: string;
  volt?: string;
  curr?: string;
  out?: string;
  chg?: string;
}
export interface BreakdownKeys {
  torque: string;
  rpm: string;
  comp_v: string;
  comp_i: string;
  comp_rpm: string;
  pump_v: string;
  pump_i: string;
  pump_rpm: string;
  ac: string;
  dcdc: string;
}

export interface FileMetrics {
  file: string;
  startMs: number;
  endMs: number;
  durationS: number;
  distanceKm: number;
  maxSpeed: number;
  movingS: number;
  socStart: number;
  socEnd: number;
  eDischarge: number;
  eRegen: number;
  cntOut: number;
  cntChg: number;
  cntOut0: number;
  cntOut1: number;
  cntChg0: number;
  cntChg1: number;
  nBmsS?: number;
  nBothS?: number;
  eMotor?: number;
  eAcc?: number;
  eComp?: number;
  nCompS?: number;
  ePump?: number;
  nPumpS?: number;
  hComp?: number;
  hPump?: number;
  hAc?: number;
  hDcdc?: number;
  // derived in summarize
  eNet?: number;
  eSoc?: number;
  kmKwhVxi?: number;
  kmKwhSoc?: number;
  moving?: boolean;
  used?: boolean;
  charging?: boolean;
  date?: string;
}

export function clean(s: Series): Series {
  const n = s.t.length;
  const t: number[] = [];
  const v: number[] = [];
  let sorted = true;
  for (let i = 0; i < n; i++) {
    if (Number.isNaN(s.v[i])) continue;
    if (t.length && s.t[i] < t[t.length - 1]) sorted = false;
    t.push(s.t[i]);
    v.push(s.v[i]);
  }
  if (!sorted) {
    const idx = t.map((_, i) => i).sort((a, b) => t[a] - t[b] || a - b);
    return { t: Float64Array.from(idx, (i) => t[i]), v: Float64Array.from(idx, (i) => v[i]) };
  }
  return { t: Float64Array.from(t), v: Float64Array.from(v) };
}

export function integrateTrapz(t: Float64Array, v: Float64Array): { area: number; gaps: number } {
  let area = 0;
  let gaps = 0;
  for (let i = 1; i < t.length; i++) {
    const dt = t[i] - t[i - 1];
    if (dt > 0 && dt <= GAP_MAX_S) area += 0.5 * (v[i - 1] + v[i]) * dt;
    else if (dt > 0) gaps++;
  }
  return { area, gaps };
}

/** Interpolate `from` at times `to`; NaN where no sample is within GAP_MAX_S. */
export function align(to: Float64Array, from: Series): Float64Array {
  const { t, v } = clean(from);
  const out = new Float64Array(to.length).fill(NaN);
  if (!t.length) return out;
  let j = 0;
  for (let i = 0; i < to.length; i++) {
    const x = to[i];
    while (j < t.length && t[j] < x) j++;
    let y: number;
    if (j === 0) y = v[0];
    else if (j >= t.length) y = v[t.length - 1];
    else y = t[j] === t[j - 1] ? v[j] : v[j - 1] + ((v[j] - v[j - 1]) * (x - t[j - 1])) / (t[j] - t[j - 1]);
    const jj = Math.min(Math.max(j, 1), Math.max(t.length - 1, 1));
    const near = Math.min(Math.abs(x - t[jj - 1]), Math.abs(x - t[Math.min(jj, t.length - 1)]));
    out[i] = near > GAP_MAX_S ? NaN : y;
  }
  return out;
}

/** Mean per whole second, ignoring NaN. Returns sorted seconds and values. */
export function secMean(t: Float64Array, v: Float64Array): { s: number[]; v: number[] } {
  const m = new Map<number, [number, number]>();
  for (let i = 0; i < t.length; i++) {
    if (Number.isNaN(v[i])) continue;
    const k = Math.floor(t[i]);
    const e = m.get(k);
    if (e) {
      e[0] += v[i];
      e[1]++;
    } else m.set(k, [v[i], 1]);
  }
  const s = [...m.keys()].sort((a, b) => a - b);
  return { s, v: s.map((k) => m.get(k)![0] / m.get(k)![1]) };
}

function common(a: { s: number[]; v: number[] }, b: { s: number[]; v: number[] }): [number[], number[]] {
  const out1: number[] = [];
  const out2: number[] = [];
  let i = 0;
  let j = 0;
  while (i < a.s.length && j < b.s.length) {
    if (a.s[i] === b.s[j]) {
      out1.push(a.v[i]);
      out2.push(b.v[j]);
      i++;
      j++;
    } else if (a.s[i] < b.s[j]) i++;
    else j++;
  }
  return [out1, out2];
}

const mul = (a: Float64Array, b: Float64Array, k: number) => Float64Array.from(a, (x, i) => (x * b[i]) / k);
const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);

export function breakdownMetrics(ek: EffKeys, bk: BreakdownKeys | null, dec: Decoded): Partial<FileMetrics> {
  const out: Partial<FileMetrics> = {};
  if (!bk || !ek.volt || !ek.curr) return out;
  const V = dec.get(ek.volt), I = dec.get(ek.curr), T = dec.get(bk.torque), R = dec.get(bk.rpm);
  if (!V || !I || !T || !R) return out;
  if (V.t.length !== I.t.length || T.t.length !== R.t.length) return out;
  const pb = secMean(V.t, mul(V.v, I.v, 1000));
  const pm = secMean(T.t, mul(T.v, R.v, 9549.3));
  const [a, b] = common(pb, pm);
  out.nBmsS = pb.s.length;
  out.nBothS = a.length;
  out.eMotor = sum(b) / 3600;
  out.eAcc = sum(a.map((x, i) => x - b[i])) / 3600;
  for (const [tag, vk, ik] of [["comp", bk.comp_v, bk.comp_i], ["pump", bk.pump_v, bk.pump_i]] as const) {
    const vs = dec.get(vk), is = dec.get(ik);
    if (vs && is && vs.t.length === is.t.length) {
      const s = secMean(vs.t, mul(vs.v, is.v, 1000));
      if (tag === "comp") {
        out.eComp = sum(s.v) / 3600;
        out.nCompS = s.s.length;
      } else {
        out.ePump = sum(s.v) / 3600;
        out.nPumpS = s.s.length;
      }
    }
  }
  const hours = (k: string, thr: number) => {
    const s = dec.get(k);
    if (!s) return undefined;
    return secMean(s.t, s.v).v.filter((x) => x > thr).length / 3600;
  };
  out.hComp = hours(bk.comp_rpm, RPM_ON);
  out.hPump = hours(bk.pump_rpm, RPM_ON);
  out.hAc = hours(bk.ac, FLAG_ON);
  out.hDcdc = hours(bk.dcdc, FLAG_ON);
  return out;
}

export function fileMetrics(ek: EffKeys, bk: BreakdownKeys | null, dec: Decoded, name: string, tMin: number, tMax: number): FileMetrics {
  const m: FileMetrics = {
    file: name,
    startMs: Math.round(tMin * 1000),
    endMs: Math.round(tMax * 1000),
    durationS: tMax - tMin,
    distanceKm: NaN,
    maxSpeed: NaN,
    movingS: 0,
    socStart: NaN,
    socEnd: NaN,
    eDischarge: NaN,
    eRegen: NaN,
    cntOut: NaN,
    cntChg: NaN,
    cntOut0: NaN,
    cntOut1: NaN,
    cntChg0: NaN,
    cntChg1: NaN,
  };
  const sp = ek.speed ? dec.get(ek.speed) : undefined;
  if (sp) {
    const { t, v } = clean(sp);
    if (t.length) {
      m.distanceKm = integrateTrapz(t, v).area / 3600;
      let mx = -Infinity;
      for (const x of v) if (x > mx) mx = x;
      m.maxSpeed = mx;
      let mv = 0;
      for (let i = 1; i < t.length; i++) {
        const dt = t[i] - t[i - 1];
        if (v[i - 1] > MOVE_KMH && dt > 0 && dt <= GAP_MAX_S) mv += dt;
      }
      m.movingS = mv;
    }
  }
  const soc = ek.soc ? dec.get(ek.soc) : undefined;
  if (soc) {
    const { v } = clean(soc);
    if (v.length) {
      m.socStart = v[0];
      m.socEnd = v[v.length - 1];
    }
  }
  const V = ek.volt ? dec.get(ek.volt) : undefined;
  const I = ek.curr ? dec.get(ek.curr) : undefined;
  if (V && I) {
    const tv = V.t;
    let vc = I.v;
    let tc = I.t;
    const same = tv.length === tc.length && tv.every((x, i) => x === tc[i]);
    if (tv.length > 1 && tc.length > 1 && !same) {
      vc = align(tv, I);
      tc = tv;
    }
    if (tv.length === tc.length && tv.length > 1) {
      const pts: [number, number][] = [];
      for (let i = 0; i < tv.length; i++) {
        const p = (V.v[i] * vc[i]) / 1000;
        if (!Number.isNaN(p)) pts.push([tv[i], p]);
      }
      if (pts.length > 1) {
        pts.sort((a, b) => a[0] - b[0]);
        const dts = pts.map((p, i) => (i + 1 < pts.length ? pts[i + 1][0] - p[0] : NaN));
        const good = dts.filter((d) => d > 0 && d <= GAP_MAX_S).sort((a, b) => a - b);
        const nominal = good.length ? median(good) : 0.2;
        let dis = 0;
        let reg = 0;
        pts.forEach(([, p], i) => {
          const d = dts[i] > 0 && dts[i] <= GAP_MAX_S ? dts[i] : nominal;
          if (p > 0) dis += p * d;
          else if (p < 0) reg -= p * d;
        });
        m.eDischarge = dis / 3600;
        m.eRegen = reg / 3600;
      }
    }
  }
  for (const tag of ["out", "chg"] as const) {
    const k = ek[tag];
    const s = k ? dec.get(k) : undefined;
    if (s) {
      const { v } = clean(s);
      if (v.length) {
        if (tag === "out") {
          m.cntOut0 = v[0];
          m.cntOut1 = v[v.length - 1];
          m.cntOut = m.cntOut1 - m.cntOut0;
        } else {
          m.cntChg0 = v[0];
          m.cntChg1 = v[v.length - 1];
          m.cntChg = m.cntChg1 - m.cntChg0;
        }
      }
    }
  }
  return { ...m, ...breakdownMetrics(ek, bk, dec) };
}

function median(sorted: number[]): number {
  const n = sorted.length;
  return n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

export interface DaySummary {
  date: string;
  startMs: number;
  endMs: number;
  filesMoving: number;
  filesUsed: number;
  filesTotal: number;
  hours: number;
  distanceKm: number;
  movingH: number;
  socStart: number;
  socEnd: number;
  socUsedPct: number;
  eSocKwh: number;
  eDischargeKwh: number;
  eRegenKwh: number;
  eNetKwh: number;
  kmKwhVxi: number;
  kmKwhSoc: number;
  cntOutKwh: number;
  cntChgKwh: number;
  diffKwh: number;
  diffPct: number;
  sohPct: number;
  diffDischargeCnt: number;
  diffRegenCnt: number;
  bmsCoveragePct: number;
  eMotorKwh: number;
  eAccKwh: number;
  eCompKwh: number;
  ePumpKwh: number;
  eOtherKwh: number;
  pctMotor: number;
  pctAcc: number;
  pAccAvgKw: number;
  hComp: number;
  hPump: number;
  hAc: number;
  hDcdc: number;
}

const nansum = (xs: (number | undefined)[]) => xs.reduce<number>((s, x) => (x === undefined || Number.isNaN(x) ? s : s + x), 0);
export const dateOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function markUsed(g: FileMetrics[]): void {
  const idx = g.flatMap((f, i) => (f.moving ? [i] : []));
  g.forEach((f) => {
    f.used = false;
    f.charging = !f.moving && (f.eRegen > CHARGE_REGEN_KWH || f.socEnd - f.socStart >= CHARGE_SOC_RISE);
  });
  if (!idx.length) return;
  for (let i = idx[0]; i <= idx[idx.length - 1]; i++) g[i].used = !g[i].charging;
}

function chain(g: FileMetrics[], a: keyof FileMetrics, b: keyof FileMetrics): number {
  let total = 0;
  for (const f of g) if (f.used) total += nanTo0((f[b] as number) - (f[a] as number));
  for (let i = 0; i + 1 < g.length; i++) {
    const gap = (g[i + 1].startMs - g[i].endMs) / 1000;
    if (g[i].used && g[i + 1].used && gap <= 120) total += nanTo0((g[i + 1][a] as number) - (g[i][b] as number));
  }
  return total;
}
const nanTo0 = (x: number) => (Number.isNaN(x) ? 0 : x);

function summarize(g: FileMetrics[], cap: number): Omit<DaySummary, "date"> | null {
  const mv = g.filter((f) => f.used);
  if (!mv.length) return null;
  const eNet = nansum(mv.map((f) => f.eNet));
  const socUsed = -chain(g, "socStart", "socEnd");
  const eSoc = (socUsed / 100) * cap;
  const dist = nansum(mv.map((f) => f.distanceKm));
  const cntOut = chain(g, "cntOut0", "cntOut1");
  const cntChg = chain(g, "cntChg0", "cntChg1");
  const has = (k: keyof FileMetrics) => mv.some((f) => f[k] !== undefined);
  const tot = (k: keyof FileMetrics) => (has(k) ? nansum(mv.map((f) => f[k] as number | undefined)) : NaN);
  const nSum = (k: keyof FileMetrics) => (has(k) ? nansum(mv.map((f) => f[k] as number | undefined)) : 0);
  const hasBk = has("eMotor") && nSum("nBothS") > 0;
  const eMotor = hasBk ? tot("eMotor") : NaN;
  const eAcc = hasBk ? tot("eAcc") : NaN;
  const eComp = nSum("nCompS") > MIN_ACC_SECONDS ? tot("eComp") : NaN;
  const ePump = nSum("nPumpS") > MIN_ACC_SECONDS ? tot("ePump") : NaN;
  const eOther = hasBk ? eAcc - nanTo0(eComp) - nanTo0(ePump) : NaN;
  const eAll = hasBk ? eMotor + eAcc : NaN;
  const durS = nansum(mv.map((f) => f.durationS));
  const eDis = nansum(mv.map((f) => f.eDischarge));
  const eReg = nansum(mv.map((f) => f.eRegen));
  return {
    startMs: mv[0].startMs,
    endMs: mv[mv.length - 1].endMs,
    filesMoving: mv.filter((f) => f.moving).length,
    filesUsed: mv.length,
    filesTotal: g.length,
    hours: durS / 3600,
    distanceKm: dist,
    movingH: nansum(mv.map((f) => f.movingS)) / 3600,
    socStart: mv[0].socStart,
    socEnd: mv[mv.length - 1].socEnd,
    socUsedPct: socUsed,
    eSocKwh: eSoc,
    eDischargeKwh: eDis,
    eRegenKwh: eReg,
    eNetKwh: eNet,
    kmKwhVxi: eNet > 0.05 ? dist / eNet : NaN,
    kmKwhSoc: eSoc > 0.05 ? dist / eSoc : NaN,
    cntOutKwh: cntOut,
    cntChgKwh: cntChg,
    diffKwh: eNet - eSoc,
    diffPct: eSoc > 0.05 ? ((eNet - eSoc) / eSoc) * 100 : NaN,
    sohPct: eSoc > 0.05 ? (eNet / eSoc) * 100 : NaN,
    diffDischargeCnt: eDis - cntOut,
    diffRegenCnt: eReg - cntChg,
    bmsCoveragePct: durS > 0 && has("nBmsS") ? Math.min((nSum("nBmsS") / durS) * 100, 100) : NaN,
    eMotorKwh: eMotor,
    eAccKwh: eAcc,
    eCompKwh: eComp,
    ePumpKwh: ePump,
    eOtherKwh: eOther,
    pctMotor: hasBk && eAll ? (eMotor / eAll) * 100 : NaN,
    pctAcc: hasBk && eAll ? (eAcc / eAll) * 100 : NaN,
    pAccAvgKw: hasBk ? eAcc / (nSum("nBothS") / 3600) : NaN,
    hComp: tot("hComp"),
    hPump: tot("hPump"),
    hAc: tot("hAc"),
    hDcdc: tot("hDcdc"),
  };
}

export interface EfficiencyResult {
  files: FileMetrics[];
  days: DaySummary[];
  total: DaySummary | null;
}

export function summarizeEfficiency(input: FileMetrics[], capacityKwh: number | null): EfficiencyResult {
  const cap = capacityKwh && capacityKwh > 0 ? capacityKwh : NaN;
  const files = [...input].sort((a, b) => a.startMs - b.startMs);
  for (const f of files) {
    f.eNet = f.eDischarge - f.eRegen;
    f.eSoc = ((f.socStart - f.socEnd) / 100) * cap;
    f.kmKwhVxi = f.eNet > 0.05 ? f.distanceKm / f.eNet : NaN;
    f.kmKwhSoc = f.eSoc > 0.05 ? f.distanceKm / f.eSoc : NaN;
    f.moving = f.maxSpeed > MOVE_KMH;
    f.date = dateOf(f.startMs);
  }
  const byDate = new Map<string, FileMetrics[]>();
  for (const f of files) {
    const g = byDate.get(f.date!) ?? [];
    g.push(f);
    byDate.set(f.date!, g);
  }
  const days: DaySummary[] = [];
  for (const [date, g] of [...byDate.entries()].sort()) {
    markUsed(g);
    const s = summarize(g, cap);
    if (s) days.push({ date, ...s });
  }
  const t = summarize(files, cap);
  return { files, days, total: t ? { date: "TOTAL", ...t } : null };
}

// ---------- daily table (sheet Efficiency_Daily, OUTPUT_SPEC 3.3) ----------

export const SECTIONS = ["Onboard data (SOC)", "CAN data (V x I)", "Energy breakdown", "Running hours", "Check against BMS counters"];
export const DAILY_ROWS = [
  "Date", "Start", "End", "Hours of driving data (h)", "Distance (km)",
  "Onboard data (SOC)",
  "SOC at start (%)", "SOC at end (%)", "SOC used (%)", "Energy from SOC (kWh)", "Efficiency from SOC (km/kWh)",
  "CAN data (V x I)",
  "Discharge energy, V x I (kWh)", "Regen energy, V x I (kWh)", "Net energy, V x I (kWh)", "Efficiency from V x I (km/kWh)",
  "Energy breakdown",
  "Motor energy, torque x RPM (kWh)", "Accessories + drivetrain losses (kWh)",
  "  - Air compressor (kWh, V x I estimate)", "  - Steering oil pump (kWh, V x I estimate)", "  - Other: AC, DC-DC, fans, losses (kWh)",
  "Motor share (%)", "Accessories + losses share (%)", "Average accessories + losses power (kW)",
  "Running hours",
  "Air compressor running (h)", "Steering oil pump running (h)", "AC enabled by VCU (h)", "DC-DC enabled by VCU (h)",
  "",
  "Difference CAN - SOC energy (kWh)", "Difference (%)", "SoH estimate = net / SOC energy (%)",
  "Check against BMS counters",
  "Output counter increase (kWh, 1 kWh steps)", "Charge counter increase (kWh, 1 kWh steps)",
  "Discharge difference V x I - counter (kWh)", "Regen difference V x I - counter (kWh)",
  "BMS data coverage (%)",
];

export type Cell = number | string | null;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const p2 = (n: number) => String(n).padStart(2, "0");
export const fmtDayStamp = (ms: number) => {
  const d = new Date(ms);
  return `${p2(d.getUTCDate())} ${MON[d.getUTCMonth()]} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
};
export const fmtDayTitle = (ms: number) => {
  const d = new Date(ms);
  return `${p2(d.getUTCDate())} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

/** One column of the daily table, in DAILY_ROWS order (desktop daily_column). */
export function dailyColumn(d: DaySummary, title: string, total = false): Cell[] {
  const r = (v: number, n = 2): number | null => (v === undefined || Number.isNaN(v) ? null : Math.round(v * 10 ** n) / 10 ** n);
  const soc0 = r(d.socStart, 1);
  const used = r(d.socUsedPct, 1);
  const socA = total ? null : soc0;
  const socB = total || soc0 === null || used === null ? null : Math.round((soc0 - used) * 10) / 10;
  return [
    title, fmtDayStamp(d.startMs), fmtDayStamp(d.endMs), r(d.hours), r(d.distanceKm),
    "",
    socA, socB, used, r(d.eSocKwh), r(d.kmKwhSoc, 3),
    "",
    r(d.eDischargeKwh), r(d.eRegenKwh), r(d.eNetKwh), r(d.kmKwhVxi, 3),
    "",
    r(d.eMotorKwh), r(d.eAccKwh), r(d.eCompKwh), r(d.ePumpKwh), r(d.eOtherKwh), r(d.pctMotor, 1), r(d.pctAcc, 1), r(d.pAccAvgKw),
    "",
    r(d.hComp), r(d.hPump), r(d.hAc), r(d.hDcdc),
    "",
    r(d.diffKwh), r(d.diffPct), r(d.sohPct),
    "",
    r(d.cntOutKwh, 0), r(d.cntChgKwh, 0), r(d.diffDischargeCnt), r(d.diffRegenCnt),
    r(d.bmsCoveragePct, 1),
  ];
}

/** Columns of the daily table: one per day plus TOTAL (no TOTAL when there is only one day). */
export function dailyTable(e: { days: DaySummary[]; total: DaySummary | null }): Cell[][] {
  const cols = e.days.map((d) => dailyColumn(d, fmtDayTitle(d.startMs)));
  if (e.total && cols.length !== 1) cols.push(dailyColumn(e.total, "TOTAL", cols.length > 0));
  return cols;
}
