// DBC loading, ported from desktop load_dbc / patch_dbc_extended_ids / signal_problem / infer_unit.
import { CAN_BYTES, NA_ALL_ONES, UNIT_OVERRIDES } from "./config";
import { decodeDbcBytes } from "./text";

export interface SigSpec {
  key: string; // unique: name, or "Message.name" when the name is used twice
  name: string;
  msgKey: string; // `${frameId}:${ext ? "x" : "s"}`
  msgName: string;
  frameId: number;
  extended: boolean;
  start: number;
  length: number;
  big: boolean; // Motorola
  signed: boolean;
  isFloat: boolean;
  scale: number;
  offset: number;
  min: number;
  max: number;
  unit: string;
  comment: string;
  choices: Record<string, string> | null;
  naAllOnes: boolean;
  problem: string; // empty when the signal can be decoded
  mux: { start: number; length: number; big: boolean } | null;
  muxIds: number[];
}

export interface MsgSpec {
  key: string;
  name: string;
  frameId: number;
  extended: boolean;
  length: number;
  sender: string;
  sigKeys: string[];
}

export interface Dbc {
  fileName: string;
  encoding: string;
  idsFixed: number;
  msgs: Map<string, MsgSpec>;
  sigs: Map<string, SigSpec>;
  order: string[]; // signal keys sorted
}

export class DbcError extends Error {
  readonly line: number | null;
  constructor(message: string, line: number | null = null) {
    super(line ? `Line ${line}: ${message}` : message);
    this.line = line;
  }
}

export const msgKeyOf = (frameId: number, extended: boolean) => `${frameId}:${extended ? "x" : "s"}`;

const EXT_BIT = 0x80000000;
const ID_REF = new RegExp(
  String.raw`^(\s*(?:BO_|CM_\s+(?:BO_|SG_)|VAL_|BO_TX_BU_|SIG_VALTYPE_|SG_MUL_VAL_|SIG_GROUP_|SIG_TYPE_REF_` +
    String.raw`|BA_\s*"[^"]*"\s+(?:BO_|SG_)|BA_REL_\s*"[^"]*"\s+(?:BU_SG_REL_\s+\S+\s+SG_|BU_BO_REL_\s+\S+))\s+)(\d+)(?=\s|;|:)`,
  "gm",
);

/** Add the missing extended flag to 29-bit IDs (common in DBCs from Chinese tools). */
export function patchExtendedIds(text: string): { text: string; fixed: number } {
  let extIdx = new Set<number>();
  const enumDef = /BA_DEF_\s+BO_\s+"VFrameFormat"\s+ENUM\s+([^;]*);/.exec(text);
  if (enumDef) {
    const names = [...enumDef[1].matchAll(/"([^"]*)"/g)].map((m) => m[1]);
    extIdx = new Set(names.flatMap((n, i) => (n.startsWith("Extended") || n === "J1939PG" ? [i] : [])));
  } else if (/BA_DEF_\s+BO_\s+"VFrameFormat"\s+INT/.test(text)) {
    extIdx = new Set([1, 3, 15]);
  }
  const flagged = new Set<number>();
  for (const m of text.matchAll(/BA_\s*"VFrameFormat"\s+BO_\s+(\d+)\s+(\d+)\s*;/g)) {
    if (extIdx.has(Number(m[2]))) flagged.add(Number(m[1]));
  }
  const fix = new Set<number>();
  for (const m of text.matchAll(/^\s*BO_\s+(\d+)\s/gm)) {
    const id = Number(m[1]);
    if (id < EXT_BIT && ((id > 0x7ff && id <= 0x1fffffff) || flagged.has(id))) fix.add(id);
  }
  if (!fix.size) return { text, fixed: 0 };
  const out = text.replace(ID_REF, (all, pre: string, id: string) =>
    fix.has(Number(id)) ? `${pre}${Number(id) + EXT_BIT}` : all,
  );
  return { text: out, fixed: fix.size };
}

const lsbMotorola = (start: number, length: number) => (7 - Math.floor(start / 8)) * 8 + (start % 8) - (length - 1);

function bitsProblem(start: number, length: number, big: boolean, msgLen: number): string {
  if (length < 1 || length > 64) return "invalid bit length";
  if (big) {
    const lsb = lsbMotorola(start, length);
    if (lsb < 0 || 7 - Math.floor(lsb / 8) >= msgLen) return `exceeds the message length in the DBC (${msgLen} bytes)`;
  } else if (start + length > msgLen * 8) {
    return `exceeds the message length in the DBC (${msgLen} bytes)`;
  }
  return "";
}

