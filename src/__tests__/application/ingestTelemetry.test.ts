// ─────────────────────────────────────────────────────────────────────────────
// Tests: IngestTelemetry use case (with mocked/in-memory repos)
// ─────────────────────────────────────────────────────────────────────────────

import { IngestTelemetryUseCase } from '../../application/use-cases/IngestTelemetry.usecase';
import { FaultConfig, TelemetryPayload } from '../../domain';
import {
  InMemoryAlertRepository,
  InMemoryPoleRepository,
  InMemoryReadingRepository,
} from '../../infrastructure/repositories/InMemoryRepositories';
import { InMemoryDebounceTracker } from '../../infrastructure/services/InMemoryDebounceTracker';
import { ConsoleLogger } from '../../shared/logger/Logger';

function goodTelemetry(): TelemetryPayload {
  return {
    voltageV: 210,
    currentA: 1,
    powerW: 210,
    temperatureC: 40,
    relay: true,
    lcdText: '',
    sensorErrors: [],
    rssi: -60,
    firmware: '1.0',
  };
}

const cfg: FaultConfig = {
  voltageMax: 220,
  voltageMin: 180,
  currentMax: 4,
  temperatureMax: 70,
  lampCurrentFloor: 0.05,
};

function makeUseCase(debounceSamples = 3) {
  const poleRepo = new InMemoryPoleRepository();
  const readingRepo = new InMemoryReadingRepository();
  const alertRepo = new InMemoryAlertRepository();
  const debounce = new InMemoryDebounceTracker();
  const logger = new ConsoleLogger('error');

  const uc = new IngestTelemetryUseCase(
    poleRepo,
    readingRepo,
    alertRepo,
    debounce,
    cfg,
    debounceSamples,
    logger,
  );
  return { uc, poleRepo, readingRepo, alertRepo };
}

describe('IngestTelemetryUseCase', () => {
  test('creates a new pole on first telemetry', async () => {
    const { uc, poleRepo } = makeUseCase();
    await uc.execute({ poleId: 'P1', payload: goodTelemetry(), receivedAt: new Date() });
    const pole = await poleRepo.findById('P1');
    expect(pole).not.toBeNull();
    expect(pole!.status).toBe('online');
  });

  test('persists a reading', async () => {
    const { uc, readingRepo } = makeUseCase();
    await uc.execute({ poleId: 'P1', payload: goodTelemetry(), receivedAt: new Date() });
    const readings = await readingRepo.query({ poleId: 'P1' });
    expect(readings).toHaveLength(1);
    expect(readings[0]!.voltageV).toBe(210);
  });

  test('opens an alert only after DEBOUNCE_SAMPLES consecutive hits', async () => {
    const { uc, alertRepo } = makeUseCase(3);
    const bad = { ...goodTelemetry(), voltageV: 260 };

    await uc.execute({ poleId: 'P1', payload: bad, receivedAt: new Date() });
    await uc.execute({ poleId: 'P1', payload: bad, receivedAt: new Date() });
    expect(await alertRepo.query({})).toHaveLength(0);

    await uc.execute({ poleId: 'P1', payload: bad, receivedAt: new Date() });
    const alerts = await alertRepo.query({});
    expect(alerts.some(a => a.type === 'OVER_VOLTAGE' && a.status === 'OPEN')).toBe(true);
  });

  test('does not duplicate alerts of the same type even if acknowledged', async () => {
    const { uc, alertRepo } = makeUseCase(1);
    const bad = { ...goodTelemetry(), voltageV: 260 };
    await uc.execute({ poleId: 'P1', payload: bad, receivedAt: new Date() });
    const first = (await alertRepo.query({}))[0]!;
    await alertRepo.updateStatus(first.id, 'ACKNOWLEDGED', { acknowledgedAt: new Date() });

    await uc.execute({ poleId: 'P1', payload: bad, receivedAt: new Date() });
    const all = (await alertRepo.query({})).filter(a => a.type === 'OVER_VOLTAGE');
    expect(all).toHaveLength(1);
  });

  test('auto-resolves an alert after DEBOUNCE_SAMPLES consecutive clear samples', async () => {
    const { uc, alertRepo } = makeUseCase(2);
    const bad = { ...goodTelemetry(), voltageV: 260 };
    await uc.execute({ poleId: 'P1', payload: bad, receivedAt: new Date() });
    await uc.execute({ poleId: 'P1', payload: bad, receivedAt: new Date() });
    expect((await alertRepo.query({ status: 'OPEN' })).length).toBe(1);

    await uc.execute({ poleId: 'P1', payload: goodTelemetry(), receivedAt: new Date() });
    expect((await alertRepo.query({ status: 'OPEN' })).length).toBe(1);

    await uc.execute({ poleId: 'P1', payload: goodTelemetry(), receivedAt: new Date() });
    expect((await alertRepo.query({ status: 'OPEN' })).length).toBe(0);
    expect((await alertRepo.query({ status: 'RESOLVED' })).length).toBe(1);
  });

  test('resolves active POLE_OFFLINE alert when telemetry resumes', async () => {
    const { uc, poleRepo, alertRepo } = makeUseCase(1);
    await poleRepo.markOffline('P1', new Date());
    await alertRepo.insert({
      id: 'a-off',
      poleId: 'P1',
      type: 'POLE_OFFLINE',
      severity: 'medium',
      message: 'offline',
      value: null,
      status: 'OPEN',
      source: 'backend',
      createdAt: new Date(),
      acknowledgedAt: null,
      resolvedAt: null,
    });

    await uc.execute({ poleId: 'P1', payload: goodTelemetry(), receivedAt: new Date() });
    const resolved = await alertRepo.findById('a-off');
    expect(resolved!.status).toBe('RESOLVED');
  });

  test('updates pole state with latest telemetry', async () => {
    const { uc, poleRepo } = makeUseCase();
    await uc.execute({ poleId: 'P1', payload: goodTelemetry(), receivedAt: new Date() });
    const pole = (await poleRepo.findById('P1'))!;
    expect(pole.state.relay).toBe(true);
    expect(pole.state.temperatureC).toBe(40);
  });
});
