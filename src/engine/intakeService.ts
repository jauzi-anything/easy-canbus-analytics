// Intake command handler: classify files, load the DBC, scan log headers, check the sample file.
// Runs inside the engine worker; talks to the outside only through events.
import type { Command, DayCoverage, EngineEvent, LogSummary, SampleCheck, SourceInput } from "../core/events";
import { env } from "../core/events";
import type { SamplePreview, SignalInfo } from "../core/model";
import { db } from "../core/db";
import { firstTimestamp, lastTimestamp, parseAscText, parseHeader, scanSample, type Wanted } from "./asc";
import { DBC_COVERAGE_WARN, LINE_BYTES, MS_PER_DAY } from "./config";
import { loadDbc, DbcError, type Dbc, type SigSpec } from "./dbc";
import { extractSignal } from "./decode";
import { checkLimits, classify, folderTree, pickSample } from "./intake";
import { mapRoles } from "./roles";
import { categoryOf } from "./categories";
import { decodeLogBytes } from "./text";
import { listZip, ZipEntryFile, type BlobLike } from "./zip";
import type { SkipReason } from "./intake";

type Emit = (e: EngineEvent) => void;

export interface Src {
  relPath: string;
  size: number;
  file: BlobLike;
}

export interface LogMeta {
  startMs: number | null;
  durationS: number;
  relative: boolean;
}

const HEAD = 4096;
const TAIL = 4096;
const BATCH = 16;
const PROGRESS_EVERY_MS = 250; // at most 4 progress events per second

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const keyOf = (s: Src) => `${s.relPath}|${s.size}`;

export class IntakeService {
  private dbcSrc: Src | null = null;
  private dbc: Dbc | null = null;
  dbcBytes: ArrayBuffer | null = null;
  dbcSha = "";
  sampleCounts: Map<string, number> | null = null;
  sampleSeconds = 60;
  lastUnknown: string[] = [];
  private logs: Src[] = [];
  private meta = new Map<string, LogMeta>();
  private emit: Emit;

  constructor(emit: Emit) {
    this.emit = emit;
  }

  getDbc(): Dbc | null {
    return this.dbc;
  }

  getLogs(): { src: Src; meta: LogMeta | undefined }[] {
    return this.logs.map((src) => ({ src, meta: this.meta.get(keyOf(src)) }));
  }

  async handle(cmd: Command): Promise<void> {
    switch (cmd.type) {
      case "files.add":
        return this.add(cmd.payload.sources);
      case "files.removeFolder": {
        const f = cmd.payload.folder;
        this.logs = this.logs.filter((l) => (f === "(files)" ? l.relPath.includes("/") : !l.relPath.startsWith(f)));
        return this.complete();
      }
      case "files.clear":
        this.logs = [];
        this.meta.clear();
        return this.complete();
      case "dbc.useSaved": {
        const saved = await (await db()).get("dbcs", cmd.payload.sha256);
        if (!saved) throw new Error("The saved DBC was not found in this browser.");
        const file = new File([saved.bytes], saved.fileName);
        this.dbcSrc = { relPath: saved.fileName, size: file.size, file };
        await this.loadDbc(this.dbcSrc);
        return this.complete();
      }
      case "dbc.remove":
        this.dbcSrc = null;
        this.dbc = null;
        this.emit(env("dbc.removed", {}));
        return this.complete();
    }
  }

  private async add(sources: SourceInput[]): Promise<void> {
    const incoming: Src[] = [];
    const zipSkips: { relPath: string; reason: SkipReason }[] = [];
    for (const s of sources) {
      if (!/\.zip$/i.test(s.relPath)) {
        incoming.push({ relPath: s.relPath, size: s.file.size, file: s.file });
        continue;
      }
      // Read the ZIP in place (FR-03): entries become sources under "<zip name>/".
      try {
        const base = s.relPath.replace(/\.zip$/i, "");
        for (const e of await listZip(s.file)) {
          const rel = `${base}/${e.path}`;
          if (/\.zip$/i.test(e.path)) zipSkips.push({ relPath: rel, reason: "nested_zip" });
          else incoming.push({ relPath: rel, size: e.size, file: new ZipEntryFile(s.file, e) });
        }
      } catch {
        zipSkips.push({ relPath: s.relPath, reason: "zip_unreadable" });
      }
    }
    const c = classify(incoming, { dbc: this.dbcSrc, logs: this.logs });
    this.emit(
      env("files.added", {
        dbc: c.dbc?.relPath ?? null,
        logs: c.logs.length,
        skipped: [...zipSkips, ...c.skipped.map((s) => ({ relPath: s.file.relPath, reason: s.reason }))],
      }),
    );
    if (c.dbc && c.dbc !== this.dbcSrc) {
      this.dbcSrc = c.dbc;
      await this.loadDbc(c.dbc);
    }
    this.logs = c.logs;
    await this.scanHeaders();
    await this.complete();
  }

