// ─────────────────────────────────────────────────────────────────────────────
// Application Use Case: GetHealth
// Depends strictly on Domain ports (DIP).
// ─────────────────────────────────────────────────────────────────────────────

import { IDatabaseHealthChecker, IMqttPublisher } from '../../domain';

export interface HealthResult {
  healthy: boolean;
  database: 'connected' | 'unavailable';
  mqtt: 'connected' | 'unavailable';
  timestamp: string;
}

export class GetHealthUseCase {
  constructor(
    private readonly dbHealth: IDatabaseHealthChecker,
    private readonly mqtt: IMqttPublisher,
  ) {}

  async execute(): Promise<HealthResult> {
    const dbOk = await this.dbHealth.ping();
    const mqttOk = this.mqtt.isConnected();

    return {
      healthy: dbOk && mqttOk,
      database: dbOk ? 'connected' : 'unavailable',
      mqtt: mqttOk ? 'connected' : 'unavailable',
      timestamp: new Date().toISOString(),
    };
  }
}
