// Export builder: Excel, CSV, PNG charts, and folder/ZIP output following docs/OUTPUT_SPEC.md.
import { Zip, ZipDeflate, ZipPassThrough } from "fflate";
import { db } from "../core/db";
import type { ExportOptions } from "../core/events";
import type { AnalysisRecord, Stat } from "../core/model";
import { binRows, EXCEL_CELL_HARD, EXCEL_MAX_ROWS, fitStep, meanGrid, type Grid } from "../engine/aggregate";
import { MS_PER_DAY } from "../engine/config";
import { DAILY_ROWS, SECTIONS, dailyColumn, fmtDayTitle, type Cell, type FileMetrics } from "../engine/efficiency";
import { unpackGrid, unpackRaw } from "../engine/pack";
import { renderChartPng } from "./chartPng";
import { XlsxWriter, type SheetWriter, type XCell } from "./xlsx";

export const CHART_MAX = 400;
const enc = new TextEncoder();

// ---------- sinks ----------

export interface FileOut {
  write(b: Uint8Array): Promise<void>;
  close(): Promise<number>;
  abort(): Promise<void>;
}
export interface Sink {
  open(path: string, compress: boolean): Promise<FileOut>;
  finish(): Promise<Blob | null>;
  abort(): Promise<void>;
}

export class DirSink implements Sink {
  private root: FileSystemDirectoryHandle;
  private rootName: string;
  private base: FileSystemDirectoryHandle | null = null;
  constructor(root: FileSystemDirectoryHandle, rootName: string) {
    this.root = root;
    this.rootName = rootName;
  }
  private async dirFor(parts: string[]): Promise<FileSystemDirectoryHandle> {
    if (!this.base) this.base = await this.root.getDirectoryHandle(this.rootName, { create: true });
    let d = this.base;
    for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
    return d;
  }
  async open(path: string): Promise<FileOut> {
    const parts = path.split("/");
    const name = parts.pop()!;
    const dir = await this.dirFor(parts);
    const fh = await dir.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    let n = 0;
    return {
      write: async (b) => {
        n += b.length;
        await w.write(b as unknown as BufferSource);
      },
      close: async () => {
        await w.close();
        return n;
      },
      abort: async () => {
        await w.abort().catch(() => undefined);
        await dir.removeEntry(name).catch(() => undefined);
      },
    };
  }
  async finish(): Promise<Blob | null> {
    return null;
  }
  async abort(): Promise<void> {
    await this.root.removeEntry(this.rootName, { recursive: true }).catch(() => undefined);
  }
}

export class ZipSink implements Sink {
  private zip: Zip;
  private chunks: Uint8Array[] = [];
  private done: Promise<void>;
  private writable: FileSystemWritableFileStream | null;
  private pending: Promise<void> = Promise.resolve();
  private rootName: string;
  constructor(rootName: string, writable: FileSystemWritableFileStream | null) {
    this.rootName = rootName;
    this.writable = writable;
    let resolve!: () => void, reject!: (e: Error) => void;
    this.done = new Promise((a, b) => {
      resolve = a;
      reject = b;
    });
    this.zip = new Zip((err, data, final) => {
      if (err) return reject(err);
      if (this.writable) {
        const w = this.writable;
        this.pending = this.pending.then(() => w.write(data as unknown as BufferSource));
      } else this.chunks.push(data);
      if (final) resolve();
    });
  }
  async open(path: string, compress: boolean): Promise<FileOut> {
    const f = compress ? new ZipDeflate(`${this.rootName}/${path}`, { level: 6 }) : new ZipPassThrough(`${this.rootName}/${path}`);
    this.zip.add(f);
    let n = 0;
    return {
      write: async (b) => {
        n += b.length;
        f.push(b);
        await this.pending;
      },
      close: async () => {
        f.push(new Uint8Array(0), true);
        await this.pending;
        return n;
      },
      abort: async () => undefined,
    };
  }
  async finish(): Promise<Blob | null> {
    this.zip.end();
    await this.done;
    await this.pending;
    if (this.writable) {
      await this.writable.close();
      return null;
    }
    return new Blob(this.chunks as BlobPart[], { type: "application/zip" });
  }
  async abort(): Promise<void> {
    this.zip.terminate();
    if (this.writable) await this.writable.abort().catch(() => undefined);
    this.chunks = [];
  }
}

// ---------- helpers ----------

