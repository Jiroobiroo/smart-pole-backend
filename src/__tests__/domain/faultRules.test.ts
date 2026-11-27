// ─────────────────────────────────────────────────────────────────────────────
// Tests: Fault Rules (pure domain logic)
// ─────────────────────────────────────────────────────────────────────────────

import {
  evaluateFaults,
  FaultConfig,
  overVoltageRule,
  underVoltageRule,
  overcurrentRule,
  overtemperatureRule,
  lampFailureRule,
  stuckRelayRule,
  sensorFaultRule,
} from '../../domain/value-objects/FaultRule';
import { TelemetryPayload } from '../../domain/value-objects/TelemetryPayload';

const cfg: FaultConfig = {
  voltageMax: 250,
  voltageMin: 200,
  currentMax: 4,
  temperatureMax: 70,
  lampCurrentFloor: 0.05,
};

function telemetry(overrides: Partial<TelemetryPayload> = {}): TelemetryPayload {
  return {
    voltageV: 230,
    currentA: 1.0,
    powerW: 230,
    temperatureC: 40,
    relay: true,
    lcdText: '',
    sensorErrors: [],
    rssi: -60,
    firmware: '1.0.0',
    ...overrides,
  };
}

describe('Fault Rules', () => {
  test('no fault for nominal readings', () => {
    const faults = evaluateFaults(telemetry(), cfg);
    expect(faults).toHaveLength(0);
  });

  test('OVER_VOLTAGE triggered above max', () => {
    const result = overVoltageRule(telemetry({ voltageV: 260 }), cfg);
    expect(result?.type).toBe('OVER_VOLTAGE');
    expect(result?.severity).toBe('high');
  });

  test('OVER_VOLTAGE not triggered at max boundary', () => {
    expect(overVoltageRule(telemetry({ voltageV: 250 }), cfg)).toBeNull();
  });

  test('UNDER_VOLTAGE triggered below min (and above 0)', () => {
    const result = underVoltageRule(telemetry({ voltageV: 180 }), cfg);
    expect(result?.type).toBe('UNDER_VOLTAGE');
    expect(result?.severity).toBe('medium');
  });

  test('UNDER_VOLTAGE not triggered when voltage is 0 (power off)', () => {
    expect(underVoltageRule(telemetry({ voltageV: 0 }), cfg)).toBeNull();
  });

  test('OVERCURRENT triggered above max', () => {
    const result = overcurrentRule(telemetry({ currentA: 5 }), cfg);
    expect(result?.type).toBe('OVERCURRENT');
  });

  test('OVERTEMPERATURE triggered above max', () => {
    const result = overtemperatureRule(telemetry({ temperatureC: 80 }), cfg);
    expect(result?.type).toBe('OVERTEMPERATURE');
  });

  test('OVERTEMPERATURE not triggered when temperature is null', () => {
    expect(overtemperatureRule(telemetry({ temperatureC: null }), cfg)).toBeNull();
  });

  test('LAMP_FAILURE: relay ON but current too low', () => {
    const result = lampFailureRule(telemetry({ relay: true, currentA: 0.01, voltageV: 230 }), cfg);
    expect(result?.type).toBe('LAMP_FAILURE');
  });

  test('LAMP_FAILURE not triggered when relay is OFF', () => {
    expect(lampFailureRule(telemetry({ relay: false, currentA: 0.01 }), cfg)).toBeNull();
  });

  test('STUCK_RELAY: relay OFF but current present', () => {
    const result = stuckRelayRule(telemetry({ relay: false, currentA: 1.0 }), cfg);
    expect(result?.type).toBe('STUCK_RELAY');
  });

  test('SENSOR_FAULT: temperature null', () => {
    const result = sensorFaultRule(telemetry({ temperatureC: null }), cfg);
    expect(result?.type).toBe('SENSOR_FAULT');
  });

  test('SENSOR_FAULT: sensor errors present', () => {
    const result = sensorFaultRule(telemetry({ sensorErrors: ['temperature'] }), cfg);
    expect(result?.type).toBe('SENSOR_FAULT');
  });

  test('evaluateFaults returns multiple faults simultaneously', () => {
    const faults = evaluateFaults(
      telemetry({ voltageV: 260, currentA: 5, temperatureC: 80 }),
      cfg,
    );
    const types = faults.map(f => f.type);
    expect(types).toContain('OVER_VOLTAGE');
    expect(types).toContain('OVERCURRENT');
    expect(types).toContain('OVERTEMPERATURE');
  });
});
