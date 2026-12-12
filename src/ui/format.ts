let numLocale = "en-US";
let dateStyle: "dmy" | "iso" = "dmy";

export function setFormatPrefs(p: { numberFormat?: "en" | "id"; dateFormat?: "dmy" | "iso" }): void {
  if (p.numberFormat) numLocale = p.numberFormat === "id" ? "id-ID" : "en-US";
  if (p.dateFormat) dateStyle = p.dateFormat;
}

export const getNumLocale = () => numLocale;

export const fmtInt = (n: number) => n.toLocaleString(numLocale);

export function fmtBytes(b: number): string {
  if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(2)} GB`;
  if (b >= 1024 ** 2) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  if (b >= 1024) return `${Math.round(b / 1024)} KB`;
  return `${b} B`;
}

export function fmtCount(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)} k`;
  return String(n);
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "12–18 Sep 2026" or ISO range depending on settings. */
export function fmtDateRange(first: string, last: string): string {
  if (dateStyle === "iso") return first === last ? first : `${first} – ${last}`;
  const [y1, m1, d1] = first.split("-").map(Number);
  const [y2, m2, d2] = last.split("-").map(Number);
  if (first === last) return `${d1} ${MON[m1 - 1]} ${y1}`;
  if (y1 === y2 && m1 === m2) return `${d1}–${d2} ${MON[m1 - 1]} ${y1}`;
  if (y1 === y2) return `${d1} ${MON[m1 - 1]} – ${d2} ${MON[m2 - 1]} ${y1}`;
  return `${d1} ${MON[m1 - 1]} ${y1} – ${d2} ${MON[m2 - 1]} ${y2}`;
}

export const monthName = (m: number) =>
  ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m];

export function downloadBlob(name: string, blob: Blob): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function downloadCsv(name: string, lines: string[]): void {
  downloadBlob(name, new Blob([lines.join("\n") + "\n"], { type: "text/csv" }));
}