const p2 = (n: number) => String(n).padStart(2, "0");
export function stampOf(d = new Date()): string {
  return `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
}
const tagMs = (ms: number) => (ms < 1000 || ms % 1000 ? `${ms}ms` : `${ms / 1000}s`);
const fmtMs = (ms: number) => (ms < 1000 || ms % 1000 ? `${ms} ms` : `${ms / 1000} s`);
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|\s]+/g, "_");
function timeText(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}.${String(d.getUTCMilliseconds()).padStart(3, "0")}`;
}
const csvVal = (v: number) => (Number.isFinite(v) ? String(+v.toPrecision(12)) : "");
const csvStr = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export interface Ctx {
  rec: AnalysisRecord;
  grid: Grid;
  sink: Sink;
  opts: ExportOptions;
  cancelled: () => boolean;
  progress: (label: string) => void;
  notes: string[];
  files: { path: string; bytes: number }[];
}

class Cancelled extends Error {}

/** Bridges the sync XLSX writer output to an async file. */
async function writeXlsx(ctx: Ctx, path: string, build: (x: XlsxWriter, drain: () => Promise<void>) => Promise<void>): Promise<void> {
  const out = await ctx.sink.open(path, false);
  const q: Uint8Array[] = [];
  const x = new XlsxWriter((c) => q.push(c));
  const drain = async () => {
    while (q.length) await out.write(q.shift()!);
    if (ctx.cancelled()) throw new Cancelled();
  };
  try {
    await build(x, drain);
    await x.close();
    await drain();
    ctx.files.push({ path, bytes: await out.close() });
  } catch (e) {
    await out.abort();
    throw e;
  }
}

async function writeText(ctx: Ctx, path: string, lines: Iterable<string>): Promise<void> {
  const out = await ctx.sink.open(path, true);
  let buf: string[] = [];
  let n = 0;
  try {
    for (const l of lines) {
      buf.push(l);
      if (++n % 2000 === 0) {
        await out.write(enc.encode(buf.join("\n") + "\n"));
        buf = [];
        if (ctx.cancelled()) throw new Cancelled();
      }
    }
    if (buf.length) await out.write(enc.encode(buf.join("\n") + "\n"));
    ctx.files.push({ path, bytes: await out.close() });
  } catch (e) {
    await out.abort();
    throw e;
  }
}

// ---------- set content ----------

interface SetSpec {
  dir: string; // "" or "YYYY-MM-DD/"
  tag: string;
  day: string | null; // null = all data
  allDays: boolean; // All_Days summary (no TimeSeries, Raw Data, charts)
}

function header(rec: AnalysisRecord, k: string) {
  const u = rec.signals[k]?.unit;
  return u && u !== "-" ? `${k} [${u}]` : k;
}

function statsFor(rec: AnalysisRecord, day: string | null): Record<string, Stat> {
  return day ? (rec.dayStats[day] ?? {}) : rec.stats;
}

function infoRows(rec: AnalysisRecord, ctx: Ctx, split: boolean): [string, string | number][] {
  const q = rec.quality;
  const roleText: Record<string, string> = { speed: "vehicle speed", soc: "battery SOC", volt: "pack voltage", curr: "pack current", out: "discharge energy counter", chg: "charge energy counter" };
  const d = new Date(rec.createdAt);
  return [
    ["Processed at", `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`],
    ["DBC", rec.dbc.fileName],
    ["DBC text encoding", rec.dbc.encoding || "-"],
    ["DBC IDs read as 29-bit (extended flag missing in the file)", rec.dbc.idsFixed],
    ["ASC files read", q.files_read],
    ["Output signals", rec.setup.signalKeys.length],
    ["Battery capacity (kWh)", rec.setup.vehicle.capacityKwh > 0 ? rec.setup.vehicle.capacityKwh : "not given (SOC-based energy not calculated)"],
    ["ASC lines, total", q.lines_total],
    ["Frame lines (all IDs)", q.frame_lines],
    ["Frames used (selected IDs)", q.frames_used],
    ["Corrupt / unreadable frames", q.frames_corrupt],
    ["Frames shorter than required (DLC)", q.frames_short],
    ["Frames with bad timestamp (left out of all results)", q.frames_bad_time],
    ["Files with stale first timestamps (time zero corrected)", q.files_t0_fixed],
    ["'Not available' values dropped (all bits 1)", q.values_na],
    ["Files with unreadable date header", q.files_bad_header],
    ["Files with relative timestamps (not supported)", q.files_relative],
    ["Files without usable frames", q.files_no_frames],
    ["Files that failed to open", q.files_open_failed],
    ["Chart resolution", ctx.opts.charts ? fmtMs(rec.binMs) : "-"],
    ["Chart x-axis", "Elapsed time (from 0)"],
    ["Signals with data / selected", `${rec.cols.length} / ${rec.setup.signalKeys.length}`],
    ["Days of data", rec.days.length],
    ["Results split by day", split ? "yes" : "no"],
    ["Peak app memory (MB)", rec.peakMb],
    ["Signals used for efficiency", Object.entries(rec.effRoles).map(([r, k]) => `${roleText[r] ?? r}: ${k}`).join(", ") || "-"],
    ["Signals with a separate sheet", "-"],
  ];
}

