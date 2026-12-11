// Chart card export menu: Download PNG (report style), Download SVG, Copy image, Download data CSV (FR-45).
import { Check, Copy, Download, FileCode, Image, MoreHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { dropToast, pushToast } from "../app/exportClient";
import { downloadBlob } from "./format";
import type { SeriesDef } from "./timeChart";

export interface TimeSeriesSvgData {
  xs: number[];
  cols: (number | null)[][];
  series: SeriesDef[];
}

const escXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function buildTimeSeriesSvg(title: string, d: TimeSeriesSvgData): string {
  const W = 900, H = 340, L = 64, R = 24, T = 44, B = 52;
  const iw = W - L - R, ih = H - T - B;
  let ymin = Infinity, ymax = -Infinity;
  for (const col of d.cols) {
    for (const v of col) {
      if (v !== null && Number.isFinite(v)) {
        if (v < ymin) ymin = v;
        if (v > ymax) ymax = v;
      }
    }
  }
  if (!Number.isFinite(ymin)) { ymin = 0; ymax = 1; }
  if (ymin === ymax) { ymin -= 1; ymax += 1; }
  const pad = (ymax - ymin) * 0.06;
  ymin -= pad;
  ymax += pad;
  const xmin = d.xs[0] ?? 0;
  const xmax = Math.max(d.xs[d.xs.length - 1] ?? 1, xmin + 1e-3);
  const X = (t: number) => L + ((t - xmin) / (xmax - xmin)) * iw;
  const Y = (v: number) => T + ih - ((v - ymin) / (ymax - ymin)) * ih;

  const gridLines: string[] = [];
  for (let i = 0; i <= 4; i++) {
    const val = ymin + ((ymax - ymin) * i) / 4;
    const yy = Y(val);
    gridLines.push(`<line x1="${L}" x2="${L + iw}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="#E7E8EC" />`);
    gridLines.push(`<text x="${L - 8}" y="${(yy + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#6B7280">${+val.toPrecision(4)}</text>`);
  }
  for (let i = 0; i <= 4; i++) {
    const t = xmin + ((xmax - xmin) * i) / 4;
    const xx = X(t);
    const label = new Date(t * 1000).toISOString().slice(11, 19);
    gridLines.push(`<text x="${xx.toFixed(1)}" y="${T + ih + 18}" text-anchor="middle" font-size="11" fill="#6B7280">${label}</text>`);
  }

  const paths = d.series.map((s, si) => {
    const col = d.cols[si] ?? [];
    const pts: string[] = [];
    let pen = false;
    const step = Math.max(1, Math.floor(d.xs.length / 2000));
    for (let i = 0; i < d.xs.length; i += step) {
      const v = col[i];
      if (v === null || !Number.isFinite(v)) { pen = false; continue; }
      pts.push(`${pen ? "L" : "M"}${X(d.xs[i]).toFixed(1)},${Y(v).toFixed(1)}`);
      pen = true;
    }
    const avgLine =
      s.avg !== null && s.avg !== undefined && Number.isFinite(s.avg)
        ? `<line x1="${L}" x2="${L + iw}" y1="${Y(s.avg).toFixed(1)}" y2="${Y(s.avg).toFixed(1)}" stroke="#EF4444" stroke-dasharray="5 4" />`
        : "";
    return `<path d="${pts.join(" ")}" fill="none" stroke="${s.color}" stroke-width="1.5" />${avgLine}`;
  });

  const legend = d.series
    .map((s, i) => `<g transform="translate(${L + i * 180},${H - 12})"><rect width="10" height="10" y="-9" rx="2" fill="${s.color}" /><text x="15" font-size="11" fill="#5F6673">${escXml(s.label)}${s.unit && s.unit !== "-" ? ` (${escXml(s.unit)})` : ""}</text></g>`)
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="font-family:system-ui,sans-serif;background:#fff"><rect width="${W}" height="${H}" fill="#fff" /><text x="${L}" y="26" font-size="15" font-weight="600" fill="#0F1115">${escXml(title)}</text>${gridLines.join("")}<rect x="${L}" y="${T}" width="${iw}" height="${ih}" fill="none" stroke="#E7E8EC" />${paths.join("")}${legend}</svg>`;
}

function serializeSvg(svg: SVGSVGElement, title: string): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const vb = svg.viewBox?.baseVal;
  const w = Number(svg.getAttribute("width")) || vb?.width || svg.clientWidth || 700;
  const h = Number(svg.getAttribute("height")) || vb?.height || svg.clientHeight || 280;
  const padT = 34;
  const body = new XMLSerializer().serializeToString(clone).replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h + padT}" viewBox="0 0 ${w} ${h + padT}" style="font-family:system-ui,sans-serif;background:#fff"><rect width="${w}" height="${h + padT}" fill="#fff" /><text x="12" y="22" font-size="14" font-weight="600" fill="#0F1115">${escXml(title)}</text><g transform="translate(0,${padT})">${body}</g></svg>`;
}

async function svgToPngBlob(svgStr: string): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new window.Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("Could not render chart image."));
      i.src = url;
    });
    const scale = 2;
    const c = document.createElement("canvas");
    c.width = (img.width || 800) * scale;
    c.height = (img.height || 320) * scale;
    const g = c.getContext("2d")!;
    g.fillStyle = "#FFFFFF";
    g.fillRect(0, 0, c.width, c.height);
    g.scale(scale, scale);
    g.drawImage(img, 0, 0);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("PNG export failed."))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function canvasToReportPng(src: HTMLCanvasElement, title: string): Promise<Blob> {
  const pad = 24;
  const head = 42;
  const w = src.width + pad * 2;
  const h = src.height + head + pad;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = "#FFFFFF";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#0F1115";
  g.font = `600 ${Math.round(16 * (window.devicePixelRatio || 1))}px system-ui, sans-serif`;
  g.fillText(title, pad, 28 * (window.devicePixelRatio || 1));
  g.drawImage(src, pad, head);
  return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("PNG export failed."))), "image/png"));
}

