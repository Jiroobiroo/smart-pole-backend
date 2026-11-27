// ─────────────────────────────────────────────────────────────────────────────
// Application Use Case: AcknowledgeCommand
// Processes a cmd/ack message from a pole and updates the command record.
// ─────────────────────────────────────────────────────────────────────────────

import { ICommandRepository, ILogger } from '../../domain';

export interface AckPayload {
  cmdId: string;
  result: 'ok' | 'error';
  detail?: string;
}

export class AcknowledgeCommandUseCase {
  constructor(
    private readonly commandRepo: ICommandRepository,
    private readonly logger: ILogger,
  ) {}

  async execute(ack: AckPayload): Promise<void> {
    const command = await this.commandRepo.findById(ack.cmdId);
    if (!command) {
      this.logger.warn(`ACK received for unknown command: ${ack.cmdId}`);
      return;
    }

    if (command.status === 'ACKED' || command.status === 'FAILED') {
      this.logger.debug(`Ignoring duplicate ACK for already finalized command ${command.id}`);
      return;
    }

    if (ack.result === 'ok') {
      await this.commandRepo.updateStatus(command.id, 'ACKED', { ackedAt: new Date() });
      this.logger.info(`Command ${command.id} ACKED by pole ${command.poleId}`);
    } else {
      await this.commandRepo.updateStatus(command.id, 'FAILED', {
        detail: ack.detail ?? 'Pole reported error',
      });
      this.logger.warn(`Command ${command.id} FAILED by pole ${command.poleId}: ${ack.detail}`);
    }
  }
}
