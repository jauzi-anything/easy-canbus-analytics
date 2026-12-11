// Bit decoding, ported from desktop extract_signal / _raw_bits.
// Payloads are stored as 8 bytes per frame (Classic CAN).
import type { SigSpec } from "./dbc";

const TWO32 = 2 ** 32;

/** Little-endian u64 view as two u32 halves. */
function leHalves(p: Uint8Array, o: number): [number, number] {
  const lo = (p[o] | (p[o + 1] << 8) | (p[o + 2] << 16) | (p[o + 3] << 24)) >>> 0;
  const hi = (p[o + 4] | (p[o + 5] << 8) | (p[o + 6] << 16) | (p[o + 7] << 24)) >>> 0;
  return [lo, hi];
}

/** Big-endian u64 view (byte 0 is the most significant) as two u32 halves. */
function beHalves(p: Uint8Array, o: number): [number, number] {
  const hi = ((p[o] << 24) | (p[o + 1] << 16) | (p[o + 2] << 8) | p[o + 3]) >>> 0;
  const lo = ((p[o + 4] << 24) | (p[o + 5] << 16) | (p[o + 6] << 8) | p[o + 7]) >>> 0;
  return [lo, hi];
}

/** (u64 >> shift) & ((1 << len) - 1) for len <= 32, as an unsigned number. */
function bits32(lo: number, hi: number, shift: number, len: number): number {
  let v: number;
  if (shift >= 32) v = hi >>> (shift - 32);
  else if (shift === 0) v = lo;
  else v = ((lo >>> shift) | (hi << (32 - shift))) >>> 0;
  return len === 32 ? v >>> 0 : (v & ((1 << len) - 1)) >>> 0;
}

/** Raw unsigned value. Exact up to 53 bits; longer signals use BigInt. */
function rawBits(lo: number, hi: number, shift: number, len: number): number | bigint {
  if (len <= 32) return bits32(lo, hi, shift, len);
  if (len <= 53) return bits32(lo, hi, shift + 32, len - 32) * TWO32 + bits32(lo, hi, shift, 32);
  const all = (BigInt(hi) << 32n) | BigInt(lo);
  return (all >> BigInt(shift)) & ((1n << BigInt(len)) - 1n);
}

export const lsbMotorola = (start: number, length: number) =>
  (7 - Math.floor(start / 8)) * 8 + (start % 8) - (length - 1);

function rawOf(p: Uint8Array, o: number, start: number, len: number, big: boolean): number | bigint {
  if (big) {
    const [lo, hi] = beHalves(p, o);
    return rawBits(lo, hi, lsbMotorola(start, len), len);
  }
  const [lo, hi] = leHalves(p, o);
  return rawBits(lo, hi, start, len);
}

const f32 = new DataView(new ArrayBuffer(8));

/**
 * Decode one signal for every frame. payload has 8 bytes per frame.
 * "Not available" values (all bits 1) and other multiplexer pages become NaN.
 * Returns the values and the number of "not available" values dropped.
 */
export function extractSignal(payload: Uint8Array, s: SigSpec): { values: Float64Array; naCount: number } {
  const n = payload.length >> 3;
  const out = new Float64Array(n);
  const len = s.length;
  const allOnes = len <= 53 ? 2 ** len - 1 : (1n << BigInt(len)) - 1n;
  let naCount = 0;
  for (let i = 0; i < n; i++) {
    const o = i << 3;
    if (s.mux) {
      const sel = rawOf(payload, o, s.mux.start, s.mux.length, s.mux.big);
      if (!s.muxIds.includes(Number(sel))) {
        out[i] = NaN;
        continue;
      }
    }
    const raw = rawOf(payload, o, s.start, len, s.big);
    if (s.naAllOnes && raw === allOnes) {
      out[i] = NaN;
      naCount++;
      continue;
    }
    let v: number;
    if (s.isFloat) {
      if (len === 32) {
        f32.setUint32(0, Number(raw));
        v = f32.getFloat32(0);
      } else {
        f32.setBigUint64(0, BigInt(raw));
        v = f32.getFloat64(0);
      }
    } else if (typeof raw === "bigint") {
      v = Number(s.signed && raw >= 1n << BigInt(len - 1) ? raw - (1n << BigInt(len)) : raw);
    } else {
      v = s.signed && raw >= 2 ** (len - 1) ? raw - 2 ** len : raw;
    }
    out[i] = v * s.scale + s.offset;
  }
  return { values: out, naCount };
}
