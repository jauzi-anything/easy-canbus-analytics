// File intake rules (CBW-BR-02, BR-03, BR-04, BR-05, BR-08). Pure functions, no I/O.
import { MAX_FILES, MAX_INPUT_BYTES } from "./config";

export type SkipReason = "not_dbc_or_asc" | "duplicate" | "extra_dbc" | "nested_zip" | "zip_unreadable";

export interface InputFile {
  relPath: string; // path inside the dropped folder, or the file name
  size: number;
}

export interface Classified<T extends InputFile> {
  dbc: T | null;
  logs: T[];
  skipped: { file: T; reason: SkipReason }[];
}

const ext = (p: string) => p.slice(p.lastIndexOf(".") + 1).toLowerCase();

/**
 * Sort files by type. One DBC per analysis: when several are added, the first by name is used.
 * Duplicates (same relative path and size) are counted once.
 */
export function classify<T extends InputFile>(files: T[], existing: { dbc: T | null; logs: T[] } = { dbc: null, logs: [] }): Classified<T> {
  const seen = new Set(existing.logs.map((f) => `${f.relPath}|${f.size}`));
  if (existing.dbc) seen.add(`${existing.dbc.relPath}|${existing.dbc.size}`);
  const skipped: Classified<T>["skipped"] = [];
  const logs = [...existing.logs];
  const dbcs: T[] = [];
  for (const f of files) {
    const key = `${f.relPath}|${f.size}`;
    if (seen.has(key)) {
      skipped.push({ file: f, reason: "duplicate" });
      continue;
    }
    seen.add(key);
    const e = ext(f.relPath);
    if (e === "asc") logs.push(f);
    else if (e === "dbc") dbcs.push(f);
    else if (e === "zip") skipped.push({ file: f, reason: "nested_zip" });
    else skipped.push({ file: f, reason: "not_dbc_or_asc" });
  }
  dbcs.sort((a, b) => a.relPath.localeCompare(b.relPath));
  let dbc = existing.dbc;
  if (dbcs.length) {
    dbc = dbcs[0]; // a newly added DBC replaces the current one
    for (const extra of dbcs.slice(1)) skipped.push({ file: extra, reason: "extra_dbc" });
  }
  return { dbc, logs, skipped };
}

export interface LimitCheck {
  blocked: boolean;
  reason: string;
}

export function checkLimits(logs: InputFile[]): LimitCheck {
  const bytes = logs.reduce((s, f) => s + f.size, 0);
  if (logs.length > MAX_FILES) {
    return { blocked: true, reason: `${logs.length.toLocaleString("en-US")} files added. The limit is ${MAX_FILES.toLocaleString("en-US")} files per analysis.` };
  }
  if (bytes > MAX_INPUT_BYTES) {
    return { blocked: true, reason: `${(bytes / 1024 ** 3).toFixed(2)} GB added. The limit is 8 GB per analysis.` };
  }
  return { blocked: false, reason: "" };
}

/** Sample file = the median-size log (the first file is often a nearly empty logger start file). */
export function pickSample<T extends InputFile>(logs: T[]): T | null {
  if (!logs.length) return null;
  const sorted = [...logs].sort((a, b) => a.size - b.size);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

/** Top-level folder of each log, with file counts. */
export function folderTree(logs: InputFile[]): { folder: string; files: number }[] {
  const m = new Map<string, number>();
  for (const f of logs) {
    const parts = f.relPath.split("/");
    const folder = parts.length > 1 ? parts.slice(0, -1).join("/") + "/" : "(files)";
    m.set(folder, (m.get(folder) ?? 0) + 1);
  }
  return [...m.entries()].map(([folder, files]) => ({ folder, files })).sort((a, b) => a.folder.localeCompare(b.folder));
}

export const SKIP_TEXT: Record<SkipReason, string> = {
  not_dbc_or_asc: "not a DBC or ASC file",
  duplicate: "duplicate",
  extra_dbc: "only one DBC per analysis",
  nested_zip: "ZIP inside a ZIP is not read",
  zip_unreadable: "the ZIP file could not be read",
};