function dailyColumnsFor(rec: AnalysisRecord, day: string | null): Cell[][] {
  if (!rec.eff) return [];
  if (!day) return rec.eff.table;
  const d = rec.eff.days.find((x) => x.date === day);
  return d ? [dailyColumn(d, fmtDayTitle(d.startMs))] : [];
}

const FILE_HEAD = ["File", "Start", "End", "Duration (s)", "Distance (km)", "Max speed (km/h)", "SOC start (%)", "SOC end (%)", "Discharge (kWh)", "Regen (kWh)", "Net energy (kWh)", "SOC energy (kWh)", "km/kWh (V x I)", "km/kWh (SOC)", "Output counter increase (kWh)", "Charge counter increase (kWh)", "Motor energy (kWh)", "Accessories + losses (kWh)", "Moving", "Used in total"];
const fileRow = (f: FileMetrics): XCell[] => [
  f.file, { date: f.startMs }, { date: f.endMs }, f.durationS, f.distanceKm, f.maxSpeed, f.socStart, f.socEnd, f.eDischarge, f.eRegen, f.eNet ?? NaN, f.eSoc ?? NaN,
  f.kmKwhVxi ?? NaN, f.kmKwhSoc ?? NaN, f.cntOut, f.cntChg, f.eMotor ?? NaN, f.eAcc ?? NaN, f.moving ? "yes" : "no", f.used ? "yes" : "no",
].map((c) => (typeof c === "number" && Number.isFinite(c) ? { v: c, s: 2 as const } : c)) as XCell[];

function dayNum(day: string): number {
  return Math.floor(Date.parse(day + "T00:00:00Z") / MS_PER_DAY);
}

async function rawRows(rec: AnalysisRecord, day: string | null): Promise<{ count: number; blocks: string[] }> {
  const idx = rec.rawIndex ?? [];
  const d0 = day ? Date.parse(day + "T00:00:00Z") / 1000 : -Infinity;
  const d1 = day ? d0 + 86400 : Infinity;
  const blocks = idx.filter((b) => b.t0 < d1 && b.t1 >= d0).map((b) => b.key);
  let count = 0;
  const d = await db();
  for (const k of blocks) {
    const buf = await d.get("blobs", k);
    if (buf) count += new Float64Array(buf, 0, 2)[0];
  }
  return { count, blocks };
}

async function* rawIter(rec: AnalysisRecord, blocks: string[], day: string | null) {
  const d = await db();
  const d0 = day ? Date.parse(day + "T00:00:00Z") / 1000 : -Infinity;
  const d1 = day ? d0 + 86400 : Infinity;
  const names = rec.rawMsgNames ?? [];
  for (const k of blocks) {
    const buf = await d.get("blobs", k);
    if (!buf) continue;
    const r = unpackRaw(buf);
    for (let i = 0; i < r.t.length; i++) {
      if (!r.bad[i] && (r.t[i] < d0 || r.t[i] >= d1)) continue;
      yield { t: r.t[i], msg: names[r.msg[i]] ?? "", bad: !!r.bad[i], vals: r.vals.subarray(i * r.nc, (i + 1) * r.nc) };
    }
  }
}