  private async loadDbc(src: Src): Promise<void> {
    const buf = await src.file.arrayBuffer();
    try {
      const dbc = loadDbc(new Uint8Array(buf), src.relPath.split("/").pop() ?? src.relPath);
      this.dbc = dbc;
      this.dbcBytes = buf;
      this.dbcSha = await sha256Hex(buf);
      const r = mapRoles(dbc);
      const unsupported = [...dbc.sigs.values()].filter((s) => s.problem).map((s) => ({ name: s.key, reason: s.problem }));
      this.emit(
        env("dbc.parsed", {
          fileName: dbc.fileName,
          sha256: this.dbcSha,
          encoding: dbc.encoding,
          idsFixed: dbc.idsFixed,
          messages: dbc.msgs.size,
          signals: dbc.sigs.size,
          unsupported,
          roles: Object.fromEntries(Object.entries(r.roles).map(([k, v]) => [k, dbc.sigs.get(v!)?.name ?? v])),
          efficiencyReady: r.efficiencyReady,
          missingRoles: r.missing,
          vxiAvailable: r.vxiAvailable,
          breakdownAvailable: r.breakdownAvailable,
          breakdownReason: r.breakdownReason,
        }),
      );
      this.emit(env("dbc.catalog", { signals: [...dbc.sigs.values()].map(signalInfo).sort((a, b) => a.key.localeCompare(b.key)) }));
    } catch (e) {
      this.dbc = null;
      this.emit(
        env("dbc.failed", {
          fileName: src.relPath.split("/").pop() ?? src.relPath,
          message: e instanceof Error ? e.message : String(e),
          line: e instanceof DbcError ? e.line : null,
        }),
      );
    }
  }

  private async scanHeaders(): Promise<void> {
    const todo = this.logs.filter((l) => !this.meta.has(keyOf(l)));
    let done = 0;
    let lastEmit = 0;
    const total = todo.length;
    for (let i = 0; i < todo.length; i += BATCH) {
      await Promise.all(
        todo.slice(i, i + BATCH).map(async (src) => {
          const head = decodeLogBytes(new Uint8Array(await src.file.slice(0, HEAD).arrayBuffer()));
          const tail =
            src.size > HEAD ? decodeLogBytes(new Uint8Array(await src.file.slice(Math.max(0, src.size - TAIL)).arrayBuffer())) : head;
          const h = parseHeader(head);
          const t1 = firstTimestamp(head);
          const t2 = lastTimestamp(tail);
          const dur = t1 !== null && t2 !== null && t2 > t1 ? t2 - t1 : 60;
          this.meta.set(keyOf(src), { startMs: h.startMs, durationS: dur, relative: h.relative });
        }),
      );
      done = Math.min(total, i + BATCH);
      const now = Date.now();
      if (now - lastEmit >= PROGRESS_EVERY_MS || done === total) {
        lastEmit = now;
        this.emit(env("scan.progressed", { done, total }));
      }
    }
  }

  private summary(): LogSummary | null {
    if (!this.logs.length) return null;
    const bytes = this.logs.reduce((s, l) => s + l.size, 0);
    const days = new Map<string, DayCoverage>();
    let unreadable = 0;
    let relative = 0;
    for (const l of this.logs) {
      const m = this.meta.get(keyOf(l));
      if (!m) continue;
      if (m.relative) relative++;
      if (m.startMs === null) {
        unreadable++;
        continue;
      }
      // Split the recording over midnight by wall-clock time (CBW-BR-15).
      let t = m.startMs;
      let left = m.durationS * 1000;
      let first = true;
      while (left > 0 || first) {
        const dayStart = Math.floor(t / MS_PER_DAY) * MS_PER_DAY;
        const part = Math.min(left, dayStart + MS_PER_DAY - t);
        const date = new Date(dayStart).toISOString().slice(0, 10);
        const d = days.get(date) ?? { date, hours: 0, files: 0 };
        d.hours += part / 3_600_000;
        if (first) d.files += 1;
        days.set(date, d);
        t += part;
        left -= part;
        first = false;
        if (part <= 0) break;
      }
    }
    return {
      files: this.logs.length,
      bytes,
      estLines: Math.round(bytes / LINE_BYTES),
      days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
      folders: folderTree(this.logs),
      unreadableHeader: unreadable,
      relativeTimestamps: relative,
      limit: checkLimits(this.logs),
    };
  }

