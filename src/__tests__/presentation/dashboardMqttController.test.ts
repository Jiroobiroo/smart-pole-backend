import { IMqttPublisher } from '../../domain';
import {
  GetAlertsUseCase,
  GetAlertUseCase,
  GetCommandsUseCase,
  GetCommandUseCase,
  GetHealthUseCase,
  GetPolesUseCase,
  GetPoleUseCase,
  GetReadingsUseCase,
  SendCommandUseCase,
  UpdateAlertUseCase,
} from '../../application';
import {
  InMemoryAlertRepository,
  InMemoryCommandRepository,
  InMemoryHealthChecker,
  InMemoryPoleRepository,
  InMemoryReadingRepository,
} from '../../infrastructure/repositories/InMemoryRepositories';
import { DashboardMqttController } from '../../presentation/mqtt/DashboardMqttController';
import { ConsoleLogger } from '../../shared/logger/Logger';

describe('DashboardMqttController', () => {
  const logger = new ConsoleLogger('error');
  const publisher: IMqttPublisher = {
    isConnected: () => true,
    publish: jest.fn(async () => undefined),
  };
  const poleRepo = new InMemoryPoleRepository();
  const readingRepo = new InMemoryReadingRepository();
  const commandRepo = new InMemoryCommandRepository();
  const alertRepo = new InMemoryAlertRepository();
  const healthChecker = new InMemoryHealthChecker();
  const controller = new DashboardMqttController(
    new GetHealthUseCase(healthChecker, publisher),
    new GetPolesUseCase(poleRepo),
    new GetPoleUseCase(poleRepo),
    new GetReadingsUseCase(poleRepo, readingRepo),
    new SendCommandUseCase(poleRepo, commandRepo, publisher, logger),
    new GetCommandsUseCase(commandRepo),
    new GetCommandUseCase(commandRepo),
    new GetAlertsUseCase(alertRepo),
    new GetAlertUseCase(alertRepo),
    new UpdateAlertUseCase(alertRepo, logger),
    logger,
  );

  test('returns dashboard data through the MQTT request contract', async () => {
    const result = await controller.execute('poles.list', {});

    expect(result).toEqual({ ok: true, data: { poles: [], count: 0 } });
  });

  test('returns structured errors for invalid actions and payloads', async () => {
    await expect(controller.execute('not.real', {})).resolves.toEqual({
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: "Unknown action 'not.real'" },
    });

    await expect(
      controller.execute('commands.send', {
        pole_id: 'POLE-001',
        type: 'relay',
        command: { state: true },
      }),
    ).resolves.toEqual({
      ok: false,
      error: { code: 'NOT_FOUND', message: "Pole with id 'POLE-001' not found" },
    });

    expect(publisher.publish).not.toHaveBeenCalled();
  });

  test('rejects invalid idempotency keys for command requests', async () => {
    const result = await controller.execute('commands.send', {
      pole_id: 'POLE-001',
      type: 'relay',
      command: { state: true },
      idempotency_key: 'invalid key',
    });

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message:
          "'Idempotency-Key' must be 1-128 characters using letters, numbers, '.', '_', ':', or '-'",
      },
    });
  });
});