async function buildSet(ctx: Ctx, s: SetSpec, split: boolean): Promise<void> {
  const { rec, grid, opts } = ctx;
  const asked = rec.setup.resampleMs || rec.binMs;
  const dayIdx = s.day ? dayNum(s.day) : undefined;
  const outKeys = rec.setup.signalKeys;
  const stats = statsFor(rec, s.day);

  if (opts.excel) {
    ctx.progress(`Writing Excel ${s.dir}`);
    const path = `${s.dir}CAN_Output_${s.tag}.xlsx`;
    const tsRows = binRows(grid, dayIdx);
    const fit = fitStep(grid.binMs, asked, tsRows, grid.cols.length);
    if (fit.note && !s.allDays) ctx.notes.push(`${s.dir || ""}${fit.note}`);
    try {
      await writeXlsx(ctx, path, async (x, drain) => {
        const info = x.addSheet("Info", [58, 60]);
        info.row(["Item", "Value"], 1);
        for (const r of infoRows(rec, ctx, split)) info.row(r);
        if (fit.note && !s.allDays) info.row(["Note", fit.note]);
        for (const n of rec.notes) info.row(["Note", n]);

        const sum = x.addSheet("Summary", [30, 28, 50, 10, 14, 14, 14, 12, 10], { rows: 1, cols: 0 });
        sum.row(["Signal_Name", "Message", "Description", "Unit", "Average", "Minimum", "Maximum", "Samples", "Constant"], 1);
        for (const k of rec.cols) {
          const st = stats[k];
          if (!st || !st[0]) continue;
          const sg = rec.signals[k];
          sum.row([k, sg.msgName, sg.comment, sg.unit, { v: st[1] / st[0], s: 2 }, { v: st[2], s: 2 }, { v: st[3], s: 2 }, st[0], st[2] === st[3] ? "yes" : ""]);
        }
        if (rec.eff) {
          const cols = dailyColumnsFor(rec, s.day);
          if (cols.length) {
            const dsh = x.addSheet("Efficiency_Daily", [46, ...cols.map(() => 15)]);
            dsh.row(["", ...cols.map((c) => c[0] as string)], 1);
            DAILY_ROWS.slice(1).forEach((label, k) => {
              const i = k + 1;
              if (SECTIONS.includes(label)) dsh.row([{ v: label, s: 5 }, ...cols.map(() => ({ v: "", s: 5 as const }))]);
              else dsh.row([label === "" ? null : { v: label, s: 1 }, ...cols.map((c) => c[i] as XCell)]);
            });
            dsh.row([]);
            dsh.row([`Battery capacity used: ${rec.setup.vehicle.capacityKwh} kWh. Calculation window = from the first to the last file with movement (> 1 km/h) each day; parked files while charging are excluded, normal stops are included.`]);
            dsh.row(["SOC drop and counter increases are summed only over used, consecutive files; SOC at end = SOC at start - SOC used."]);
            dsh.row(["Charging = parked file with high regen or rising SOC (see sheet Efficiency_PerFile, column Used in total)."]);
          }
          const files = s.day ? rec.eff.files.filter((f) => f.date === s.day) : rec.eff.files;
          const fsh = x.addSheet("Efficiency_PerFile", [30, ...FILE_HEAD.slice(1).map(() => 16)], { rows: 1, cols: 1 });
          fsh.row(FILE_HEAD, 1);
          for (let i = 0; i < files.length; i++) {
            fsh.row(fileRow(files[i]));
            if (i % 2000 === 1999) await drain();
          }
        }
        if (!s.allDays) {
          const m = meanGrid(grid, fit.step, dayIdx);
          const ts = x.addSheet("TimeSeries", [24, 12, ...grid.cols.map(() => 16)], { rows: 1, cols: 2 });
          ts.row([`Time (average per ${fmtMs(fit.step)})`, "Elapsed (s)", ...grid.cols.map((k) => header(rec, k))], 1);
          const t0 = m.t[0] ?? 0;
          for (let r = 0; r < m.t.length; r++) {
            const row: XCell[] = [{ date: m.t[r], ms: fit.step < 1000 }, { v: (m.t[r] - t0) / 1000, s: 2 }];
            for (let c = 0; c < m.nc; c++) row.push(m.values[r * m.nc + c]);
            ts.row(row);
            if (r % 2000 === 1999) {
              await drain();
              ctx.progress(`Writing Excel ${s.dir}TimeSeries ${r + 1}/${m.t.length}`);
            }
          }
          if (opts.rawCsv && rec.hasRaw) {
            const { count, blocks } = await rawRows(rec, s.day);
            const sh: SheetWriter = x.addSheet("Raw Data", [24, 26, 30, ...outKeys.map(() => 16)], { rows: 1, cols: 1 });
            if (count + 1 > EXCEL_MAX_ROWS || count * (outKeys.length + 3) > EXCEL_CELL_HARD) {
              sh.row([`Raw data has ${count.toLocaleString("en-US")} rows, more than fits in Excel. The full data is in CAN_RawData_${s.tag}.csv.`]);
            } else {
              sh.row(["Time (original)", "Message", "Note", ...outKeys.map((k) => header(rec, k))], 1);
              let n = 0;
              for await (const r of rawIter(rec, blocks, s.day)) {
                sh.row([{ date: r.t * 1000, ms: true }, r.msg, r.bad ? "bad timestamp: not used in results" : null, ...Array.from(r.vals)]);
                if (++n % 2000 === 0) await drain();
              }
            }
          }
        }
      });
    } catch (e) {
      if (e instanceof Cancelled) throw e;
      ctx.notes.push(`Excel ${path} failed (${e instanceof Error ? e.message : e}); data saved as CSV.`);
      await timeSeriesCsv(ctx, s, asked, dayIdx, true);
    }
    // Summary CSV always goes with the Excel report.
    await writeText(ctx, `${s.dir}CAN_Summary_${s.tag}.csv`, (function* () {
      yield "Signal_Name,Message,Description,Unit,Average,Minimum,Maximum,Samples,Constant";
      for (const k of rec.cols) {
        const st = stats[k];
        if (!st || !st[0]) continue;
        const sg = rec.signals[k];
        yield [csvStr(k), csvStr(sg.msgName), csvStr(sg.comment), csvStr(sg.unit), csvVal(st[1] / st[0]), csvVal(st[2]), csvVal(st[3]), st[0], st[2] === st[3] ? "yes" : ""].join(",");
      }
    })());
  }
  if (s.allDays) return;
  if (opts.tsCsv) await timeSeriesCsv(ctx, s, asked, dayIdx, false);
  if (opts.rawCsv && rec.hasRaw) await rawCsv(ctx, s);
  if (opts.charts) await chartsZip(ctx, s, dayIdx);
}

