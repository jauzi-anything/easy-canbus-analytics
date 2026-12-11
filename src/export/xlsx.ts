// Minimal streaming XLSX writer (inline strings, fixed styles). Rows are written in order, like
// xlsxwriter constant_memory, so memory stays small for large sheets (TDD 10.2).
import { Zip, ZipDeflate } from "fflate";

export type XCell = number | string | null | { date: number; ms?: boolean } | { v: number | string; s: Style };
export type Style = 0 | 1 | 2 | 3 | 4 | 5; // default, bold, 0.000, datetime, datetime ms, section (bold yellow)

const enc = new TextEncoder();
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

export function colName(i: number): string {
  let s = "";
  i += 1;
  while (i > 0) {
    const m = (i - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    i = Math.floor((i - 1) / 26);
  }
  return s;
}

export const excelSerial = (epochMs: number) => epochMs / 86_400_000 + 25569;

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="0.000"/><numFmt numFmtId="165" formatCode="yyyy-mm-dd hh:mm:ss"/><numFmt numFmtId="166" formatCode="yyyy-mm-dd hh:mm:ss.000"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

export class SheetWriter {
  private r = 0;
  private buf: string[] = [];
  private size = 0;
  private file: ZipDeflate;
  private closed = false;
  constructor(file: ZipDeflate, widths: number[], freeze: { rows: number; cols: number } | null) {
    this.file = file;
    let head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
    if (freeze && (freeze.rows || freeze.cols)) {
      const cell = `${colName(freeze.cols)}${freeze.rows + 1}`;
      head += `<sheetViews><sheetView workbookViewId="0"><pane${freeze.cols ? ` xSplit="${freeze.cols}"` : ""}${freeze.rows ? ` ySplit="${freeze.rows}"` : ""} topLeftCell="${cell}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>`;
    }
    if (widths.length) head += "<cols>" + widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("") + "</cols>";
    head += "<sheetData>";
    this.push(head);
  }
  get rows(): number {
    return this.r;
  }
  private push(s: string) {
    this.buf.push(s);
    this.size += s.length;
    if (this.size > 64_000) this.flush();
  }
  private flush() {
    if (!this.buf.length) return;
    this.file.push(enc.encode(this.buf.join("")));
    this.buf = [];
    this.size = 0;
  }
  row(cells: XCell[], style: Style = 0): void {
    const r = ++this.r;
    let x = `<row r="${r}">`;
    cells.forEach((c, i) => {
      if (c === null || c === undefined || c === "") return;
      const ref = `${colName(i)}${r}`;
      let v: number | string;
      let s: Style = style;
      if (typeof c === "object" && "date" in c) {
        v = excelSerial(c.date);
        s = c.ms ? 4 : 3;
      } else if (typeof c === "object" && "v" in c) {
        v = c.v;
        s = c.s;
      } else v = c;
      if (typeof v === "number") {
        if (!Number.isFinite(v)) return;
        x += `<c r="${ref}"${s ? ` s="${s}"` : ""}><v>${v}</v></c>`;
      } else {
        x += `<c r="${ref}" t="inlineStr"${s ? ` s="${s}"` : ""}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
      }
    });
    this.push(x + "</row>");
  }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.push("</sheetData></worksheet>");
    this.flush();
    this.file.push(new Uint8Array(0), true);
  }
}

/** Streams an .xlsx file. `out` receives zip bytes in order. */
export class XlsxWriter {
  private zip: Zip;
  private sheets: string[] = [];
  private current: SheetWriter | null = null;
  private done: Promise<void>;
  constructor(out: (chunk: Uint8Array, final: boolean) => void) {
    let resolve!: () => void;
    let reject!: (e: Error) => void;
    this.done = new Promise((a, b) => {
      resolve = a;
      reject = b;
    });
    this.zip = new Zip((err, data, final) => {
      if (err) return reject(err);
      out(data, final);
      if (final) resolve();
    });
  }
  addSheet(name: string, widths: number[] = [], freeze: { rows: number; cols: number } | null = null): SheetWriter {
    this.current?.close();
    if (this.sheets.length >= 255) throw new Error("Too many sheets");
    const clean = name.replace(/[\\/?*[\]:]/g, "_").slice(0, 31);
    this.sheets.push(clean);
    const f = new ZipDeflate(`xl/worksheets/sheet${this.sheets.length}.xml`, { level: 5 });
    this.zip.add(f);
    this.current = new SheetWriter(f, widths, freeze);
    return this.current;
  }
  private addText(path: string, text: string) {
    const f = new ZipDeflate(path, { level: 6 });
    this.zip.add(f);
    f.push(enc.encode(text), true);
  }
  async close(): Promise<void> {
    this.current?.close();
    const n = this.sheets.length;
    const ids = Array.from({ length: n }, (_, i) => i + 1);
    this.addText(
      "[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${ids.map((i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    );
    this.addText(
      "_rels/.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    );
    this.addText(
      "xl/workbook.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${this.sheets.map((s, i) => `<sheet name="${esc(s)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    );
    this.addText(
      "xl/_rels/workbook.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${ids.map((i) => `<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i}.xml"/>`).join("")}<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    );
    this.addText("xl/styles.xml", STYLES);
    this.zip.end();
    await this.done;
  }
}
