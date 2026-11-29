// ─────────────────────────────────────────────────────────────────────────────
// Infrastructure: In-Process MQTT Adapter & Pole Simulator Fallback
// Used when no external MQTT broker (Mosquitto) is reachable in the runtime.
// Implements IMqttPublisher and dispatches simulated pole telemetry & ACKs
// directly through SmartPoleMqttClient.dispatch().
// ─────────────────────────────────────────────────────────────────────────────

import { ILogger, IMqttPublisher } from '../../domain';
import { MqttTopics } from '../../shared/mqtt/MqttTopics';
import { SmartPoleMqttClient } from './SmartPoleMqttClient';

interface SimulatedPoleState {
  poleId: string;
  relay: boolean;
  lcdText: string;
  firmware: string;
}

export class InProcessMqttAdapter implements IMqttPublisher {
  private readonly poles = new Map<string, SimulatedPoleState>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private active = false;

  constructor(
    private readonly dispatcher: SmartPoleMqttClient,
    private readonly logger: ILogger,
    poleIds: readonly string[] = ['POLE-001'],
    private readonly intervalMs = 2000,
  ) {
    poleIds.forEach((poleId, index) => {
      this.poles.set(poleId, {
        poleId,
        relay: index === 0,
        lcdText: index === 0 ? 'STREET OK' : 'STANDBY',
        firmware: '1.0.0-sim',
      });
    });
  }

  start(): void {
    if (this.active) return;
    this.active = true;
    this.logger.warn('External MQTT broker unavailable — running in-process MQTT pole simulator');

    for (const pole of this.poles.values()) {
      void this.dispatcher.dispatch(MqttTopics.status(pole.poleId), Buffer.from('online'));
      void this.emitTelemetry(pole);
    }

    this.timer = setInterval(() => {
      for (const pole of this.poles.values()) {
        void this.emitTelemetry(pole);
      }
    }, this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    this.active = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  isConnected(): boolean {
    return this.active;
  }

  async publish(topic: string, payload: string | Buffer): Promise<void> {
    if (!this.active) {
      throw new Error('In-process MQTT adapter is not active');
    }

    const parts = topic.split('/');
    if (parts.length === 4 && parts[0] === MqttTopics.PREFIX && parts[2] === 'cmd') {
      const poleId = parts[1];
      const cmdType = parts[3];
      if (!poleId) return;
      const pole = this.poles.get(poleId);
      if (!pole) return;

      const parsed = JSON.parse(payload.toString()) as Record<string, unknown>;
      const cmdId = String(parsed['cmd_id'] ?? '');
      let ack: { cmd_id: string; result: 'ok' | 'error'; detail?: string };

      if (cmdType === 'relay') {
        const state = parsed['state'];
        if (!cmdId || typeof state !== 'boolean') {
          ack = { cmd_id: cmdId, result: 'error', detail: 'invalid relay command payload' };
        } else {
          pole.relay = state;
          ack = { cmd_id: cmdId, result: 'ok' };
        }
      } else if (cmdType === 'lcd') {
        const mode = parsed['mode'];
        if (!cmdId || (mode !== 'text' && mode !== 'char')) {
          ack = { cmd_id: cmdId, result: 'error', detail: 'invalid lcd command payload' };
        } else if (mode === 'text') {
          const text = parsed['text'];
          if (typeof text !== 'string' || text.length === 0) {
            ack = { cmd_id: cmdId, result: 'error', detail: 'missing text' };
          } else {
            pole.lcdText = text.slice(0, 32);
            ack = { cmd_id: cmdId, result: 'ok' };
          }
        } else {
          const ch = parsed['char'];
          if (typeof ch !== 'string' || ch.length !== 1) {
            ack = { cmd_id: cmdId, result: 'error', detail: 'char must be 1 character' };
          } else {
            pole.lcdText = (pole.lcdText + ch).slice(-32);
            ack = { cmd_id: cmdId, result: 'ok' };
          }
        }
      } else {
        return;
      }

      await this.dispatcher.dispatch(MqttTopics.ack(poleId), Buffer.from(JSON.stringify(ack)));
      if (ack.result === 'ok') {
        await this.emitTelemetry(pole);
      }
    }
  }

  private async emitTelemetry(pole: SimulatedPoleState): Promise<void> {
    const voltage = +(230 + (Math.random() - 0.5) * 2).toFixed(2);
    const current = +(pole.relay ? 0.43 + (Math.random() - 0.5) * 0.04 : 0).toFixed(2);
    const power = +(voltage * current).toFixed(2);
    const temperature = +(38.5 + (Math.random() - 0.5) * 1.2).toFixed(1);

    const telemetry = {
      voltage_v: voltage,
      current_a: current,
      power_w: power,
      temperature_c: temperature,
      relay: pole.relay,
      lcd_text: pole.lcdText,
      sensor_errors: [] as string[],
      rssi: -62,
      fw: pole.firmware,
    };

    try {
      await this.dispatcher.dispatch(
        MqttTopics.telemetry(pole.poleId),
        Buffer.from(JSON.stringify(telemetry)),
      );
    } catch (err) {
      this.logger.warn('In-process telemetry dispatch error', {
        poleId: pole.poleId,
        err: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

export class DelegatingMqttPublisher implements IMqttPublisher {
  constructor(private delegate: IMqttPublisher) {}

  setDelegate(delegate: IMqttPublisher): void {
    this.delegate = delegate;
  }

  isConnected(): boolean {
    return this.delegate.isConnected();
  }

  publish(topic: string, payload: string | Buffer, qos?: 0 | 1 | 2): Promise<void> {
    return this.delegate.publish(topic, payload, qos);
  }
}
