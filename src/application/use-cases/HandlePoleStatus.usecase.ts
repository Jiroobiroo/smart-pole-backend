// ─────────────────────────────────────────────────────────────────────────────
// Application Use Case: HandlePoleStatus
// Processes poles/<id>/status MQTT messages ('online' | 'offline').
// ─────────────────────────────────────────────────────────────────────────────

import { IPoleRepository, IAlertRepository, ILogger, createPole } from '../../domain';
import { openAlertIfNotActive, resolveActiveAlertIfExists } from '../services/AlertLifecycleHelper';

export interface PoleStatusInput {
  poleId: string;
  status: 'online' | 'offline';
  receivedAt: Date;
}

export class HandlePoleStatusUseCase {
  constructor(
    private readonly poleRepo: IPoleRepository,
    private readonly alertRepo: IAlertRepository,
    private readonly logger: ILogger,
  ) {}

  async execute(input: PoleStatusInput): Promise<void> {
    const { poleId, status, receivedAt } = input;

    let pole = await this.poleRepo.findById(poleId);

    if (status === 'offline') {
      if (!pole) {
        pole = createPole(poleId);
        pole.status = 'offline';
        pole.offlineAt = receivedAt;
        await this.poleRepo.upsert(pole);
      } else {
        await this.poleRepo.markOffline(poleId, receivedAt);
      }
      this.logger.warn(`Pole ${poleId} went offline`);

      await openAlertIfNotActive(this.alertRepo, this.logger, {
        poleId,
        type: 'POLE_OFFLINE',
        severity: 'medium',
        message: `Pole ${poleId} went offline`,
        value: null,
        source: 'backend',
        createdAt: receivedAt,
      });
    } else {
      if (!pole) {
        pole = createPole(poleId);
      }
      pole.status = 'online';
      pole.lastSeen = receivedAt;
      pole.offlineAt = null;
      await this.poleRepo.upsert(pole);
      this.logger.info(`Pole ${poleId} online`);

      await resolveActiveAlertIfExists(this.alertRepo, this.logger, poleId, 'POLE_OFFLINE', receivedAt);
    }
  }
}