  private async sampleCheck(): Promise<SampleCheck | null> {
    const sample = pickSample(this.logs);
    if (!sample || !this.dbc) return null;
    const text = decodeLogBytes(new Uint8Array(await sample.file.arrayBuffer()));
    const info = scanSample(text, sample.relPath, sample.size);
    this.sampleCounts = info.counts;
    this.sampleSeconds = info.seconds;
    this.emit(env("sample.decoded", { fileName: sample.relPath.split("/").pop() ?? sample.relPath, seconds: info.seconds, previews: samplePreviews(this.dbc, text, info.seconds) }));
    const unknown: string[] = [];
    let known = 0;
    for (const key of info.counts.keys()) {
      if (this.dbc.msgs.has(key)) known++;
      else unknown.push("0x" + Number(key.split(":")[0]).toString(16).toUpperCase());
    }
    this.lastUnknown = unknown.sort();
    const ids = info.counts.size;
    return {
      fileName: sample.relPath.split("/").pop() ?? sample.relPath,
      ids,
      known,
      unknownIds: unknown.sort(),
      lowCoverage: ids > 0 && known / ids < DBC_COVERAGE_WARN,
    };
  }

  private async complete(): Promise<void> {
    this.emit(env("scan.completed", { logs: this.summary(), sample: await this.sampleCheck() }));
  }
}

function signalInfo(s: SigSpec): SignalInfo {
  return {
    key: s.key, name: s.name, msgName: s.msgName,
    idHex: "0x" + s.frameId.toString(16).toUpperCase(), extended: s.extended, sender: "",
    start: s.start, length: s.length, big: s.big, signed: s.signed, isFloat: s.isFloat,
    scale: s.scale, offset: s.offset, min: s.min, max: s.max, unit: s.unit, comment: s.comment,
    choices: s.choices, problem: s.problem, category: categoryOf(s.name),
  };
}

/** Decode every signal of the sample file once: rate, stats, and a small sparkline for the signal list (FR-17, FR-21). */
function samplePreviews(dbc: Dbc, text: string, seconds: number): Record<string, SamplePreview> {
  const wanted: Wanted = new Map();
  for (const m of dbc.msgs.values()) {
    if (m.length > 8) continue;
    const sigs = m.sigKeys.map((k) => dbc.sigs.get(k)!).filter((x) => !x.problem);
    if (sigs.length) wanted.set(`${m.frameId}:${m.extended ? "x" : "s"}`, { msgKey: m.key, minDlc: 0 });
  }
  const pf = parseAscText(text, wanted, new Map(), parseHeader(text).base);
  const out: Record<string, SamplePreview> = {};
  for (const [mk, block] of pf.frames) {
    const m = dbc.msgs.get(mk);
    if (!m) continue;
    for (const k of m.sigKeys) {
      const s = dbc.sigs.get(k)!;
      if (s.problem) continue;
      const v = extractSignal(block.payload, s).values;
      let n = 0, sum = 0, mn = Infinity, mx = -Infinity;
      for (const x of v) if (!Number.isNaN(x)) { n++; sum += x; if (x < mn) mn = x; if (x > mx) mx = x; }
      if (!n) continue;
      const P = Math.min(32, v.length);
      const spark: number[] = [];
      for (let i = 0; i < P; i++) {
        const a = Math.floor((i * v.length) / P), b = Math.max(a + 1, Math.floor(((i + 1) * v.length) / P));
        let ss = 0, c = 0;
        for (let j = a; j < b; j++) if (!Number.isNaN(v[j])) { ss += v[j]; c++; }
        spark.push(c ? +(ss / c).toPrecision(5) : NaN);
      }
      out[k] = { rateHz: +(block.ts.length / Math.max(seconds, 1e-3)).toPrecision(3), frames: block.ts.length, min: mn, avg: sum / n, max: mx, spark };
    }
  }
  return out;
}
