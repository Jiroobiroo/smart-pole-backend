// ─────────────────────────────────────────────────────────────────────────────
// Simulator CLI Parser & Interactive Command Handler (Checkpoint 1)
// Pure logic separated from MQTT/readline I/O for deterministic unit testing.
// ─────────────────────────────────────────────────────────────────────────────

import { InjectableFault, PoleModel } from './PoleModel';

export const VALID_FAULTS: readonly InjectableFault[] = [
  'none',
  'over_voltage',
  'under_voltage',
  'overcurrent',
  'overtemperature',
  'lamp_failure',
  'stuck_relay',
  'sensor_fault',
  'local_cutoff',
];

const POLE_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export interface SimulatorCliOptions {
  poleId: string;
  host: string;
  port: number;
  fault: InjectableFault;
  intervalMs: number;
}

function getFlagValue(argv: readonly string[], flag: string): string | undefined {
  const idx = argv.indexOf(flag);
  if (idx === -1) return undefined;
  const val = argv[idx + 1];
  if (!val || val.startsWith('--')) {
    throw new Error(`Missing value for flag ${flag}`);
  }
  return val;
}

export function parseSimulatorCliArgs(
  argv: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): SimulatorCliOptions {
  const poleId = getFlagValue(argv, '--pole') ?? 'POLE-001';
  if (!POLE_ID_REGEX.test(poleId)) {
    throw new Error(`Invalid --pole '${poleId}': must match [A-Za-z0-9][A-Za-z0-9_-]{0,63}`);
  }

  const host = getFlagValue(argv, '--host') ?? (env['MQTT_HOST'] || 'localhost');
  const rawPort = getFlagValue(argv, '--port') ?? (env['MQTT_PORT'] || '1883');
  if (!/^\d+$/.test(rawPort)) {
    throw new Error(`Invalid --port '${rawPort}': must be an integer between 1 and 65535`);
  }
  const port = parseInt(rawPort, 10);
  if (port < 1 || port > 65535) {
    throw new Error(`Invalid --port '${rawPort}': must be between 1 and 65535`);
  }

  const rawFault = (getFlagValue(argv, '--fault') ?? 'none') as InjectableFault;
  if (!VALID_FAULTS.includes(rawFault)) {
    throw new Error(`Invalid --fault '${rawFault}'. Valid values: ${VALID_FAULTS.join(', ')}`);
  }

  const rawInterval = getFlagValue(argv, '--interval') ?? '2000';
  if (!/^\d+$/.test(rawInterval)) {
    throw new Error(`Invalid --interval '${rawInterval}': must be an integer >= 100 ms`);
  }
  const intervalMs = parseInt(rawInterval, 10);
  if (intervalMs < 100 || intervalMs > 300_000) {
    throw new Error(`Invalid --interval '${rawInterval}': must be between 100 and 300000 ms`);
  }

  return { poleId, host, port, fault: rawFault, intervalMs };
}

export interface InteractiveCommandOutcome {
  action: 'fault' | 'relay' | 'lcd' | 'quit' | 'noop' | 'error';
  message: string;
}

export function executeSimulatorCommand(
  line: string,
  model: PoleModel,
): InteractiveCommandOutcome {
  const trimmed = line.trim();
  if (!trimmed) return { action: 'noop', message: '' };

  const [cmd, ...rest] = trimmed.split(/\s+/);
  const arg = rest.join(' ');

  if (cmd === 'fault') {
    const fault = (arg || 'none') as InjectableFault;
    if (!VALID_FAULTS.includes(fault)) {
      return {
        action: 'error',
        message: `Unknown fault '${fault}'. Valid: ${VALID_FAULTS.join(', ')}`,
      };
    }
    model.injectFault(fault);
    return { action: 'fault', message: `Injected fault: ${model.activeFault}` };
  }

  if (cmd === 'relay') {
    if (arg !== 'on' && arg !== 'off') {
      return { action: 'error', message: "Usage: relay <on|off>" };
    }
    model.relay = arg === 'on';
    if (!model.relay) model.safetyLatched = false;
    return { action: 'relay', message: `Relay manually set: ${model.relay}` };
  }

  if (cmd === 'lcd') {
    if (!arg) {
      return { action: 'error', message: 'Usage: lcd <text>' };
    }
    model.lcdText = arg.slice(0, 32);
    return { action: 'lcd', message: `LCD set: "${model.lcdText}"` };
  }

  if (cmd === 'quit' || cmd === 'exit') {
    return { action: 'quit', message: 'Shutting down simulator' };
  }

  return {
    action: 'error',
    message: `Unknown command '${cmd}'. Use: fault, relay, lcd, quit`,
  };
}
