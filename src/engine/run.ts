// Analysis run and estimate handlers (engine coordinator). Talks only through events.
import { db } from "../core/db";
import { env, type EngineEvent, type EstimateView } from "../core/events";
import type { AnalysisRecord, AnalysisSetup, Stat } from "../core/model";
import { Aggregator, type AggPlan } from "./aggregate";
import { BREAKDOWN, MS_PER_DAY, type EffRole } from "./config";
import type { Dbc, SigSpec } from "./dbc";
import { dailyTable, summarizeEfficiency, type BreakdownKeys, type EffKeys } from "./efficiency";
import { estimate, fmtMb, pickBin, type EstimateInput } from "./estimate";
import type { IntakeService, LogMeta, Src } from "./intakeService";
import { packGrid, packRaw } from "./pack";
import { mapRoles } from "./roles";
import { decodeLogBytes } from "./text";

type Emit = (e: EngineEvent) => void;
const PROGRESS_EVERY_MS = 250;
const dateOfMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Logs in recording order, limited to the first N days when asked. */
function selectLogs(intake: IntakeService, setup: AnalysisSetup): { src: Src; meta: LogMeta | undefined }[] {
  const all = intake.getLogs().sort((a, b) => (a.meta?.startMs ?? 0) - (b.meta?.startMs ?? 0));
  if (!setup.maxDays) return all;
  const days = [...new Set(all.flatMap((l) => (l.meta?.startMs != null ? [dateOfMs(l.meta.startMs)] : [])))].sort();
  const keep = new Set(days.slice(0, setup.maxDays));
  return all.filter((l) => l.meta?.startMs != null && keep.has(dateOfMs(l.meta.startMs)));
}

interface Keys {
  eff: EffKeys | null;
  breakdown: BreakdownKeys | null;
  roles: Partial<Record<EffRole, string>>;
}

function resolveKeys(dbc: Dbc, setup: AnalysisSetup): Keys {
  const r = mapRoles(dbc);
  const roles = { ...r.roles };
  for (const [role, name] of Object.entries(setup.vehicle.roleOverrides ?? {})) {
    const s = name ? dbc.sigs.get(name) : undefined;
    if (s && !s.problem) roles[role as EffRole] = s.key;
  }
  const ready = !!(roles.speed && roles.soc && roles.volt && roles.curr);
  const eff = setup.doEff && ready ? (roles as EffKeys) : null;
  const breakdown = eff && setup.doBreakdown && r.breakdownAvailable ? ({ ...BREAKDOWN } as BreakdownKeys) : null;
  return { eff, breakdown, roles };
}

function decodePlan(dbc: Dbc, setup: AnalysisSetup, keys: Keys): Map<string, SigSpec[]> {
  const want = new Set(setup.signalKeys.filter((k) => dbc.sigs.get(k) && !dbc.sigs.get(k)!.problem));
  if (keys.eff) for (const k of Object.values(keys.eff)) if (k) want.add(k);
  if (keys.breakdown) for (const k of Object.values(keys.breakdown)) if (dbc.sigs.has(k)) want.add(k);
  const by = new Map<string, SigSpec[]>();
  for (const k of want) {
    const s = dbc.sigs.get(k)!;
    const list = by.get(s.msgKey) ?? [];
    list.push(s);
    by.set(s.msgKey, list);
  }
  return by;
}

function estimateInput(intake: IntakeService, setup: AnalysisSetup, budgetMb: number): { input: EstimateInput; days: number } | null {
  const dbc = intake.getDbc();
  if (!dbc) return null;
  const logs = selectLogs(intake, setup);
  const keys = resolveKeys(dbc, setup);
  const plan = decodePlan(dbc, setup, keys);
  const counts = intake.sampleCounts ?? new Map<string, number>();
  let nsig = 0;
  let nmsg = 0;
  let fpf = 0;
  for (const [mk, sigs] of plan) {
    const s0 = sigs[0];
    const c = counts.get(`${s0.frameId}:${s0.extended ? "x" : "s"}`) ?? 0;
    if (!c) continue;
    nmsg++;
    fpf += c;
    nsig += sigs.filter((s) => setup.signalKeys.includes(s.key)).length;
    void mk;
  }
  const days = new Set(logs.flatMap((l) => (l.meta?.startMs != null ? [dateOfMs(l.meta.startMs)] : []))).size;
  return {
    input: {
      nFiles: logs.length,
      totalBytes: logs.reduce((s, l) => s + l.src.size, 0),
      nsig,
      nmsg,
      framesPerFile: fpf || 3000,
      fileSeconds: intake.sampleSeconds || 60,
      resampleMs: setup.resampleMs,
      budgetMb,
      days: Math.max(days, 1),
    },
    days,
  };
}

