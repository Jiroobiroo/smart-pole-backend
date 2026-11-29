import express, { Request, Response, NextFunction } from 'express';
import type { Server } from 'http';
import path from 'path';
import swaggerUi from 'swagger-ui-express';
import { DashboardMqttResult, GetHealthUseCase, IDashboardRequestHandler } from '../../application';
import { AppError, IAuthService, ILogger } from '../../domain';
import { authMiddleware } from '../middlewares/authMiddleware';
import {
  apiNoStoreMiddleware,
  securityHeadersMiddleware,
} from '../middlewares/securityMiddleware';

const errorResponse = (description: string) => ({
  description,
  content: {
    'application/json': { schema: { $ref: '#/components/schemas/ApiError' } },
  },
});

const commonErrorResponses = {
  '400': errorResponse('Invalid request data'),
  '401': errorResponse('Authentication required or invalid credentials'),
  '409': errorResponse('Idempotency key or setup state conflict'),
  '404': errorResponse('Requested resource was not found'),
  '503': errorResponse('Database or MQTT broker is unavailable'),
  '500': errorResponse('Unexpected backend error'),
};

const pathId = (name: string, description: string, maxLength = 64) => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'string', minLength: 1, maxLength },
});

const queryParam = (
  name: string,
  description: string,
  schema: Record<string, unknown>,
) => ({ name, in: 'query', required: false, description, schema });

const successfulResponse = (description: string, schema?: Record<string, unknown>) => ({
  description,
  ...(schema
    ? {
        content: {
          'application/json': { schema },
        },
      }
    : {}),
});

