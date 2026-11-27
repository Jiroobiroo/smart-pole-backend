import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { DashboardMqttResult, GetHealthUseCase, IDashboardRequestHandler } from '../../application';
import { InMemoryHealthChecker } from '../../infrastructure/repositories/InMemoryRepositories';
import { createHttpApp } from '../../presentation/http/HttpServer';

describe('HTTP support server', () => {
  let server: Server;
  let baseUrl: string;
  let lastAction: unknown;
  let lastPayload: unknown;

  beforeAll(async () => {
    const health = new GetHealthUseCase(new InMemoryHealthChecker(), {
      isConnected: () => true,
      publish: async () => undefined,
    });
    const requestHandler: IDashboardRequestHandler = {
      execute: async (action, payload): Promise<DashboardMqttResult> => {
        lastAction = action;
        lastPayload = payload;
        if (
          action === 'commands.send' &&
          (payload as { idempotency_key?: string }).idempotency_key === 'conflict'
        ) {
          return {
            ok: false,
            error: { code: 'CONFLICT', message: 'Idempotency key conflict' },
          };
        }
        if (action === 'poles.get') {
          return {
            ok: false,
            error: { code: 'NOT_FOUND', message: "Pole with id 'missing' not found" },
          };
        }
        return { ok: true, data: { accepted: true } };
      },
    };
    server = createServer(createHttpApp(health, requestHandler));
    await new Promise<void>(resolve => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => {
      server.close(error => (error ? reject(error) : resolve()));
    });
  });

  test('serves the dashboard at the root', async () => {
    const response = await fetch(baseUrl);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('Smart Pole Monitoring &amp; Control');
  });

  test('returns dependency health and exposes Swagger UI for the backend API', async () => {
    const healthResponse = await fetch(`${baseUrl}/health`);
    expect(healthResponse.status).toBe(200);
    await expect(healthResponse.json()).resolves.toMatchObject({
      healthy: true,
      database: 'connected',
      mqtt: 'connected',
    });

    const docsResponse = await fetch(`${baseUrl}/api-docs/`);
    expect(docsResponse.status).toBe(200);
    expect(await docsResponse.text()).toContain('Swagger UI');

    const specResponse = await fetch(`${baseUrl}/openapi.json`);
    const spec = (await specResponse.json()) as { paths: Record<string, unknown> };
    expect(Object.keys(spec.paths)).toEqual(
      expect.arrayContaining([
        '/health',
        '/api/v1/poles',
        '/api/v1/poles/{pole_id}',
        '/api/v1/poles/{pole_id}/readings',
        '/api/v1/poles/{pole_id}/commands',
        '/api/v1/commands/{command_id}',
        '/api/v1/alerts',
        '/api/v1/alerts/{alert_id}',
      ]),
    );
  });

  test('routes HTTP API requests to the existing MQTT dashboard use cases', async () => {
    const readingsResponse = await fetch(
      `${baseUrl}/api/v1/poles/POLE-001/readings?limit=5&bucket=60`,
    );
    expect(readingsResponse.status).toBe(200);
    expect(lastAction).toBe('readings.list');
    expect(lastPayload).toMatchObject({
      pole_id: 'POLE-001',
      limit: '5',
      bucket: '60',
    });

    const commandResponse = await fetch(`${baseUrl}/api/v1/poles/POLE-001/commands`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'Idempotency-Key': 'relay-on-request-1',
      },
      body: JSON.stringify({ type: 'relay', command: { state: true } }),
    });
    expect(commandResponse.status).toBe(200);
    expect(lastAction).toBe('commands.send');
    expect(lastPayload).toMatchObject({
      pole_id: 'POLE-001',
      type: 'relay',
      command: { state: true },
      idempotency_key: 'relay-on-request-1',
    });

    const missingPoleResponse = await fetch(`${baseUrl}/api/v1/poles/missing`);
    expect(missingPoleResponse.status).toBe(404);
    expect(await missingPoleResponse.json()).toMatchObject({
      error: { code: 'NOT_FOUND' },
    });
  });

  test('returns HTTP 409 when a command idempotency key conflicts', async () => {
    const response = await fetch(`${baseUrl}/api/v1/poles/POLE-001/commands`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'Idempotency-Key': 'conflict',
      },
      body: JSON.stringify({ type: 'relay', command: { state: true } }),
    });

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'CONFLICT' },
    });
  });

  test('serves the MQTT browser client required by the dashboard', async () => {
    const response = await fetch(`${baseUrl}/node_modules/mqtt/dist/mqtt.min.js`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('javascript');
  });
});
