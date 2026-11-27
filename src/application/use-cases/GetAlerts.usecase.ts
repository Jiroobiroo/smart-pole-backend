// ─────────────────────────────────────────────────────────────────────────────
// Application Use Case: GetAlerts + UpdateAlert
// ─────────────────────────────────────────────────────────────────────────────

import {
  IAlertRepository,
  ILogger,
  Alert,
  AlertQuery,
  AlertStatus,
  NotFoundError,
  ValidationError,
} from '../../domain';

export class GetAlertsUseCase {
  constructor(private readonly alertRepo: IAlertRepository) {}

  async execute(params: AlertQuery): Promise<Alert[]> {
    return this.alertRepo.query(params);
  }
}

export class GetAlertUseCase {
  constructor(private readonly alertRepo: IAlertRepository) {}

  async execute(alertId: string): Promise<Alert> {
    const alert = await this.alertRepo.findById(alertId);
    if (!alert) throw new NotFoundError('Alert', alertId);
    return alert;
  }
}

export interface UpdateAlertInput {
  alertId: string;
  status: AlertStatus;
}

export class UpdateAlertUseCase {
  constructor(
    private readonly alertRepo: IAlertRepository,
    private readonly logger: ILogger,
  ) {}

  async execute(input: UpdateAlertInput): Promise<Alert> {
    const alert = await this.alertRepo.findById(input.alertId);
    if (!alert) throw new NotFoundError('Alert', input.alertId);

    if (alert.status === 'RESOLVED') {
      throw new ValidationError('Cannot update an already resolved alert');
    }

    const extra: { acknowledgedAt?: Date; resolvedAt?: Date } = {};
    const now = new Date();

    if (input.status === 'ACKNOWLEDGED') {
      if (alert.status === 'ACKNOWLEDGED') {
        throw new ValidationError('Alert is already acknowledged');
      }
      extra.acknowledgedAt = alert.acknowledgedAt ?? now;
    } else if (input.status === 'RESOLVED') {
      extra.resolvedAt = now;
    } else {
      throw new ValidationError(`Invalid alert transition to '${input.status}'`);
    }

    await this.alertRepo.updateStatus(alert.id, input.status, extra);
    this.logger.info(`Alert ${alert.id} updated to ${input.status}`);

    return { ...alert, status: input.status, ...extra };
  }
}
