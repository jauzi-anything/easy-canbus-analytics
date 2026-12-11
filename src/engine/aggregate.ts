// Aggregation per time bin, ported from desktop Aggregator / good_time_ranges / mean_grid / fit_step.
import type { Quality, Stat } from "../core/model";
import { parseAscText, parseHeader, type Wanted } from "./asc";
import { CAN_BYTES, MS_PER_DAY, OUTLIER_S, RESAMPLE_STEPS_MS } from "./config";
import type { SigSpec } from "./dbc";
import { extractSignal } from "./decode";
import { fileMetrics, type BreakdownKeys, type Decoded, type EffKeys, type FileMetrics } from "./efficiency";

const OUTLIER_MAX_FRAMES = 50;
const OUTLIER_MAX_FRAC = 0.01;
export const EXCEL_MAX_ROWS = 1_000_000;
export const EXCEL_CELL_HARD = 15_000_000;

/** Time ranges with real data; small far-away groups of frames are bad timestamps. */
export function goodTimeRanges(all: Float64Array): [number, number][] {
  if (!all.length) return [];
  const s = Float64Array.from(all).sort();
  const groups: [number, number, number][] = [];
  let i0 = 0;
  for (let i = 1; i <= s.length; i++) {
    if (i === s.length || s[i] - s[i - 1] > OUTLIER_S) {
      groups.push([s[i0], s[i - 1], i - i0]);
      i0 = i;
    }
  }
  let big = 0;
  groups.forEach((g, i) => {
    if (g[2] > groups[big][2]) big = i;
  });
  return groups
    .filter((g, i) => i === big || g[2] > OUTLIER_MAX_FRAMES || g[2] >= OUTLIER_MAX_FRAC * s.length)
    .map((g) => [g[0], g[1]] as [number, number]);
}

const inRanges = (t: number, r: [number, number][], tol = 0) => r.some(([a, b]) => t >= a - tol && t <= b + tol);

export interface AggPlan {
  bySig: Map<string, SigSpec[]>; // msgKey -> signals to decode
  outKeys: string[]; // selected signals (grid columns, in order)
  binMs: number;
  eff: EffKeys | null;
  breakdown: BreakdownKeys | null;
  currentSign: 1 | -1;
  wantRaw: boolean;
}

export interface RawBlock {
  t: Float64Array; // epoch seconds
  msg: Uint16Array; // index into msgNames
  bad: Uint8Array;
  vals: Float64Array; // rows x outKeys, NaN where the signal is not in the frame's message
}

const newStat = (): Stat => [0, 0, Infinity, -Infinity];
function updStat(st: Stat, v: number) {
  st[0]++;
  st[1] += v;
  if (v < st[2]) st[2] = v;
  if (v > st[3]) st[3] = v;
}

interface Chunk {
  bins: Float64Array;
  S: Float64Array;
  C: Float64Array;
}

export const emptyQuality = (): Quality => ({
  files_read: 0, files_bad_header: 0, files_relative: 0, files_no_frames: 0, files_open_failed: 0,
  lines_total: 0, frame_lines: 0, frames_used: 0, frames_corrupt: 0, frames_short: 0,
  frames_bad_time: 0, files_t0_fixed: 0, values_na: 0,
});

export class Aggregator {
  readonly q = emptyQuality();
  readonly stats = new Map<string, Stat>();
  readonly dayStats = new Map<number, Map<string, Stat>>();
  readonly files: FileMetrics[] = [];
  readonly msgNames: string[] = [];
  private chunks: Chunk[] = [];
  private col = new Map<string, number>();
  private used = new Set<string>();
  private cache = { 16: new Map(), 10: new Map() } as Record<10 | 16, Map<string, never>>;
  private wanted: Wanted = new Map();
  private plan: AggPlan;
  bins: Float64Array = new Float64Array(0);
  S: Float64Array = new Float64Array(0);
  C: Float64Array = new Float64Array(0);
  cols: string[] = [];
  bytesHeld = 0;