async function timeSeriesCsv(ctx: Ctx, s: SetSpec, step: number, dayIdx: number | undefined, fallback: boolean) {
  const { rec, grid } = ctx;
  ctx.progress(`Writing CSV ${s.dir}`);
  const m = meanGrid(grid, step, dayIdx);
  const t0 = m.t[0] ?? 0;
  await writeText(ctx, `${s.dir}CAN_TimeSeries_avg${tagMs(Math.max(step, grid.binMs))}_${s.tag}.csv`, (function* () {
    yield ["Time", "Elapsed (s)", ...grid.cols.map((k) => csvStr(header(rec, k)))].join(",");
    for (let r = 0; r < m.t.length; r++) {
      const row = [timeText(m.t[r]), ((m.t[r] - t0) / 1000).toFixed(3)];
      for (let c = 0; c < m.nc; c++) row.push(csvVal(m.values[r * m.nc + c]));
      yield row.join(",");
    }
  })());
  if (fallback && rec.eff) {
    const cols = dailyColumnsFor(rec, s.day);
    await writeText(ctx, `${s.dir}CAN_Efficiency_Daily_${s.tag}.csv`, (function* () {
      yield ["", ...cols.map((c) => csvStr(String(c[0])))].join(",");
      for (let i = 1; i < DAILY_ROWS.length; i++) yield [csvStr(DAILY_ROWS[i]), ...cols.map((c) => (c[i] === null ? "" : csvStr(String(c[i]))))].join(",");
    })());
  }
}

async function rawCsv(ctx: Ctx, s: SetSpec) {
  const { rec } = ctx;
  ctx.progress(`Writing raw data ${s.dir}`);
  const { blocks } = await rawRows(rec, s.day);
  const keys = rec.setup.signalKeys;
  const out = await ctx.sink.open(`${s.dir}CAN_RawData_${s.tag}.csv`, true);
  try {
    let buf = ["Time (original),Message,Note," + keys.map((k) => csvStr(header(rec, k))).join(",")];
    let n = 0;
    for await (const r of rawIter(rec, blocks, s.day)) {
      buf.push([timeText(r.t * 1000), csvStr(r.msg), r.bad ? "bad timestamp: not used in results" : "", ...Array.from(r.vals, csvVal)].join(","));
      if (++n % 5000 === 0) {
        await out.write(enc.encode(buf.join("\n") + "\n"));
        buf = [];
        if (ctx.cancelled()) throw new Cancelled();
      }
    }
    if (buf.length) await out.write(enc.encode(buf.join("\n") + "\n"));
    ctx.files.push({ path: `${s.dir}CAN_RawData_${s.tag}.csv`, bytes: await out.close() });
  } catch (e) {
    await out.abort();
    throw e;
  }
}

