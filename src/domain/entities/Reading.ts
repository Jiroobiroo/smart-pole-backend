// ─────────────────────────────────────────────────────────────────────────────
// Domain Entity: Reading
// A single telemetry snapshot from a smart pole.
// ─────────────────────────────────────────────────────────────────────────────

export interface Reading {
  ts: Date;
  poleId: string;
  voltageV: number | null;
  currentA: number | null;
  powerW: number | null;
  temperatureC: number | null;
  relay: boolean;
  lcdText: string;
  sensorErrors: string[];
  rssi: number | null;
  firmware: string | null;
}

export interface ReadingQuery {
  poleId: string;
  from?: Date;
  to?: Date;
  limit?: number;
  bucketSeconds?: number; // time-averaging bucket size
}
