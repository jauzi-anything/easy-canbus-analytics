// Memory and time estimate, ported from desktop estimate() / _mem_at(). Memory grows with bins x signals, not frames.
import { AUTO_MIN_BIN_MS, LINE_BYTES, MAX_FILES, MAX_INPUT_BYTES, RESAMPLE_STEPS_MS } from "./config";

export const MEM_BASE_MB = 180;
export const BYTES_PER_SIGNAL_BIN = 45;
export const PER_FILE_FIXED_B = 3000;
export const MS_PER_FILE = 14.0;
export const US_PER_FRAME = 4.0;

export interface EstimateInput {
  nFiles: number;
  totalBytes: number;
  nsig: number; // selected signals whose message is in the sample file
  nmsg: number;
  framesPerFile: number; // frames of the needed messages in the sample file
  fileSeconds: number;
  resampleMs: number; // 0 = Standard (Auto, >= 1 s)
  budgetMb: number;
  days: number;
}

export interface Suggestion {
  label: string;
  resampleMs?: number;
  maxDays?: number;
  memMb: number;
  secs: number;
}

export interface Estimate {
  memMb: number;
  secs: number;
  lines: number;
  binMs: number;
  level: "ok" | "warn" | "bad";
  reasons: string[];
  suggestions: Suggestion[];
}

export function memAt(nFiles: number, nsig: number, nmsg: number, fileSeconds: number, binMs: number, framesPerFile: number): number {
  let bins = (fileSeconds * 1000) / binMs;
  if (framesPerFile) bins = Math.min(bins, framesPerFile);
  const rows = nFiles * bins;
  return MEM_BASE_MB + (rows * nsig * BYTES_PER_SIGNAL_BIN + nFiles * (nmsg * 3 * 112 + PER_FILE_FIXED_B)) / 2 ** 20;
}

export const fmtMs = (ms: number) => (ms < 1000 || ms % 1000 ? `${ms} ms` : `${ms / 1000} s`);

/** Base bin for a request: sub-second as asked, otherwise the first step >= 1 s that fits the budget. */
export function pickBin(i: EstimateInput, nFiles = i.nFiles): number {
  const fpf = Math.max(i.framesPerFile, 1);
  const mem = (b: number) => memAt(nFiles, i.nsig, i.nmsg, i.fileSeconds, b, fpf);
  if (i.resampleMs > 0 && i.resampleMs < AUTO_MIN_BIN_MS) return i.resampleMs;
  const start = Math.max(i.resampleMs || AUTO_MIN_BIN_MS, AUTO_MIN_BIN_MS);
  for (const x of RESAMPLE_STEPS_MS) if (x >= start && mem(x) <= i.budgetMb) return x;
  return RESAMPLE_STEPS_MS[RESAMPLE_STEPS_MS.length - 1];
}

export function estimate(i: EstimateInput): Estimate {
  const fpf = Math.max(i.framesPerFile, 1);
  const mem = (b: number, n = i.nFiles) => memAt(n, i.nsig, i.nmsg, i.fileSeconds, b, fpf);
  const secsFor = (n: number) => n * (MS_PER_FILE / 1000 + (i.framesPerFile * US_PER_FRAME) / 1e6);
  const binMs = pickBin(i);
  const m = mem(binMs);
  const reasons: string[] = [];
  const suggestions: Suggestion[] = [];
  const fine = i.resampleMs > 0 && i.resampleMs < AUTO_MIN_BIN_MS;
  if (i.nFiles > MAX_FILES) reasons.push(`${i.nFiles.toLocaleString("en-US")} files exceed the ${MAX_FILES.toLocaleString("en-US")} file limit.`);
  if (i.totalBytes > MAX_INPUT_BYTES) reasons.push("Input size exceeds the 8 GB limit.");
  if (m > i.budgetMb) {
    if (fine) {
      reasons.push(`${fmtMs(i.resampleMs)} needs ≈ ${fmtMb(m)} for this data. The limit is ${fmtMb(i.budgetMb)}.`);
      const fit = RESAMPLE_STEPS_MS.find((x) => x > i.resampleMs && mem(x) <= i.budgetMb);
      if (fit) suggestions.push({ label: `Use ${fmtMs(fit)} detail`, resampleMs: fit, memMb: mem(fit), secs: secsFor(i.nFiles) });
    } else {
      reasons.push(`Estimated memory ≈ ${fmtMb(m)} exceeds the ${fmtMb(i.budgetMb)} limit even at ${fmtMs(binMs)}.`);
    }
    if (i.days > 1) {
      const perDay = Math.ceil(i.nFiles / i.days);
      for (let d = i.days - 1; d >= 1; d--) {
        const n = perDay * d;
        if (mem(fine ? i.resampleMs : binMs, n) <= i.budgetMb) {
          suggestions.push({
            label: d === 1 ? "Analyze 1 day at a time" : `Analyze ${d} days at a time`,
            maxDays: d,
            memMb: mem(fine ? i.resampleMs : binMs, n),
            secs: secsFor(n),
          });
          break;
        }
      }
    }
  }
  const level = reasons.length ? "bad" : m > 0.5 * i.budgetMb || i.nFiles > 0.7 * MAX_FILES ? "warn" : "ok";
  return { memMb: m, secs: secsFor(i.nFiles), lines: i.totalBytes / LINE_BYTES, binMs, level, reasons, suggestions };
}

export function fmtMb(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb).toLocaleString("en-US")} MB`;
}

export function fmtDuration(secs: number): string {
  if (secs < 60) return `${Math.max(1, Math.round(secs))} s`;
  const m = Math.round(secs / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
