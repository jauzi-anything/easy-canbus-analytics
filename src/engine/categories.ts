// Signal categories for the signal picker and report (name prefix heuristics).
const CATEGORY_RULES: [RegExp, string][] = [
  [/^(BMS|B2V|BAT|CELL)/i, "Battery"],
  [/^VCU_.*(On|EN|Enable|Cmd|Req)$/i, "VCU commands"],
  [/^(VCU|VCUA|MCU|MOT|INV|DRV)/i, "Vehicle and motor"],
  [/^AIRP|^ACP|COMPRESS/i, "Air compressor"],
  [/^STP|STEER_?PUMP|^EHPS/i, "Steering pump"],
  [/^(TMS|BTMS|HVAC|AC_|COOL|THERM|FAN)/i, "Thermal"],
  [/^(ABS|EBS|EPB|TPMS|STEER|BRK|ESC)/i, "Chassis and ABS"],
];

export function categoryOf(name: string): string {
  for (const [re, c] of CATEGORY_RULES) if (re.test(name)) return c;
  return "Other";
}

