// ─────────────────────────────────────────────────────────────────────────────
// Application Use Case: IngestTelemetry
// Processes a telemetry message from a pole:
//   1. Upserts pole state (marking online & resolving POLE_OFFLINE if needed)
//   2. Persists reading
//   3. Evaluates injected fault rules with debouncing (Open/Closed Principle)
//   4. Opens / auto-resolves active backend alerts
// ─────────────────────────────────────────────────────────────────────────────

import {
  IPoleRepository,
  IReadingRepository,
  IAlertRepository,
  IDebounceTracker,
  ILogger,
  TelemetryPayload,
  FaultConfig,
  FaultRule,
  ALL_FAULT_RULES,
  evaluateFaults,
  Reading,
  createPole,
} from '../../domain';
import { openAlertIfNotActive, resolveActiveAlertIfExists } from '../services/AlertLifecycleHelper';

export interface IngestTelemetryInput {
  poleId: string;
  payload: TelemetryPayload;
  receivedAt: Date;
}

export class IngestTelemetryUseCase {
  constructor(
    private readonly poleRepo: IPoleRepository,
    private readonly readingRepo: IReadingRepository,
    private readonly alertRepo: IAlertRepository,
    private readonly debounce: IDebounceTracker,
    private readonly faultConfig: FaultConfig,
    private readonly debounceSamples: number,
    private readonly logger: ILogger,
    private readonly rules: readonly FaultRule[] = ALL_FAULT_RULES,
  ) {}

  async execute(input: IngestTelemetryInput): Promise<void> {
    const { poleId, payload, receivedAt } = input;

    // 1. Upsert pole
    let pole = await this.poleRepo.findById(poleId);
    if (!pole) {
      pole = createPole(poleId);
      this.logger.info(`New pole registered: ${poleId}`);
    }

    const wasOffline = pole.status === 'offline';
    pole.status = 'online';
    pole.lastSeen = receivedAt;
    pole.offlineAt = null;

    const powerW =
      payload.powerW !== null
        ? payload.powerW
        : +(payload.voltageV * payload.currentA).toFixed(2);

    pole.state = {
      voltageV: payload.voltageV,
      currentA: payload.currentA,
      powerW,
      temperatureC: payload.temperatureC,
      relay: payload.relay,
      lcdText: payload.lcdText,
      sensorErrors: payload.sensorErrors,
      rssi: payload.rssi,
      firmware: payload.firmware,
    };

    await this.poleRepo.upsert(pole);

    if (wasOffline) {
      await resolveActiveAlertIfExists(this.alertRepo, this.logger, poleId, 'POLE_OFFLINE', receivedAt);
    }

    // 2. Persist reading
    const reading: Reading = {
      ts: receivedAt,
      poleId,
      voltageV: payload.voltageV,
      currentA: payload.currentA,
      powerW,
      temperatureC: payload.temperatureC,
      relay: payload.relay,
      lcdText: payload.lcdText,
      sensorErrors: payload.sensorErrors,
      rssi: payload.rssi,
      firmware: payload.firmware,
    };
    await this.readingRepo.insert(reading);

    // 3. Evaluate all configured fault rules (OCP: derived from injected rules)
    const triggeredFaults = evaluateFaults(payload, this.faultConfig, this.rules);
    const triggeredByType = new Map(triggeredFaults.map(f => [f.type, f]));

    for (const rule of this.rules) {
      const fault = triggeredByType.get(rule.type);
      if (fault) {
        const hits = this.debounce.hit(poleId, rule.type);
        if (hits >= this.debounceSamples) {
          await openAlertIfNotActive(this.alertRepo, this.logger, {
            poleId,
            type: fault.type,
            severity: fault.severity,
            message: fault.message,
            value: fault.value,
            source: 'backend',
            createdAt: receivedAt,
          });
        }
      } else {
        const clears = this.debounce.clear(poleId, rule.type);
        if (clears >= this.debounceSamples) {
          const resolved = await resolveActiveAlertIfExists(
            this.alertRepo,
            this.logger,
            poleId,
            rule.type,
            receivedAt,
          );
          if (resolved) {
            this.debounce.reset(poleId, rule.type);
          }
        }
      }
    }
  }
}
