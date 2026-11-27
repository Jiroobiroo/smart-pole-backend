// ─────────────────────────────────────────────────────────────────────────────
// Domain Entity: Alert
// Fault alert opened when a monitored condition violates thresholds.
// ─────────────────────────────────────────────────────────────────────────────

export type AlertType =
  | 'OVER_VOLTAGE'
  | 'UNDER_VOLTAGE'
  | 'OVERCURRENT'
  | 'OVERTEMPERATURE'
  | 'LAMP_FAILURE'
  | 'STUCK_RELAY'
  | 'SENSOR_FAULT'
  | 'POLE_OFFLINE'
  | 'LOCAL_CUTOFF'
  | 'LOCAL_OVERCURRENT'
  | 'LOCAL_OVERTEMPERATURE';

export type AlertSeverity = 'low' | 'medium' | 'high';
export type AlertStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
export type AlertSource = 'backend' | 'pole';

export interface Alert {
  id: string;
  poleId: string;
  type: AlertType;
  severity: AlertSeverity;
  message: string;
  value: number | null;
  status: AlertStatus;
  source: AlertSource;
  createdAt: Date;
  acknowledgedAt: Date | null;
  resolvedAt: Date | null;
}

export interface AlertQuery {
  status?: AlertStatus;
  poleId?: string;
  limit?: number;
}
