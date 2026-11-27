// ─────────────────────────────────────────────────────────────────────────────
// Infrastructure: Monitor Service (Scheduler)
// Schedules background checks every N ms. Business logic lives in Application.
// Logs errors and keeps running (Design Doc §12).
// ─────────────────────────────────────────────────────────────────────────────

import { ILogger } from '../../domain';
import {
  TimeoutStaleCommandsUseCase,
  DetectOfflinePolesUseCase,
} from '../../application/use-cases/MonitorChecks.usecase';

export class MonitorService {
  private timer: ReturnType<typeof setInterval> | null = null;
  private tickInProgress = false;

  constructor(
    private readonly timeoutCommands: TimeoutStaleCommandsUseCase,
    private readonly detectOfflinePoles: DetectOfflinePolesUseCase,
    private readonly tickIntervalMs: number,
    private readonly logger: ILogger,
  ) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.tick().catch(err =>
        this.logger.error('Monitor tick error', {
          err: err instanceof Error ? err.message : String(err),
        }),
      );
    }, this.tickIntervalMs);
    this.logger.info('Monitor service started', { tickIntervalMs: this.tickIntervalMs });
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.logger.info('Monitor service stopped');
    }
  }

  async tick(now = new Date()): Promise<void> {
    if (this.tickInProgress) return;
    this.tickInProgress = true;
    try {
      const results = await Promise.allSettled([
        this.timeoutCommands.execute(now),
        this.detectOfflinePoles.execute(now),
      ]);
      const labels = ['timeoutCommands', 'detectOfflinePoles'] as const;
      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          this.logger.error(`Monitor check '${labels[index]}' failed`, {
            err: result.reason instanceof Error ? result.reason.message : String(result.reason),
          });
        }
      });
    } finally {
      this.tickInProgress = false;
    }
  }
}