async function chartsZip(ctx: Ctx, s: SetSpec, dayIdx: number | undefined) {
  const { rec, grid } = ctx;
  const stats = statsFor(rec, s.day);
  const keys = grid.cols.filter((k) => !(rec.setup.skipConstCharts && stats[k] && stats[k][2] === stats[k][3])).slice(0, CHART_MAX);
  if (grid.cols.length > CHART_MAX) ctx.notes.push(`Only the first ${CHART_MAX} charts were created.`);
  const path = `${s.dir}CAN_Charts_${s.tag}.zip`;
  const out = await ctx.sink.open(path, false);
  const q: Uint8Array[] = [];
  let resolve!: () => void;
  const finished = new Promise<void>((r) => (resolve = r));
  const zip = new Zip((err, data, final) => {
    if (!err) q.push(data);
    if (final) resolve();
  });
  try {
    const m = meanGrid(grid, grid.binMs, dayIdx);
    const tRef = (m.t[0] ?? 0) / 1000;
    const t = Float64Array.from(m.t, (x) => x / 1000);
    for (let j = 0; j < keys.length; j++) {
      const k = keys[j];
      const c = grid.cols.indexOf(k);
      const v = Float64Array.from({ length: m.t.length }, (_, r) => m.values[r * m.nc + c]);
      const st = stats[k];
      const avg = rec.setup.avgKeys.includes(k) && st && st[0] ? st[1] / st[0] : null;
      const blob = await renderChartPng({ name: k, unit: rec.signals[k]?.unit ?? "", t, v, tRef, avg, gapS: Math.max(2, (grid.binMs / 1000) * 3) });
      const f = new ZipPassThrough(`Chart_${safeName(k)}.png`);
      zip.add(f);
      f.push(new Uint8Array(await blob.arrayBuffer()), true);
      while (q.length) await out.write(q.shift()!);
      ctx.progress(`Creating charts ${s.dir}${j + 1}/${keys.length}`);
      if (ctx.cancelled()) throw new Cancelled();
    }
    zip.end();
    await finished;
    while (q.length) await out.write(q.shift()!);
    ctx.files.push({ path, bytes: await out.close() });
  } catch (e) {
    await out.abort();
    if (e instanceof Cancelled) throw e;
    ctx.notes.push(`Charts for ${s.dir || "the report"} failed: ${e instanceof Error ? e.message : e}`);
  }
}

export interface ExportResult {
  files: { path: string; bytes: number }[];
  notes: string[];
  zip: Blob | null;
  rootName: string;
}

export async function buildExport(
  analysisId: string,
  opts: ExportOptions,
  sinkFor: (rootName: string) => Sink,
  cancelled: () => boolean,
  progress: (label: string, done: number, total: number) => void,
): Promise<ExportResult> {
  const d = await db();
  const rec = await d.get("analyses", analysisId);
  if (!rec) throw new Error("The analysis was not found in this browser.");
  const buf = await d.get("blobs", `${analysisId}/grid`);
  if (!buf) throw new Error("The analysis data was not found in this browser.");
  const grid = unpackGrid(buf, rec.cols);
  const stamp = stampOf();
  const rootName = `CAN_Result_${stamp}`;
  const sink = sinkFor(rootName);
  const split = rec.setup.splitByDay && rec.days.length > 1;
  const days = (opts.days ?? rec.days).filter((x) => rec.days.includes(x));
  const sets: SetSpec[] = split
    ? [{ dir: "", tag: `All_Days_${stamp}`, day: null, allDays: true }, ...days.map((x) => ({ dir: `${x}/`, tag: x, day: x, allDays: false }))]
    : [{ dir: "", tag: stamp, day: null, allDays: false }];
  let done = 0;
  const total = sets.length;
  const ctx: Ctx = {
    rec,
    grid,
    sink,
    opts,
    cancelled,
    notes: [],
    files: [],
    progress: (label) => progress(label, done, total),
  };
  try {
    for (const s of sets) {
      await buildSet(ctx, s, split);
      done++;
      progress("", done, total);
    }
    const zip = await sink.finish();
    return { files: ctx.files, notes: ctx.notes, zip, rootName };
  } catch (e) {
    await sink.abort();
    throw e;
  }
}

export { Cancelled };
