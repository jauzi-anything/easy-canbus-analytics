// Generate synthetic DBC and ASC files for local testing. No company data.
// Usage: node scripts/gen-fixtures.mjs <outDir> [days=2] [filesPerDay=12]
// Each day: parked file, driving files, a parked break, a charging file, more driving, parked at the end.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [out = "fixtures", daysArg = "2", perDayArg = "12"] = process.argv.slice(2);
const days = Number(daysArg);
const perDay = Math.max(6, Number(perDayArg));
const ext = (id) => 0x80000000 + id; // extended flag as written by Vector tools

const dbc = `VERSION ""
BU_: VCU BMS MCU AIRP STP
BO_ ${ext(0x0cfe6c30)} VCU_0x0CFE6C30: 8 VCU
 SG_ VCU_VehicleSpeed : 0|16@1+ (0.00390625,0) [0|250] "km/h" VCU
 SG_ VCU_HVACEN : 16|1@1+ (1,0) [0|1] "" VCU
 SG_ VCU_LDCOn : 17|1@1+ (1,0) [0|1] "" VCU
 SG_ VCU_AirPumpOn : 18|1@1+ (1,0) [0|1] "" VCU
 SG_ VCU_STPOilPumpOn : 19|1@1+ (1,0) [0|1] "" VCU
BO_ ${ext(0x18f212f3)} BMS_0x18F212F3: 8 BMS
 SG_ BMS_SOC : 0|8@1+ (0.4,0) [0|100] "%" BMS
 SG_ BMS_Current : 8|16@1+ (0.1,-3200) [-3200|3353.5] "A" BMS
 SG_ BMS_Voltage : 24|16@1+ (0.1,0) [0|1000] "V" BMS
BO_ ${ext(0x18f214f3)} BMS_0x18F214F3: 8 BMS
 SG_ BMS_TotalOutputEnergy : 0|32@1+ (1,0) [0|4294967295] "kWh" BMS
 SG_ BMS_TotalchargeEnergy : 32|32@1+ (1,0) [0|4294967295] "kWh" BMS
BO_ ${ext(0x0cff0b27)} VCUA_0x0CFF0B27: 8 MCU
 SG_ VCUA_MotTorque_Scaled : 0|16@1+ (0.1,-2000) [-2000|4553.5] "Nm" MCU
 SG_ VCUA_MotRpm : 16|16@1+ (1,-10000) [-10000|55535] "rpm" MCU
BO_ ${ext(0x0cf402a1)} AIRP_0x0CF402A1: 8 AIRP
 SG_ AIRP_DCLinkV : 0|16@1+ (0.1,0) [0|1000] "V" AIRP
 SG_ AIRP_Iout : 16|16@1+ (0.1,0) [0|100] "A" AIRP
 SG_ AIRP_MotRpm : 32|16@1+ (1,0) [0|6000] "rpm" AIRP
BO_ ${ext(0x0cf403a2)} STP_0x0CF403A2: 8 STP
 SG_ STP_DCLinkV : 0|16@1+ (0.1,0) [0|1000] "V" STP
 SG_ STP_Iout : 16|16@1+ (0.1,0) [0|100] "A" STP
 SG_ STP_MotRpm : 32|16@1+ (1,0) [0|6000] "rpm" STP
CM_ SG_ ${ext(0x18f212f3)} BMS_Voltage "Total pack DC bus voltage";
CM_ SG_ ${ext(0x18f212f3)} BMS_SOC "Battery pack state of charge";
CM_ SG_ ${ext(0x18f212f3)} BMS_Current "Pack charge/discharge current";
CM_ SG_ ${ext(0x0cfe6c30)} VCU_VehicleSpeed "Vehicle speed";
VAL_ ${ext(0x0cfe6c30)} VCU_HVACEN 0 "Off" 1 "On" ;
`;
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "synthetic_bus.dbc"), dbc);

