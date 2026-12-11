import { describe, expect, it } from "vitest";
import { lastTimestamp, parseAscDate, parseAscText, parseHeader, scanSample, type Wanted } from "./asc";
import { DbcError, loadDbc, msgKeyOf, patchExtendedIds } from "./dbc";
import { extractSignal } from "./decode";
import { checkLimits, classify, folderTree, pickSample } from "./intake";
import { mapRoles } from "./roles";
import { decodeDbcBytes } from "./text";

const DBC = `VERSION ""
BU_: BMS VCU

BO_ 100 STD_MSG: 8 VCU
 SG_ Speed : 0|16@1+ (0.1,0) [0|6553.5] "km/h" VCU
 SG_ Temp : 16|8@1- (1,-40) [-40|215] "" VCU
 SG_ MotoVal : 39|12@0+ (1,0) [0|4095] "" VCU

BO_ 419404313 EXT_RAW: 8 BMS
 SG_ BMS_SOC : 0|8@1+ (0.4,0) [0|100] "%" BMS
 SG_ BMS_Current : 8|16@1+ (0.1,-3200) [-3200|3353.5] "A" BMS
 SG_ BMS_Voltage : 24|16@1+ (0.1,0) [0|1000] "V" BMS

BO_ 200 MUXED: 8 VCU
 SG_ Sel M : 0|8@1+ (1,0) [0|255] "" VCU
 SG_ PageA m1 : 8|8@1+ (1,0) [0|255] "" VCU
 SG_ PageB m2 : 8|8@1+ (1,0) [0|255] "" VCU

BO_ 300 BIGMSG: 12 VCU
 SG_ FdSig : 0|8@1+ (1,0) [0|255] "" VCU

BO_ 400 BADBITS: 3 VCU
 SG_ TooFar : 24|8@1+ (1,0) [0|255] "" VCU

CM_ SG_ 419404313 BMS_Voltage "Total pack DC bus voltage";
VAL_ 100 Temp 0 "Cold" 1 "Warm" ;
`;

const enc = (s: string) => new TextEncoder().encode(s);
const dbc = loadDbc(enc(DBC), "test.dbc");

describe("DBC", () => {
  it("reads messages and signals", () => {
    expect(dbc.msgs.size).toBe(5);
    expect(dbc.sigs.size).toBe(11);
    expect(dbc.encoding).toBe("UTF-8");
  });

  it("reads a 29-bit ID without the extended flag as extended (BR desktop patch)", () => {
    expect(dbc.idsFixed).toBe(1);
    const soc = dbc.sigs.get("BMS_SOC")!;
    expect(soc.extended).toBe(true);
    expect(soc.frameId).toBe(0x18ff9a19);
    expect(dbc.sigs.get("BMS_Voltage")!.comment).toBe("Total pack DC bus voltage");
  });

  it("marks signals that cannot be decoded", () => {
    expect(dbc.sigs.get("FdSig")!.problem).toMatch(/CAN FD/);
    expect(dbc.sigs.get("TooFar")!.problem).toMatch(/exceeds the message length/);
    expect(dbc.sigs.get("Speed")!.problem).toBe("");
  });

  it("infers units and keeps value tables", () => {
    expect(dbc.sigs.get("Speed")!.unit).toBe("km/h");
    expect(dbc.sigs.get("Temp")!.unit).toBe("°C");
    expect(dbc.sigs.get("Temp")!.choices).toEqual({ "0": "Cold", "1": "Warm" });
  });

  it("reports the line number of a broken signal definition", () => {
    const broken = DBC.replace(' SG_ Temp : 16|8@1- (1,-40) [-40|215] "" VCU', " SG_ Temp : 16|8@1- garbage");
    expect(() => loadDbc(enc(broken), "bad.dbc")).toThrow(DbcError);
    try {
      loadDbc(enc(broken), "bad.dbc");
    } catch (e) {
      expect((e as DbcError).line).toBe(6);
    }
  });

  it("patches only IDs above 11 bits", () => {
    const r = patchExtendedIds("BO_ 100 A: 8 X\nBO_ 2048 B: 8 X\n");
    expect(r.fixed).toBe(1);
    expect(r.text).toContain(`BO_ ${2048 + 0x80000000} B`);
  });
});

