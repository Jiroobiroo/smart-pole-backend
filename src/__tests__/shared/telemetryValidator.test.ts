// ─────────────────────────────────────────────────────────────────────────────
// Tests: Telemetry & Local Alert Validators
// ─────────────────────────────────────────────────────────────────────────────

import { parseTelemetry, parseAck, parseLocalAlert } from '../../shared/validators/telemetryValidator';
import { ValidationError } from '../../domain';

describe('parseTelemetry', () => {
  test('parses a complete valid payload', () => {
    const raw = {
      voltage_v: 229.8,
      current_a: 0.43,
      power_w: 98.8,
      temperature_c: 41.5,
      relay: true,
      lcd_text: 'Hello',
      sensor_errors: [],
      rssi: -62,
      fw: '1.0.0',
    };
    const result = parseTelemetry(raw);
    expect(result.voltageV).toBe(229.8);
    expect(result.currentA).toBe(0.43);
    expect(result.powerW).toBe(98.8);
    expect(result.temperatureC).toBe(41.5);
    expect(result.relay).toBe(true);
    expect(result.lcdText).toBe('Hello');
    expect(result.firmware).toBe('1.0.0');
    expect(result.rssi).toBe(-62);
  });

  test('computes power_w if missing', () => {
    const result = parseTelemetry({ voltage_v: 230, current_a: 2 });
    expect(result.powerW).toBe(460);
  });

  test('handles null temperature_c gracefully', () => {
    const result = parseTelemetry({ voltage_v: 230, current_a: 1, temperature_c: null });
    expect(result.temperatureC).toBeNull();
  });

  test('rejects implausible temperature (-127 C) as null with temperature sensor error', () => {
    const result = parseTelemetry({ voltage_v: 230, current_a: 1, temperature_c: -127 });
    expect(result.temperatureC).toBeNull();
    expect(result.sensorErrors).toContain('temperature');
  });

  test('rejects implausible negative or excessive voltage/current', () => {
    expect(() => parseTelemetry({ voltage_v: -5, current_a: 1 })).toThrow(ValidationError);
    expect(() => parseTelemetry({ voltage_v: 5000, current_a: 1 })).toThrow(ValidationError);
    expect(() => parseTelemetry({ voltage_v: 230, current_a: -1 })).toThrow(ValidationError);
  });

  test('falls back to defaults for missing fields', () => {
    const result = parseTelemetry({});
    expect(result.voltageV).toBe(0);
    expect(result.currentA).toBe(0);
    expect(result.relay).toBe(false);
    expect(result.sensorErrors).toEqual([]);
  });

  test('rejects invalid relay and sensor error shapes rather than coercing them', () => {
    expect(() => parseTelemetry({ relay: 'false' })).toThrow(ValidationError);
    expect(() => parseTelemetry({ sensor_errors: [1] })).toThrow(ValidationError);
    expect(() => parseTelemetry({ rssi: 1 })).toThrow(ValidationError);
  });

  test('truncates lcd_text to 32 characters', () => {
    const longText = 'A'.repeat(50);
    const result = parseTelemetry({ lcd_text: longText });
    expect(result.lcdText.length).toBe(32);
  });
});

describe('parseAck', () => {
  test('parses a valid OK ack', () => {
    const result = parseAck({ cmd_id: 'cmd-123', result: 'ok' });
    expect(result.cmdId).toBe('cmd-123');
    expect(result.result).toBe('ok');
  });

  test('parses a valid error ack with detail', () => {
    const result = parseAck({ cmd_id: 'cmd-456', result: 'error', detail: 'safety active' });
    expect(result.result).toBe('error');
    expect(result.detail).toBe('safety active');
  });

  test('throws if cmd_id is missing', () => {
    expect(() => parseAck({ result: 'ok' })).toThrow(ValidationError);
  });

  test('throws if result is invalid', () => {
    expect(() => parseAck({ cmd_id: 'x', result: 'unknown' })).toThrow(ValidationError);
  });
});

describe('parseLocalAlert', () => {
  test('parses valid local alert payload', () => {
    const parsed = parseLocalAlert({
      type: 'LOCAL_CUTOFF',
      severity: 'high',
      message: 'Overtemp cutoff',
      value: 81.2,
    });
    expect(parsed.type).toBe('LOCAL_CUTOFF');
    expect(parsed.severity).toBe('high');
    expect(parsed.value).toBe(81.2);
  });

  test('rejects invalid severity', () => {
    expect(() => parseLocalAlert({ severity: 'critical' })).toThrow(ValidationError);
  });
});
