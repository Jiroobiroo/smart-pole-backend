// ─────────────────────────────────────────────────────────────────────────────
// Domain Value Object: FaultRule
// Encodes fault detection rules as pure strategies (Open/Closed Principle).
// Add a new rule by appending a FaultRule object to ALL_FAULT_RULES.
// ─────────────────────────────────────────────────────────────────────────────

import { AlertSeverity, AlertType } from '../entities/Alert';
import { TelemetryPayload } from './TelemetryPayload';

export interface FaultCheck {
  type: AlertType;
  severity: AlertSeverity;
  message: string;
  value: number | null;
}

export interface FaultConfig {
  voltageMax: number;
  voltageMin: number;
  currentMax: number;
  temperatureMax: number;
  lampCurrentFloor: number; // below this A, lamp is considered off
}

export type FaultRuleFn = (t: TelemetryPayload, cfg: FaultConfig) => FaultCheck | null;

export interface FaultRule {
  readonly type: AlertType;
  evaluate: FaultRuleFn;
}

/** Pure rule: over-voltage */
export const overVoltageRule: FaultRuleFn = (t, cfg) =>
  t.voltageV > cfg.voltageMax
    ? {
        type: 'OVER_VOLTAGE',
        severity: 'high',
        message: `Voltage ${t.voltageV} V exceeds maximum ${cfg.voltageMax} V`,
        value: t.voltageV,
      }
    : null;

/** Pure rule: under-voltage */
export const underVoltageRule: FaultRuleFn = (t, cfg) =>
  t.voltageV < cfg.voltageMin && t.voltageV > 0
    ? {
        type: 'UNDER_VOLTAGE',
        severity: 'medium',
        message: `Voltage ${t.voltageV} V below minimum ${cfg.voltageMin} V`,
        value: t.voltageV,
      }
    : null;

/** Pure rule: overcurrent */
export const overcurrentRule: FaultRuleFn = (t, cfg) =>
  t.currentA > cfg.currentMax
    ? {
        type: 'OVERCURRENT',
        severity: 'high',
        message: `Current ${t.currentA} A exceeds maximum ${cfg.currentMax} A`,
        value: t.currentA,
      }
    : null;

/** Pure rule: overtemperature */
export const overtemperatureRule: FaultRuleFn = (t, cfg) =>
  t.temperatureC !== null && t.temperatureC > cfg.temperatureMax
    ? {
        type: 'OVERTEMPERATURE',
        severity: 'high',
        message: `Temperature ${t.temperatureC} °C exceeds maximum ${cfg.temperatureMax} °C`,
        value: t.temperatureC,
      }
    : null;

/** Pure rule: lamp failure – relay ON but current too low while mains voltage present */
export const lampFailureRule: FaultRuleFn = (t, cfg) =>
  t.relay && t.currentA < cfg.lampCurrentFloor && t.voltageV >= cfg.voltageMin
    ? {
        type: 'LAMP_FAILURE',
        severity: 'medium',
        message: `Lamp failure: relay ON but current ${t.currentA} A below ${cfg.lampCurrentFloor} A`,
        value: t.currentA,
      }
    : null;

/** Pure rule: stuck relay – relay OFF but current present */
export const stuckRelayRule: FaultRuleFn = (t, cfg) =>
  !t.relay && t.currentA > cfg.lampCurrentFloor
    ? {
        type: 'STUCK_RELAY',
        severity: 'high',
        message: `Stuck relay: relay OFF but current ${t.currentA} A detected`,
        value: t.currentA,
      }
    : null;

/** Pure rule: sensor fault */
export const sensorFaultRule: FaultRuleFn = (t, _cfg) =>
  t.temperatureC === null || t.sensorErrors.length > 0
    ? {
        type: 'SENSOR_FAULT',
        severity: 'low',
        message: `Sensor fault: ${t.sensorErrors.join(', ') || 'temperature missing'}`,
        value: null,
      }
    : null;

/** All backend-side rules applied in order (Open/Closed registry) */
export const ALL_FAULT_RULES: readonly FaultRule[] = [
  { type: 'OVER_VOLTAGE', evaluate: overVoltageRule },
  { type: 'UNDER_VOLTAGE', evaluate: underVoltageRule },
  { type: 'OVERCURRENT', evaluate: overcurrentRule },
  { type: 'OVERTEMPERATURE', evaluate: overtemperatureRule },
  { type: 'LAMP_FAILURE', evaluate: lampFailureRule },
  { type: 'STUCK_RELAY', evaluate: stuckRelayRule },
  { type: 'SENSOR_FAULT', evaluate: sensorFaultRule },
];

/**
 * Evaluate all rules against a telemetry payload.
 * Returns only the faults that are currently triggered.
 */
export function evaluateFaults(
  telemetry: TelemetryPayload,
  cfg: FaultConfig,
  rules: readonly FaultRule[] = ALL_FAULT_RULES,
): FaultCheck[] {
  return rules
    .map(rule => rule.evaluate(telemetry, cfg))
    .filter((r): r is FaultCheck => r !== null);
}
