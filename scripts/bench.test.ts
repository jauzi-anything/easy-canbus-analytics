import { it } from "vitest";
import { Aggregator } from "../src/engine/aggregate";
import { loadDbc } from "../src/engine/dbc";
import { parseAscText, parseHeader } from "../src/engine/asc";

const ids = Array.from({ length: 21 }, (_, i) => 0x18f00000 + i * 0x101);
let dbcText = "";
for (let m = 0; m < 7; m++) {
  dbcText += `BO_ ${0x80000000 + ids[m]} M${m}: 8 X\n`;
  for (let s = 0; s < 4; s++) dbcText += ` SG_ S${m}_${s} : ${s * 16}|16@1+ (0.1,0) [0|6553] "" X\n`;
}
dbcText += ` SG_ VCU_VehicleSpeed : 0|8@1+ (1,0) [0|250] "km/h" X\n`.replace("SG_ VCU", "SG_ VCU");
const dbc = loadDbc(new TextEncoder().encode(dbcText), "b.dbc");
const lines = ["date Sat Sep 12 08:00:00.000 2026", "base hex  timestamps absolute"];
let t = 28800;
for (let i = 0; i < 14000; i++) {
  t += 60 / 14000;
  const id = ids[i % 21].toString(16).toUpperCase();
  lines.push(`   ${t.toFixed(6)} 1  ${id}x       Rx   d 8 ${Array.from({ length: 8 }, (_, k) => ((i * 7 + k * 13) & 255).toString(16).toUpperCase().padStart(2, "0")).join(" ")}  Length = 0 BitCount = 0 ID = ${ids[i % 21]}x`);
}
const text = lines.join("\n");

it("bench", () => {
  const keys = [...dbc.sigs.keys()].filter((k) => k.startsWith("S"));
  const by = new Map<string, NonNullable<ReturnType<typeof dbc.sigs.get>>[]>();
  for (const k of keys) { const s = dbc.sigs.get(k)!; by.set(s.msgKey, [...(by.get(s.msgKey) ?? []), s]); }
  const N = 60;
  const wanted = new Map([...by.entries()].map(([mk, sg]) => [`${sg[0].frameId}:x`, { msgKey: mk, minDlc: 8 }]));
  let t0 = performance.now();
  for (let i = 0; i < N; i++) parseAscText(text, wanted, new Map(), parseHeader(text).base);
  const parse = (performance.now() - t0) / N;
  for (const raw of [false, true]) {
    const a = new Aggregator({ bySig: by, outKeys: keys.slice(0, 18), binMs: 1000, eff: null, breakdown: null, currentSign: 1, wantRaw: raw });
    t0 = performance.now();
    for (let i = 0; i < N; i++) a.add(text, "f");
    const add = (performance.now() - t0) / N;
    console.log(`lines=${lines.length} parse=${parse.toFixed(1)} ms/file  add(raw=${raw})=${add.toFixed(1)} ms/file  -> 6710 files ≈ ${(add * 6710 / 1000).toFixed(0)} s`);
  }
});
