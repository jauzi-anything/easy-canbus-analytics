// Compact binary formats for blobs stored in IndexedDB (grid and raw frames).
import type { Grid, RawBlock } from "./aggregate";

/** Grid: [nb, nc, binMs] as Float64, then bins, S, C. */
export function packGrid(g: Grid): ArrayBuffer {
  const nb = g.bins.length;
  const nc = g.cols.length;
  const out = new Float64Array(3 + nb + 2 * nb * nc);
  out[0] = nb;
  out[1] = nc;
  out[2] = g.binMs;
  out.set(g.bins, 3);
  out.set(g.S, 3 + nb);
  out.set(g.C, 3 + nb + nb * nc);
  return out.buffer;
}

export function unpackGrid(buf: ArrayBuffer, cols: string[]): Grid {
  const a = new Float64Array(buf);
  const nb = a[0];
  const nc = a[1];
  return {
    binMs: a[2],
    cols,
    bins: a.subarray(3, 3 + nb),
    S: a.subarray(3 + nb, 3 + nb + nb * nc),
    C: a.subarray(3 + nb + nb * nc, 3 + nb + 2 * nb * nc),
  };
}

/** Raw block: [n, nc] as Float64, t, vals, then msg (Uint16) and bad (Uint8). */
export function packRaw(r: RawBlock, nc: number): ArrayBuffer {
  const n = r.t.length;
  const f64 = 2 + n + n * nc;
  const buf = new ArrayBuffer(f64 * 8 + n * 2 + n);
  const a = new Float64Array(buf, 0, f64);
  a[0] = n;
  a[1] = nc;
  a.set(r.t, 2);
  a.set(r.vals, 2 + n);
  new Uint16Array(buf, f64 * 8, n).set(r.msg);
  new Uint8Array(buf, f64 * 8 + n * 2, n).set(r.bad);
  return buf;
}

export function unpackRaw(buf: ArrayBuffer): RawBlock & { nc: number } {
  const head = new Float64Array(buf, 0, 2);
  const n = head[0];
  const nc = head[1];
  const f64 = 2 + n + n * nc;
  const a = new Float64Array(buf, 0, f64);
  return {
    nc,
    t: a.subarray(2, 2 + n),
    vals: a.subarray(2 + n, f64),
    msg: new Uint16Array(buf, f64 * 8, n),
    bad: new Uint8Array(buf, f64 * 8 + n * 2, n),
  };
}
