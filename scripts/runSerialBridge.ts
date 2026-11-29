/**
 * Serial Bridge Starter Script
 * Run with: npx tsx scripts/runSerialBridge.ts
 */

import mqtt from 'mqtt';
import { SerialBridge } from '../src/infrastructure/serial/SerialBridge';
import { ILogger } from '../src/domain/services/ILogger';
import { IMqttPublisher } from '../src/domain/services/IMqttPublisher';

// ==================== CONFIGURATION ====================
const CONFIG = {
  serialPort: 'COM8',
  baudRate: 9600,
  poleId: 'POLE-001',
  mqttBroker: 'mqtt://localhost:1884',
};

console.log('═══════════════════════════════════════════════════════');
console.log('  SERIAL BRIDGE (TypeScript)');
console.log('═══════════════════════════════════════════════════════');
console.log(`  Serial Port: ${CONFIG.serialPort}`);
console.log(`  Baud Rate:   ${CONFIG.baudRate}`);
console.log(`  MQTT Broker: ${CONFIG.mqttBroker}`);
console.log(`  Pole ID:     ${CONFIG.poleId}`);
console.log('═══════════════════════════════════════════════════════\n');

// ==================== LOGGER IMPLEMENTATION ====================
const logger: ILogger = {
  info: (message: string) => console.log(`[INFO] ${message}`),
  warn: (message: string) => console.warn(`[WARN] ${message}`),
  error: (message: string) => console.error(`[ERROR] ${message}`),
  debug: (message: string) => console.log(`[DEBUG] ${message}`),
};

// ==================== MQTT CLIENT ====================
logger.info(`Connecting to MQTT broker at ${CONFIG.mqttBroker}...`);

const mqttClient = mqtt.connect(CONFIG.mqttBroker, {
  clientId: `serial-bridge-${CONFIG.poleId}-${Date.now()}`,
  will: {
    topic: `poles/${CONFIG.poleId}/status`,
    payload: Buffer.from('offline'),
    qos: 1,
    retain: true,
  },
});

// ==================== MQTT PUBLISHER IMPLEMENTATION ====================
const mqttPublisher: IMqttPublisher = {
  publish: (topic: string, payload: string, opts?: { retain?: boolean }): Promise<void> => {
    return new Promise((resolve, reject) => {
      mqttClient.publish(topic, payload, opts ?? {}, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  },

  subscribe: (topic: string, callback: (payload: string) => void): void => {
    mqttClient.subscribe(topic, (err) => {
      if (err) {
        logger.error(`Failed to subscribe to ${topic}: ${err.message}`);
      }
    });

    mqttClient.on('message', (receivedTopic, message) => {
      if (receivedTopic === topic) {
        callback(message.toString());
      }
    });
  },

  unsubscribe: (topic: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      mqttClient.unsubscribe(topic, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  },
};

// ==================== MQTT EVENT HANDLERS ====================
mqttClient.on('connect', async () => {
  logger.info('✅ Connected to MQTT broker');

  try {
    // Create and start the serial bridge
    const bridge = new SerialBridge(
      {
        portPath: CONFIG.serialPort,
        baudRate: CONFIG.baudRate,
        poleId: CONFIG.poleId,
        enabled: true,
      },
      mqttPublisher,
      logger
    );

    await bridge.start();
    
    logger.info('🚀 Serial bridge is running! Press Ctrl+C to stop.\n');

  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error(`Failed to start serial bridge: ${message}`);
    process.exit(1);
  }
});

mqttClient.on('error', (err) => {
  logger.error(`MQTT error: ${err.message}`);
});

mqttClient.on('close', () => {
  logger.info('MQTT connection closed');
});

mqttClient.on('reconnect', () => {
  logger.info('Reconnecting to MQTT broker...');
});

// ==================== GRACEFUL SHUTDOWN ====================
let isShuttingDown = false;

process.on('SIGINT', async () => {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log('\n\n[INFO] 🛑 Shutting down gracefully...');

  try {
    // Publish offline status
    await mqttPublisher.publish(`poles/${CONFIG.poleId}/status`, 'offline', { retain: true });
    logger.info('Published offline status');

    // Close MQTT connection
    mqttClient.end(false, {}, () => {
      logger.info('✅ MQTT disconnected');
      logger.info('Goodbye! 👋\n');
      process.exit(0);
    });

    // Force exit after 3 seconds
    setTimeout(() => {
      logger.error('Forced exit (graceful shutdown timeout)');
      process.exit(1);
    }, 3000);

  } catch (error) {
    logger.error(`Error during shutdown: ${error}`);
    process.exit(1);
  }
});

// ==================== UNHANDLED ERRORS ====================
process.on('unhandledRejection', (reason, promise) => {
  logger.error(`Unhandled Rejection at: ${promise}, reason: ${reason}`);
  process.exit(1);
});

process.on('uncaughtException', (error) => {
  logger.error(`Uncaught Exception: ${error.message}`);
  process.exit(1);
});
