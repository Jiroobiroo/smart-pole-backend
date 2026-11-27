// ─────────────────────────────────────────────────────────────────────────────
// Presentation: DTO Mappers
// Translates Domain entities into snake_case UTC MQTT payloads.
// ─────────────────────────────────────────────────────────────────────────────

import { Alert, Command, Pole, Reading } from '../../domain';

export interface PoleDto {
  id: string;
  pole_id: string;
  online: boolean;
  status: 'online' | 'offline';
  last_seen: string | null;
  offline_at: string | null;
  created_at: string;
  state: {
    voltage_v: number | null;
    current_a: number | null;
    power_w: number | null;
    temperature_c: number | null;
    relay: boolean;
    lcd_text: string;
    sensor_errors: string[];
    rssi: number | null;
    fw: string | null;
  };
}

export interface ReadingDto {
  ts: string;
  pole_id: string;
  voltage_v: number | null;
  current_a: number | null;
  power_w: number | null;
  temperature_c: number | null;
  relay: boolean;
  lcd_text: string;
  sensor_errors: string[];
  rssi: number | null;
  fw: string | null;
}

export interface CommandDto {
  id: string;
  cmd_id: string;
  pole_id: string;
  type: string;
  payload: unknown;
  status: string;
  created_at: string;
  sent_at: string | null;
  acked_at: string | null;
  detail: string | null;
}

export interface AlertDto {
  id: string;
  pole_id: string;
  type: string;
  severity: string;
  message: string;
  value: number | null;
  status: string;
  source: string;
  created_at: string;
  acknowledged_at: string | null;
  resolved_at: string | null;
}

export function toPoleDto(pole: Pole): PoleDto {
  return {
    id: pole.id,
    pole_id: pole.id,
    online: pole.status === 'online',
    status: pole.status,
    last_seen: pole.lastSeen ? pole.lastSeen.toISOString() : null,
    offline_at: pole.offlineAt ? pole.offlineAt.toISOString() : null,
    created_at: pole.createdAt.toISOString(),
    state: {
      voltage_v: pole.state.voltageV,
      current_a: pole.state.currentA,
      power_w: pole.state.powerW,
      temperature_c: pole.state.temperatureC,
      relay: pole.state.relay,
      lcd_text: pole.state.lcdText,
      sensor_errors: pole.state.sensorErrors,
      rssi: pole.state.rssi,
      fw: pole.state.firmware,
    },
  };
}

export function toReadingDto(reading: Reading): ReadingDto {
  return {
    ts: reading.ts.toISOString(),
    pole_id: reading.poleId,
    voltage_v: reading.voltageV,
    current_a: reading.currentA,
    power_w: reading.powerW,
    temperature_c: reading.temperatureC,
    relay: reading.relay,
    lcd_text: reading.lcdText,
    sensor_errors: reading.sensorErrors,
    rssi: reading.rssi,
    fw: reading.firmware,
  };
}

export function toCommandDto(cmd: Command): CommandDto {
  return {
    id: cmd.id,
    cmd_id: cmd.id,
    pole_id: cmd.poleId,
    type: cmd.type,
    payload: cmd.payload,
    status: cmd.status,
    created_at: cmd.createdAt.toISOString(),
    sent_at: cmd.sentAt ? cmd.sentAt.toISOString() : null,
    acked_at: cmd.ackedAt ? cmd.ackedAt.toISOString() : null,
    detail: cmd.detail,
  };
}

export function toAlertDto(alert: Alert): AlertDto {
  return {
    id: alert.id,
    pole_id: alert.poleId,
    type: alert.type,
    severity: alert.severity,
    message: alert.message,
    value: alert.value,
    status: alert.status,
    source: alert.source,
    created_at: alert.createdAt.toISOString(),
    acknowledged_at: alert.acknowledgedAt ? alert.acknowledgedAt.toISOString() : null,
    resolved_at: alert.resolvedAt ? alert.resolvedAt.toISOString() : null,
  };
}
