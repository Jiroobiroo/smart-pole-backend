// ─────────────────────────────────────────────────────────────────────────────
// Application Use Case: SendCommand
// Creates a command record and publishes it to the pole via MQTT.
// ─────────────────────────────────────────────────────────────────────────────

import { v4 as uuidv4 } from 'uuid';
import {
  IPoleRepository,
  ICommandRepository,
  IMqttPublisher,
  ILogger,
  Command,
  CommandType,
  CommandPayload,
  ConflictError,
  NotFoundError,
  MqttUnavailableError,
} from '../../domain';
import { MqttTopics } from '../../shared/mqtt/MqttTopics';

export interface SendCommandInput {
  poleId: string;
  type: CommandType;
  payload: CommandPayload;
  idempotencyKey?: string;
}

export class SendCommandUseCase {
  constructor(
    private readonly poleRepo: IPoleRepository,
    private readonly commandRepo: ICommandRepository,
    private readonly mqttPublisher: IMqttPublisher,
    private readonly logger: ILogger,
  ) {}

  async execute(input: SendCommandInput): Promise<Command> {
    const { poleId, type, payload, idempotencyKey } = input;

    const pole = await this.poleRepo.findById(poleId);
    if (!pole) {
      throw new NotFoundError('Pole', poleId);
    }

    const commandId = `cmd_${uuidv4().replace(/-/g, '').slice(0, 12)}`;
    const command: Command = {
      id: commandId,
      idempotencyKey,
      poleId,
      type,
      payload,
      status: 'PENDING',
      createdAt: new Date(),
      sentAt: null,
      ackedAt: null,
      detail: null,
    };

    const stored = await this.commandRepo.insertOrGetByIdempotencyKey(command);
    if (!stored.inserted) {
      if (!idempotencyKey || !matchesRequest(stored.command, input)) {
        throw new ConflictError('Idempotency-Key was already used for a different command');
      }
      return stored.command;
    }

    const persistedCommand = stored.command;

    if (!this.mqttPublisher.isConnected()) {
      await this.commandRepo.updateStatus(persistedCommand.id, 'FAILED', {
        detail: 'MQTT broker not connected',
      });
      persistedCommand.status = 'FAILED';
      persistedCommand.detail = 'MQTT broker not connected';
      this.logger.warn(`Command ${persistedCommand.id} failed – MQTT unavailable`, { poleId, type });
      throw new MqttUnavailableError();
    }

    const topic = MqttTopics.commandTopic(poleId, type);
    const mqttPayload = JSON.stringify({ cmd_id: persistedCommand.id, ...payload });
    const sentAt = new Date();

    try {
      // Persist SENT before publishing so a fast pole ACK cannot be overwritten
      // by a late status update after the publish callback completes.
      await this.commandRepo.updateStatus(persistedCommand.id, 'SENT', { sentAt });
      persistedCommand.status = 'SENT';
      persistedCommand.sentAt = sentAt;
      await this.mqttPublisher.publish(topic, mqttPayload, 1);
      this.logger.info(`Command ${persistedCommand.id} sent to ${poleId} via ${topic}`);
    } catch (err) {
      const current = await this.commandRepo.findById(persistedCommand.id);
      if (current?.status === 'ACKED' || current?.status === 'FAILED') {
        this.logger.warn(`Command ${persistedCommand.id} publish completed without changing finalized status`, {
          poleId,
          status: current.status,
        });
        return {
          ...persistedCommand,
          status: current.status,
          sentAt: current.sentAt,
          ackedAt: current.ackedAt,
          detail: current.detail,
        };
      }
      const detail = err instanceof Error ? err.message : 'Publish failed';
      await this.commandRepo.updateStatus(persistedCommand.id, 'FAILED', { detail });
      persistedCommand.status = 'FAILED';
      persistedCommand.detail = detail;
      this.logger.error(`Command ${persistedCommand.id} publish failed`, { poleId, detail });
      throw new MqttUnavailableError();
    }

    return persistedCommand;
  }
}

function matchesRequest(command: Command, input: SendCommandInput): boolean {
  if (command.poleId !== input.poleId || command.type !== input.type) return false;

  if ('state' in command.payload && 'state' in input.payload) {
    return command.payload.state === input.payload.state;
  }
  if ('mode' in command.payload && 'mode' in input.payload) {
    return (
      command.payload.mode === input.payload.mode &&
      command.payload.text === input.payload.text &&
      command.payload.char === input.payload.char
    );
  }
  return false;
}
