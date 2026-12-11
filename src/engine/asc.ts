// Vector ASC parsing, ported from desktop parse_header / parse_asc_text / scan_sample.
import { CAN_BYTES } from "./config";

export interface AscHeader {
  /** Start time as epoch ms, read as wall-clock time without a time zone (CBW-BR-15). */
  startMs: number | null;
  base: 10 | 16;
  relative: boolean;
}

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

/** Parse "<Weekday> <Mon> <dd> <hh:mm:ss[.fff]> [am|pm] <yyyy>" (24 h or 12 h) to epoch ms (UTC = wall clock). */
export function parseAscDate(text: string): number | null {
  const m = /^\s*[A-Za-z]{3}\s+([A-Za-z]{3})\s+(\d{1,2})\s+(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d+))?\s*(am|pm)?\s+(\d{4})\s*$/i.exec(text);
  if (!m) return null;
  const mon = MONTHS[m[1].toLowerCase()];
  if (mon === undefined) return null;
  let hour = Number(m[3]);
  const ampm = m[7]?.toLowerCase();
  if (ampm) {
    if (hour < 1 || hour > 12) return null;
    if (ampm === "pm" && hour !== 12) hour += 12;
    if (ampm === "am" && hour === 12) hour = 0;
  } else if (hour > 23) return null;
  const ms = m[6] ? Math.round(Number(`0.${m[6]}`) * 1000) : 0;
  return Date.UTC(Number(m[8]), mon, Number(m[2]), hour, Number(m[4]), Number(m[5]), ms);
}

export function parseHeader(text: string): AscHeader {
  let startMs: number | null = null;
  let base: 10 | 16 = 16;
  let relative = false;
  for (const ln of text.slice(0, 800).split(/\r?\n/).slice(0, 8)) {
    const s = ln.trim();
    const low = s.toLowerCase();
    if (low.startsWith("date") && startMs === null) startMs = parseAscDate(s.slice(4));
    else if (low.startsWith("base")) {
      base = low.split("timestamps")[0].includes("dec") ? 10 : 16;
      relative = low.includes("relative");
    }
  }
  return { startMs, base, relative };
}

export interface FrameBlock {
  ts: Float64Array; // seconds, as written in the file
  payload: Uint8Array; // 8 bytes per frame
}

export interface ParsedAsc {
  t0: number;
  frames: Map<string, FrameBlock>;
  nLines: number;
  nFrames: number;
  nUsed: number;
  nBad: number;
  nShort: number;
}

/** wanted: "id:x|s" key per (frame id, extended) -> { msgKey, minDlc } */
export type Wanted = Map<string, { msgKey: string; minDlc: number }>;

const INVALID = -1;
type TokenInfo = { msgKey: string; minDlc: number } | null | typeof INVALID;

function classifyToken(tok: string, base: 10 | 16, wanted: Wanted): TokenInfo {
  const ext = tok.endsWith("x") || tok.endsWith("X");
  const core = ext ? tok.slice(0, -1) : tok;
  if (!(base === 16 ? /^[0-9a-fA-F]+$/ : /^\d+$/).test(core)) return INVALID;
  const id = parseInt(core, base);
  return wanted.get(`${id}:${ext ? "x" : "s"}`) ?? null;
}

const isDigit = (c: number) => c >= 48 && c <= 57;

/** Split on whitespace into at most `max` parts; the last part keeps the rest of the line. */
function splitN(s: string, max: number): string[] {
  const out: string[] = [];
  let i = 0;
  const n = s.length;
  while (out.length < max - 1) {
    while (i < n && s.charCodeAt(i) <= 32) i++;
    if (i >= n) return out;
    const j = i;
    while (i < n && s.charCodeAt(i) > 32) i++;
    out.push(s.slice(j, i));
  }
  while (i < n && s.charCodeAt(i) <= 32) i++;
  if (i < n) out.push(s.slice(i).trimEnd());
  return out;
}

