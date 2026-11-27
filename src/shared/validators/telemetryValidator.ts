// ─────────────────────────────────────────────────────────────────────────────
// Shared: Telemetry & MQTT Message Validators
// Validates and normalises raw MQTT JSON into typed payloads.
// Rejects malformed messages and implausible values (Design Doc §12).
// ─────────────────────────────────────────────────────────────────────────────

import { AlertSeverity, AlertType, TelemetryPayload, ValidationError } from '../../domain';

const MAX_PLAUSIBLE_VOLTAGE = 1000;
const MAX_PLAUSIBLE_CURRENT = 200;
const MIN_PLAUSIBLE_TEMP = -55;
const MAX_PLAUSIBLE_TEMP = 150;
const MAX_SENSOR_ERRORS = 16;
const MAX_SENSOR_ERROR_LENGTH = 64;

const VALID_LOCAL_ALERT_TYPES: readonly AlertType[] = [
  'LOCAL_CUTOFF',
  'LOCAL_OVERCURRENT',
  'LOCAL_OVERTEMPERATURE',
  'OVER_VOLTAGE',
  'UNDER_VOLTAGE',
  'OVERCURRENT',
  'OVERTEMPERATURE',
  'LAMP_FAILURE',
  'STUCK_RELAY',
  'SENSOR_FAULT',
];

const VALID_SEVERITIES: readonly AlertSeverity[] = ['low', 'medium', 'high'];

export function parseTelemetry(raw: unknown): TelemetryPayload {
  if (!isRecord(raw)) {
    throw new ValidationError('Telemetry payload must be a JSON object');
  }

  const voltageV = parseNonNegativeNumber(raw['voltage_v'], 'voltage_v', MAX_PLAUSIBLE_VOLTAGE);
  const currentA = parseNonNegativeNumber(raw['current_a'], 'current_a', MAX_PLAUSIBLE_CURRENT);

  let powerW: number | null = null;
  if (raw['power_w'] !== undefined && raw['power_w'] !== null) {
    powerW = parseNonNegativeNumber(raw['power_w'], 'power_w', MAX_PLAUSIBLE_VOLTAGE * MAX_PLAUSIBLE_CURRENT);
  } else {
    powerW = +( (voltageV ?? 0) * (currentA ?? 0) ).toFixed(2);
  }

  const rawSensorErrors = raw['sensor_errors'];
  if (
    rawSensorErrors !== undefined &&
    (!Array.isArray(rawSensorErrors) ||
      rawSensorErrors.length > MAX_SENSOR_ERRORS ||
      rawSensorErrors.some(
        error => typeof error !== 'string' || error.length > MAX_SENSOR_ERROR_LENGTH,
      ))
  ) {
    throw new ValidationError(
      `'sensor_errors' must be an array of at most ${MAX_SENSOR_ERRORS} strings (each up to ${MAX_SENSOR_ERROR_LENGTH} characters)`,
    );
  }
  const sensorErrors =
    rawSensorErrors === undefined
      ? []
      : rawSensorErrors.filter((error): error is string => typeof error === 'string');

  // Temperature: null indicates sensor disconnected; implausible values (-127C etc.) are rejected as null + sensor error
  let temperatureC: number | null = null;
  if (raw['temperature_c'] !== undefined && raw['temperature_c'] !== null) {
    if (typeof raw['temperature_c'] !== 'number' || !Number.isFinite(raw['temperature_c'])) {
      throw new ValidationError("'temperature_c' must be a finite number or null");
    }
    if (raw['temperature_c'] < MIN_PLAUSIBLE_TEMP || raw['temperature_c'] > MAX_PLAUSIBLE_TEMP) {
      if (!sensorErrors.includes('temperature')) {
        sensorErrors.push('temperature');
      }
      temperatureC = null;
    } else {
      temperatureC = raw['temperature_c'];
    }
  }

  if (raw['rssi'] !== undefined && raw['rssi'] !== null) {
    if (typeof raw['rssi'] !== 'number' || !Number.isFinite(raw['rssi'])) {
      throw new ValidationError("'rssi' must be a finite number or null");
    }
    if (raw['rssi'] < -127 || raw['rssi'] > 0) {
      throw new ValidationError("'rssi' must be between -127 and 0 dBm");
    }
  }

  if (raw['relay'] !== undefined && typeof raw['relay'] !== 'boolean') {
    throw new ValidationError("'relay' must be a boolean");
  }
  if (raw['lcd_text'] !== undefined && typeof raw['lcd_text'] !== 'string') {
    throw new ValidationError("'lcd_text' must be a string");
  }
  if (raw['fw'] !== undefined && raw['fw'] !== null && typeof raw['fw'] !== 'string') {
    throw new ValidationError("'fw' must be a string or null");
  }
  if (typeof raw['fw'] === 'string' && raw['fw'].length > 64) {
    throw new ValidationError("'fw' must be at most 64 characters");
  }

  return {
    voltageV: voltageV ?? 0,
    currentA: currentA ?? 0,
    powerW: powerW ?? 0,
    temperatureC,
    relay: raw['relay'] === true,
    lcdText: typeof raw['lcd_text'] === 'string' ? raw['lcd_text'].slice(0, 32) : '',
    sensorErrors,
    rssi: typeof raw['rssi'] === 'number' ? raw['rssi'] : null,
    firmware: typeof raw['fw'] === 'string' ? raw['fw'] : null,
  };
}

