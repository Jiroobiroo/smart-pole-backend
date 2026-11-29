// ─────────────────────────────────────────────────────────────────────────────
// Tests: Command, Status, Local Alert, Alert Update, and Monitor Use Cases
// ─────────────────────────────────────────────────────────────────────────────

import {
  AcknowledgeCommandUseCase,
  DetectOfflinePolesUseCase,
  HandleLocalAlertUseCase,
  HandlePoleStatusUseCase,
  SendCommandUseCase,
  TimeoutStaleCommandsUseCase,
  UpdateAlertUseCase,
} from '../../application';
import { MonitorService } from '../../infrastructure/services/MonitorService';
import {
  IMqttPublisher,
  ConflictError,
  MqttUnavailableError,
  NotFoundError,
  ValidationError,
  createPole,
} from '../../domain';
import {
  InMemoryAlertRepository,
  InMemoryCommandRepository,
  InMemoryPoleRepository,
} from '../../infrastructure/repositories/InMemoryRepositories';
import { ConsoleLogger } from '../../shared/logger/Logger';

class FakeMqttPublisher implements IMqttPublisher {
  public connected = true;
  public published: Array<{ topic: string; payload: string; qos: number }> = [];
  public failNext = false;
  public throwAfterPublish = false;
  public onPublish?: (topic: string, payload: string) => Promise<void>;

  isConnected(): boolean {
    return this.connected;
  }

  async publish(topic: string, payload: string | Buffer, qos: 0 | 1 | 2 = 1): Promise<void> {
    if (this.failNext) throw new Error('broker error');
    this.published.push({ topic, payload: payload.toString(), qos });
    await this.onPublish?.(topic, payload.toString());
    if (this.throwAfterPublish) throw new Error('broker publish callback error');
  }
}