const hex = (b) => (b & 255).toString(16).toUpperCase().padStart(2, "0");
const u16 = (v) => [v & 255, (v >> 8) & 255];
const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const row = (t, id, bytes) => `${t.toFixed(6)} 1  ${id}  Rx   d 8 ${bytes.map(hex).join(" ")}`;

let soc = 95;
let eOut = 1000;
let eChg = 400;
for (let d = 0; d < days; d++) {
  const dir = join(out, "route_test", `day${d + 1}`);
  mkdirSync(dir, { recursive: true });
  const charging = Math.floor(perDay / 2);
  for (let f = 0; f < perDay; f++) {
    const mode = f === 0 || f === perDay - 1 ? "idle" : f === charging - 1 ? "parked" : f === charging ? "charging" : "drive";
    const start = new Date(Date.UTC(2026, 8, 12 + d, 8, f * 2, 0));
    const hh = String(start.getUTCHours()).padStart(2, "0");
    const mm = String(start.getUTCMinutes()).padStart(2, "0");
    const head = `date ${WD[start.getUTCDay()]} ${MO[start.getUTCMonth()]} ${start.getUTCDate()} ${hh}:${mm}:00.000 ${start.getUTCFullYear()}\nbase hex  timestamps absolute\ninternal events logged\nBegin Triggerblock\n`;
    const rows = [];
    const t0 = start.getUTCHours() * 3600 + start.getUTCMinutes() * 60;
    for (let i = 0; i < 600; i++) {
      const t = t0 + i * 0.1;
      const drive = mode === "drive";
      const speed = drive ? Math.max(0, 35 + 25 * Math.sin((i + f * 37) / 60)) : 0;
      const flags = 0b0010 | (drive ? 0b1101 : 0b0001);
      rows.push(row(t, "CFE6C30x", [...u16(Math.round(speed * 256)), flags, 0, 0, 0, 0, 0]));
      if (i % 2 === 0) {
        const torque = drive ? 140 + 60 * Math.sin((i + f) / 25) : 0;
        const rpm = drive ? speed * 40 : 0;
        rows.push(row(t, "CFF0B27x", [...u16(Math.round((torque + 2000) * 10)), ...u16(Math.round(rpm + 10000)), 0, 0, 0, 0]));
      }
      if (i % 10 === 0) {
        let amps = mode === "charging" ? -150 : drive ? 90 + 70 * Math.sin((i + f * 11) / 30) : 12;
        if (drive && speed > 0 && Math.sin((i + f * 37) / 60) < -0.6) amps = -40; // regen while braking
        const volts = 620 - amps * 0.05;
        soc = Math.min(100, Math.max(5, soc - (amps * volts) / 1000 / 3600 / 210 * 100));
        eOut += amps > 0 ? (amps * volts) / 1000 / 3600 : 0;
        eChg += amps < 0 ? (-amps * volts) / 1000 / 3600 : 0;
        rows.push(row(t, "18F212F3x", [Math.round(soc / 0.4), ...u16(Math.round((amps + 3200) * 10)), ...u16(Math.round(volts * 10)), 0, 0, 0]));
        rows.push(row(t, "CF402A1x", [...u16(6200), ...u16(drive ? 85 : 0), ...u16(drive && i % 300 < 150 ? 2400 : 0), 0, 0]));
        rows.push(row(t, "CF403A2x", [...u16(6200), ...u16(drive ? 40 : 0), ...u16(drive ? 1500 : 0), 0, 0]));
        rows.push(row(t, "18F104F3x", [0, 0, 0, 0, 0, 0, 0, 0])); // not in the DBC
      }
      if (i % 50 === 0) rows.push(row(t, "18F214F3x", [...u32(Math.floor(eOut)), ...u32(Math.floor(eChg))]));
    }
    writeFileSync(join(dir, `${hh}-${mm}.asc`), head + rows.join("\n") + "\nEnd TriggerBlock\n");
  }
}
console.log(`fixtures written to ${out}`);