export function ChartMenu(p: {
  title: string;
  fileName: string;
  containerRef: RefObject<HTMLElement | null>;
  onCsv?: () => void;
  getSvgData?: () => TimeSeriesSvgData | null;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  const buildSvg = (): string | null => {
    const ts = p.getSvgData?.();
    if (ts) return buildTimeSeriesSvg(p.title, ts);
    const svg = p.containerRef.current?.querySelector<SVGSVGElement>("svg");
    if (svg) return serializeSvg(svg, p.title);
    const canvas = p.containerRef.current?.querySelector<HTMLCanvasElement>("canvas");
    if (canvas) {
      const dataUrl = canvas.toDataURL("image/png");
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.clientWidth}" height="${canvas.clientHeight + 34}"><rect width="100%" height="100%" fill="#fff" /><text x="12" y="22" font-family="system-ui,sans-serif" font-size="14" font-weight="600" fill="#0F1115">${escXml(p.title)}</text><image href="${dataUrl}" y="34" width="${canvas.clientWidth}" height="${canvas.clientHeight}" /></svg>`;
    }
    return null;
  };

  const buildPng = async (): Promise<Blob | null> => {
    const canvas = p.containerRef.current?.querySelector<HTMLCanvasElement>("canvas");
    if (canvas) return canvasToReportPng(canvas, p.title);
    const svgStr = buildSvg();
    if (svgStr) return svgToPngBlob(svgStr);
    return null;
  };

  const onPng = async () => {
    setOpen(false);
    const blob = await buildPng();
    if (blob) downloadBlob(`${p.fileName}.png`, blob);
  };

  const onSvg = () => {
    setOpen(false);
    const svgStr = buildSvg();
    if (svgStr) downloadBlob(`${p.fileName}.svg`, new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" }));
  };

  const onCopy = async () => {
    setOpen(false);
    try {
      const blob = await buildPng();
      if (!blob) return;
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      pushToast({ id: "chart-copy", kind: "ok", text: "Chart image copied." });
      setTimeout(() => dropToast("chart-copy"), 3000);
    } catch {
      pushToast({ id: "chart-copy", kind: "error", text: "Could not copy image to clipboard." });
      setTimeout(() => dropToast("chart-copy"), 4000);
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        aria-label={`Export ${p.title}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="rounded-lg border border-line bg-surface p-1.5 text-ink-2 hover:bg-subtle hover:text-ink"
      >
        {copied ? <Check size={15} className="text-success" /> : <MoreHorizontal size={15} />}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-9 z-20 w-56 rounded-lg border border-line bg-surface py-1 text-xs shadow-lg">
          <button type="button" role="menuitem" onClick={() => void onPng()} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-subtle">
            <Image size={14} className="text-ink-2" aria-hidden="true" /> Download PNG (report style)
          </button>
          <button type="button" role="menuitem" onClick={onSvg} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-subtle">
            <FileCode size={14} className="text-ink-2" aria-hidden="true" /> Download SVG
          </button>
          <button type="button" role="menuitem" onClick={() => void onCopy()} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-subtle">
            <Copy size={14} className="text-ink-2" aria-hidden="true" /> Copy image
          </button>
          {p.onCsv && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                p.onCsv!();
              }}
              className="flex w-full items-center gap-2 border-t border-line px-3 py-2 text-left hover:bg-subtle"
            >
              <Download size={14} className="text-ink-2" aria-hidden="true" /> Download data (CSV)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
