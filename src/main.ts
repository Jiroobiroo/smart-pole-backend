// ─────────────────────────────────────────────────────────────────────────────
// main.ts – Composition Root
// Wires every layer together and starts the application.
// This is the ONLY place that knows about concrete implementations.
// ─────────────────────────────────────────────────────────────────────────────

import * as net from 'net';
import {
  IAlertRepository,
  IAuthCredentialStore,
  ICommandRepository,
  IDatabaseHealthChecker,
  IPoleRepository,
  IReadingRepository,
  ALL_FAULT_RULES,
} from './domain';
import {
  AcknowledgeCommandUseCase,
  DetectOfflinePolesUseCase,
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
  TimeoutStaleCommandsUseCase,
  UpdateAlertUseCase,
} from './application';
import { loadConfig } from './infrastructure/config/config';
import { CompositeLogger, ConsoleLogger, RotatingFileLogger } from './shared/logger/Logger';
import { MongoConnection } from './infrastructure/database/MongoConnection';
import { MongoPoleRepository } from './infrastructure/repositories/MongoPoleRepository';
import { MongoReadingRepository } from './infrastructure/repositories/MongoReadingRepository';
import { MongoCommandRepository } from './infrastructure/repositories/MongoCommandRepository';
import { MongoAlertRepository } from './infrastructure/repositories/MongoAlertRepository';
import {
  InMemoryAlertRepository,
  InMemoryCommandRepository,
  InMemoryHealthChecker,
  InMemoryPoleRepository,
  InMemoryReadingRepository,
} from './infrastructure/repositories/InMemoryRepositories';
import { InMemoryDebounceTracker } from './infrastructure/services/InMemoryDebounceTracker';
import {
  InMemoryAuthCredentialStore,
  SingleUserAuthService,
} from './infrastructure/services/SingleUserAuthService';
import { MongoAuthCredentialStore } from './infrastructure/repositories/MongoAuthCredentialStore';
import { MonitorService } from './infrastructure/services/MonitorService';
import { SmartPoleMqttClient } from './infrastructure/mqtt/SmartPoleMqttClient';
import {
  DelegatingMqttPublisher,
  InProcessMqttAdapter,
} from './infrastructure/mqtt/InProcessMqttAdapter';
import { DashboardMqttController } from './presentation/mqtt/DashboardMqttController';
import { startHttpServer } from './presentation/http/HttpServer';

