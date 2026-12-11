// PNG chart renderer for the Charts ZIP (OUTPUT_SPEC section 5). Runs on OffscreenCanvas in the export worker.
export const CHART_W = 1200;
export const CHART_H = 576;
export const CHART_POINTS = 20_000;

/** Keep min and max per bucket so peaks survive (desktop decimate_minmax). */
export function decimateMinMax(x: Float64Array, y: Float64Array, max = CHART_POINTS): { x: number[]; y: number[] } {
  const n = x.length;
  if (n <= max) return { x: Array.from(x), y: Array.from(y) };
  const buckets = Math.floor(max / 2);
  const ox: number[] = [];
  const oy: number[] = [];
  for (let b = 0; b < buckets; b++) {
    const a = Math.floor((b * n) / buckets);
    const e = Math.floor(((b + 1) * n) / buckets);
    let iMin = -1, iMax = -1;
    for (let i = a; i < e; i++) {
      if (!Number.isFinite(y[i])) continue;
      if (iMin < 0 || y[i] < y[iMin]) iMin = i;
      if (iMax < 0 || y[i] > y[iMax]) iMax = i;
    }
    if (iMin < 0) {
      ox.push(x[a]);
      oy.push(NaN);
      continue;
    }
    for (const i of iMin <= iMax ? [iMin, iMax] : [iMax, iMin]) {
      ox.push(x[i]);
      oy.push(y[i]);
    }
  }
  return { x: ox, y: oy };
}

function durationUnit(spanS: number): [number, string] {
  if (spanS <= 120) return [1, "s"];
  if (spanS <= 7200) return [60, "min"];
  return [3600, "h"];
}

function niceStep(span: number, n = 8): number {
  const raw = span / n;
  const p = 10 ** Math.floor(Math.log10(raw || 1));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

const p2 = (n: number) => String(n).padStart(2, "0");
const stamp = (s: number) => {
  const d = new Date(s * 1000);
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
};

/**
 * Draw one signal chart. t in epoch seconds; tRef is the zero point shared by all charts of a set.
 * Gaps longer than gapS break the line.
 */
export async function renderChartPng(p: { name: string; unit: string; t: Float64Array; v: Float64Array; tRef: number; avg: number | null; gapS: number }): Promise<Blob> {
  const c = new OffscreenCanvas(CHART_W, CHART_H);
  const g = c.getContext("2d")!;
  g.fillStyle = "#FFFFFF";
  g.fillRect(0, 0, CHART_W, CHART_H);
  const L = 90, R = 30, T = 50, B = 70;
  const iw = CHART_W - L - R, ih = CHART_H - T - B;
  const { x, y } = decimateMinMax(p.t, p.v);
  const ys = y.filter(Number.isFinite);
  const spanS = x.length ? x[x.length - 1] - p.tRef : 1;
  const [div, unit] = durationUnit(Math.max(spanS, 1e-3));
  let ymin = ys.length ? Math.min(...ys) : 0;
  let ymax = ys.length ? Math.max(...ys) : 1;
  if (ymin === ymax) {
    ymin -= 1;
    ymax += 1;
  }
  const pad = (ymax - ymin) * 0.05;
  ymin -= pad;
  ymax += pad;
  const xmax = Math.max(spanS / div, 1e-6);
  const X = (t: number) => L + ((t - p.tRef) / div / xmax) * iw;
  const Y = (v: number) => T + ih - ((v - ymin) / (ymax - ymin)) * ih;
  const unitLabel = p.unit && p.unit !== "-" ? ` (${p.unit})` : "";

  g.fillStyle = "#0F172A";
  g.font = "bold 22px sans-serif";
  g.textAlign = "center";
  g.fillText(`CAN Signal Chart: ${p.name} vs Elapsed Time`, CHART_W / 2, 30);
  g.font = "16px sans-serif";
  g.strokeStyle = "#E2E8F0";
  g.lineWidth = 1;
  const ystep = niceStep(ymax - ymin, 6);
  g.textAlign = "right";
  for (let v = Math.ceil(ymin / ystep) * ystep; v <= ymax; v += ystep) {
    g.beginPath();
    g.moveTo(L, Y(v));
    g.lineTo(L + iw, Y(v));
    g.stroke();
    g.fillText(+v.toFixed(6) + "", L - 8, Y(v) + 5);
  }
  const xstep = niceStep(xmax, 8);
  g.textAlign = "center";
  for (let v = 0; v <= xmax + 1e-9; v += xstep) {
    const xx = L + (v / xmax) * iw;
    g.beginPath();
    g.moveTo(xx, T);
    g.lineTo(xx, T + ih);
    g.stroke();
    g.fillText(+v.toFixed(6) + "", xx, T + ih + 22);
  }
  g.strokeStyle = "#0F172A";
  g.strokeRect(L, T, iw, ih);
  g.fillText(`Elapsed time (${unit}) since ${stamp(p.tRef)}`, L + iw / 2, CHART_H - 18);
  g.save();
  g.translate(24, T + ih / 2);
  g.rotate(-Math.PI / 2);
  g.fillText(`Value${unitLabel}`, 0, 0);
  g.restore();

  g.strokeStyle = "#2F6BFF";
  g.lineWidth = 1.5;
  g.beginPath();
  let pen = false;
  for (let i = 0; i < x.length; i++) {
    if (!Number.isFinite(y[i]) || (i > 0 && x[i] - x[i - 1] > p.gapS)) pen = false;
    if (!Number.isFinite(y[i])) continue;
    if (pen) g.lineTo(X(x[i]), Y(y[i]));
    else g.moveTo(X(x[i]), Y(y[i]));
    pen = true;
  }
  g.stroke();
  if (x.length <= 300) {
    g.fillStyle = "#2F6BFF";
    for (let i = 0; i < x.length; i++) if (Number.isFinite(y[i])) g.fillRect(X(x[i]) - 2, Y(y[i]) - 2, 4, 4);
  }
  if (p.avg !== null && Number.isFinite(p.avg)) {
    g.strokeStyle = "#EF4444";
    g.setLineDash([8, 6]);
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(L, Y(p.avg));
    g.lineTo(L + iw, Y(p.avg));
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = "#EF4444";
    g.font = "bold 15px sans-serif";
    g.textAlign = "left";
    g.fillText(` Avg: ${p.avg.toFixed(2)}${unitLabel}`, L + 4, Y(p.avg) - 6);
    g.font = "14px sans-serif";
    g.textAlign = "right";
    g.fillText(`Average (${p.avg.toFixed(2)}${unitLabel})`, L + iw - 8, T + 20);
  }
  return c.convertToBlob({ type: "image/png" });
}
