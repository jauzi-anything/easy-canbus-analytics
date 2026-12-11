/** Decode DBC bytes the same way as the desktop app: UTF-8, then GBK/GB18030, then Windows-1252. */
export function decodeDbcBytes(raw: Uint8Array): { text: string; encoding: string } {
  if (raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf) {
    return { text: new TextDecoder("utf-8").decode(raw.subarray(3)), encoding: "UTF-8 (BOM)" };
  }
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(raw), encoding: "UTF-8" };
  } catch {
    // fall through
  }
  // GBK characters are byte pairs; a single high byte (e.g. cp1252 "°") must not be read as Chinese.
  let runs = 0;
  let odd = 0;
  let len = 0;
  for (let i = 0; i <= raw.length; i++) {
    if (i < raw.length && raw[i] >= 0x80) {
      len++;
    } else if (len > 0) {
      runs++;
      if (len % 2) odd++;
      len = 0;
    }
  }
  if (runs > 0 && odd <= 0.1 * runs) {
    try {
      return { text: new TextDecoder("gb18030", { fatal: true }).decode(raw), encoding: "GBK / GB18030 (Chinese)" };
    } catch {
      // fall through
    }
  }
  return { text: new TextDecoder("windows-1252").decode(raw), encoding: "Windows-1252" };
}

/** Decode log text. ASC files are ASCII; latin1 keeps one char per byte and never fails. */
export function decodeLogBytes(raw: Uint8Array): string {
  return new TextDecoder("latin1").decode(raw);
}
