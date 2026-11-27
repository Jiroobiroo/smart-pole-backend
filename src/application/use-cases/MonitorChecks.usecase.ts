// ─────────────────────────────────────────────────────────────────────────────
// Application Use Cases: Monitor Background Checks
// Business rules for command timeouts and silent-pole detection live here
// (not in Infrastructure). MonitorService merely schedules them.
// ─────────────────────────────────────────────────────────────────────────────

import {
  ICommandRepository,
  IPoleRepository,
  IAlertRepository,
  ILogger,
} from '../../domain';
import { openAlertIfNotActive } from '../services/AlertLifecycleHelper';

export class TimeoutStaleCommandsUseCase {
  constructor(
    private readonly commandRepo: ICommandRepository,
    private readonly timeoutSeconds: number,
    private readonly logger: ILogger,
  ) {}

  async execute(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - this.timeoutSeconds * 1000);
    const stale = await this.commandRepo.findPendingSentBefore(cutoff);

    for (const cmd of stale) {
      const current = await this.commandRepo.findById(cmd.id);
      if (!current || current.status !== 'SENT') continue;
      await this.commandRepo.updateStatus(cmd.id, 'FAILED', {
        detail: `No acknowledgement within ${this.timeoutSeconds}s`,
      });
      this.logger.warn(`Command ${cmd.id} timed out`, { poleId: cmd.poleId });
    }
    return stale.length;
  }
}

export class DetectOfflinePolesUseCase {
  constructor(
    private readonly poleRepo: IPoleRepository,
    private readonly alertRepo: IAlertRepository,
    private readonly offlineTimeoutSeconds: number,
    private readonly logger: ILogger,
  ) {}

  async execute(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - this.offlineTimeoutSeconds * 1000);
    const poles = await this.poleRepo.findAll();
    let markedCount = 0;

    for (const pole of poles) {
      if (pole.status === 'offline') continue;

      const lastSeen = pole.lastSeen;
      if (!lastSeen || lastSeen < cutoff) {
        await this.poleRepo.markOffline(pole.id, now);
        markedCount += 1;
        this.logger.warn(
          `Pole ${pole.id} marked offline (no telemetry since ${lastSeen?.toISOString() ?? 'never'})`,
        );

        await openAlertIfNotActive(this.alertRepo, this.logger, {
          poleId: pole.id,
          type: 'POLE_OFFLINE',
          severity: 'medium',
          message: `Pole ${pole.id} has not sent telemetry for ${this.offlineTimeoutSeconds}s`,
          value: null,
          source: 'backend',
          createdAt: now,
        });
      }
    }

    return markedCount;
  }
}
