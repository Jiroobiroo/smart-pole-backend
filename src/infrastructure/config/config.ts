// ─────────────────────────────────────────────────────────────────────────────
// Infrastructure: Config
// Loads and validates all environment variables at startup.
// Invalid values throw immediately with a clear message (fail-fast).
// ─────────────────────────────────────────────────────────────────────────────

import * as dotenv from 'dotenv';
import { FaultConfig, LogLevel } from '../../domain';

dotenv.config();

const VALID_LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error'];
const VALID_STORAGE_MODES = ['mongo', 'memory'] as const;
export type StorageMode = (typeof VALID_STORAGE_MODES)[number];

function getStr(env: NodeJS.ProcessEnv, key: string, fallback: string): string {
  const val = env[key];
  return val !== undefined && val !== '' ? val : fallback;
}

function getInt(env: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const val = env[key];
  if (val === undefined || val === '') return fallback;
  if (!/^-?\d+$/.test(val.trim())) {
    throw new Error(`Config error: ${key} must be an integer, got '${val}'`);
  }
  const parsed = Number(val.trim());
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`Config error: ${key} must be a safe integer, got '${val}'`);
  }
  return parsed;
}

function getFloat(env: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const val = env[key];
  if (val === undefined || val === '') return fallback;
  const n = Number(val.trim());
  if (!Number.isFinite(n)) {
    throw new Error(`Config error: ${key} must be a finite number, got '${val}'`);
  }
  return n;
}

export interface AppConfig {
  nodeEnv: string;
  storageMode: StorageMode;
  httpHost: string;
  httpPort: number;

  mongoUri: string;
  mongoDbName: string;
  readingsTtlDays: number;

  mqttHost: string;
  mqttPort: number;
  mqttUsername: string;
  mqttPassword: string;
  mqttClientId: string;
  mqttKeepAlive: number;
  mqttReconnectPeriod: number;

  serialBridge: {
    enabled: boolean;
    portPath: string;
    baudRate: number;
    poleId: string;
  };

  faultConfig: FaultConfig;
  debounceSamples: number;
  offlineTimeoutSeconds: number;
  commandAckTimeoutSeconds: number;

  logLevel: LogLevel;
  logFile: string;

  auth: {
    username: string;
    password: string;
    tokenSecret: string;
    tokenTtlSeconds: number;
  };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const storageMode = getStr(env, 'STORAGE_MODE', 'mongo') as StorageMode;
  if (!VALID_STORAGE_MODES.includes(storageMode)) {
    throw new Error(`Config error: STORAGE_MODE must be 'mongo' or 'memory', got '${storageMode}'`);
  }

  const httpPort = getInt(env, 'HTTP_PORT', 3000);
  if (httpPort < 1 || httpPort > 65535) {
    throw new Error(`Config error: HTTP_PORT must be between 1 and 65535, got ${httpPort}`);
  }

  const readingsTtlDays = getInt(env, 'READINGS_TTL_DAYS', 90);
  if (readingsTtlDays < 1) {
    throw new Error(`Config error: READINGS_TTL_DAYS must be >= 1, got ${readingsTtlDays}`);
  }

  const mqttPort = getInt(env, 'MQTT_PORT', 1883);
  if (mqttPort < 1 || mqttPort > 65535) {
    throw new Error(`Config error: MQTT_PORT must be between 1 and 65535, got ${mqttPort}`);
  }
  const mqttKeepAlive = getInt(env, 'MQTT_KEEP_ALIVE', 60);
  if (mqttKeepAlive < 1) {
    throw new Error(`Config error: MQTT_KEEP_ALIVE must be >= 1, got ${mqttKeepAlive}`);
  }
  const mqttReconnectPeriod = getInt(env, 'MQTT_RECONNECT_PERIOD', 5000);
  if (mqttReconnectPeriod < 0) {
    throw new Error(`Config error: MQTT_RECONNECT_PERIOD must be >= 0, got ${mqttReconnectPeriod}`);
  }

  const voltageMax = getFloat(env, 'VOLTAGE_MAX', 220);
  const voltageMin = getFloat(env, 'VOLTAGE_MIN', 180);
  if (voltageMin <= 0 || voltageMin >= voltageMax) {
    throw new Error(
      `Config error: require 0 < VOLTAGE_MIN (${voltageMin}) < VOLTAGE_MAX (${voltageMax})`,
    );
  }

  const currentMax = getFloat(env, 'CURRENT_MAX', 4);
  if (currentMax <= 0) {
    throw new Error(`Config error: CURRENT_MAX must be > 0, got ${currentMax}`);
  }