export function inferUnit(name: string, comment: string, dbcUnit: string, bits: number, enumerated: boolean): string {
  if (dbcUnit.trim()) return dbcUnit.trim();
  if (UNIT_OVERRIDES[name]) return UNIT_OVERRIDES[name];
  if (bits <= 2 || (enumerated && bits <= 4)) return "State";
  const t = `${name} ${comment}`.toLowerCase();
  if (t.includes("rpm")) return "rpm";
  if (/volt|voltage|\bdclinkv\b|\bdcv\b|\bacv\b|dclink/.test(t)) return "V";
  if (/current|ampere|\biout\b|\binout\b|\bdca\b|\baca\b|idc/.test(t)) return "A";
  if (/temp|temperature|over-temp|overtemp|\bot\b/.test(t)) return "°C";
  if (t.includes("wind")) return "level";
  if (/speed|velocity/.test(t)) return "km/h";
  if (/soc|percent|percentage|ratio|level/.test(t)) return "%";
  if (/power|kw|kwh/.test(t)) return t.includes("kwh") ? "kWh" : "kW";
  if (/time|second|duration|\bcnt\b|cnt/.test(t)) return t.includes("sec") || t.includes("second") ? "sec" : "cnt";
  if (/fail|fault|status|state|err|error|enable|overvoltage|undervoltage|phasefail|rely|\bon\b/.test(t)) return "State";
  return "-";
}

const BO_RE = /^\s*BO_\s+(\d+)\s+(\w+)\s*:\s*(\d+)\s+(\S+)\s*$/;
const SG_RE =
  /^\s*SG_\s+(\w+)\s*(M|m\d+M?)?\s*:\s*(\d+)\|(\d+)@([01])([+-])\s*\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)\s*\[\s*([^|\]]*?)\s*\|\s*([^\]]*?)\s*\]\s*"((?:[^"\\]|\\.)*)"\s*(.*)$/;

interface RawSig {
  name: string;
  muxFlag: string;
  start: number;
  length: number;
  big: boolean;
  signed: boolean;
  scale: number;
  offset: number;
  min: number;
  max: number;
  unit: string;
}
interface RawMsg {
  id: number;
  name: string;
  length: number;
  sender: string;
  sigs: RawSig[];
}

function num(s: string, line: number, what: string): number {
  const v = Number(s);
  if (!Number.isFinite(v)) throw new DbcError(`invalid ${what} "${s}"`, line);
  return v;
}