function parseNonNegativeNumber(val: unknown, field: string, max: number): number | null {
  if (val === undefined) return null;
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new ValidationError(`'${field}' must be a finite number`);
  }
  if (val < 0 || val > max) {
    throw new ValidationError(`'${field}' (${val}) is outside plausible range [0, ${max}]`);
  }
  return val;
}

export function parseAck(raw: unknown): { cmdId: string; result: 'ok' | 'error'; detail?: string } {
  if (!isRecord(raw)) {
    throw new ValidationError('Ack payload must be a JSON object');
  }
  if (
    typeof raw['cmd_id'] !== 'string' ||
    raw['cmd_id'].trim().length === 0 ||
    raw['cmd_id'].length > 64
  ) {
    throw new ValidationError('Missing cmd_id in ack');
  }
  if (raw['result'] !== 'ok' && raw['result'] !== 'error') {
    throw new ValidationError('Invalid result in ack');
  }
  if (raw['detail'] !== undefined && typeof raw['detail'] !== 'string') {
    throw new ValidationError("'detail' in ack must be a string");
  }
  if (typeof raw['detail'] === 'string' && raw['detail'].length > 256) {
    throw new ValidationError("'detail' in ack must be at most 256 characters");
  }
  return {
    cmdId: raw['cmd_id'].trim(),
    result: raw['result'],
    detail: typeof raw['detail'] === 'string' ? raw['detail'] : undefined,
  };
}

export function parseLocalAlert(raw: unknown): {
  type: AlertType;
  severity: AlertSeverity;
  message: string;
  value: number | null;
} {
  if (!isRecord(raw)) {
    throw new ValidationError('Local alert payload must be a JSON object');
  }
  const type = (raw['type'] ?? 'LOCAL_CUTOFF') as AlertType;
  if (!VALID_LOCAL_ALERT_TYPES.includes(type)) {
    throw new ValidationError(`Unsupported local alert type '${String(raw['type'])}'`);
  }
  const severity = (raw['severity'] ?? 'high') as AlertSeverity;
  if (!VALID_SEVERITIES.includes(severity)) {
    throw new ValidationError(`Invalid alert severity '${String(raw['severity'])}'`);
  }
  const message =
    typeof raw['message'] === 'string' && raw['message'].trim().length > 0
      ? raw['message'].trim().slice(0, 256)
      : 'Local safety cut-off triggered by pole';
  const value =
    typeof raw['value'] === 'number' && Number.isFinite(raw['value']) ? raw['value'] : null;
  if (raw['value'] !== undefined && raw['value'] !== null && value === null) {
    throw new ValidationError("'value' in local alert must be a finite number or null");
  }

  return { type, severity, message, value };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
