// Efficiency signal mapping (desktop efficiency_signals / breakdown_available, CBW-BR-10, CBW-BR-11).
import { BREAKDOWN, EFF_COUNTERS, EFF_ROLES, type EffRole } from "./config";
import type { Dbc } from "./dbc";

export interface RoleMapping {
  roles: Partial<Record<EffRole, string>>; // role -> signal key
  efficiencyReady: boolean;
  missing: EffRole[];
  /** V x I needs voltage and current in the same message. */
  vxiAvailable: boolean;
  breakdownAvailable: boolean;
  breakdownReason: string;
}

function pick(dbc: Dbc, names: readonly string[]): string | undefined {
  for (const n of names) {
    const s = dbc.sigs.get(n);
    if (s && !s.problem) return s.key;
  }
  return undefined;
}

export function mapRoles(dbc: Dbc): RoleMapping {
  const roles: Partial<Record<EffRole, string>> = {};
  const missing: EffRole[] = [];
  for (const [role, names] of Object.entries(EFF_ROLES) as [EffRole, readonly string[]][]) {
    const k = pick(dbc, names);
    if (k) roles[role] = k;
    else missing.push(role);
  }
  for (const [role, names] of Object.entries(EFF_COUNTERS) as [EffRole, readonly string[]][]) {
    const k = pick(dbc, names);
    if (k) roles[role] = k;
  }
  const efficiencyReady = missing.length === 0;
  const v = roles.volt ? dbc.sigs.get(roles.volt) : undefined;
  const c = roles.curr ? dbc.sigs.get(roles.curr) : undefined;
  const vxiAvailable = !!v && !!c && v.msgKey === c.msgKey;

  let breakdownReason = "";
  if (!efficiencyReady) breakdownReason = "Efficiency signals are missing.";
  else {
    const absent = Object.values(BREAKDOWN).filter((n) => {
      const s = dbc.sigs.get(n);
      return !s || !!s.problem;
    });
    const tq = dbc.sigs.get(BREAKDOWN.torque);
    const rpm = dbc.sigs.get(BREAKDOWN.rpm);
    if (absent.includes(BREAKDOWN.torque) || absent.includes(BREAKDOWN.rpm)) {
      breakdownReason = "This DBC has no motor torque or RPM signals.";
    } else if (absent.length) {
      breakdownReason = `Missing signals: ${absent.join(", ")}.`;
    } else if (tq && rpm && tq.msgKey !== rpm.msgKey) {
      breakdownReason = "Motor torque and RPM are in different messages.";
    }
  }
  return {
    roles,
    efficiencyReady,
    missing,
    vxiAvailable,
    breakdownAvailable: efficiencyReady && !breakdownReason,
    breakdownReason,
  };
}