const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Smart Pole Backend API',
    version: '1.0.0',
    description:
      'HTTP endpoints expose the existing application use cases for testing and management. The dashboard and device clients can continue using MQTT; commands and telemetry are supported through both interfaces.',
  },
  servers: [{ url: '/' }],
  tags: [
    { name: 'Auth' },
    { name: 'Health' },
    { name: 'Poles' },
    { name: 'Readings' },
    { name: 'Commands' },
    { name: 'Alerts' },
  ],
  security: [{ bearerAuth: [] }],
  paths: {
    '/api/v1/auth/status': {
      get: {
        tags: ['Auth'],
        security: [],
        summary: 'Check whether admin credentials are configured',
        responses: {
          '200': successfulResponse('Auth configuration status'),
        },
      },
    },
    '/api/v1/auth/setup': {
      post: {
        tags: ['Auth'],
        security: [],
        summary: 'Claim initial single-user admin username and password when unconfigured',
        responses: {
          '200': successfulResponse('Admin configured and signed in'),
          ...commonErrorResponses,
        },
      },
    },
    '/api/v1/auth/login': {
      post: {
        tags: ['Auth'],
        security: [],
        summary: 'Authenticate with username and password to obtain a Bearer token',
        responses: {
          '200': successfulResponse('Authenticated session token'),
          ...commonErrorResponses,
        },
      },
    },
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Check backend dependencies',
        description: 'Reports MongoDB and MQTT connectivity. Returns 503 when either is unavailable.',
        responses: {
          '200': successfulResponse('Backend dependencies are available', {
            $ref: '#/components/schemas/Health',
          }),
          '503': successfulResponse('One or more dependencies are unavailable', {
            $ref: '#/components/schemas/Health',
          }),
        },
      },
    },
    '/api/v1/poles': {
      get: {
        tags: ['Poles'],
        summary: 'List poles',
        responses: {
          '200': successfulResponse('Pole list', { $ref: '#/components/schemas/PoleList' }),
          '503': commonErrorResponses['503'],
        },
      },
    },
    '/api/v1/poles/{pole_id}': {
      get: {
        tags: ['Poles'],
        summary: 'Get a pole',
        parameters: [pathId('pole_id', 'Pole identifier')],
        responses: {
          '200': successfulResponse('Pole details', { $ref: '#/components/schemas/PoleResponse' }),
          ...commonErrorResponses,
        },
      },
    },
    '/api/v1/poles/{pole_id}/readings': {
      get: {
        tags: ['Readings'],
        summary: 'List pole readings',
        parameters: [
          pathId('pole_id', 'Pole identifier'),
          queryParam('from', 'Inclusive ISO 8601 start time', { type: 'string', format: 'date-time' }),
          queryParam('to', 'Inclusive ISO 8601 end time', { type: 'string', format: 'date-time' }),
          queryParam('limit', 'Maximum 5000 readings', { type: 'integer', minimum: 1, maximum: 5000 }),
          queryParam('bucket', 'Optional averaging bucket in seconds', {
            type: 'integer',
            minimum: 1,
            maximum: 86400,
          }),
        ],
        responses: {
          '200': successfulResponse('Reading list', {
            $ref: '#/components/schemas/ReadingList',
          }),
          ...commonErrorResponses,
        },
      },
    },
    '/api/v1/poles/{pole_id}/commands': {
      get: {
        tags: ['Commands'],
        summary: 'List commands for a pole',
        parameters: [
          pathId('pole_id', 'Pole identifier'),
          queryParam('limit', 'Maximum 500 commands', { type: 'integer', minimum: 1, maximum: 500 }),
        ],
        responses: {
          '200': successfulResponse('Command list', {
            $ref: '#/components/schemas/CommandList',
          }),
          ...commonErrorResponses,
        },
      },
      post: {
        tags: ['Commands'],
        summary: 'Send a command to a pole',
        description:
          'Persists and publishes the command through the existing application use case. MQTT must be connected. Reuse an Idempotency-Key only when retrying the same request.',
        parameters: [
          pathId('pole_id', 'Pole identifier'),
          {
            name: 'Idempotency-Key',
            in: 'header',
            required: false,
            description:
              'Optional key (1-128 letters, numbers, period, underscore, colon, or hyphen). Reusing it for the same command returns the existing command; using it for a different command returns 409.',
            schema: {
              type: 'string',
              minLength: 1,
              maxLength: 128,
              pattern: '^[A-Za-z0-9._:-]{1,128}$',
            },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/SendCommandRequest' } },
          },
        },
        responses: {
          '200': successfulResponse('Command created and sent', {
            $ref: '#/components/schemas/CommandResponse',
          }),
          ...commonErrorResponses,
        },
      },
    },
    '/api/v1/commands/{command_id}': {
      get: {
        tags: ['Commands'],
        summary: 'Get a command',
        parameters: [pathId('command_id', 'Command identifier', 128)],
        responses: {
          '200': successfulResponse('Command details', {
            $ref: '#/components/schemas/CommandResponse',
          }),
          ...commonErrorResponses,
        },
      },
    },
    '/api/v1/alerts': {
      get: {
        tags: ['Alerts'],
        summary: 'List alerts',
        parameters: [
          queryParam('status', 'Filter by alert status', {
            type: 'string',
            enum: ['OPEN', 'ACKNOWLEDGED', 'RESOLVED'],
          }),
          queryParam('pole_id', 'Filter by pole identifier', {
            type: 'string',
            minLength: 1,
            maxLength: 64,
          }),
          queryParam('limit', 'Maximum 1000 alerts', {
            type: 'integer',
            minimum: 1,
            maximum: 1000,
          }),
        ],
        responses: {
          '200': successfulResponse('Alert list', { $ref: '#/components/schemas/AlertList' }),
          ...commonErrorResponses,
        },
      },
    },
    '/api/v1/alerts/{alert_id}': {
      get: {
        tags: ['Alerts'],
        summary: 'Get an alert',
        parameters: [pathId('alert_id', 'Alert identifier', 128)],
        responses: {
          '200': successfulResponse('Alert details', { $ref: '#/components/schemas/AlertResponse' }),
          ...commonErrorResponses,
        },
      },
      patch: {
        tags: ['Alerts'],
        summary: 'Acknowledge or resolve an alert',
        parameters: [pathId('alert_id', 'Alert identifier', 128)],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateAlertRequest' } },
          },
        },
        responses: {
          '200': successfulResponse('Alert updated', { $ref: '#/components/schemas/AlertResponse' }),
          ...commonErrorResponses,
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      Health: {
        type: 'object',
        required: ['healthy', 'database', 'mqtt', 'timestamp'],
        properties: {
          healthy: { type: 'boolean', example: true },
          database: { type: 'string', enum: ['connected', 'unavailable'] },
          mqtt: { type: 'string', enum: ['connected', 'unavailable'] },
          timestamp: { type: 'string', format: 'date-time' },
        },
      },
      Pole: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          pole_id: { type: 'string' },
          online: { type: 'boolean' },
          status: { type: 'string', enum: ['online', 'offline'] },
          last_seen: { type: 'string', format: 'date-time', nullable: true },
          offline_at: { type: 'string', format: 'date-time', nullable: true },
          created_at: { type: 'string', format: 'date-time' },
          state: { $ref: '#/components/schemas/PoleState' },
        },
      },
      PoleState: {
        type: 'object',
        properties: {
          voltage_v: { type: 'number', nullable: true },
          current_a: { type: 'number', nullable: true },
          power_w: { type: 'number', nullable: true },
          temperature_c: { type: 'number', nullable: true },
          relay: { type: 'boolean' },
          lcd_text: { type: 'string' },
          sensor_errors: { type: 'array', items: { type: 'string' } },
          rssi: { type: 'number', nullable: true },
          fw: { type: 'string', nullable: true },
        },
      },
      Reading: {
        type: 'object',
        properties: {
          ts: { type: 'string', format: 'date-time' },
          pole_id: { type: 'string' },
          voltage_v: { type: 'number', nullable: true },
          current_a: { type: 'number', nullable: true },
          power_w: { type: 'number', nullable: true },
          temperature_c: { type: 'number', nullable: true },
          relay: { type: 'boolean' },
          lcd_text: { type: 'string' },
          sensor_errors: { type: 'array', items: { type: 'string' } },
          rssi: { type: 'number', nullable: true },
          fw: { type: 'string', nullable: true },
        },
      },
      Command: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          cmd_id: { type: 'string' },
          pole_id: { type: 'string' },
          type: { type: 'string', enum: ['relay', 'lcd'] },
          payload: { type: 'object' },
          status: { type: 'string', enum: ['PENDING', 'SENT', 'ACKED', 'FAILED'] },
          created_at: { type: 'string', format: 'date-time' },
          sent_at: { type: 'string', format: 'date-time', nullable: true },
          acked_at: { type: 'string', format: 'date-time', nullable: true },
          detail: { type: 'string', nullable: true },
        },
      },
      Alert: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          pole_id: { type: 'string' },
          type: { type: 'string' },
          severity: { type: 'string', enum: ['low', 'medium', 'high'] },
          message: { type: 'string' },
          value: { type: 'number', nullable: true },
          status: { type: 'string', enum: ['OPEN', 'ACKNOWLEDGED', 'RESOLVED'] },
          source: { type: 'string', enum: ['backend', 'pole'] },
          created_at: { type: 'string', format: 'date-time' },
          acknowledged_at: { type: 'string', format: 'date-time', nullable: true },
          resolved_at: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      PoleList: {
        type: 'object',
        properties: {
          poles: { type: 'array', items: { $ref: '#/components/schemas/Pole' } },
          count: { type: 'integer' },
        },
      },
      PoleResponse: { type: 'object', properties: { pole: { $ref: '#/components/schemas/Pole' } } },
      ReadingList: {
        type: 'object',
        properties: {
          readings: { type: 'array', items: { $ref: '#/components/schemas/Reading' } },
          count: { type: 'integer' },
        },
      },
      CommandList: {
        type: 'object',
        properties: {
          commands: { type: 'array', items: { $ref: '#/components/schemas/Command' } },
          count: { type: 'integer' },
        },
      },
      CommandResponse: {
        type: 'object',
        properties: { command: { $ref: '#/components/schemas/Command' } },
      },
      AlertList: {
        type: 'object',
        properties: {
          alerts: { type: 'array', items: { $ref: '#/components/schemas/Alert' } },
          count: { type: 'integer' },
        },
      },
      AlertResponse: { type: 'object', properties: { alert: { $ref: '#/components/schemas/Alert' } } },
      SendCommandRequest: {
        oneOf: [
          {
            type: 'object',
            required: ['type', 'command'],
            properties: {
              type: { type: 'string', enum: ['relay'] },
              command: {
                type: 'object',
                required: ['state'],
                properties: { state: { type: 'boolean' } },
              },
            },
          },
          {
            type: 'object',
            required: ['type', 'command'],
            properties: {
              type: { type: 'string', enum: ['lcd'] },
              command: {
                oneOf: [
                  {
                    type: 'object',
                    required: ['mode', 'text'],
                    properties: {
                      mode: { type: 'string', enum: ['text'] },
                      text: { type: 'string', minLength: 1, maxLength: 32 },
                    },
                  },
                  {
                    type: 'object',
                    required: ['mode', 'char'],
                    properties: {
                      mode: { type: 'string', enum: ['char'] },
                      char: { type: 'string', minLength: 1, maxLength: 1 },
                    },
                  },
                ],
              },
            },
          },
        ],
      },
      UpdateAlertRequest: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['ACKNOWLEDGED', 'RESOLVED'] },
        },
      },
      ApiError: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
            },
          },
        },
      },
    },
  },
};

