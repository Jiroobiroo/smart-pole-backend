import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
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
import {
  InMemoryAuthCredentialStore,
  SingleUserAuthService,
} from '../../infrastructure/services/SingleUserAuthService';
import { DashboardMqttController } from '../../presentation/mqtt/DashboardMqttController';
import { createHttpApp } from '../../presentation/http/HttpServer';
import { ConsoleLogger } from '../../shared/logger/Logger';

describe('Single-user authentication', () => {
  let server: Server;
  let baseUrl: string;
  let authService: SingleUserAuthService;

  function buildServer(envPassword = ''): Promise<void> {
    const logger = new ConsoleLogger('error');
    const poleRepo = new InMemoryPoleRepository();
    const readingRepo = new InMemoryReadingRepository();
    const commandRepo = new InMemoryCommandRepository();
    const alertRepo = new InMemoryAlertRepository();
    const healthChecker = new InMemoryHealthChecker();
    const mqttPublisher = { isConnected: () => true, publish: async () => undefined };
    const getHealth = new GetHealthUseCase(healthChecker, mqttPublisher);
    const controller = new DashboardMqttController(
      getHealth,
      new GetPolesUseCase(poleRepo),
      new GetPoleUseCase(poleRepo),
      new GetReadingsUseCase(poleRepo, readingRepo),
      new SendCommandUseCase(poleRepo, commandRepo, mqttPublisher, logger),
      new GetCommandsUseCase(commandRepo),
      new GetCommandUseCase(commandRepo),
      new GetAlertsUseCase(alertRepo),
      new GetAlertUseCase(alertRepo),
      new UpdateAlertUseCase(alertRepo, logger),
      logger,
    );

    authService = new SingleUserAuthService(
      {
        username: 'admin',
        password: envPassword,
        tokenTtlSeconds: 3600,
      },
      new InMemoryAuthCredentialStore(),
    );

    server = createServer(createHttpApp(getHealth, controller, logger, authService));
    return new Promise<void>(resolve => {
      server.listen(0, '127.0.0.1', () => {
        const address = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  }

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => {
      server.close(err => (err ? reject(err) : resolve()));
    });
  });

  test('requires first-run setup when AUTH_PASSWORD is unset, locks after claim, and protects API routes', async () => {
    await buildServer('');

    const statusBefore = await fetch(`${baseUrl}/api/v1/auth/status`);
    expect(statusBefore.status).toBe(200);
    await expect(statusBefore.json()).resolves.toMatchObject({
      configured: false,
      requires_setup: true,
      source: 'none',
    });

    const unauthRes = await fetch(`${baseUrl}/api/v1/poles`);
    expect(unauthRes.status).toBe(401);

    const setupRes = await fetch(`${baseUrl}/api/v1/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'poleadmin', password: 'StrongPassword123' }),
    });
    expect(setupRes.status).toBe(200);
    const setupBody = (await setupRes.json()) as { token: string; username: string };
    expect(setupBody.username).toBe('poleadmin');
    expect(setupBody.token.split('.')).toHaveLength(3);

    // Second setup attempt must be rejected
    const secondSetup = await fetch(`${baseUrl}/api/v1/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'attacker', password: 'OtherPassword123' }),
    });
    expect(secondSetup.status).toBe(409);

    // Protected route succeeds with Bearer token
    const authedPoles = await fetch(`${baseUrl}/api/v1/poles`, {
      headers: { Authorization: `Bearer ${setupBody.token}` },
    });
    expect(authedPoles.status).toBe(200);

    // Tampered token fails with 401
    const tampered = await fetch(`${baseUrl}/api/v1/poles`, {
      headers: { Authorization: `Bearer ${setupBody.token}tamper` },
    });
    expect(tampered.status).toBe(401);

    // Bad login fails, valid login succeeds
    const badLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'poleadmin', password: 'WrongPassword' }),
    });
    expect(badLogin.status).toBe(401);

    const goodLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'poleadmin', password: 'StrongPassword123' }),
    });
    expect(goodLogin.status).toBe(200);
  });

  test('uses environment credentials when AUTH_PASSWORD is configured and disables setup', async () => {
    await buildServer('EnvSecretPass99');

    const status = await fetch(`${baseUrl}/api/v1/auth/status`);
    await expect(status.json()).resolves.toMatchObject({
      configured: true,
      requires_setup: false,
      source: 'env',
    });

    const setupRes = await fetch(`${baseUrl}/api/v1/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'AnotherPassword1' }),
    });
    expect(setupRes.status).toBe(409);

    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'EnvSecretPass99' }),
    });
    expect(loginRes.status).toBe(200);
    const { token } = (await loginRes.json()) as { token: string };

    const polesRes = await fetch(`${baseUrl}/api/v1/poles`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(polesRes.status).toBe(200);
  });
});
