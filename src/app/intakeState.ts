// Intake state is derived from events only (pure reducer, CBW-NFR-16).
import type { DbcSummary, EngineEvent, LogSummary, SampleCheck } from "../core/events";
import type { SkipReason } from "../engine/intake";

export interface IntakeState {
  status: "empty" | "scanning" | "ready";
  progress: { done: number; total: number } | null;
  dbcName: string | null;
  dbc: DbcSummary | null;
  dbcError: { fileName: string; message: string; line: number | null } | null;
  logs: LogSummary | null;
  sample: SampleCheck | null;
  skipped: { relPath: string; reason: SkipReason }[];
}

export const initialIntake: IntakeState = {
  status: "empty",
  progress: null,
  dbcName: null,
  dbc: null,
  dbcError: null,
  logs: null,
  sample: null,
  skipped: [],
};

export function reduceIntake(s: IntakeState, e: EngineEvent): IntakeState {
  switch (e.type) {
    case "files.added":
      return {
        ...s,
        status: "scanning",
        progress: null,
        dbcName: e.payload.dbc,
        skipped: [...s.skipped, ...e.payload.skipped],
      };
    case "scan.progressed":
      return { ...s, progress: e.payload };
    case "dbc.parsed":
      return { ...s, dbc: e.payload, dbcError: null, dbcName: e.payload.fileName };
    case "dbc.failed":
      return { ...s, dbc: null, dbcError: e.payload, dbcName: e.payload.fileName };
    case "dbc.removed":
      return { ...s, dbc: null, dbcError: null, dbcName: null };
    case "scan.completed": {
      const empty = !e.payload.logs && !s.dbc && !s.dbcError;
      return { ...s, status: empty ? "empty" : "ready", progress: null, logs: e.payload.logs, sample: e.payload.sample };
    }
    default:
      return s;
  }
}

/** Why "Continue" is disabled, or null when the user can go on (FR-05, FR-07, FR-08, FR-12). */
export function continueBlocker(s: IntakeState): string | null {
  if (s.status === "scanning") return "Scanning files…";
  if (s.dbcError) return "Fix the DBC file to continue";
  if (!s.dbc) return "Add a DBC file to continue";
  if (!s.logs) return "Add ASC logs to continue";
  if (s.logs.limit.blocked) return "Remove files to continue";
  return null;
}