describe("encoding", () => {
  it("detects GB18030 (Chinese) text", () => {
    const head = enc('CM_ SG_ 1 X "');
    const gbk = new Uint8Array([0xb5, 0xe7, 0xb3, 0xd8]); // 电池
    const tail = enc('SOC";\n');
    const raw = new Uint8Array([...head, ...gbk, ...tail]);
    const r = decodeDbcBytes(raw);
    expect(r.encoding).toMatch(/GB18030/);
    expect(r.text).toContain("电池SOC");
  });

  it("does not read a single high byte as Chinese", () => {
    const raw = new Uint8Array([...enc('"Temp '), 0xb0, ...enc('C"')]); // cp1252 degree sign
    expect(decodeDbcBytes(raw).encoding).toBe("Windows-1252");
  });
});

describe("decode", () => {
  const payload = new Uint8Array([0x10, 0x27, 0xf6, 0x00, 0xab, 0xc0, 0x00, 0x00]);

  it("decodes Intel unsigned, Intel signed and Motorola", () => {
    expect(extractSignal(payload, dbc.sigs.get("Speed")!).values[0]).toBeCloseTo(1000.0, 9);
    expect(extractSignal(payload, dbc.sigs.get("Temp")!).values[0]).toBe(-50);
    expect(extractSignal(payload, dbc.sigs.get("MotoVal")!).values[0]).toBe(0xabc);
  });

  it("applies factor and offset", () => {
    const bms = new Uint8Array([250, 0x10, 0x7d, 0x20, 0x1c, 0, 0, 0]);
    expect(extractSignal(bms, dbc.sigs.get("BMS_SOC")!).values[0]).toBeCloseTo(100, 9);
    expect(extractSignal(bms, dbc.sigs.get("BMS_Current")!).values[0]).toBeCloseTo(1.6, 6);
    expect(extractSignal(bms, dbc.sigs.get("BMS_Voltage")!).values[0]).toBeCloseTo(720, 9);
  });

  it("turns all-ones into NaN for J1939 signals and counts them", () => {
    const r = extractSignal(new Uint8Array([255, 0, 0, 0, 0, 0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 0]), dbc.sigs.get("BMS_SOC")!);
    expect(Number.isNaN(r.values[0])).toBe(true);
    expect(r.values[1]).toBeCloseTo(4, 9);
    expect(r.naCount).toBe(1);
  });

  it("decodes only the active multiplexer page", () => {
    const p = new Uint8Array([1, 42, 0, 0, 0, 0, 0, 0]);
    expect(extractSignal(p, dbc.sigs.get("PageA")!).values[0]).toBe(42);
    expect(Number.isNaN(extractSignal(p, dbc.sigs.get("PageB")!).values[0])).toBe(true);
  });
});

const ASC = `date Sat Sep 12 08:52:00.000 am 2026
base hex  timestamps absolute
internal events logged
// version 9.0.0
Begin Triggerblock Sat Sep 12 08:52:00.000 am 2026
   0.000000 Start of measurement
   0.010000 1  64             Rx   d 8 10 27 F6 00 AB C0 00 00  Length = 0 BitCount = 0 ID = 100
   0.020000 1  18FF9A19x      Rx   d 8 FA 10 7D 20 1C 00 00 00
   0.030000 1  18F104F3x      Rx   d 8 00 00 00 00 00 00 00 00
   0.040000 1  64             Rx   d 4 10 27 F6 00
   0.050000 1  64             Rx   d 8 10 ZZ F6 00 AB C0 00 00
End TriggerBlock
`;