function isTcpPortReachable(host: string, port: number, timeoutMs = 400): Promise<boolean> {
  return new Promise(resolve => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    const finish = (reachable: boolean): void => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(reachable);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

function parseMongoTcpEndpoint(uri: string): { host: string; port: number } | null {
  if (!uri.startsWith('mongodb://')) return null;
  try {
    const parsed = new URL(uri);
    if (!parsed.hostname) return null;
    return { host: parsed.hostname, port: parsed.port ? Number(parsed.port) : 27017 };
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  // ── 1. Config & Logger ─────────────────────────────────────────────────────
  const config = loadConfig();
  const logger = new CompositeLogger([
    new ConsoleLogger(config.logLevel),
    new RotatingFileLogger(config.logFile, config.logLevel, 1024 * 1024, 3),
  ]);

  logger.info('Smart Pole Backend starting…', {
    env: config.nodeEnv,
    storageMode: config.storageMode,
  });

  // ── 2. Storage (MongoDB or In-Memory fallback for demo/testing) ────────────
  const createInMemoryStorage = () => ({
    poleRepo: new InMemoryPoleRepository() as IPoleRepository,
    readingRepo: new InMemoryReadingRepository() as IReadingRepository,
    commandRepo: new InMemoryCommandRepository() as ICommandRepository,
    alertRepo: new InMemoryAlertRepository() as IAlertRepository,
    authCredentialStore: new InMemoryAuthCredentialStore() as IAuthCredentialStore,
    dbHealth: new InMemoryHealthChecker() as IDatabaseHealthChecker,
    closeDb: async (): Promise<void> => undefined,
  });



  let storage = createInMemoryStorage();

  if (config.storageMode === 'memory') {
    logger.warn('Running with IN-MEMORY storage (STORAGE_MODE=memory)');
  } else {
    const mongoEndpoint = parseMongoTcpEndpoint(config.mongoUri);
    const mongoReachable = mongoEndpoint
      ? await isTcpPortReachable(mongoEndpoint.host, mongoEndpoint.port)
      : true;

    if (!mongoReachable) {
      logger.warn('MongoDB unreachable — running with IN-MEMORY storage', {
        host: mongoEndpoint?.host,
        port: mongoEndpoint?.port,
      });
    } else {
      const mongo = new MongoConnection(config.mongoUri, config.mongoDbName, logger);
      try {
        await mongo.connect();
        const mongoPoleRepo = new MongoPoleRepository(mongo);
        const mongoReadingRepo = new MongoReadingRepository(mongo, logger);
        const mongoCommandRepo = new MongoCommandRepository(mongo);
        const mongoAlertRepo = new MongoAlertRepository(mongo);
        const mongoAuthStore = new MongoAuthCredentialStore(mongo);

        await mongoReadingRepo.ensureCollection(config.readingsTtlDays);
        await mongoCommandRepo.ensureIndexes();
        await mongoAlertRepo.ensureIndexes();

        storage = {
          poleRepo: mongoPoleRepo,
          readingRepo: mongoReadingRepo,
          commandRepo: mongoCommandRepo,
          alertRepo: mongoAlertRepo,
          authCredentialStore: mongoAuthStore,
          dbHealth: mongo,
          closeDb: () => mongo.disconnect(),
        };
      } catch (err) {
        logger.warn('MongoDB unavailable — falling back to IN-MEMORY storage', {
          err: err instanceof Error ? err.message : String(err),
        });
        await mongo.disconnect().catch(() => undefined);
      }
    }
  }

  const {
    poleRepo,
    readingRepo,
    commandRepo,
    alertRepo,
    authCredentialStore,
    dbHealth,
    closeDb,
  } = storage;
  
  const authService = new SingleUserAuthService(config.auth, authCredentialStore);

  // ── 3. Domain & Application Use Cases ──────────────────────────────────────
  const debounceTracker = new InMemoryDebounceTracker();

  const ingestTelemetry = new IngestTelemetryUseCase(
    poleRepo,
    readingRepo,
    alertRepo,
    debounceTracker,
    config.faultConfig,
    config.debounceSamples,
    logger,
    ALL_FAULT_RULES,
  );
  const handlePoleStatus = new HandlePoleStatusUseCase(poleRepo, alertRepo, logger);
  const handleLocalAlert = new HandleLocalAlertUseCase(alertRepo, logger);
  const acknowledgeCommand = new AcknowledgeCommandUseCase(commandRepo, logger);
  const timeoutCommands = new TimeoutStaleCommandsUseCase(
    commandRepo,
    config.commandAckTimeoutSeconds,
    logger,
  );
  const detectOfflinePoles = new DetectOfflinePolesUseCase(
    poleRepo,
    alertRepo,
    config.offlineTimeoutSeconds,
    logger,
  );

  // ── 4. MQTT Client (with in-process fallback when broker unavailable) ──────
  const mqttClient = new SmartPoleMqttClient(
    {
      host: config.mqttHost,
      port: config.mqttPort,
      username: config.mqttUsername || undefined,
      password: config.mqttPassword || undefined,
      clientId: config.mqttClientId,
      keepAlive: config.mqttKeepAlive,
      reconnectPeriod: config.mqttReconnectPeriod,
    },
    logger,
    ingestTelemetry,
    handlePoleStatus,
    handleLocalAlert,
    acknowledgeCommand,
  );
  const mqttPublisher = new DelegatingMqttPublisher(mqttClient);
  const inProcessMqtt = new InProcessMqttAdapter(mqttClient, logger);

  // ── 5. Query & Command Use Cases ───────────────────────────────────────────
  const getHealth = new GetHealthUseCase(dbHealth, mqttPublisher);
  const sendCommand = new SendCommandUseCase(poleRepo, commandRepo, mqttPublisher, logger);
  const getPoles = new GetPolesUseCase(poleRepo);
  const getPole = new GetPoleUseCase(poleRepo);
  const getReadings = new GetReadingsUseCase(poleRepo, readingRepo);
  const getAlerts = new GetAlertsUseCase(alertRepo);
  const getAlert = new GetAlertUseCase(alertRepo);
  const updateAlert = new UpdateAlertUseCase(alertRepo, logger);
  const getCommands = new GetCommandsUseCase(commandRepo);
  const getCommand = new GetCommandUseCase(commandRepo);

  // ── 6. Shared dashboard request handling for MQTT and HTTP ─────────────────
  const dashboardRequestHandler = new DashboardMqttController(
    getHealth,
    getPoles,
    getPole,
    getReadings,
    sendCommand,
    getCommands,
    getCommand,
    getAlerts,
    getAlert,
    updateAlert,
    logger,
  );
  mqttClient.setDashboardRequestHandler(dashboardRequestHandler);
  mqttClient.setAuthService(authService);
  const mqttReachable = await isTcpPortReachable(config.mqttHost, config.mqttPort);
  let mqttFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  if (mqttReachable) {
    mqttClient.connect();
    mqttFallbackTimer = setTimeout(() => {
      if (!mqttClient.isConnected()) {
        void mqttClient.disconnect();
        mqttPublisher.setDelegate(inProcessMqtt);
        inProcessMqtt.start();
      }
    }, 1500);
    mqttFallbackTimer.unref?.();
  } else {
    mqttPublisher.setDelegate(inProcessMqtt);
    inProcessMqtt.start();
  }

  // ── 7. Background Monitor ──────────────────────────────────────────────────
  const monitor = new MonitorService(timeoutCommands, detectOfflinePoles, 5000, logger);
  monitor.start();

  const httpHost = process.env['HOST'] || process.env['HTTP_HOST'] || '0.0.0.0';
  const httpPort = Number(process.env['PORT'] || config.httpPort || 3000);
  const httpServer = await startHttpServer(
    getHealth,
    dashboardRequestHandler,
    httpHost,
    httpPort,
    logger,
    authService,
  );
  logger.info('Backend ready; MQTT and HTTP adapters are available');

  // ── 9. Graceful Shutdown & Crash Triage ────────────────────────────────────
  let shuttingDown = false;
  const shutdown = async (signal: string, exitCode = 0): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`Received ${signal} – shutting down…`);
    const forceExitTimer = setTimeout(() => {
      logger.error('Graceful shutdown timed out after 5s – forcing exit');
      process.exit(1);
    }, 5000);
    forceExitTimer.unref();

    if (mqttFallbackTimer) clearTimeout(mqttFallbackTimer);
    inProcessMqtt.stop();
    monitor.stop();
    httpServer.closeAllConnections?.();
    await new Promise<void>(resolve => {
      httpServer.close(err => {
        if (err) logger.warn('HTTP server close error', { err: err.message });
        resolve();
      });
    });
    await mqttClient.disconnect();
    await closeDb();
    clearTimeout(forceExitTimer);
    logger.info('Shutdown complete');
    process.exit(exitCode);
  };

  process.on('unhandledRejection', reason => {
    logger.error('Unhandled promise rejection', {
      err: reason instanceof Error ? reason.message : String(reason),
      stack: reason instanceof Error ? reason.stack : undefined,
    });
  });

  process.on('uncaughtException', err => {
    logger.error('Uncaught exception – shutting down', {
      err: err.message,
      stack: err.stack,
    });
    void shutdown('uncaughtException', 1);
  });

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch(err => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