  constructor(plan: AggPlan) {
    this.plan = plan;
    plan.outKeys.forEach((k, i) => {
      this.col.set(k, i);
      this.stats.set(k, newStat());
    });
    for (const [mk, sigs] of plan.bySig) {
      const s0 = sigs[0];
      const need = Math.max(...sigs.map((s) => needBytes(s)));
      this.wanted.set(`${s0.frameId}:${s0.extended ? "x" : "s"}`, { msgKey: mk, minDlc: need });
    }
  }

  /** Add one ASC file. Returns the raw block when raw frames are kept. */
  add(text: string, name: string): RawBlock | null {
    const q = this.q;
    q.files_read++;
    const h = parseHeader(text);
    if (h.startMs === null) {
      q.files_bad_header++;
      return null;
    }
    if (h.relative) {
      q.files_relative++;
      return null;
    }
    const pf = parseAscText(text, this.wanted, this.cache[h.base], h.base);
    q.lines_total += pf.nLines;
    q.frame_lines += pf.nFrames;
    q.frames_used += pf.nUsed;
    q.frames_corrupt += pf.nBad;
    q.frames_short += pf.nShort;
    if (!pf.frames.size) {
      q.files_no_frames++;
      return null;
    }
    const allTs = new Float64Array([...pf.frames.values()].reduce((n, b) => n + b.ts.length, 0));
    let o = 0;
    for (const b of pf.frames.values()) {
      allTs.set(b.ts, o);
      o += b.ts.length;
    }
    const good = goodTimeRanges(allTs);
    const epoch0 = h.startMs / 1000;
    let t0 = pf.t0;
    if (!inRanges(t0, good, OUTLIER_S)) {
      let mn = Infinity;
      for (const b of pf.frames.values()) for (const t of b.ts) if (inRanges(t, good) && t < mn) mn = t;
      if (Number.isFinite(mn)) {
        t0 = mn;
        q.files_t0_fixed++;
      }
    }

    const dec: Decoded = new Map();
    const nc = this.plan.outKeys.length;
    const rowOf = new Map<number, number>();
    const binsArr: number[] = [];
    let S: number[] = [];
    let C: number[] = [];
    const bw = Math.max(this.plan.binMs, 1);
    let tMin = Infinity;
    let tMax = -Infinity;
    const raw = this.plan.wantRaw ? { t: [] as number[], msg: [] as number[], bad: [] as number[], vals: [] as number[] } : null;
    let goodFrames = 0;

    for (const [mk, block] of pf.frames) {
      const sigs = this.plan.bySig.get(mk) ?? [];
      const n = block.ts.length;
      const keep = new Uint8Array(n);
      let nk = 0;
      for (let i = 0; i < n; i++) if (inRanges(block.ts[i], good)) {
        keep[i] = 1;
        nk++;
      }
      q.frames_bad_time += n - nk;
      const tAbsAll = Float64Array.from(block.ts, (t) => epoch0 + (t - t0));
      const decodedAll = sigs.map((s) => {
        const r = extractSignal(block.payload, s);
        if (s.naAllOnes) q.values_na += r.naCount;
        return r.values;
      });
      // raw frames (kept even when the timestamp is bad, with a note)
      let msgIdx = -1;
      if (raw && sigs.some((s) => this.col.has(s.key))) {
        msgIdx = this.msgNames.indexOf(sigs[0].msgName);
        if (msgIdx < 0) msgIdx = this.msgNames.push(sigs[0].msgName) - 1;
        for (let i = 0; i < n; i++) {
          raw.t.push(tAbsAll[i]);
          raw.msg.push(msgIdx);
          raw.bad.push(keep[i] ? 0 : 1);
          const row = new Array<number>(nc).fill(NaN);
          sigs.forEach((s, j) => {
            const c = this.col.get(s.key);
            if (c !== undefined) row[c] = decodedAll[j][i];
          });
          raw.vals.push(...row);
        }
      }
      if (!nk) continue;
      goodFrames += nk;
      const tAbs = new Float64Array(nk);
      const idx = new Int32Array(nk);
      for (let i = 0, j = 0; i < n; i++) if (keep[i]) {
        tAbs[j] = tAbsAll[i];
        idx[j++] = i;
      }
      for (const t of tAbs) {
        if (t < tMin) tMin = t;
        if (t > tMax) tMax = t;
      }
      sigs.forEach((s, j) => {
        const v = Float64Array.from(idx, (i) => decodedAll[j][i]);
        dec.set(s.key, { t: tAbs, v });
      });
      // bins for selected signals
      const outSigs = sigs.filter((s) => this.col.has(s.key));
      if (!outSigs.length) continue;
      for (let i = 0; i < nk; i++) {
        const bin = Math.floor((tAbs[i] * 1000) / bw) * bw;
        let row = rowOf.get(bin);
        if (row === undefined) {
          row = binsArr.length;
          rowOf.set(bin, row);
          binsArr.push(bin);
          for (let c = 0; c < nc; c++) {
            S.push(0);
            C.push(0);
          }
        }
        const day = Math.floor(tAbs[i] / 86400);
        for (const s of outSigs) {
          const v = dec.get(s.key)!.v[i];
          if (Number.isNaN(v)) continue;
          const c = this.col.get(s.key)!;
          S[row * nc + c] += v;
          C[row * nc + c] += 1;
          updStat(this.stats.get(s.key)!, v);
          let ds = this.dayStats.get(day);
          if (!ds) this.dayStats.set(day, (ds = new Map()));
          let st = ds.get(s.key);
          if (!st) ds.set(s.key, (st = newStat()));
          updStat(st, v);
          this.used.add(s.key);
        }
      }
    }
    if (!goodFrames) {
      q.files_no_frames++;
    } else {
      if (binsArr.length) {
        const chunk = { bins: Float64Array.from(binsArr), S: Float64Array.from(S), C: Float64Array.from(C) };
        this.chunks.push(chunk);
        this.bytesHeld += chunk.bins.byteLength + chunk.S.byteLength + chunk.C.byteLength;
      }
      S = C = [];
      if (this.plan.eff) {
        if (this.plan.currentSign === -1 && this.plan.eff.curr) {
          const c = dec.get(this.plan.eff.curr);
          if (c) dec.set(this.plan.eff.curr, { t: c.t, v: c.v.map((x) => -x) });
        }
        this.files.push(fileMetrics(this.plan.eff, this.plan.breakdown, dec, name, tMin, tMax));
      }
    }
    if (!raw || !raw.t.length) return null;
    return { t: Float64Array.from(raw.t), msg: Uint16Array.from(raw.msg), bad: Uint8Array.from(raw.bad), vals: Float64Array.from(raw.vals) };
  }