/** Parse the data frames of the wanted IDs. `cache` keeps the token classification between files. */
export function parseAscText(text: string, wanted: Wanted, cache: Map<string, TokenInfo>, base: 10 | 16): ParsedAsc {
  const acc = new Map<string, { ts: number[]; pl: number[] }>();
  let t0: number | null = null;
  let nFrames = 0, nBad = 0, nShort = 0, nUsed = 0, nLines = 0;
  let pos = 0;
  const len = text.length;
  while (pos < len) {
    let end = text.indexOf("\n", pos);
    if (end < 0) end = len;
    const ln = text.slice(pos, end);
    pos = end + 1;
    nLines++;
    const p = splitN(ln, 4);
    if (p.length < 4) continue;
    if (!isDigit(p[0].charCodeAt(0)) || !/^\d+$/.test(p[1])) continue; // skips CANFD and event lines
    const tok = p[2];
    let v = cache.get(tok);
    if (v === undefined) {
      v = classifyToken(tok, base, wanted);
      cache.set(tok, v);
    }
    if (v === INVALID) continue;
    nFrames++;
    if (t0 === null) {
      const t = Number(p[0]);
      if (Number.isFinite(t)) t0 = t;
    }
    if (v === null) continue;
    const rest = splitN(p[3], 4); // ['Rx', 'd', '8', '00 7D ...']
    if (rest.length < 3 || rest[1] !== "d") continue;
    const dlc = Number(rest[2]);
    const ts = Number(p[0]);
    if (!Number.isInteger(dlc) || !Number.isFinite(ts)) {
      nBad++;
      continue;
    }
    const byteToks = rest.length > 3 ? rest[3].split(/\s+/).slice(0, dlc) : [];
    const bytes: number[] = [];
    let bad = false;
    for (const b of byteToks) {
      const x = base === 16 ? (/^[0-9a-fA-F]{1,2}$/.test(b) ? parseInt(b, 16) : NaN) : /^\d+$/.test(b) ? Number(b) : NaN;
      if (!(x >= 0 && x <= 255)) {
        bad = true;
        break;
      }
      bytes.push(x);
    }
    if (bad) {
      nBad++;
      continue;
    }
    if (dlc < v.minDlc || bytes.length < dlc) {
      nShort++;
      continue;
    }
    let rec = acc.get(v.msgKey);
    if (!rec) acc.set(v.msgKey, (rec = { ts: [], pl: [] }));
    rec.ts.push(ts);
    for (let k = 0; k < CAN_BYTES; k++) rec.pl.push(k < bytes.length ? bytes[k] : 0);
    nUsed++;
  }
  const frames = new Map<string, FrameBlock>();
  for (const [k, r] of acc) frames.set(k, { ts: Float64Array.from(r.ts), payload: Uint8Array.from(r.pl) });
  return { t0: t0 ?? 0, frames, nLines, nFrames, nUsed, nBad, nShort };
}

export interface SampleInfo {
  name: string;
  size: number;
  lines: number;
  /** frame count per "id:x|s" key */
  counts: Map<string, number>;
  seconds: number;
}

/** Count frames per CAN ID in one file (sample file check and estimates). */
export function scanSample(text: string, name: string, size: number): SampleInfo {
  const { base } = parseHeader(text);
  const counts = new Map<string, number>();
  let first: number | null = null;
  let last: number | null = null;
  let lines = 0;
  let pos = 0;
  while (pos < text.length) {
    let end = text.indexOf("\n", pos);
    if (end < 0) end = text.length;
    const p = splitN(text.slice(pos, end), 4);
    pos = end + 1;
    lines++;
    if (p.length < 4 || !isDigit(p[0].charCodeAt(0)) || !/^\d+$/.test(p[1])) continue;
    const tok = p[2];
    const ext = tok.endsWith("x") || tok.endsWith("X");
    const core = ext ? tok.slice(0, -1) : tok;
    if (!(base === 16 ? /^[0-9a-fA-F]+$/ : /^\d+$/).test(core)) continue;
    const key = `${parseInt(core, base)}:${ext ? "x" : "s"}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    const t = Number(p[0]);
    if (Number.isFinite(t)) {
      if (first === null) first = t;
      last = t;
    }
  }
  const seconds = first !== null && last !== null && last > first ? last - first : 60;
  return { name, size, lines, counts, seconds };
}

/** First and last frame timestamps from the head and tail of a file (calendar and hours recorded). */
export function lastTimestamp(tail: string): number | null {
  const rows = tail.split(/\r?\n/);
  for (let i = rows.length - 1; i >= 0; i--) {
    const p = splitN(rows[i], 4);
    if (p.length >= 4 && isDigit(p[0].charCodeAt(0)) && /^\d+$/.test(p[1])) {
      const t = Number(p[0]);
      if (Number.isFinite(t)) return t;
    }
  }
  return null;
}

export function firstTimestamp(head: string): number | null {
  for (const row of head.split(/\r?\n/)) {
    const p = splitN(row, 4);
    if (p.length >= 4 && isDigit(p[0].charCodeAt(0)) && /^\d+$/.test(p[1])) {
      const t = Number(p[0]);
      if (Number.isFinite(t)) return t;
    }
  }
  return null;
}
