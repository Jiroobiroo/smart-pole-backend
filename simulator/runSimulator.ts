// ─────────────────────────────────────────────────────────────────────────────
// Simulator CLI Runner
// Simulates an ESP32 Smart Pole connecting over MQTT with LWT, telemetry
// every 2 seconds, command acknowledgements, and interactive fault injection.
// ─────────────────────────────────────────────────────────────────────────────

import * as mqtt from 'mqtt';
import * as readline from 'readline';
import * as dotenv from 'dotenv';
import { PoleModel } from './PoleModel';
import { executeSimulatorCommand, parseSimulatorCliArgs, VALID_FAULTS } from './cliParser';

dotenv.config();

let options;
try {
  options = parseSimulatorCliArgs(process.argv.slice(2), process.env);
} catch (err) {
  console.error(`[SIM] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}

const { poleId, host, port, fault: initialFault, intervalMs } = options;

const model = new PoleModel(poleId);
model.injectFault(initialFault);

const statusTopic = `poles/${poleId}/status`;
const telemetryTopic = `poles/${poleId}/telemetry`;
const localAlertTopic = `poles/${poleId}/alerts/local`;
const ackTopic = `poles/${poleId}/cmd/ack`;
const cmdRelayTopic = `poles/${poleId}/cmd/relay`;
const cmdLcdTopic = `poles/${poleId}/cmd/lcd`;

const client = mqtt.connect(`mqtt://${host}:${port}`, {
  clientId: `sim-${poleId}-${Math.floor(Math.random() * 10000)}`,
  clean: true,
  reconnectPeriod: 5000,
  will: {
    topic: statusTopic,
    payload: Buffer.from('offline'),
    qos: 1,
    retain: true,
  },
});

client.on('connect', () => {
  console.log(`[SIM:${poleId}] Connected to mqtt://${host}:${port}`);
  client.publish(statusTopic, 'online', { qos: 1, retain: true });
  client.subscribe([cmdRelayTopic, cmdLcdTopic], { qos: 1 }, err => {
    if (err) console.error(`[SIM:${poleId}] Subscribe error:`, err.message);
    else console.log(`[SIM:${poleId}] Subscribed to ${cmdRelayTopic}, ${cmdLcdTopic}`);
  });
});

client.on('message', (topic, message) => {
  try {
    const parsed = JSON.parse(message.toString()) as Record<string, unknown>;
    if (topic === cmdRelayTopic) {
      const res = model.handleRelayCommand(parsed);
      client.publish(ackTopic, JSON.stringify(res.ack), { qos: 0 });
      console.log(`[SIM:${poleId}] Relay cmd ->`, res.ack);
    } else if (topic === cmdLcdTopic) {
      const res = model.handleLcdCommand(parsed);
      client.publish(ackTopic, JSON.stringify(res.ack), { qos: 0 });
      console.log(`[SIM:${poleId}] LCD cmd ->`, res.ack);
    }
  } catch (err) {
    console.warn(`[SIM:${poleId}] Invalid command JSON:`, err);
  }
});

client.on('error', err => {
  console.error(`[SIM:${poleId}] MQTT error:`, err.message);
});

const timer = setInterval(() => {
  if (!client.connected) return;
  const { telemetry, localAlert } = model.sampleTelemetry();
  client.publish(telemetryTopic, JSON.stringify(telemetry), { qos: 0 });
  if (localAlert) {
    client.publish(localAlertTopic, JSON.stringify(localAlert), { qos: 0 });
    console.warn(`[SIM:${poleId}] Local alert published:`, localAlert);
  }
}, intervalMs);

console.log(
  `[SIM:${poleId}] Commands: fault <${VALID_FAULTS.join('|')}>, relay <on|off>, lcd <text>, quit`,
);

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.on('line', line => {
  const outcome = executeSimulatorCommand(line, model);
  if (outcome.action === 'quit') {
    shutdown();
    return;
  }
  if (outcome.action === 'error') {
    console.warn(`[SIM:${poleId}] ${outcome.message}`);
  } else if (outcome.message) {
    console.log(`[SIM:${poleId}] ${outcome.message}`);
  }
});

function shutdown(): void {
  clearInterval(timer);
  rl.close();
  client.publish(statusTopic, 'offline', { qos: 1, retain: true }, () => {
    client.end(false, () => process.exit(0));
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
