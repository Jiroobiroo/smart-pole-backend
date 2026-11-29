// ─────────────────────────────────────────────────────────────────────────────
// Infrastructure: MQTT Client
// Wraps the mqtt library and implements IMqttPublisher.
// Handles connection, reconnect, subscriptions, validation, and message dispatch.
// ─────────────────────────────────────────────────────────────────────────────

import * as mqttLib from 'mqtt';
import { AppError, IAuthService, ILogger, IMqttPublisher, ValidationError } from '../../domain';
import { MqttTopics } from '../../shared/mqtt/MqttTopics';
import { parseTelemetry, parseAck, parseLocalAlert } from '../../shared/validators/telemetryValidator';
import { validatePoleId } from '../../shared/validators/commandValidator';
import { IngestTelemetryUseCase } from '../../application/use-cases/IngestTelemetry.usecase';
import { HandlePoleStatusUseCase } from '../../application/use-cases/HandlePoleStatus.usecase';
import { HandleLocalAlertUseCase } from '../../application/use-cases/HandleLocalAlert.usecase';
import { AcknowledgeCommandUseCase } from '../../application/use-cases/AcknowledgeCommand.usecase';
import { IDashboardRequestHandler } from '../../application';

export interface MqttClientConfig {
  host: string;
  port: number;
  username?: string;
  password?: string;
  clientId: string;
  keepAlive: number;
  reconnectPeriod: number;
}

export class SmartPoleMqttClient implements IMqttPublisher {
  private client: mqttLib.MqttClient | null = null;
  private _connected = false;
  private dashboardRequestHandler: IDashboardRequestHandler | null = null;
  private authService: IAuthService | null = null;

  constructor(
    private readonly config: MqttClientConfig,
    private readonly logger: ILogger,
    private readonly ingestTelemetry: IngestTelemetryUseCase,
    private readonly handlePoleStatus: HandlePoleStatusUseCase,
    private readonly handleLocalAlert: HandleLocalAlertUseCase,
    private readonly acknowledgeCommand: AcknowledgeCommandUseCase,
  ) {}

  connect(): void {
    const url = `mqtt://${this.config.host}:${this.config.port}`;
    this.client = mqttLib.connect(url, {
      clientId: this.config.clientId,
      username: this.config.username || undefined,
      password: this.config.password || undefined,
      keepalive: this.config.keepAlive,
      reconnectPeriod: this.config.reconnectPeriod,
      clean: true,
    });

    this.client.on('connect', () => {
      this._connected = true;
      this.logger.info('MQTT connected', { broker: url });
      this.subscribe();
    });

    this.client.on('reconnect', () => {
      this.logger.info('MQTT reconnecting…');
    });

    this.client.on('offline', () => {
      this._connected = false;
      this.logger.warn('MQTT offline');
    });

    this.client.on('close', () => {
      this._connected = false;
    });

    this.client.on('error', err => {
      this.logger.error('MQTT error', { err: err.message });
    });

    this.client.on('message', (topic, message) => {
      this.dispatch(topic, message).catch(err =>
        this.logger.error('Error dispatching MQTT message (handler survived)', {
          topic,
          err: err instanceof Error ? err.message : String(err),
        }),
      );
    });
  }

  disconnect(): Promise<void> {
    return new Promise(resolve => {
      this._connected = false;
      if (!this.client) return resolve();
      this.client.end(false, () => resolve());
    });
  }

  isConnected(): boolean {
    return this._connected;
  }

  setDashboardRequestHandler(handler: IDashboardRequestHandler): void {
    this.dashboardRequestHandler = handler;
  }

  setAuthService(authService: IAuthService): void {
    this.authService = authService;
  }