  const temperatureMax = getFloat(env, 'TEMPERATURE_MAX', 70);
  if (temperatureMax <= 0) {
    throw new Error(`Config error: TEMPERATURE_MAX must be > 0, got ${temperatureMax}`);
  }
  const lampCurrentFloor = getFloat(env, 'LAMP_CURRENT_FLOOR', 0.05);
  if (lampCurrentFloor < 0) {
    throw new Error(`Config error: LAMP_CURRENT_FLOOR must be >= 0, got ${lampCurrentFloor}`);
  }

  const debounceSamples = getInt(env, 'DEBOUNCE_SAMPLES', 3);
  if (debounceSamples < 1) {
    throw new Error(`Config error: DEBOUNCE_SAMPLES must be >= 1, got ${debounceSamples}`);
  }

  const offlineTimeoutSeconds = getInt(env, 'OFFLINE_TIMEOUT_SECONDS', 15);
  if (offlineTimeoutSeconds < 1) {
    throw new Error(
      `Config error: OFFLINE_TIMEOUT_SECONDS must be >= 1, got ${offlineTimeoutSeconds}`,
    );
  }

  const commandAckTimeoutSeconds = getInt(env, 'COMMAND_ACK_TIMEOUT_SECONDS', 10);
  if (commandAckTimeoutSeconds < 1) {
    throw new Error(
      `Config error: COMMAND_ACK_TIMEOUT_SECONDS must be >= 1, got ${commandAckTimeoutSeconds}`,
    );
  }

  const logLevel = getStr(env, 'LOG_LEVEL', 'info') as LogLevel;
  if (!VALID_LOG_LEVELS.includes(logLevel)) {
    throw new Error(
      `Config error: LOG_LEVEL must be one of ${VALID_LOG_LEVELS.join(', ')}, got '${logLevel}'`,
    );
  }

  // Serial Bridge Configuration
  const serialEnabled = getStr(env, 'SERIAL_BRIDGE_ENABLED', 'false').toLowerCase() === 'true';
  const serialBaudRate = getInt(env, 'SERIAL_BAUD_RATE', 115200);
  if (serialBaudRate < 1) {
    throw new Error(`Config error: SERIAL_BAUD_RATE must be >= 1, got ${serialBaudRate}`);
  }

  const authTokenTtlSeconds = getInt(env, 'AUTH_TOKEN_TTL_SECONDS', 86400);
  if (authTokenTtlSeconds < 60) {
    throw new Error(
      `Config error: AUTH_TOKEN_TTL_SECONDS must be >= 60, got ${authTokenTtlSeconds}`,
    );
  }

  return {
    nodeEnv: getStr(env, 'NODE_ENV', 'development'),
    storageMode,
    httpHost: getStr(env, 'HTTP_HOST', '127.0.0.1'),
    httpPort,

    mongoUri: getStr(env, 'MONGO_URI', 'mongodb://localhost:27017'),
    mongoDbName: getStr(env, 'MONGO_DB_NAME', 'smart_pole'),
    readingsTtlDays,

    mqttHost: getStr(env, 'MQTT_HOST', 'localhost'),
    mqttPort,
    mqttUsername: getStr(env, 'MQTT_USERNAME', ''),
    mqttPassword: getStr(env, 'MQTT_PASSWORD', ''),
    mqttClientId: getStr(env, 'MQTT_CLIENT_ID', 'smart-pole-backend'),
    mqttKeepAlive,
    mqttReconnectPeriod,

    serialBridge: {
      enabled: serialEnabled,
      portPath: getStr(env, 'SERIAL_PORT', 'COM3'),
      baudRate: serialBaudRate,
      poleId: getStr(env, 'SERIAL_POLE_ID', 'POLE-001'),
    },

    faultConfig: {
      voltageMax,
      voltageMin,
      currentMax,
      temperatureMax,
      lampCurrentFloor,
    },
    debounceSamples,
    offlineTimeoutSeconds,
    commandAckTimeoutSeconds,

    logLevel,
    logFile: getStr(env, 'LOG_FILE', 'logs/smart_pole.log'),

    auth: {
      username: getStr(env, 'AUTH_USERNAME', 'admin'),
      password: getStr(env, 'AUTH_PASSWORD', ''),
      tokenSecret: getStr(env, 'AUTH_TOKEN_SECRET', ''),
      tokenTtlSeconds: authTokenTtlSeconds,
    },
  };
}