  /** Merge per-file chunks into one sorted bin axis with sum and count matrices. */
  finalize(): void {
    const all = new Set<number>();
    for (const c of this.chunks) for (const b of c.bins) all.add(b);
    this.bins = Float64Array.from(all).sort();
    const fullNc = this.plan.outKeys.length;
    this.cols = this.plan.outKeys.filter((k) => this.used.has(k));
    const remap = this.plan.outKeys.map((k) => this.cols.indexOf(k));
    const nc = this.cols.length;
    const nb = this.bins.length;
    this.S = new Float64Array(nb * nc);
    this.C = new Float64Array(nb * nc);
    const pos = new Map<number, number>();
    this.bins.forEach((b, i) => pos.set(b, i));
    for (const ch of this.chunks) {
      for (let r = 0; r < ch.bins.length; r++) {
        const gi = pos.get(ch.bins[r])!;
        for (let c = 0; c < fullNc; c++) {
          const cc = remap[c];
          if (cc < 0) continue;
          this.S[gi * nc + cc] += ch.S[r * fullNc + c];
          this.C[gi * nc + cc] += ch.C[r * fullNc + c];
        }
      }
    }
    this.chunks = [];
    this.bytesHeld = this.bins.byteLength + this.S.byteLength + this.C.byteLength;
  }

