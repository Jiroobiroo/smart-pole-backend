// ─────────────────────────────────────────────────────────────────────────────
// Simulator: PoleModel
// Reproduces an ESP32 smart pole unit, including local safety cut-off and
// injectable faults (Design Doc §1, §6, §13). Pure TypeScript, zero I/O.
// ─────────────────────────────────────────────────────────────────────────────

export type InjectableFault =
  | 'none'
  | 'over_voltage'
  | 'under_voltage'
  | 'overcurrent'
  | 'overtemperature'
  | 'lamp_failure'
  | 'stuck_relay'
  | 'sensor_fault'
  | 'local_cutoff';

export interface SimulatedTelemetry {
  voltage_v: number;
  current_a: number;
  power_w: number;
  temperature_c: number | null;
  relay: boolean;
  lcd_text: string;
  sensor_errors: string[];
  rssi: number;
  fw: string;
}

export interface LocalCutoffEvent {
  type: 'LOCAL_CUTOFF';
  severity: 'high';
  message: string;
  value: number;
}

export interface CommandResult {
  ack: { cmd_id: string; result: 'ok' | 'error'; detail?: string };
  localAlert?: LocalCutoffEvent;
}

export class PoleModel {
  public relay = false;
  public lcdText = '';
  public activeFault: InjectableFault = 'none';
  public safetyLatched = false;
  private readonly firmware = '1.0.0-sim';
  private readonly tempCutoffC = 70;
  private readonly currentCutoffA = 4;

  constructor(public readonly poleId: string) {}

  injectFault(fault: InjectableFault): void {
    this.activeFault = fault;
    if (fault !== 'local_cutoff' && fault !== 'overtemperature' && fault !== 'overcurrent') {
      this.safetyLatched = false;
    }
  }

  sampleTelemetry(): { telemetry: SimulatedTelemetry; localAlert?: LocalCutoffEvent } {
    let voltage = 230 + (Math.random() - 0.5) * 2;
    let current = this.relay ? 0.43 + (Math.random() - 0.5) * 0.04 : 0;
    let temperature: number | null = 38.5 + (Math.random() - 0.5) * 1.2;
    const sensorErrors: string[] = [];
    let localAlert: LocalCutoffEvent | undefined;

    switch (this.activeFault) {
      case 'over_voltage':
        voltage = 262.4;
        break;
      case 'under_voltage':
        voltage = 182.0;
        break;
      case 'overcurrent':
        current = 5.2;
        break;
      case 'overtemperature':
        temperature = 78.5;
        break;
      case 'lamp_failure':
        if (this.relay) current = 0.01;
        break;
      case 'stuck_relay':
        if (!this.relay) current = 0.45;
        break;
      case 'sensor_fault':
        temperature = null;
        sensorErrors.push('temperature');
        break;
      case 'local_cutoff':
        temperature = 82.0;
        break;
      case 'none':
      default:
        break;
    }

    // Local safety protection runs regardless of network (Design Doc §6, §16)
    if (this.relay && ((temperature !== null && temperature > this.tempCutoffC) || current > this.currentCutoffA)) {
      this.relay = false;
      this.safetyLatched = true;
      current = 0;
      const reason =
        temperature !== null && temperature > this.tempCutoffC
          ? `Overtemperature cut-off (${temperature.toFixed(1)} C)`
          : `Overcurrent cut-off (${current.toFixed(2)} A)`;
      localAlert = {
        type: 'LOCAL_CUTOFF',
        severity: 'high',
        message: reason,
        value: temperature !== null && temperature > this.tempCutoffC ? +temperature.toFixed(1) : +current.toFixed(2),
      };
    }

    const v = +voltage.toFixed(2);
    const c = +current.toFixed(2);
    const p = +(v * c).toFixed(2);

    return {
      telemetry: {
        voltage_v: v,
        current_a: c,
        power_w: p,
        temperature_c: temperature !== null ? +temperature.toFixed(1) : null,
        relay: this.relay,
        lcd_text: this.lcdText,
        sensor_errors: sensorErrors,
        rssi: -62,
        fw: this.firmware,
      },
      localAlert,
    };
  }

  handleRelayCommand(raw: Record<string, unknown>): CommandResult {
    const cmdId = String(raw['cmd_id'] ?? '');
    const state = raw['state'];

    if (!cmdId || typeof state !== 'boolean') {
      return {
        ack: { cmd_id: cmdId, result: 'error', detail: 'invalid relay command payload' },
      };
    }

    if (state && (this.safetyLatched || this.activeFault === 'local_cutoff' || this.activeFault === 'overtemperature' || this.activeFault === 'overcurrent')) {
      return {
        ack: { cmd_id: cmdId, result: 'error', detail: 'safety cut-off still active' },
      };
    }

    this.relay = state;
    if (!state) this.safetyLatched = false;
    return { ack: { cmd_id: cmdId, result: 'ok' } };
  }

  handleLcdCommand(raw: Record<string, unknown>): CommandResult {
    const cmdId = String(raw['cmd_id'] ?? '');
    const mode = raw['mode'];

    if (!cmdId || (mode !== 'text' && mode !== 'char')) {
      return {
        ack: { cmd_id: cmdId, result: 'error', detail: 'invalid lcd command payload' },
      };
    }

    if (mode === 'text') {
      const text = raw['text'];
      if (typeof text !== 'string' || text.length === 0) {
        return { ack: { cmd_id: cmdId, result: 'error', detail: 'missing text' } };
      }
      this.lcdText = text.slice(0, 32);
      return { ack: { cmd_id: cmdId, result: 'ok' } };
    }

    const ch = raw['char'];
    if (typeof ch !== 'string' || ch.length !== 1) {
      return { ack: { cmd_id: cmdId, result: 'error', detail: 'char must be 1 character' } };
    }
    this.lcdText = (this.lcdText + ch).slice(-32);
    return { ack: { cmd_id: cmdId, result: 'ok' } };
  }
}