describe("ASC", () => {
  it("parses 24 h and 12 h date headers", () => {
    expect(parseAscDate(" Sat Sep 12 08:52:00.000 am 2026")).toBe(Date.UTC(2026, 8, 12, 8, 52, 0));
    expect(parseAscDate("Sat Sep 12 02:38:47 PM 2026")).toBe(Date.UTC(2026, 8, 12, 14, 38, 47));
    expect(parseAscDate("Sat Sep 12 14:38:47 2026")).toBe(Date.UTC(2026, 8, 12, 14, 38, 47));
    expect(parseAscDate("not a date")).toBeNull();
  });

  it("reads the header", () => {
    expect(parseHeader(ASC)).toEqual({ startMs: Date.UTC(2026, 8, 12, 8, 52, 0), base: 16, relative: false });
    expect(parseHeader("date Sat Sep 12 08:52:00 2026\nbase dec timestamps relative").relative).toBe(true);
  });

  it("parses wanted frames and counts bad and short frames", () => {
    const wanted: Wanted = new Map([
      ["100:s", { msgKey: msgKeyOf(100, false), minDlc: 8 }],
      [`${0x18ff9a19}:x`, { msgKey: msgKeyOf(0x18ff9a19, true), minDlc: 5 }],
    ]);
    const r = parseAscText(ASC, wanted, new Map(), 16);
    expect(r.nFrames).toBe(5);
    expect(r.nUsed).toBe(2);
    expect(r.nShort).toBe(1);
    expect(r.nBad).toBe(1);
    expect(r.t0).toBeCloseTo(0.01, 9);
    const std = r.frames.get(msgKeyOf(100, false))!;
    expect(Array.from(std.payload)).toEqual([0x10, 0x27, 0xf6, 0x00, 0xab, 0xc0, 0, 0]);
    expect(extractSignal(std.payload, dbc.sigs.get("Speed")!).values[0]).toBeCloseTo(1000, 9);
  });

  it("counts IDs in a sample file and finds the last timestamp", () => {
    const s = scanSample(ASC, "08-52.asc", ASC.length);
    expect(s.counts.get("100:s")).toBe(3);
    expect(s.counts.get(`${0x18f104f3}:x`)).toBe(1);
    expect(lastTimestamp(ASC)).toBeCloseTo(0.05, 9);
  });
});

describe("intake", () => {
  const f = (relPath: string, size = 10) => ({ relPath, size });

  it("sorts files by type, skips others and duplicates, keeps one DBC", () => {
    const r = classify([f("b.dbc"), f("a.dbc"), f("x/1.asc"), f("x/1.asc"), f("n.txt"), f("logs.zip")]);
    expect(r.dbc?.relPath).toBe("a.dbc");
    expect(r.logs.map((l) => l.relPath)).toEqual(["x/1.asc"]);
    expect(r.skipped.map((s) => s.reason).sort()).toEqual(["duplicate", "extra_dbc", "nested_zip", "not_dbc_or_asc"]);
  });

  it("checks the file limit at the boundary", () => {
    expect(checkLimits(Array.from({ length: 10_000 }, (_, i) => f(`${i}.asc`, 1))).blocked).toBe(false);
    expect(checkLimits(Array.from({ length: 10_001 }, (_, i) => f(`${i}.asc`, 1))).blocked).toBe(true);
  });

  it("picks the median-size file as sample and groups folders", () => {
    expect(pickSample([f("a.asc", 1), f("b.asc", 50), f("c.asc", 100)])?.relPath).toBe("b.asc");
    expect(folderTree([f("w/d1/a.asc"), f("w/d1/b.asc"), f("w/d2/c.asc")])).toEqual([
      { folder: "w/d1/", files: 2 },
      { folder: "w/d2/", files: 1 },
    ]);
  });
});

describe("efficiency roles", () => {
  it("maps roles and reports a missing breakdown", () => {
    const r = mapRoles(dbc);
    expect(r.roles.soc).toBe("BMS_SOC");
    expect(r.missing).toEqual(["speed"]);
    expect(r.efficiencyReady).toBe(false);
    expect(r.vxiAvailable).toBe(true);
    expect(r.breakdownAvailable).toBe(false);
  });
});

