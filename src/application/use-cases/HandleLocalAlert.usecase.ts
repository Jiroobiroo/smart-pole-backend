// ─────────────────────────────────────────────────────────────────────────────
// Application Use Case: HandleLocalAlert
// Processes poles/<id>/alerts/local – alerts raised by the pole itself.
// Note: Local alerts are resolved by an operator via PATCH /alerts/:id.
// ─────────────────────────────────────────────────────────────────────────────

import { IAlertRepository, ILogger, AlertType, AlertSeverity } from '../../domain';
import { openAlertIfNotActive } from '../services/AlertLifecycleHelper';

export interface LocalAlertInput {
  poleId: string;
  type: AlertType;
  severity: AlertSeverity;
  message: string;
  value: number | null;
  receivedAt: Date;
}

export class HandleLocalAlertUseCase {
  constructor(
    private readonly alertRepo: IAlertRepository,
    private readonly logger: ILogger,
  ) {}

  async execute(input: LocalAlertInput): Promise<void> {
    await openAlertIfNotActive(this.alertRepo, this.logger, {
      poleId: input.poleId,
      type: input.type,
      severity: input.severity,
      message: input.message,
      value: input.value,
      source: 'pole',
      createdAt: input.receivedAt,
    });
  }
}