  dayIds(): number[] {
    const s = new Set<number>();
    for (const b of this.bins) s.add(Math.floor(b / MS_PER_DAY));
    return [...s].sort((a, b) => a - b);
  }
}

export function needBytes(s: SigSpec): number {
  if (s.big) {
    const lsb = (7 - Math.floor(s.start / 8)) * 8 + (s.start % 8) - (s.length - 1);
    return 7 - Math.floor(lsb / 8) + 1;
  }
  return Math.ceil((s.start + s.length) / 8);
}

export interface Grid {
  bins: Float64Array; // epoch ms
  cols: string[];
  S: Float64Array;
  C: Float64Array;
  binMs: number;
}

/** Weighted mean per `step` ms, optionally for one day (desktop mean_grid). */
export function meanGrid(g: Grid, step = 0, day?: number): { t: Float64Array; values: Float64Array; nc: number } {
  const nc = g.cols.length;
  let i0 = 0;
  let i1 = g.bins.length;
  if (day !== undefined) {
    i0 = lowerBound(g.bins, day * MS_PER_DAY);
    i1 = lowerBound(g.bins, (day + 1) * MS_PER_DAY);
  }
  const bw = Math.max(g.binMs, 1);
  const st = !step || step < bw ? bw : Math.ceil(step / bw) * bw;
  const t: number[] = [];
  const vals: number[] = [];
  let curGrp = NaN;
  let sAcc = new Float64Array(nc);
  let cAcc = new Float64Array(nc);
  const flush = () => {
    if (Number.isNaN(curGrp)) return;
    t.push(curGrp * st);
    for (let c = 0; c < nc; c++) vals.push(cAcc[c] > 0 ? sAcc[c] / cAcc[c] : NaN);
  };
  for (let i = i0; i < i1; i++) {
    const grp = Math.floor(g.bins[i] / st);
    if (grp !== curGrp) {
      flush();
      curGrp = grp;
      sAcc = new Float64Array(nc);
      cAcc = new Float64Array(nc);
    }
    for (let c = 0; c < nc; c++) {
      sAcc[c] += g.S[i * nc + c];
      cAcc[c] += g.C[i * nc + c];
    }
  }
  flush();
  return { t: Float64Array.from(t), values: Float64Array.from(vals), nc };
}

export function lowerBound(a: Float64Array, x: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (a[m] < x) lo = m + 1;
    else hi = m;
  }
  return lo;
}

export function binRows(g: Grid, day?: number): number {
  if (day === undefined) return g.bins.length;
  return lowerBound(g.bins, (day + 1) * MS_PER_DAY) - lowerBound(g.bins, day * MS_PER_DAY);
}

/** Excel TimeSeries step that fits the sheet limits (desktop fit_step). */
export function fitStep(binMs: number, askedMs: number, nRowsBase: number, ncols: number): { step: number; note: string } {
  const bw = Math.max(binMs, 1);
  const steps = RESAMPLE_STEPS_MS.filter((x) => x >= bw && x % bw === 0);
  const list = steps.length ? steps : [RESAMPLE_STEPS_MS[RESAMPLE_STEPS_MS.length - 1]];
  const asked = askedMs || list[0];
  let step = list[list.length - 1];
  for (const x of list.filter((v) => v >= asked)) {
    const rows = Math.ceil((nRowsBase * bw) / x);
    if (rows <= EXCEL_MAX_ROWS && rows * (ncols + 1) <= EXCEL_CELL_HARD) {
      step = x;
      break;
    }
  }
  let note = "";
  if (step !== asked) {
    const f = (ms: number) => (ms < 1000 || ms % 1000 ? `${ms} ms` : `${ms / 1000} s`);
    note = `TimeSeries resolution raised from ${f(asked)} to ${f(step)} so the Excel sheet stays within limits (1,000,000 rows / 15,000,000 cells).`;
  }
  return { step, note };
}

export { CAN_BYTES };
