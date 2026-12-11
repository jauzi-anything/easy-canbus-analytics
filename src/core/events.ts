// Command and event contracts (docs/TDD.md section 2). Payloads stay small (< 16 KB).
import type { EffRole } from "../engine/config";
import type { Estimate, EstimateInput } from "../engine/estimate";
import type { SkipReason } from "../engine/intake";
import type { AnalysisSetup, AnalysisStatus, SamplePreview, SignalInfo } from "./model";

export interface Env<T extends string, P> {
  type: T;
  id: string;
  ts: number;
  corr?: string;
  seq?: number;
  v: 1;
  payload: P;
}

let counter = 0;
export function env<T extends string, P>(type: T, payload: P, corr?: string, seq?: number): Env<T, P> {
  counter += 1;
  return { type, id: `${Date.now().toString(36)}-${counter.toString(36)}`, ts: Date.now(), corr, seq, v: 1, payload };
}

// ---------- payload shapes ----------

export interface SourceInput {
  file: File;
  relPath: string;
}

export interface DbcSummary {
  fileName: string;
  sha256: string;
  encoding: string;
  idsFixed: number;
  messages: number;
  signals: number;
  unsupported: { name: string; reason: string }[];
  roles: Partial<Record<EffRole, string>>;
  efficiencyReady: boolean;
  missingRoles: EffRole[];
  vxiAvailable: boolean;
  breakdownAvailable: boolean;
  breakdownReason: string;
}

export interface DayCoverage {
  date: string; // YYYY-MM-DD from recording time
  hours: number;
  files: number;
}

export interface LogSummary {
  files: number;
  bytes: number;
  estLines: number;
  days: DayCoverage[];
  folders: { folder: string; files: number }[];
  unreadableHeader: number;
  relativeTimestamps: number;
  limit: { blocked: boolean; reason: string };
}

export interface SampleCheck {
  fileName: string;
  ids: number;
  known: number;
  unknownIds: string[]; // hex, e.g. 0x18F104F3
  lowCoverage: boolean;
}

// ---------- commands ----------

export type Command =
  | Env<"files.add", { sources: SourceInput[] }>
  | Env<"files.removeFolder", { folder: string }>
  | Env<"files.clear", Record<string, never>>
  | Env<"dbc.remove", Record<string, never>>
  | Env<"dbc.useSaved", { sha256: string }>
  | Env<"estimate.request", { setup: AnalysisSetup; budgetMb: number }>
  | Env<"analysis.run", { analysisId: string; setup: AnalysisSetup; budgetMb: number }>
  | Env<"analysis.cancel", { analysisId: string }>;

export interface ExportOptions {
  excel: boolean;
  charts: boolean;
  tsCsv: boolean;
  rawCsv: boolean;
  days: string[] | null; // null = all days
  target: "dir" | "zip";
}

export type ExportCommand =
  | Env<"export.run", { exportId: string; analysisId: string; options: ExportOptions; dir?: FileSystemDirectoryHandle; file?: FileSystemFileHandle }>
  | Env<"export.cancel", { exportId: string }>;

export interface EstimateView extends Estimate {
  nsig: number;
  nmsg: number;
  files: number;
  days: number;
  input: EstimateInput;
}

export type Stage = "read" | "combine" | "efficiency" | "save";

// ---------- events ----------

export type EngineEvent =
  | Env<"files.added", { dbc: string | null; logs: number; skipped: { relPath: string; reason: SkipReason }[] }>
  | Env<"scan.progressed", { done: number; total: number }>
  | Env<"dbc.parsed", DbcSummary>
  | Env<"dbc.failed", { fileName: string; message: string; line: number | null }>
  | Env<"dbc.removed", Record<string, never>>
  | Env<"scan.completed", { logs: LogSummary | null; sample: SampleCheck | null }>
  | Env<"dbc.catalog", { signals: SignalInfo[] }>
  | Env<"sample.decoded", { fileName: string; seconds: number; previews: Record<string, SamplePreview> }>
  | Env<"estimate.updated", EstimateView>
  | Env<"analysis.started", { analysisId: string; name: string; files: number }>
  | Env<"analysis.progressed", { analysisId: string; stage: Stage; done: number; total: number; elapsedMs: number; filesPerSec: number; memMb: number }>
  | Env<"analysis.noteAdded", { analysisId: string; text: string }>
  | Env<"analysis.completed", { analysisId: string; status: AnalysisStatus; notes: string[] }>
  | Env<"analysis.noData", { analysisId: string; reason: string }>
  | Env<"analysis.stopped", { analysisId: string; reason: string; atPercent: number; peakMb: number }>
  | Env<"analysis.cancelled", { analysisId: string; atPercent: number }>
  | Env<"analysis.failed", { analysisId: string; message: string }>
  | Env<"export.started", { exportId: string; analysisId: string; total: number }>
  | Env<"export.progressed", { exportId: string; done: number; total: number; label: string }>
  | Env<"export.completed", { exportId: string; analysisId: string; files: { path: string; bytes: number }[]; bytes: number; notes: string[]; zip?: Blob; zipName?: string; status: "completed" | "partial" }>
  | Env<"export.failed", { exportId: string; message: string }>
  | Env<"export.cancelled", { exportId: string }>
  | Env<"command.rejected", { command: string; reason: string }>;

export type EventType = EngineEvent["type"];
export type EventOf<T extends EventType> = Extract<EngineEvent, { type: T }>;