describe('Command, Alert, Status & Monitor Use Cases', () => {
  const logger = new ConsoleLogger('error');

  test('SendCommandUseCase publishes QoS 1 and marks command SENT', async () => {
    const poleRepo = new InMemoryPoleRepository();
    const cmdRepo = new InMemoryCommandRepository();
    const mqtt = new FakeMqttPublisher();
    await poleRepo.upsert(createPole('POLE-001'));

    const uc = new SendCommandUseCase(poleRepo, cmdRepo, mqtt, logger);
    const cmd = await uc.execute({
      poleId: 'POLE-001',
      type: 'relay',
      payload: { state: true },
    });
    expect(cmd.status).toBe('SENT');
    expect(mqtt.published).toHaveLength(1);
    expect(mqtt.published[0]!.topic).toBe('poles/POLE-001/cmd/relay');
    expect(mqtt.published[0]!.qos).toBe(1);
  });

  test('SendCommandUseCase returns the existing command and does not republish a retry', async () => {
    const poleRepo = new InMemoryPoleRepository();
    const cmdRepo = new InMemoryCommandRepository();
    const mqtt = new FakeMqttPublisher();
    await poleRepo.upsert(createPole('POLE-001'));
    const uc = new SendCommandUseCase(poleRepo, cmdRepo, mqtt, logger);
    const input = {
      poleId: 'POLE-001',
      type: 'relay' as const,
      payload: { state: true },
      idempotencyKey: 'relay-on-POLE-001-1',
    };

    const first = await uc.execute(input);
    const retry = await uc.execute(input);

    expect(retry.id).toBe(first.id);
    expect(retry.status).toBe('SENT');
    expect(mqtt.published).toHaveLength(1);
    expect(await cmdRepo.findByPoleId('POLE-001')).toHaveLength(1);
  });

  test('SendCommandUseCase rejects reusing an idempotency key for a different command', async () => {
    const poleRepo = new InMemoryPoleRepository();
    const cmdRepo = new InMemoryCommandRepository();
    const mqtt = new FakeMqttPublisher();
    await poleRepo.upsert(createPole('POLE-001'));
    const uc = new SendCommandUseCase(poleRepo, cmdRepo, mqtt, logger);
    const idempotencyKey = 'relay-command-1';

    await uc.execute({
      poleId: 'POLE-001',
      type: 'relay',
      payload: { state: true },
      idempotencyKey,
    });

    await expect(
      uc.execute({
        poleId: 'POLE-001',
        type: 'relay',
        payload: { state: false },
        idempotencyKey,
      }),
    ).rejects.toThrow(ConflictError);
    expect(mqtt.published).toHaveLength(1);
    expect(await cmdRepo.findByPoleId('POLE-001')).toHaveLength(1);
  });

  test('concurrent retries with one idempotency key publish only once', async () => {
    const poleRepo = new InMemoryPoleRepository();
    const cmdRepo = new InMemoryCommandRepository();
    const mqtt = new FakeMqttPublisher();
    await poleRepo.upsert(createPole('POLE-001'));
    const uc = new SendCommandUseCase(poleRepo, cmdRepo, mqtt, logger);
    const input = {
      poleId: 'POLE-001',
      type: 'relay' as const,
      payload: { state: true },
      idempotencyKey: 'parallel-retry-1',
    };

    const [first, retry] = await Promise.all([uc.execute(input), uc.execute(input)]);

    expect(first.id).toBe(retry.id);
    expect(mqtt.published).toHaveLength(1);
    expect(await cmdRepo.findByPoleId('POLE-001')).toHaveLength(1);
  });

  test('SendCommandUseCase throws NotFoundError for unknown pole', async () => {
    const uc = new SendCommandUseCase(
      new InMemoryPoleRepository(),
      new InMemoryCommandRepository(),
      new FakeMqttPublisher(),
      logger,
    );
    await expect(
      uc.execute({ poleId: 'UNKNOWN', type: 'relay', payload: { state: true } }),
    ).rejects.toThrow(NotFoundError);
  });

  test('SendCommandUseCase stores FAILED and throws MqttUnavailableError when broker disconnected', async () => {
    const poleRepo = new InMemoryPoleRepository();
    const cmdRepo = new InMemoryCommandRepository();
    const mqtt = new FakeMqttPublisher();
    mqtt.connected = false;
    await poleRepo.upsert(createPole('POLE-001'));

    const uc = new SendCommandUseCase(poleRepo, cmdRepo, mqtt, logger);
    await expect(
      uc.execute({ poleId: 'POLE-001', type: 'relay', payload: { state: true } }),
    ).rejects.toThrow(MqttUnavailableError);

    const cmds = await cmdRepo.findByPoleId('POLE-001');
    expect(cmds).toHaveLength(1);
    expect(cmds[0]!.status).toBe('FAILED');
  });

  test('AcknowledgeCommandUseCase marks ACKED or FAILED', async () => {
    const poleRepo = new InMemoryPoleRepository();
    const cmdRepo = new InMemoryCommandRepository();
    const mqtt = new FakeMqttPublisher();
    await poleRepo.upsert(createPole('POLE-001'));

    const send = new SendCommandUseCase(poleRepo, cmdRepo, mqtt, logger);
    const ack = new AcknowledgeCommandUseCase(cmdRepo, logger);

    const c1 = await send.execute({ poleId: 'POLE-001', type: 'relay', payload: { state: true } });
    await ack.execute({ cmdId: c1.id, result: 'ok' });
    expect((await cmdRepo.findById(c1.id))!.status).toBe('ACKED');

    const c2 = await send.execute({ poleId: 'POLE-001', type: 'relay', payload: { state: true } });
    await ack.execute({ cmdId: c2.id, result: 'error', detail: 'safety cut-off still active' });
    const failed = (await cmdRepo.findById(c2.id))!;
    expect(failed.status).toBe('FAILED');
    expect(failed.detail).toBe('safety cut-off still active');
  });

  test('a pole ACK received during publish is not overwritten by SENT', async () => {
    const poleRepo = new InMemoryPoleRepository();
    const cmdRepo = new InMemoryCommandRepository();
    const mqtt = new FakeMqttPublisher();
    await poleRepo.upsert(createPole('POLE-001'));

    const ack = new AcknowledgeCommandUseCase(cmdRepo, logger);
    mqtt.onPublish = async (_topic, payload) => {
      const { cmd_id: cmdId } = JSON.parse(payload) as { cmd_id: string };
      await ack.execute({ cmdId, result: 'ok' });
    };

    const send = new SendCommandUseCase(poleRepo, cmdRepo, mqtt, logger);
    const command = await send.execute({
      poleId: 'POLE-001',
      type: 'relay',
      payload: { state: true },
    });

    expect((await cmdRepo.findById(command.id))!.status).toBe('ACKED');
  });

  test('a pole ACK remains ACKED if the publish callback then reports an error', async () => {
    const poleRepo = new InMemoryPoleRepository();
    const cmdRepo = new InMemoryCommandRepository();
    const mqtt = new FakeMqttPublisher();
    mqtt.throwAfterPublish = true;
    await poleRepo.upsert(createPole('POLE-001'));

    const ack = new AcknowledgeCommandUseCase(cmdRepo, logger);
    mqtt.onPublish = async (_topic, payload) => {
      const { cmd_id: cmdId } = JSON.parse(payload) as { cmd_id: string };
      await ack.execute({ cmdId, result: 'ok' });
    };

    const send = new SendCommandUseCase(poleRepo, cmdRepo, mqtt, logger);
    const command = await send.execute({
      poleId: 'POLE-001',
      type: 'relay',
      payload: { state: true },
    });

    expect(command.status).toBe('ACKED');
    expect((await cmdRepo.findById(command.id))!.status).toBe('ACKED');
  });

  test('TimeoutStaleCommandsUseCase marks unacknowledged commands FAILED after timeout', async () => {
    const cmdRepo = new InMemoryCommandRepository();
    const oldDate = new Date(Date.now() - 20_000);
    await cmdRepo.insert({
      id: 'cmd-old',
      poleId: 'POLE-001',
      type: 'relay',
      payload: { state: true },
      status: 'SENT',
      createdAt: oldDate,
      sentAt: oldDate,
      ackedAt: null,
      detail: null,
    });

    const uc = new TimeoutStaleCommandsUseCase(cmdRepo, 10, logger);
    const count = await uc.execute(new Date());
    expect(count).toBe(1);
    expect((await cmdRepo.findById('cmd-old'))!.status).toBe('FAILED');
  });

  test('TimeoutStaleCommandsUseCase does not overwrite an ACKED command', async () => {
    const cmdRepo = new InMemoryCommandRepository();
    const oldDate = new Date(Date.now() - 20_000);
    await cmdRepo.insert({
      id: 'cmd-acked',
      poleId: 'POLE-001',
      type: 'relay',
      payload: { state: true },
      status: 'SENT',
      createdAt: oldDate,
      sentAt: oldDate,
      ackedAt: null,
      detail: null,
    });
    await new AcknowledgeCommandUseCase(cmdRepo, logger).execute({
      cmdId: 'cmd-acked',
      result: 'ok',
    });

    const uc = new TimeoutStaleCommandsUseCase(cmdRepo, 10, logger);
    const count = await uc.execute(new Date());
    expect(count).toBe(0);
    expect((await cmdRepo.findById('cmd-acked'))!.status).toBe('ACKED');
  });

  test('DetectOfflinePolesUseCase marks silent pole offline and opens POLE_OFFLINE alert', async () => {
    const poleRepo = new InMemoryPoleRepository();
    const alertRepo = new InMemoryAlertRepository();
    const pole = createPole('POLE-001');
    pole.status = 'online';
    pole.lastSeen = new Date(Date.now() - 30_000);
    await poleRepo.upsert(pole);

    const uc = new DetectOfflinePolesUseCase(poleRepo, alertRepo, 15, logger);
    const count = await uc.execute(new Date());
    expect(count).toBe(1);
    expect((await poleRepo.findById('POLE-001'))!.status).toBe('offline');
    const alerts = await alertRepo.query({ status: 'OPEN' });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.type).toBe('POLE_OFFLINE');
  });

  test('HandlePoleStatusUseCase toggles pole status and opens/resolves POLE_OFFLINE', async () => {
    const poleRepo = new InMemoryPoleRepository();
    const alertRepo = new InMemoryAlertRepository();
    const uc = new HandlePoleStatusUseCase(poleRepo, alertRepo, logger);

    await uc.execute({ poleId: 'POLE-001', status: 'offline', receivedAt: new Date() });
    expect((await poleRepo.findById('POLE-001'))!.status).toBe('offline');
    expect((await alertRepo.query({ status: 'OPEN' })).length).toBe(1);

    const onlineAt = new Date('2026-06-01T12:00:00Z');
    await uc.execute({ poleId: 'POLE-001', status: 'online', receivedAt: onlineAt });
    const onlinePole = await poleRepo.findById('POLE-001');
    expect(onlinePole!.status).toBe('online');
    expect(onlinePole!.lastSeen).toEqual(onlineAt);
    expect(onlinePole!.offlineAt).toBeNull();
    expect((await alertRepo.query({ status: 'OPEN' })).length).toBe(0);
    expect((await alertRepo.query({ status: 'RESOLVED' })).length).toBe(1);
  });

  test('HandleLocalAlertUseCase opens pole-sourced alert without duplication', async () => {
    const alertRepo = new InMemoryAlertRepository();
    const uc = new HandleLocalAlertUseCase(alertRepo, logger);

    await uc.execute({
      poleId: 'POLE-001',
      type: 'LOCAL_CUTOFF',
      severity: 'high',
      message: 'Overtemp cut-off',
      value: 81.2,
      receivedAt: new Date(),
    });
    await uc.execute({
      poleId: 'POLE-001',
      type: 'LOCAL_CUTOFF',
      severity: 'high',
      message: 'Overtemp cut-off',
      value: 82.0,
      receivedAt: new Date(),
    });

    const alerts = await alertRepo.query({});
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.source).toBe('pole');
  });

  test('UpdateAlertUseCase transitions OPEN -> ACKNOWLEDGED -> RESOLVED and rejects updates on RESOLVED', async () => {
    const alertRepo = new InMemoryAlertRepository();
    await alertRepo.insert({
      id: 'a1',
      poleId: 'POLE-001',
      type: 'LOCAL_CUTOFF',
      severity: 'high',
      message: 'cutoff',
      value: 80,
      status: 'OPEN',
      source: 'pole',
      createdAt: new Date(),
      acknowledgedAt: null,
      resolvedAt: null,
    });

    const uc = new UpdateAlertUseCase(alertRepo, logger);
    const acked = await uc.execute({ alertId: 'a1', status: 'ACKNOWLEDGED' });
    expect(acked.status).toBe('ACKNOWLEDGED');
    expect(acked.acknowledgedAt).not.toBeNull();

    const resolved = await uc.execute({ alertId: 'a1', status: 'RESOLVED' });
    expect(resolved.status).toBe('RESOLVED');
    expect(resolved.resolvedAt).not.toBeNull();

    await expect(uc.execute({ alertId: 'a1', status: 'ACKNOWLEDGED' })).rejects.toThrow(
      ValidationError,
    );
  });

  test('MonitorService isolates failures so offline detection still runs if command timeout throws', async () => {
    const poleRepo = new InMemoryPoleRepository();
    const alertRepo = new InMemoryAlertRepository();
    const pole = createPole('POLE-SILENT');
    pole.status = 'online';
    pole.lastSeen = new Date(Date.now() - 30_000);
    await poleRepo.upsert(pole);

    const failingTimeout = {
      execute: async () => {
        throw new Error('DB timeout');
      },
    } as unknown as TimeoutStaleCommandsUseCase;
    const detectOffline = new DetectOfflinePolesUseCase(poleRepo, alertRepo, 15, logger);

    const monitor = new MonitorService(failingTimeout, detectOffline, 5000, logger);
    await expect(monitor.tick(new Date())).resolves.toBeUndefined();
    expect((await poleRepo.findById('POLE-SILENT'))!.status).toBe('offline');
  });
});
