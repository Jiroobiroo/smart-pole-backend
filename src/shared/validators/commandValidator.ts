// ─────────────────────────────────────────────────────────────────────────────
// Shared validators for MQTT request payloads.
// ─────────────────────────────────────────────────────────────────────────────

import { AlertStatus, LcdPayload, RelayPayload, ValidationError } from '../../domain';

const POLE_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const RESOURCE_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const VALID_ALERT_STATUSES: readonly AlertStatus[] = ['OPEN', 'ACKNOWLEDGED', 'RESOLVED'];

export function validatePoleId(poleId: unknown): string {
  if (typeof poleId !== 'string' || !POLE_ID_REGEX.test(poleId)) {
    throw new ValidationError(
      "Invalid 'pole_id': must be 1-64 characters matching [A-Za-z0-9][A-Za-z0-9_-]*",
    );
  }
  return poleId;
}

export function validateResourceId(value: unknown, field: string): string {
  if (typeof value !== 'string' || !RESOURCE_ID_REGEX.test(value)) {
    throw new ValidationError(
      `'${field}' must be 1-128 characters matching [A-Za-z0-9][A-Za-z0-9._:-]*`,
    );
  }
  return value;
}

export function validateIdempotencyKey(raw: unknown): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(raw)) {
    throw new ValidationError(
      "'Idempotency-Key' must be 1-128 characters using letters, numbers, '.', '_', ':', or '-'",
    );
  }
  return raw;
}

export function validatePositiveIntQuery(
  raw: unknown,
  field: string,
  max: number,
): number | undefined {
  if (raw === undefined || raw === '') return undefined;
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
    throw new ValidationError(`'${field}' must be a positive integer`);
  }
  const parsed = parseInt(raw, 10);
  if (parsed <= 0 || parsed > max) {
    throw new ValidationError(`'${field}' must be between 1 and ${max}`);
  }
  return parsed;
}

export function validateAlertStatusQuery(raw: unknown): AlertStatus | undefined {
  if (raw === undefined || raw === '') return undefined;
  if (typeof raw !== 'string' || !VALID_ALERT_STATUSES.includes(raw as AlertStatus)) {
    throw new ValidationError(
      `'status' must be one of: ${VALID_ALERT_STATUSES.join(', ')}`,
    );
  }
  return raw as AlertStatus;
}

export function validateDateTimeQuery(raw: unknown, field: string): Date | undefined {
  if (raw === undefined || raw === '') return undefined;
  if (
    typeof raw !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(raw)
  ) {
    throw new ValidationError(`'${field}' must be an ISO 8601 date-time string`);
  }
  const parsed = new Date(raw);
  const datePart = raw.slice(0, 10);
  if (
    isNaN(parsed.getTime()) ||
    new Date(`${datePart}T00:00:00.000Z`).toISOString().slice(0, 10) !== datePart
  ) {
    throw new ValidationError(`Invalid '${field}' date`);
  }
  return parsed;
}

export function validateRelayPayload(body: unknown): RelayPayload {
  if (!isRecord(body)) {
    throw new ValidationError('Request body must be a JSON object');
  }
  if (typeof body['state'] !== 'boolean') {
    throw new ValidationError("'state' must be a boolean");
  }
  return { state: body['state'] };
}

export function validateLcdPayload(body: unknown): LcdPayload {
  if (!isRecord(body)) {
    throw new ValidationError('Request body must be a JSON object');
  }
  const mode = body['mode'];
  if (mode !== 'text' && mode !== 'char') {
    throw new ValidationError("'mode' must be 'text' or 'char'");
  }

  if (mode === 'text') {
    if (typeof body['text'] !== 'string' || body['text'].length === 0) {
      throw new ValidationError("'text' must be a non-empty string");
    }
    return { mode: 'text', text: body['text'].slice(0, 32) };
  }

  if (typeof body['char'] !== 'string' || body['char'].length !== 1) {
    throw new ValidationError("'char' must be a single character");
  }
  return { mode: 'char', char: body['char'] };
}

export function validateAlertUpdate(
  body: unknown,
): { status: 'ACKNOWLEDGED' | 'RESOLVED' } {
  if (!isRecord(body)) {
    throw new ValidationError('Request body must be a JSON object');
  }
  if (body['status'] !== 'ACKNOWLEDGED' && body['status'] !== 'RESOLVED') {
    throw new ValidationError("'status' must be 'ACKNOWLEDGED' or 'RESOLVED'");
  }
  return { status: body['status'] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