type RequestPayload = (request: Request) => unknown;

function sendAction(
  handler: IDashboardRequestHandler,
  action: string,
  payload: RequestPayload,
) {
  return async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await handler.execute(action, payload(request));
      if (result.ok) {
        response.json(result.data);
        return;
      }
      sendErrorResponse(response, result);
    } catch (error) {
      next(error);
    }
  };
}

function sendErrorResponse(response: Response, result: DashboardMqttResult): void {
  const error = result.error;
  if (!error) {
    response.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Unexpected backend error' },
    });
    return;
  }

  const status =
    error.code === 'VALIDATION_ERROR'
      ? 400
      : error.code === 'UNAUTHORIZED'
        ? 401
        : error.code === 'CONFLICT'
          ? 409
          : error.code === 'NOT_FOUND'
            ? 404
            : error.code === 'MQTT_UNAVAILABLE' || error.code === 'DATABASE_UNAVAILABLE'
              ? 503
              : 500;
  response.status(status).json({ error });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createHttpApp(
  getHealth: GetHealthUseCase,
  dashboardRequests: IDashboardRequestHandler,
  logger?: ILogger,
  authService?: IAuthService,
) {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware());
  const dashboardPath = path.resolve(__dirname, '../../../dashboard');
  const mqttBrowserBundle = path.resolve(
    __dirname,
    '../../../node_modules/mqtt/dist/mqtt.min.js',
  );

  app.use('/api', apiNoStoreMiddleware());
  app.use('/health', apiNoStoreMiddleware());
  app.use(express.json({ limit: '16kb' }));

  app.get('/health', async (_request, response, next) => {
    try {
      const health = await getHealth.execute();
      response.status(health.healthy ? 200 : 503).json(health);
    } catch (error) {
      next(error);
    }
  });

  if (authService) {
    app.get('/api/v1/auth/status', async (_request, response, next) => {
      try {
        const status = await authService.getStatus();
        response.json({
          configured: status.configured,
          requires_setup: status.requiresSetup,
          source: status.source,
        });
      } catch (error) {
        next(error);
      }
    });

    app.post('/api/v1/auth/setup', async (request, response, next) => {
      try {
        const body = isRecord(request.body) ? request.body : {};
        const session = await authService.setup(
          body['username'] as string,
          body['password'] as string,
        );
        response.json({
          token: session.token,
          expires_in: session.expiresIn,
          username: session.username,
        });
      } catch (error) {
        next(error);
      }
    });

    app.post('/api/v1/auth/login', async (request, response, next) => {
      try {
        const body = isRecord(request.body) ? request.body : {};
        const session = await authService.login(
          body['username'] as string,
          body['password'] as string,
        );
        response.json({
          token: session.token,
          expires_in: session.expiresIn,
          username: session.username,
        });
      } catch (error) {
        next(error);
      }
    });

    app.use('/api/v1', authMiddleware(authService));
  }

  app.get('/api/v1/poles', sendAction(dashboardRequests, 'poles.list', () => ({})));
  app.get(
    '/api/v1/poles/:pole_id',
    sendAction(dashboardRequests, 'poles.get', request => ({
      pole_id: request.params['pole_id'],
    })),
  );
  app.get(
    '/api/v1/poles/:pole_id/readings',
    sendAction(dashboardRequests, 'readings.list', request => ({
      pole_id: request.params['pole_id'],
      from: request.query['from'],
      to: request.query['to'],
      limit: request.query['limit'],
      bucket: request.query['bucket'],
    })),
  );
  app.get(
    '/api/v1/poles/:pole_id/commands',
    sendAction(dashboardRequests, 'commands.list', request => ({
      pole_id: request.params['pole_id'],
      limit: request.query['limit'],
    })),
  );
  app.post(
    '/api/v1/poles/:pole_id/commands',
    sendAction(dashboardRequests, 'commands.send', request => {
      const body = isRecord(request.body) ? request.body : {};
      return {
        pole_id: request.params['pole_id'],
        type: body['type'],
        command: body['command'],
        idempotency_key: request.get('Idempotency-Key'),
      };
    }),
  );
  app.get(
    '/api/v1/commands/:command_id',
    sendAction(dashboardRequests, 'commands.get', request => ({
      command_id: request.params['command_id'],
    })),
  );
  app.get(
    '/api/v1/alerts',
    sendAction(dashboardRequests, 'alerts.list', request => ({
      status: request.query['status'],
      pole_id: request.query['pole_id'],
      limit: request.query['limit'],
    })),
  );
  app.get(
    '/api/v1/alerts/:alert_id',
    sendAction(dashboardRequests, 'alerts.get', request => ({
      alert_id: request.params['alert_id'],
    })),
  );
  app.patch(
    '/api/v1/alerts/:alert_id',
    sendAction(dashboardRequests, 'alerts.update', request => ({
      alert_id: request.params['alert_id'],
      status: isRecord(request.body) ? request.body['status'] : undefined,
    })),
  );

  app.get('/openapi.json', (_request, response) => {
    response.json(openApiSpec);
  });
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.get('/node_modules/mqtt/dist/mqtt.min.js', (_request, response, next) => {
    response.sendFile(mqttBrowserBundle, error => {
      if (error) next(error);
    });
  });
  app.use(express.static(dashboardPath, { index: false }));
  app.get('/', (_request, response, next) => {
    response.setHeader('Cache-Control', 'no-store');
    response.sendFile(path.join(dashboardPath, 'index.html'), error => {
      if (error) next(error);
    });
  });

  app.use('/api', (_request, response) => {
    response.status(404).json({
      error: { code: 'NOT_FOUND', message: 'API endpoint not found' },
    });
  });

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: Error, _request: Request, response: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
      response.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid JSON request body' },
      });
      return;
    }
    if (err instanceof AppError) {
      sendErrorResponse(response, {
        ok: false,
        error: { code: err.code, message: err.message },
      });
      return;
    }
    logger?.error('Unhandled HTTP error', {
      err: err.message,
      stack: err.stack,
    });
    response.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Unexpected backend error' },
    });
  });

  return app;
}

export function startHttpServer(
  getHealth: GetHealthUseCase,
  dashboardRequests: IDashboardRequestHandler,
  host: string,
  port: number,
  logger: ILogger,
  authService?: IAuthService,
): Promise<Server> {
  const app = createHttpApp(getHealth, dashboardRequests, logger, authService);
  return new Promise((resolve, reject) => {
    const server = app.listen(port, host);
    server.once('listening', () => {
      logger.info('HTTP dashboard, API, health, and Swagger server listening', { host, port });
      resolve(server);
    });
    server.once('error', reject);
  });
}
