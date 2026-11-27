// ─────────────────────────────────────────────────────────────────────────────
// Application Helper: AlertLifecycleHelper (DRY shared alert open/resolve)
// Avoids duplicating active-alert checks and Alert creation across use cases.
// ─────────────────────────────────────────────────────────────────────────────

import { v4 as uuidv4 } from 'uuid';
import {
  IAlertRepository,
  ILogger,
  Alert,
  AlertSeverity,
  AlertSource,
  AlertType,
} from '../../domain';

export async function openAlertIfNotActive(
  alertRepo: IAlertRepository,
  logger: ILogger,
  params: {
    poleId: string;
    type: AlertType;
    severity: AlertSeverity;
    message: string;
    value: number | null;
    source: AlertSource;
    createdAt: Date;
  },
): Promise<Alert | null> {
  const existing = await alertRepo.findActiveByType(params.poleId, params.type);
  if (existing) return null;

  const alert: Alert = {
    id: uuidv4(),
    poleId: params.poleId,
    type: params.type,
    severity: params.severity,
    message: params.message,
    value: params.value,
    status: 'OPEN',
    source: params.source,
    createdAt: params.createdAt,
    acknowledgedAt: null,
    resolvedAt: null,
  };
  await alertRepo.insert(alert);
  logger.warn(`Alert opened: ${params.type} for pole ${params.poleId}`, {
    alertId: alert.id,
    source: params.source,
    value: params.value,
  });
  return alert;
}

export async function resolveActiveAlertIfExists(
  alertRepo: IAlertRepository,
  logger: ILogger,
  poleId: string,
  type: AlertType,
  resolvedAt: Date,
): Promise<boolean> {
  const existing = await alertRepo.findActiveByType(poleId, type);
  if (!existing) return false;

  await alertRepo.updateStatus(existing.id, 'RESOLVED', { resolvedAt });
  logger.info(`Alert resolved: ${type} for pole ${poleId}`, { alertId: existing.id });
  return true;
}
