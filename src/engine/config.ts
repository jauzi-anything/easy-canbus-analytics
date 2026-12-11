// Constants ported from the desktop app (canbus_processor.py, 2026-12-07).
// Keep values identical unless docs/PRD.md says otherwise.

export const MAX_FILES = 10_000;
export const MAX_INPUT_BYTES = 8 * 1024 ** 3;
export const MEM_BUDGET_MB = 1000;
export const CAN_BYTES = 8; // Classic CAN only (CBW-A-04)

export const LINE_BYTES = 54.0;
export const OUTLIER_S = 120.0;
export const MOVE_KMH = 1.0;
export const GAP_MAX_S = 2.0;

export const RESAMPLE_STEPS_MS = [10, 20, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 30000, 60000, 300000];
export const AUTO_MIN_BIN_MS = 1000;
export const MS_PER_DAY = 86_400_000;

/** Efficiency roles: accepted signal names in priority order (CBW-BR-10). */
export const EFF_ROLES = {
  speed: ["VCU_VehicleSpeed", "VCU_VehicleSpd"],
  soc: ["BMS_SOC", "B2V_ST2_SOC"],
  volt: ["BMS_Voltage", "B2V_ST2_PackInsideVolt"],
  curr: ["BMS_Current", "B2V_ST2_PackCurrent"],
} as const;

export const EFF_COUNTERS = {
  out: ["BMS_TotalOutputEnergy", "B2V_TotDischgEnergy"],
  chg: ["BMS_TotalchargeEnergy", "B2V_TotChgEnergy"],
} as const;

export type EffRole = keyof typeof EFF_ROLES | keyof typeof EFF_COUNTERS;

export const EFF_ROLE_LABEL: Record<EffRole, string> = {
  speed: "Speed",
  soc: "SOC",
  volt: "Voltage",
  curr: "Current",
  out: "Discharge counter",
  chg: "Charge counter",
};

/** Signals needed for the energy breakdown (CBW-BR-11). No aliases yet, same as desktop. */
export const BREAKDOWN = {
  torque: "VCUA_MotTorque_Scaled",
  rpm: "VCUA_MotRpm",
  comp_v: "AIRP_DCLinkV",
  comp_i: "AIRP_Iout",
  comp_rpm: "AIRP_MotRpm",
  pump_v: "STP_DCLinkV",
  pump_i: "STP_Iout",
  pump_rpm: "STP_MotRpm",
  ac: "VCU_HVACEN",
  dcdc: "VCU_LDCOn",
} as const;

/** All bits set means "not available" (J1939) for these signals (CBW-BR-31). */
export const NA_ALL_ONES = new Set([
  "BMS_SOC", "BMS_Voltage", "BMS_Current", "VCU_VehicleSpeed", "VCUA_MotRpm", "VCUA_MotTorque_Scaled",
  "AIRP_DCLinkV", "AIRP_Iout", "AIRP_MotRpm", "STP_DCLinkV", "STP_Iout", "STP_MotRpm",
]);

export const UNIT_OVERRIDES: Record<string, string> = {
  BMS_SOC: "%", BMS_Voltage: "V", BMS_Current: "A", VCU_VehicleSpeed: "km/h",
  VCUA_MotRpm: "rpm", VCUA_MotTorque_Scaled: "Nm",
  BMS_TotalOutputEnergy: "kWh", BMS_TotalchargeEnergy: "kWh",
};

/** Standard EV Preset: built-in template "Efficiency report" (18 signals). */
export const PRESET_EFFICIENCY_REPORT = [
  "BMS_SOC", "BMS_Voltage", "BMS_Current", "BMS_TotalOutputEnergy", "BMS_TotalchargeEnergy",
  "VCU_VehicleSpeed", "VCUA_MotRpm", "VCUA_MotTorque_Scaled",
  "AIRP_DCLinkV", "AIRP_Iout", "AIRP_MotRpm",
  "STP_DCLinkV", "STP_Iout", "STP_MotRpm",
  "VCU_AirPumpOn", "VCU_STPOilPumpOn", "VCU_LDCOn", "VCU_HVACEN",
];

/** Coverage warning threshold (CBW-BR-09, CBW-A-21). */
export const DBC_COVERAGE_WARN = 0.5;