export function handleEstimate(intake: IntakeService, setup: AnalysisSetup, budgetMb: number, emit: Emit): void {
  const r = estimateInput(intake, setup, budgetMb);
  if (!r) return;
  const e = estimate(r.input);
  const view: EstimateView = { ...e, nsig: r.input.nsig, nmsg: r.input.nmsg, files: r.input.nFiles, days: r.days, input: r.input };
  emit(env("estimate.updated", view));
}

export interface RunControl {
  cancelled: () => boolean;
}

export async function runAnalysis(
  intake: IntakeService,
  analysisId: string,
  setup: AnalysisSetup,
  budgetMb: number,
  emit: Emit,
  ctl: RunControl,
): Promise<void> {
  const dbc = intake.getDbc();
  if (!dbc) throw new Error("No DBC file is loaded.");
  const logs = selectLogs(intake, setup);
  if (!logs.length) throw new Error("No ASC logs are added.");
  const est = estimateInput(intake, setup, budgetMb)!;
  const e = estimate(est.input);
  if (e.level === "bad") throw new Error(e.reasons.join(" "));

  const keys = resolveKeys(dbc, setup);
  const outKeys = setup.signalKeys.filter((k) => dbc.sigs.get(k) && !dbc.sigs.get(k)!.problem);
  const plan: AggPlan = {
    bySig: decodePlan(dbc, setup, keys),
    outKeys,
    binMs: pickBin(est.input),
    eff: keys.eff,
    breakdown: keys.breakdown,
    currentSign: setup.vehicle.currentSign,
    wantRaw: setup.keepRaw,
  };
  const agg = new Aggregator(plan);
  const d = await db();
  const t0 = performance.now();
  let seq = 0;
  const ev = <T extends EngineEvent>(e: T) => emit({ ...e, corr: analysisId, seq: ++seq });
  const log: string[] = [];
  const say = (text: string) => {
    const ts = new Date().toISOString().slice(11, 19);
    log.push(`${ts} ${text}`);
    ev(env("analysis.noteAdded", { analysisId, text }));
  };

  const base: AnalysisRecord = {
    id: analysisId,
    name: setup.name,
    createdAt: Date.now(),
    status: "running",
    setup,
    dbc: { fileName: dbc.fileName, sha256: intake.dbcSha, encoding: dbc.encoding, idsFixed: dbc.idsFixed },
    input: { files: logs.length, bytes: logs.reduce((s, l) => s + l.src.size, 0) },
    binMs: plan.binMs,
    cols: [],
    signals: {},
    stats: {},
    dayStats: {},
    days: [],
    quality: agg.q,
    eff: null,
    effRoles: Object.fromEntries(Object.entries(keys.roles).map(([r, k]) => [r, dbc.sigs.get(k!)?.name ?? k])),
    unknownIds: [],
    notes: [],
    durationMs: 0,
    peakMb: 0,
    storageBytes: 0,
    hasRaw: false,
    log,
  };
  await d.put("analyses", base);
  if (intake.dbcBytes) {
    await d.put("dbcs", { sha256: intake.dbcSha, fileName: dbc.fileName, bytes: intake.dbcBytes, savedAt: Date.now() });
  }
  ev(env("analysis.started", { analysisId, name: setup.name, files: logs.length }));
  say(`Start: ${logs.length.toLocaleString("en-US")} files, ${outKeys.length} signals, base resolution ${plan.binMs >= 1000 ? plan.binMs / 1000 + " s" : plan.binMs + " ms"}.`);

  const finish = async (patch: Partial<AnalysisRecord>) => {
    await d.put("analyses", { ...base, ...patch, durationMs: performance.now() - t0, log });
  };
  const memMb = () => 180 + agg.bytesHeld / 2 ** 20;
  let peak = 0;
  let lastEmit = 0;
  let rawBytes = 0;
  const rawIndex: { key: string; t0: number; t1: number }[] = [];
  const hardLimit = budgetMb * 1.3;

  for (let i = 0; i < logs.length; i++) {
    if (ctl.cancelled()) {
      await purgeBlobs(analysisId);
      await d.delete("analyses", analysisId);
      ev(env("analysis.cancelled", { analysisId, atPercent: Math.round((i / logs.length) * 100) }));
      return;
    }
    const { src } = logs[i];
    let text: string;
    try {
      text = decodeLogBytes(new Uint8Array(await src.file.arrayBuffer()));
    } catch {
      agg.q.files_open_failed++;
      continue;
    }
    const raw = agg.add(text, src.relPath.split("/").pop() ?? src.relPath);
    if (raw) {
      const buf = packRaw(raw, outKeys.length);
      rawBytes += buf.byteLength;
      const key = `${analysisId}/raw/${String(i).padStart(6, "0")}`;
      await d.put("blobs", buf, key);
      let a = Infinity, b = -Infinity;
      for (let j = 0; j < raw.t.length; j++) if (!raw.bad[j]) { if (raw.t[j] < a) a = raw.t[j]; if (raw.t[j] > b) b = raw.t[j]; }
      rawIndex.push({ key, t0: a, t1: b });
    }
    peak = Math.max(peak, memMb());
    if (memMb() > hardLimit) {
      const at = Math.round(((i + 1) / logs.length) * 100);
      say(`Stopped for safety at ${at}%: memory ≈ ${fmtMb(memMb())}.`);
      await purgeBlobs(analysisId);
      await finish({ status: "stopped", statusReason: "Memory limit", peakMb: peak });
      ev(env("analysis.stopped", { analysisId, reason: "Memory use came close to the limit for this browser tab.", atPercent: at, peakMb: Math.round(peak) }));
      return;
    }
    const now = performance.now();
    if (now - lastEmit >= PROGRESS_EVERY_MS || i === logs.length - 1) {
      lastEmit = now;
      const el = now - t0;
      ev(env("analysis.progressed", { analysisId, stage: "read" as const, done: i + 1, total: logs.length, elapsedMs: el, filesPerSec: (i + 1) / (el / 1000), memMb: Math.round(memMb()) }));
    }
  }

  ev(env("analysis.progressed", { analysisId, stage: "combine" as const, done: 0, total: 1, elapsedMs: performance.now() - t0, filesPerSec: 0, memMb: Math.round(memMb()) }));
  agg.finalize();
  peak = Math.max(peak, memMb());
  if (!agg.cols.length) {
    say("No data in the ASC files matches the selected signals.");
    await purgeBlobs(analysisId);
    await finish({ status: "nodata", statusReason: "No data matched", quality: agg.q, peakMb: peak });
    ev(env("analysis.noData", { analysisId, reason: "None of the selected signals appeared in the files." }));
    return;
  }

  ev(env("analysis.progressed", { analysisId, stage: "efficiency" as const, done: 0, total: 1, elapsedMs: performance.now() - t0, filesPerSec: 0, memMb: Math.round(memMb()) }));
  let eff: AnalysisRecord["eff"] = null;
  if (keys.eff && agg.files.length) {
    const r = summarizeEfficiency(agg.files, setup.vehicle.capacityKwh);
    eff = { ...r, table: dailyTable(r) };
  }

  ev(env("analysis.progressed", { analysisId, stage: "save" as const, done: 0, total: 1, elapsedMs: performance.now() - t0, filesPerSec: 0, memMb: Math.round(memMb()) }));
  const grid = packGrid({ bins: agg.bins, cols: agg.cols, S: agg.S, C: agg.C, binMs: plan.binMs });
  await d.put("blobs", grid, `${analysisId}/grid`);

  const stats: Record<string, Stat> = {};
  for (const k of agg.cols) stats[k] = agg.stats.get(k)!;
  const dayStats: Record<string, Record<string, Stat>> = {};
  for (const [day, m] of agg.dayStats) dayStats[dateOfMs(day * MS_PER_DAY)] = Object.fromEntries(m);
  const signals: AnalysisRecord["signals"] = {};
  for (const k of agg.cols) {
    const s = dbc.sigs.get(k)!;
    signals[k] = { name: s.name, msgName: s.msgName, unit: s.unit, comment: s.comment };
  }
  const q = agg.q;
  const notes: string[] = [];
  if (q.frames_bad_time) notes.push(`${q.frames_bad_time.toLocaleString("en-US")} frames had bad timestamps and were not used in the results.`);
  const skippedFiles = q.files_bad_header + q.files_relative + q.files_open_failed;
  if (skippedFiles) notes.push(`${skippedFiles} file(s) were skipped (unreadable header, relative timestamps, or could not be opened).`);
  if (q.files_t0_fixed) notes.push(`${q.files_t0_fixed} file(s) started with leftover frames; their time zero was corrected.`);
  if (setup.doEff && !keys.eff) notes.push("Efficiency was not calculated: the DBC has no signal for one of the roles speed, SOC, voltage, current.");
  const unknownIds = intake.lastUnknown;
  const storageBytes = grid.byteLength + rawBytes;
  const status: AnalysisRecord["status"] = notes.length ? "completed_notes" : "completed";
  for (const n of notes) say(n);
  say(`Done in ${((performance.now() - t0) / 1000).toFixed(1)} s.`);
  await finish({
    status,
    cols: agg.cols,
    signals,
    stats,
    dayStats,
    days: agg.dayIds().map((d0) => dateOfMs(d0 * MS_PER_DAY)),
    quality: q,
    eff,
    notes,
    unknownIds,
    peakMb: Math.round(peak),
    storageBytes,
    hasRaw: rawBytes > 0,
    rawMsgNames: agg.msgNames,
    rawIndex,
  });
  ev(env("analysis.completed", { analysisId, status, notes }));
}

async function purgeBlobs(id: string): Promise<void> {
  const d = await db();
  const keys = await d.getAllKeys("blobs", IDBKeyRange.bound(`${id}/`, `${id}/￿`));
  const tx = d.transaction("blobs", "readwrite");
  await Promise.all(keys.map((k) => tx.store.delete(k)));
  await tx.done;
}