/** Parse DBC text (after the extended-ID patch). Throws DbcError with a line number on bad syntax. */
export function parseDbcText(text: string, fileName = "", encoding = "", idsFixed = 0): Dbc {
  const lines = text.split(/\r?\n/);
  const rawMsgs: RawMsg[] = [];
  let cur: RawMsg | null = null;
  lines.forEach((ln, i) => {
    const lineNo = i + 1;
    const s = ln.trim();
    if (s.startsWith("BO_ ") || s === "BO_") {
      const m = BO_RE.exec(ln);
      if (!m) throw new DbcError("unexpected text in a message definition", lineNo);
      cur = { id: Number(m[1]), name: m[2], length: Number(m[3]), sender: m[4], sigs: [] };
      rawMsgs.push(cur);
    } else if (s.startsWith("SG_ ")) {
      const m = SG_RE.exec(ln);
      if (!m) throw new DbcError("unexpected text after a signal definition", lineNo);
      if (!cur) throw new DbcError("signal outside a message", lineNo);
      (cur as RawMsg).sigs.push({
        name: m[1],
        muxFlag: m[2] ?? "",
        start: Number(m[3]),
        length: Number(m[4]),
        big: m[5] === "0",
        signed: m[6] === "-",
        scale: num(m[7], lineNo, "factor"),
        offset: num(m[8], lineNo, "offset"),
        min: Number(m[9]) || 0,
        max: Number(m[10]) || 0,
        unit: m[11],
      });
    } else if (s && !s.startsWith("SG_")) {
      cur = null;
    }
  });
  if (!rawMsgs.length) throw new DbcError("no message definitions (BO_) found");

  const sigComments = new Map<string, string>();
  for (const m of text.matchAll(/CM_\s+SG_\s+(\d+)\s+(\w+)\s+"((?:[^"\\]|\\.)*)"\s*;/g)) sigComments.set(`${m[1]}/${m[2]}`, m[3]);
  const msgComments = new Map<number, string>();
  for (const m of text.matchAll(/CM_\s+BO_\s+(\d+)\s+"((?:[^"\\]|\\.)*)"\s*;/g)) msgComments.set(Number(m[1]), m[2]);
  const choices = new Map<string, Record<string, string>>();
  for (const m of text.matchAll(/VAL_\s+(\d+)\s+(\w+)\s+((?:-?\d+(?:\.\d+)?\s+"[^"]*"\s*)*);/g)) {
    const table: Record<string, string> = {};
    for (const c of m[3].matchAll(/(-?\d+(?:\.\d+)?)\s+"([^"]*)"/g)) table[c[1]] = c[2];
    choices.set(`${m[1]}/${m[2]}`, table);
  }
  const floats = new Map<string, number>();
  for (const m of text.matchAll(/SIG_VALTYPE_\s+(\d+)\s+(\w+)\s*:?\s*([12])\s*;/g)) floats.set(`${m[1]}/${m[2]}`, Number(m[3]));

  const nameCount = new Map<string, number>();
  for (const m of rawMsgs) for (const s of m.sigs) nameCount.set(s.name, (nameCount.get(s.name) ?? 0) + 1);

  const msgs = new Map<string, MsgSpec>();
  const sigs = new Map<string, SigSpec>();
  for (const m of rawMsgs) {
    const extended = (m.id & EXT_BIT) !== 0 || m.id > 0x7ff;
    const frameId = extended ? m.id & 0x1fffffff : m.id;
    const mk = msgKeyOf(frameId, extended);
    const selector = m.sigs.find((s) => s.muxFlag === "M");
    const keys: string[] = [];
    for (const s of m.sigs) {
      const key = (nameCount.get(s.name) ?? 0) === 1 ? s.name : `${m.name}.${s.name}`;
      const ref = `${m.id}/${s.name}`;
      const vt = floats.get(ref) ?? 0;
      const isFloat = vt === 1 || vt === 2;
      const ch = choices.get(ref) ?? null;
      const comment = signalComment(sigComments.get(ref), ch, m.name, frameId, msgComments.get(m.id));
      const muxIds = s.muxFlag.startsWith("m") ? [Number(s.muxFlag.slice(1).replace("M", ""))] : [];
      let problem = "";
      if (m.length > CAN_BYTES) problem = "messages over 8 bytes (CAN FD) are not supported yet";
      else if (isFloat && s.length !== 32 && s.length !== 64) problem = `${s.length}-bit float is not a valid IEEE float`;
      else if (muxIds.length) {
        if (!selector) problem = "multiplexer selector signal not found in the DBC";
        else if (s.muxFlag.endsWith("M")) problem = "nested (extended) multiplexing is not supported yet";
        else {
          const p = bitsProblem(selector.start, selector.length, selector.big, m.length);
          if (p) problem = "multiplexer selector " + p;
        }
      }
      if (!problem) problem = bitsProblem(s.start, s.length, s.big, m.length);
      sigs.set(key, {
        key,
        name: s.name,
        msgKey: mk,
        msgName: m.name,
        frameId,
        extended,
        start: s.start,
        length: s.length,
        big: s.big,
        signed: s.signed,
        isFloat,
        scale: s.scale,
        offset: s.offset,
        min: s.min,
        max: s.max,
        unit: inferUnit(s.name, comment, s.unit, s.length, ch !== null),
        comment,
        choices: ch,
        naAllOnes: NA_ALL_ONES.has(s.name) && s.length >= 8,
        problem,
        mux: muxIds.length && selector && !problem ? { start: selector.start, length: selector.length, big: selector.big } : null,
        muxIds: problem ? [] : muxIds,
      });
      keys.push(key);
    }
    msgs.set(mk, { key: mk, name: m.name, frameId, extended, length: m.length, sender: m.sender, sigKeys: keys });
  }
  return { fileName, encoding, idsFixed, msgs, sigs, order: [...sigs.keys()].sort() };
}

function signalComment(
  sigComment: string | undefined,
  ch: Record<string, string> | null,
  msgName: string,
  frameId: number,
  msgComment: string | undefined,
): string {
  if (sigComment?.trim()) return sigComment.trim();
  if (ch) {
    const summary = Object.entries(ch)
      .slice(0, 3)
      .map(([k, v]) => `${k}:${v}`)
      .join(", ");
    if (summary) return `Choices: [${summary}...]`;
  }
  const mc = msgComment?.trim() ? ` - ${msgComment.trim()}` : "";
  return `Msg: ${msgName} (0x${frameId.toString(16).toUpperCase()})${mc}`;
}

/** Load a DBC from bytes: encoding detection, extended-ID fix, parse. The file itself is never changed. */
export function loadDbc(raw: Uint8Array, fileName: string): Dbc {
  const { text, encoding } = decodeDbcBytes(raw);
  const patched = patchExtendedIds(text);
  return parseDbcText(patched.text, fileName, encoding, patched.fixed);
}
