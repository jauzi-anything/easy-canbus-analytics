// Shared data model (UI thread and engine worker).
import type { EffRole } from "../engine/config";
import type { Cell, DaySummary, FileMetrics } from "../engine/efficiency";

export interface Vehicle {
  id: string;
  name: string;
  type: string;
  notes: string;
  capacityKwh: number;
  dbcSha?: string;
  dbcName?: string;
  templateId?: string;
  currentSign: 1 | -1; // 1 = positive current is discharge (CBW-BR-12)
  roleOverrides: Partial<Record<EffRole, string>>;
  createdAt: number;
}

export interface Template {
  id: string;
  name: string;
  builtIn: boolean;
  description: string;
  signals: string[]; // signal names, so a template works with other DBCs (CBW-BR-25)
  createdAt: number;
}

export interface Settings {
  memoryBudgetMb: number;
  notify: boolean;
  numberFormat: "en" | "id";
  dateFormat: "dmy" | "iso";
  theme: "light" | "dark" | "system";
  defaultResampleMs: number;
  defaultSplitByDay: boolean;
  defaultKeepRaw: boolean;
}

export interface SavedDbc {
  sha256: string;
  fileName: string;
  bytes: ArrayBuffer;
  savedAt: number;
}

/** Everything needed to run an analysis. Stored with the result (copy of the vehicle, CBW-BR-35). */
export interface AnalysisSetup {
  name: string;
  signalKeys: string[];
  avgKeys: string[];
  templateId: string | null;
  vehicle: { id: string | null; name: string; capacityKwh: number; currentSign: 1 | -1; roleOverrides: Partial<Record<EffRole, string>> };
  resampleMs: number; // 0 = Standard (Auto, >= 1 s)
  doEff: boolean;
  doBreakdown: boolean;
  splitByDay: boolean;
  keepRaw: boolean;
  skipConstCharts: boolean;
  maxDays: number | null; // analyze only the first N days (suggestion from the feasibility check)
}

export interface SignalInfo {
  key: string;
  name: string;
  msgName: string;
  idHex: string;
  extended: boolean;
  sender: string;
  start: number;
  length: number;
  big: boolean;
  signed: boolean;
  isFloat: boolean;
  scale: number;
  offset: number;
  min: number;
  max: number;
  unit: string;
  comment: string;
  choices: Record<string, string> | null;
  problem: string;
  category: string;
}

export interface SamplePreview {
  rateHz: number;
  frames: number;
  min: number;
  avg: number;
  max: number;
  spark: number[]; // up to 32 points
}

export type Stat = [count: number, sum: number, min: number, max: number];

export interface Quality {
  files_read: number;
  files_bad_header: number;
  files_relative: number;
  files_no_frames: number;
  files_open_failed: number;
  lines_total: number;
  frame_lines: number;
  frames_used: number;
  frames_corrupt: number;
  frames_short: number;
  frames_bad_time: number;
  files_t0_fixed: number;
  values_na: number;
}

export type AnalysisStatus = "running" | "completed" | "completed_notes" | "stopped" | "nodata" | "cancelled" | "failed";

export type WidgetType = "kpi" | "timeseries" | "scatter" | "histogram" | "summary" | "note";

export interface WidgetSpec {
  id: string;
  type: WidgetType;
  colSpan: 3 | 4 | 6 | 8 | 12;
  title: string;
  signals: string[]; // signal names so layouts work across compatible DBCs
  agg?: "avg" | "min" | "max" | "delta";
  metric?: "kmKwhVxi" | "distanceKm" | "eNetKwh" | "regenPct" | "sohPct";
  summaryKind?: "energy_flow" | "running_hours";
  normalize?: boolean;
  avgLine?: boolean;
  warnAbove?: number;
  warnBelow?: number;
  note?: string;
}

export interface DashboardTemplate {
  id: string;
  name: string;
  builtIn: boolean;
  description: string;
  widgets: WidgetSpec[];
  updatedAt: number;
}

export interface AnalysisBriefing {
  templateId: string | null;
  modified: boolean;
  widgets: WidgetSpec[];
}

export interface AnalysisRecord {
  id: string;
  name: string;
  createdAt: number;
  status: AnalysisStatus;
  statusReason?: string;
  setup: AnalysisSetup;
  dbc: { fileName: string; sha256: string; encoding: string; idsFixed: number };
  input: { files: number; bytes: number };
  binMs: number;
  cols: string[]; // signals with data, in grid order
  signals: Record<string, { name: string; msgName: string; unit: string; comment: string }>;
  stats: Record<string, Stat>;
  dayStats: Record<string, Record<string, Stat>>; // date -> key -> stat
  days: string[]; // dates with data
  quality: Quality;
  eff: { files: FileMetrics[]; days: DaySummary[]; total: DaySummary | null; table: Cell[][] } | null;
  effRoles: Partial<Record<EffRole, string>>;
  unknownIds: string[];
  notes: string[];
  durationMs: number;
  peakMb: number;
  storageBytes: number;
  hasRaw: boolean;
  rawMsgNames?: string[];
  rawIndex?: { key: string; t0: number; t1: number }[]; // raw blocks with their time range (epoch s)
  log: string[];
  briefing?: AnalysisBriefing;
}

export interface ExportRecord {
  id: string;
  analysisId: string;
  createdAt: number;
  contents: string[];
  bytes: number;
  files: { path: string; bytes: number }[];
  status: "completed" | "partial" | "failed";
  notes: string[];
}
