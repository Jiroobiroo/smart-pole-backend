// ─────────────────────────────────────────────────────────────────────────────
// Integration Tests: Full Backend HTTP + Dashboard MQTT Controller + Simulated Pole
// Covers API, MQTT dispatch, fault debouncing, idempotency, and security headers.
// ─────────────────────────────────────────────────────────────────────────────

import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { ALL_FAULT_RULES, IMqttPublisher } from '../../domain';
import {
  AcknowledgeCommandUseCase,
  GetAlertsUseCase,
  GetAlertUseCase,
  GetCommandsUseCase,
  GetCommandUseCase,
  GetHealthUseCase,
  GetPolesUseCase,
  GetPoleUseCase,
  GetReadingsUseCase,
  HandleLocalAlertUseCase,
  HandlePoleStatusUseCase,
  IngestTelemetryUseCase,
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
import { InMemoryDebounceTracker } from '../../infrastructure/services/InMemoryDebounceTracker';
import { SmartPoleMqttClient } from '../../infrastructure/mqtt/SmartPoleMqttClient';
import { DashboardMqttController } from '../../presentation/mqtt/DashboardMqttController';
import { createHttpApp } from '../../presentation/http/HttpServer';
import { ConsoleLogger } from '../../shared/logger/Logger';
import { PoleModel } from '../../../simulator/PoleModel';

class InProcessMqttBridge implements IMqttPublisher {
  public connected = true;
  private dispatcher!: SmartPoleMqttClient;
  private readonly poleModels = new Map<string, PoleModel>();

  attachDispatcher(dispatcher: SmartPoleMqttClient): void {
    this.dispatcher = dispatcher;
  }

  registerPole(model: PoleModel): void {
    this.poleModels.set(model.poleId, model);
  }

  isConnected(): boolean {
    return this.connected;
  }

  async publish(topic: string, payload: string | Buffer): Promise<void> {
    if (!this.connected) throw new Error('Broker disconnected');
    const parts = topic.split('/');
    const poleId = parts[1]!;
    const model = this.poleModels.get(poleId);
    if (!model) return;

    const parsed = JSON.parse(payload.toString()) as Record<string, unknown>;
    let res;
    if (topic.endsWith('/cmd/relay')) {
      res = model.handleRelayCommand(parsed);
    } else if (topic.endsWith('/cmd/lcd')) {
      res = model.handleLcdCommand(parsed);
    }
    if (res) {
      await this.dispatcher.dispatch(`poles/${poleId}/cmd/ack`, Buffer.from(JSON.stringify(res.ack)));
    }
  }
}

describe('API Integration Suite (End-to-End with Simulated Pole)', () => {
  let server: Server;
  let baseUrl: string;
  let healthChecker: InMemoryHealthChecker;
  let mqttBridge: InProcessMqttBridge;
  let mqttDispatcher: SmartPoleMqttClient;
  let simPole: PoleModel;

  beforeEach(async () => {
    const logger = new ConsoleLogger('error');
    const poleRepo = new InMemoryPoleRepository();
    const readingRepo = new InMemoryReadingRepository();
    const commandRepo = new InMemoryCommandRepository();
    const alertRepo = new InMemoryAlertRepository();
    healthChecker = new InMemoryHealthChecker();
    const debounce = new InMemoryDebounceTracker();

    const faultConfig = {
      voltageMax: 220,
      voltageMin: 180,
      currentMax: 4,
      temperatureMax: 70,
      lampCurrentFloor: 0.05,
    };

    const ingest = new IngestTelemetryUseCase(
      poleRepo,
      readingRepo,
      alertRepo,
      debounce,
      faultConfig,
      2,
      logger,
      ALL_FAULT_RULES,
    );
    const poleStatus = new HandlePoleStatusUseCase(poleRepo, alertRepo, logger);
    const localAlert = new HandleLocalAlertUseCase(alertRepo, logger);
    const ackCmd = new AcknowledgeCommandUseCase(commandRepo, logger);

    mqttBridge = new InProcessMqttBridge();
    mqttDispatcher = new SmartPoleMqttClient(
      { host: 'localhost', port: 1883, clientId: 'test', keepAlive: 60, reconnectPeriod: 1000 },
      logger,
      ingest,
      poleStatus,
      localAlert,
      ackCmd,
    );
    mqttBridge.attachDispatcher(mqttDispatcher);

    simPole = new PoleModel('POLE-001');
    mqttBridge.registerPole(simPole);

    const getHealth = new GetHealthUseCase(healthChecker, mqttBridge);
    const dashboardController = new DashboardMqttController(
      getHealth,
      new GetPolesUseCase(poleRepo),
      new GetPoleUseCase(poleRepo),
      new GetReadingsUseCase(poleRepo, readingRepo),
      new SendCommandUseCase(poleRepo, commandRepo, mqttBridge, logger),
      new GetCommandsUseCase(commandRepo),
      new GetCommandUseCase(commandRepo),
      new GetAlertsUseCase(alertRepo),
      new GetAlertUseCase(alertRepo),
      new UpdateAlertUseCase(alertRepo, logger),
      logger,
    );

    server = createServer(createHttpApp(getHealth, dashboardController, logger));
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });

  async function publishSimulatedSample(): Promise<void> {
    const { telemetry, localAlert } = simPole.sampleTelemetry();
    await mqttDispatcher.dispatch(
      'poles/POLE-001/telemetry',
      Buffer.from(JSON.stringify(telemetry)),
    );
    if (localAlert) {
      await mqttDispatcher.dispatch(
        'poles/POLE-001/alerts/local',
        Buffer.from(JSON.stringify(localAlert)),
      );
    }
  }

  test('GET / serves dashboard and includes security headers', async () => {
    const res = await fetch(`${baseUrl}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-powered-by')).toBeNull();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(await res.text()).toContain('Smart Pole | Operations');
  });

  test('GET /health returns 200 when healthy and 503 when DB or MQTT down', async () => {
    let res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');

    mqttBridge.connected = false;
    res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ healthy: false, mqtt: 'unavailable' });

    mqttBridge.connected = true;
    healthChecker.setHealthy(false);
    res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ healthy: false, database: 'unavailable' });
  });

  test('Telemetry ingestion, readings history + bucket averaging, and pole state', async () => {
    await publishSimulatedSample();
    await publishSimulatedSample();

    const polesRes = await fetch(`${baseUrl}/api/v1/poles`);
    expect(polesRes.status).toBe(200);
    const polesBody = (await polesRes.json()) as {
      poles: Array<{ pole_id: string; online: boolean; state: { voltage_v: number } }>;
    };
    expect(polesBody.poles).toHaveLength(1);
    expect(polesBody.poles[0]!.pole_id).toBe('POLE-001');
    expect(polesBody.poles[0]!.online).toBe(true);
    expect(polesBody.poles[0]!.state.voltage_v).toBeGreaterThan(200);

    const readingsRes = await fetch(`${baseUrl}/api/v1/poles/POLE-001/readings?bucket=60&limit=10`);
    expect(readingsRes.status).toBe(200);
    const readingsBody = (await readingsRes.json()) as { readings: unknown[]; count: number };
    expect(readingsBody.count).toBeGreaterThanOrEqual(1);
  });

  test('Command lifecycle + idempotency: relay ON and LCD text acknowledged by simulated pole', async () => {
    await publishSimulatedSample();

    const relayRes = await fetch(`${baseUrl}/api/v1/poles/POLE-001/commands`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'relay-on-1',
      },
      body: JSON.stringify({ type: 'relay', command: { state: true } }),
    });
    expect(relayRes.status).toBe(200);
    const relayJson = (await relayRes.json()) as { command: { cmd_id: string } };

    // Retry with same idempotency key returns same command
    const retryRes = await fetch(`${baseUrl}/api/v1/poles/POLE-001/commands`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'relay-on-1',
      },
      body: JSON.stringify({ type: 'relay', command: { state: true } }),
    });
    expect(retryRes.status).toBe(200);
    const retryJson = (await retryRes.json()) as { command: { cmd_id: string } };
    expect(retryJson.command.cmd_id).toBe(relayJson.command.cmd_id);

    // Conflict when reusing key for a different payload
    const conflictRes = await fetch(`${baseUrl}/api/v1/poles/POLE-001/commands`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'relay-on-1',
      },
      body: JSON.stringify({ type: 'relay', command: { state: false } }),
    });
    expect(conflictRes.status).toBe(409);

    const cmdCheck = await fetch(`${baseUrl}/api/v1/commands/${relayJson.command.cmd_id}`);
    expect(cmdCheck.status).toBe(200);
    expect(((await cmdCheck.json()) as { command: { status: string } }).command.status).toBe('ACKED');

    const lcdRes = await fetch(`${baseUrl}/api/v1/poles/POLE-001/commands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'lcd', command: { mode: 'text', text: 'STREET OK' } }),
    });
    expect(lcdRes.status).toBe(200);

    await publishSimulatedSample();
    const poleRes = await fetch(`${baseUrl}/api/v1/poles/POLE-001`);
    const poleData = (await poleRes.json()) as {
      pole: { state: { relay: boolean; lcd_text: string } };
    };
    expect(poleData.pole.state.relay).toBe(true);
    expect(poleData.pole.state.lcd_text).toBe('STREET OK');
  });

  test('Command fails with 503 MQTT_UNAVAILABLE when broker disconnected and stores FAILED record', async () => {
    await publishSimulatedSample();
    mqttBridge.connected = false;

    const res = await fetch(`${baseUrl}/api/v1/poles/POLE-001/commands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'relay', command: { state: true } }),
    });
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('MQTT_UNAVAILABLE');

    const historyRes = await fetch(`${baseUrl}/api/v1/poles/POLE-001/commands`);
    const historyBody = (await historyRes.json()) as { commands: Array<{ status: string }> };
    expect(historyBody.commands[0]!.status).toBe('FAILED');
  });

  test('Fault injection -> debounced alert -> acknowledge -> auto-resolve', async () => {
    simPole.injectFault('over_voltage');
    await publishSimulatedSample();
    await publishSimulatedSample();

    const listRes = await fetch(`${baseUrl}/api/v1/alerts?status=OPEN&pole_id=POLE-001`);
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { alerts: Array<{ id: string; type: string }> };
    expect(listBody.alerts).toHaveLength(1);
    expect(listBody.alerts[0]!.type).toBe('OVER_VOLTAGE');

    const alertId = listBody.alerts[0]!.id;
    const ackRes = await fetch(`${baseUrl}/api/v1/alerts/${alertId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'ACKNOWLEDGED' }),
    });
    expect(ackRes.status).toBe(200);

    simPole.injectFault('none');
    await publishSimulatedSample();
    await publishSimulatedSample();

    const resolvedRes = await fetch(`${baseUrl}/api/v1/alerts/${alertId}`);
    expect(((await resolvedRes.json()) as { alert: { status: string } }).alert.status).toBe(
      'RESOLVED',
    );
  });

  test('Standardized HTTP errors: 400 VALIDATION_ERROR on malformed JSON / invalid IDs, 404 NOT_FOUND', async () => {
    const badJsonRes = await fetch(`${baseUrl}/api/v1/poles/POLE-001/commands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    expect(badJsonRes.status).toBe(400);
    expect(((await badJsonRes.json()) as { error: { code: string } }).error.code).toBe(
      'VALIDATION_ERROR',
    );

    const badPoleRes = await fetch(`${baseUrl}/api/v1/poles/-invalid!`);
    expect(badPoleRes.status).toBe(400);

    const badCmdIdRes = await fetch(`${baseUrl}/api/v1/commands/bad$id`);
    expect(badCmdIdRes.status).toBe(400);

    const notFoundPole = await fetch(`${baseUrl}/api/v1/poles/POLE-999`);
    expect(notFoundPole.status).toBe(404);
    expect(((await notFoundPole.json()) as { error: { code: string } }).error.code).toBe('NOT_FOUND');

    const unknownApiRoute = await fetch(`${baseUrl}/api/v1/does-not-exist`);
    expect(unknownApiRoute.status).toBe(404);
    expect(((await unknownApiRoute.json()) as { error: { code: string } }).error.code).toBe(
      'NOT_FOUND',
    );
  });
});