describe("zip", () => {
  it("lists and reads stored and deflated entries without loading the whole archive", async () => {
    const { zipSync, strToU8 } = await import("fflate");
    const { listZip, ZipEntryFile } = await import("./zip");
    const data = zipSync({
      "logs/a.asc": [strToU8(ASC), { level: 6 }],
      "net.dbc": [strToU8(DBC), { level: 0 }],
      "inner.zip": [new Uint8Array([1, 2, 3]), { level: 0 }],
    });
    const blob = new Blob([data as BlobPart]);
    const entries = await listZip(blob);
    expect(entries.map((e) => e.path).sort()).toEqual(["inner.zip", "logs/a.asc", "net.dbc"]);
    const asc = new ZipEntryFile(blob, entries.find((e) => e.path === "logs/a.asc")!);
    expect(new TextDecoder().decode(await asc.arrayBuffer())).toBe(ASC);
    expect(new TextDecoder().decode(await asc.slice(0, 4).arrayBuffer())).toBe("date");
    const d = loadDbc(new Uint8Array(await new ZipEntryFile(blob, entries.find((e) => e.path === "net.dbc")!).arrayBuffer()), "net.dbc");
    expect(d.sigs.size).toBe(11);
  });

  it("rejects a file that is not a ZIP", async () => {
    const { listZip } = await import("./zip");
    await expect(listZip(new Blob([new Uint8Array(100)]))).rejects.toThrow(/Not a ZIP/);
  });

  it("reads ZIP64 headers and extra field sizes", async () => {
    const { listZip, ZipEntryFile } = await import("./zip");
    const payload = new TextEncoder().encode("hello zip64");
    const name = new TextEncoder().encode("log.asc");
    // Local file header (30 + name) + payload
    const lfh = new Uint8Array(30 + name.length + payload.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 45, true);
    lv.setUint16(26, name.length, true);
    lfh.set(name, 30);
    lfh.set(payload, 30 + name.length);

    // Central directory header with 0xffffffff sentinel + ZIP64 extra (28 bytes: id+len + 3x u64)
    const cd = new Uint8Array(46 + name.length + 28);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 45, true);
    cv.setUint16(6, 45, true);
    cv.setUint32(20, 0xffffffff, true);
    cv.setUint32(24, 0xffffffff, true);
    cv.setUint16(28, name.length, true);
    cv.setUint16(30, 28, true);
    cv.setUint32(42, 0xffffffff, true);
    cd.set(name, 46);
    const ex = 46 + name.length;
    cv.setUint16(ex, 0x0001, true);
    cv.setUint16(ex + 2, 24, true);
    cv.setBigUint64(ex + 4, BigInt(payload.length), true);
    cv.setBigUint64(ex + 12, BigInt(payload.length), true);
    cv.setBigUint64(ex + 20, 0n, true);

    const cdOffset = lfh.length;
    const z64Off = cdOffset + cd.length;
    const tail = new Uint8Array(56 + 20 + 22);
    const tv = new DataView(tail.buffer);
    // ZIP64 EOCD (56 bytes)
    tv.setUint32(0, 0x06064b50, true);
    tv.setBigUint64(4, 44n, true);
    tv.setBigUint64(24, 1n, true);
    tv.setBigUint64(32, 1n, true);
    tv.setBigUint64(40, BigInt(cd.length), true);
    tv.setBigUint64(48, BigInt(cdOffset), true);
    // ZIP64 EOCD Locator (20 bytes)
    tv.setUint32(56, 0x07064b50, true);
    tv.setBigUint64(64, BigInt(z64Off), true);
    tv.setUint32(72, 1, true);
    // Standard EOCD with 0xffff / 0xffffffff sentinels
    tv.setUint32(76, 0x06054b50, true);
    tv.setUint16(86, 0xffff, true);
    tv.setUint32(88, 0xffffffff, true);
    tv.setUint32(92, 0xffffffff, true);

    const blob = new Blob([lfh, cd, tail]);
    const entries = await listZip(blob);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ path: "log.asc", size: payload.length, compSize: payload.length, localOffset: 0 });
    const txt = new TextDecoder().decode(await new ZipEntryFile(blob, entries[0]).arrayBuffer());
    expect(txt).toBe("hello zip64");
  });
});