  async publish(topic: string, payload: string | Buffer, qos: 0 | 1 | 2 = 1): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.client || !this._connected) {
        return reject(new Error('MQTT client not connected'));
      }
      this.client.publish(topic, payload, { qos }, err => {
        if (err) return reject(err);
        resolve();
      });
    });
  }

  private subscribe(): void {
    if (!this.client) return;
    const topics = [
      MqttTopics.TELEMETRY_WILDCARD,
      MqttTopics.STATUS_WILDCARD,
      MqttTopics.LOCAL_ALERT_WILDCARD,
      MqttTopics.ACK_WILDCARD,
      MqttTopics.DASHBOARD_REQUEST_WILDCARD,
    ];
    this.client.subscribe(topics, { qos: 1 }, err => {
      if (err) this.logger.error('Subscribe failed', { err: err.message });
      else this.logger.info('Subscribed to pole topics', { topics });
    });
  }

  /** Public for deterministic unit/integration testing without a live broker */
  async dispatch(topic: string, raw: Buffer): Promise<void> {
    const dashboardParts = topic.split('/');
    if (
      dashboardParts.length === 3 &&
      dashboardParts[0] === MqttTopics.DASHBOARD_PREFIX &&
      dashboardParts[2] === 'request'
    ) {
      await this.dispatchDashboardRequest(dashboardParts[1]!, raw);
      return;
    }

    const rawPoleId = MqttTopics.parsePoleId(topic);
    if (!rawPoleId) return;

    let poleId: string;
    try {
      poleId = validatePoleId(rawPoleId);
    } catch (err) {
      this.logger.warn('Invalid pole ID in MQTT topic', { topic, err: String(err) });
      return;
    }

    const receivedAt = new Date();

    if (topic === MqttTopics.telemetry(poleId)) {
      const parsed = this.safeJsonParse(raw, topic);
      if (!parsed) return;
      let payload;
      try {
        payload = parseTelemetry(parsed);
      } catch (err) {
        if (!(err instanceof ValidationError)) throw err;
        this.logger.warn('Invalid telemetry payload', { topic, err: err.message });
        return;
      }
      await this.ingestTelemetry.execute({ poleId, payload, receivedAt });
      return;
    }

    if (topic === MqttTopics.status(poleId)) {
      const status = parsePoleStatus(raw.toString());
      if (!status) {
        this.logger.warn('Invalid status payload', { topic, status: raw.toString() });
        return;
      }
      await this.handlePoleStatus.execute({ poleId, status, receivedAt });
      return;
    }

    if (topic === MqttTopics.localAlert(poleId)) {
      const parsed = this.safeJsonParse(raw, topic);
      if (!parsed) return;
      let alert;
      try {
        alert = parseLocalAlert(parsed);
      } catch (err) {
        if (!(err instanceof ValidationError)) throw err;
        this.logger.warn('Invalid local alert payload', { topic, err: err.message });
        return;
      }
      await this.handleLocalAlert.execute({ poleId, ...alert, receivedAt });
      return;
    }

    if (topic === MqttTopics.ack(poleId)) {
      const parsed = this.safeJsonParse(raw, topic);
      if (!parsed) return;
      let ack;
      try {
        ack = parseAck(parsed);
      } catch (err) {
        if (!(err instanceof ValidationError)) throw err;
        this.logger.warn('Invalid ack message', { topic, err: err.message });
        return;
      }
      await this.acknowledgeCommand.execute(ack);
    }
  }

  private async dispatchDashboardRequest(clientId: string, raw: Buffer): Promise<void> {
    if (!/^[A-Za-z0-9_-]{1,48}$/.test(clientId)) {
      this.logger.warn('Invalid dashboard client ID in MQTT topic', { clientId });
      return;
    }

    const request = this.safeJsonParse(raw, MqttTopics.dashboardRequest(clientId));
    if (!request) return;
    const requestId = request['request_id'];
    if (
      typeof requestId !== 'string' ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(requestId) ||
      !this.dashboardRequestHandler
    ) {
      this.logger.warn('Invalid or unhandled dashboard MQTT request', { clientId });
      return;
    }

    if (this.authService) {
      const token = typeof request['token'] === 'string' ? request['token'] : '';
      try {
        await this.authService.verifyToken(token);
      } catch (err) {
        const errorPayload =
          err instanceof AppError
            ? { code: err.code, message: err.message }
            : { code: 'UNAUTHORIZED', message: 'Authentication required' };
        await this.publish(
          MqttTopics.dashboardResponse(clientId),
          JSON.stringify({ request_id: requestId, ok: false, error: errorPayload }),
          1,
        );
        return;
      }
    }

    const result = await this.dashboardRequestHandler.execute(
      request['action'],
      request['payload'] ?? {},
    );
    await this.publish(
      MqttTopics.dashboardResponse(clientId),
      JSON.stringify({ request_id: requestId, ...result }),
      1,
    );
  }

  private safeJsonParse(raw: Buffer, topic: string): Record<string, unknown> | null {
    try {
      const parsed: unknown = JSON.parse(raw.toString());
      if (!isRecord(parsed)) {
        this.logger.warn('Expected JSON object in MQTT message', { topic });
        return null;
      }
      return parsed;
    } catch {
      this.logger.warn('Malformed JSON in MQTT message', { topic });
      return null;
    }
  }

}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parsePoleStatus(raw: string): 'online' | 'offline' | null {
  const text = raw.trim().toLowerCase();
  if (text === 'online' || text === 'offline') return text;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || typeof parsed['status'] !== 'string') return null;
    const status = parsed['status'].trim().toLowerCase();
    if (status === 'online' || status === 'offline') return status;
  } catch {
    return null;
  }
  return null;
}
