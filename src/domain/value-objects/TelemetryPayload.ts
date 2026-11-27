// ─────────────────────────────────────────────────────────────────────────────
// Domain Value Object: Telemetry
// Parsed and validated MQTT telemetry payload from a pole.
// ─────────────────────────────────────────────────────────────────────────────

export interface TelemetryPayload {
  voltageV: number;
  currentA: number;
  powerW: number;
  temperatureC: number | null;
  relay: boolean;
  lcdText: string;
  sensorErrors: string[];
  rssi: number | null;
  firmware: string | null;
}
