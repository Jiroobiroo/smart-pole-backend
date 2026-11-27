// ─────────────────────────────────────────────────────────────────────────────
// Tests: MQTT request payload validators
// ─────────────────────────────────────────────────────────────────────────────

import {
  validateAlertStatusQuery,
  validateAlertUpdate,
  validateDateTimeQuery,
  validateLcdPayload,
  validatePoleId,
  validatePositiveIntQuery,
  validateRelayPayload,
  validateResourceId,
} from '../../shared/validators/commandValidator';
import { ValidationError } from '../../domain';

describe('MQTT request validators', () => {
  test('validatePoleId accepts alphanumeric, dash, underscore', () => {
    expect(validatePoleId('POLE-001')).toBe('POLE-001');
    expect(validatePoleId('pole_A1')).toBe('pole_A1');
  });

  test('validatePoleId rejects invalid characters or empty string', () => {
    expect(() => validatePoleId('')).toThrow(ValidationError);
    expect(() => validatePoleId('pole/bad')).toThrow(ValidationError);
    expect(() => validatePoleId('-starts-dash')).toThrow(ValidationError);
    expect(() => validatePoleId(['POLE-001'])).toThrow(ValidationError);
  });

  test('validatePositiveIntQuery parses integers and rejects bad values', () => {
    expect(validatePositiveIntQuery(undefined, 'limit', 100)).toBeUndefined();
    expect(validatePositiveIntQuery('25', 'limit', 100)).toBe(25);
    expect(() => validatePositiveIntQuery('0', 'limit', 100)).toThrow(ValidationError);
    expect(() => validatePositiveIntQuery('-5', 'limit', 100)).toThrow(ValidationError);
    expect(() => validatePositiveIntQuery('abc', 'limit', 100)).toThrow(ValidationError);
    expect(() => validatePositiveIntQuery('200', 'limit', 100)).toThrow(ValidationError);
    expect(() => validatePositiveIntQuery(['25'], 'limit', 100)).toThrow(ValidationError);
  });

  test('validateAlertStatusQuery validates status enum', () => {
    expect(validateAlertStatusQuery('OPEN')).toBe('OPEN');
    expect(() => validateAlertStatusQuery('CLOSED')).toThrow(ValidationError);
    expect(() => validateAlertStatusQuery(['OPEN'])).toThrow(ValidationError);
  });

  test('validateDateTimeQuery requires an unambiguous ISO 8601 date-time', () => {
    expect(validateDateTimeQuery('2025-01-02T03:04:05Z', 'from')).toEqual(
      new Date('2025-01-02T03:04:05Z'),
    );
    expect(validateDateTimeQuery('2025-01-02T03:04:05+02:00', 'from')).toEqual(
      new Date('2025-01-02T03:04:05+02:00'),
    );
    expect(() => validateDateTimeQuery('2025-01-02T03:04:05', 'from')).toThrow(ValidationError);
    expect(() => validateDateTimeQuery('2025-02-30T03:04:05Z', 'from')).toThrow(ValidationError);
    expect(() => validateDateTimeQuery(['2025-01-02T03:04:05Z'], 'from')).toThrow(ValidationError);
  });

  test('validateRelayPayload requires boolean state', () => {
    expect(validateRelayPayload({ state: true })).toEqual({ state: true });
    expect(() => validateRelayPayload({ state: 'true' })).toThrow(ValidationError);
    expect(() => validateRelayPayload(['state', true])).toThrow(ValidationError);
  });

  test('validateLcdPayload validates text and char modes', () => {
    expect(validateLcdPayload({ mode: 'text', text: 'HELLO' })).toEqual({
      mode: 'text',
      text: 'HELLO',
    });
    expect(validateLcdPayload({ mode: 'char', char: 'A' })).toEqual({ mode: 'char', char: 'A' });
    expect(() => validateLcdPayload({ mode: 'char', char: 'AB' })).toThrow(ValidationError);
    expect(() => validateLcdPayload({ mode: 'text', text: '' })).toThrow(ValidationError);
    expect(() => validateLcdPayload({ mode: 'other' })).toThrow(ValidationError);
  });

  test('validateAlertUpdate validates status', () => {
    expect(validateAlertUpdate({ status: 'ACKNOWLEDGED' })).toEqual({ status: 'ACKNOWLEDGED' });
    expect(() => validateAlertUpdate({ status: 'OPEN' })).toThrow(ValidationError);
  });

  test('validateResourceId validates command_id and alert_id safely', () => {
    expect(validateResourceId('cmd_abc-123:1', 'command_id')).toBe('cmd_abc-123:1');
    expect(() => validateResourceId('', 'command_id')).toThrow(ValidationError);
    expect(() => validateResourceId('bad$id', 'command_id')).toThrow(ValidationError);
    expect(() => validateResourceId('-leading-dash', 'alert_id')).toThrow(ValidationError);
  });
});
