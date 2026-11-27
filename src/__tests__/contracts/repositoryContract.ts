// ─────────────────────────────────────────────────────────────────────────────
// Contract Test Suite (Design Doc §3.1, §13)
// Identical behavioral tests executed against EVERY storage implementation
// (InMemory and MongoDB).
// ─────────────────────────────────────────────────────────────────────────────

import {
  IAlertRepository,
  ICommandRepository,
  IPoleRepository,
  IReadingRepository,
  createPole,
} from '../../domain';

export interface RepoSuiteFactory {
  create(): Promise<{
    poleRepo: IPoleRepository;
    readingRepo: IReadingRepository;
    commandRepo: ICommandRepository;
    alertRepo: IAlertRepository;
    cleanup: () => Promise<void>;
  }>;
}

export function defineRepositoryContractTests(name: string, factory: RepoSuiteFactory): void {
  describe(`Repository Contract [${name}]`, () => {
    let poleRepo: IPoleRepository;
    let readingRepo: IReadingRepository;
    let commandRepo: ICommandRepository;
    let alertRepo: IAlertRepository;
    let cleanup: () => Promise<void>;

    beforeEach(async () => {
      const bundle = await factory.create();
      poleRepo = bundle.poleRepo;
      readingRepo = bundle.readingRepo;
      commandRepo = bundle.commandRepo;
      alertRepo = bundle.alertRepo;
      cleanup = bundle.cleanup;
    });

    afterEach(async () => {
      await cleanup();
    });

    test('PoleRepository: upsert, findById, findAll, markOffline', async () => {
      expect(await poleRepo.findById('POLE-1')).toBeNull();
      const pole = createPole('POLE-1');
      pole.status = 'online';
      pole.lastSeen = new Date('2026-01-01T00:00:00Z');
      pole.state.voltageV = 230;
      await poleRepo.upsert(pole);

      const loaded = await poleRepo.findById('POLE-1');
      expect(loaded).not.toBeNull();
      expect(loaded!.status).toBe('online');
      expect(loaded!.state.voltageV).toBe(230);

      const offlineAt = new Date('2026-01-01T00:05:00Z');
      await poleRepo.markOffline('POLE-1', offlineAt);
      const afterOffline = await poleRepo.findById('POLE-1');
      expect(afterOffline!.status).toBe('offline');
      expect(afterOffline!.offlineAt?.toISOString()).toBe(offlineAt.toISOString());

      const all = await poleRepo.findAll();
      expect(all.length).toBeGreaterThanOrEqual(1);
    });

    test('ReadingRepository: insert, range filter, limit, and bucket averaging', async () => {
      const t0 = new Date('2026-01-01T10:00:00.000Z');
      const t1 = new Date('2026-01-01T10:00:20.000Z');
      const t2 = new Date('2026-01-01T10:01:10.000Z');

      for (const [ts, v] of [
        [t0, 220],
        [t1, 240],
        [t2, 230],
      ] as const) {
        await readingRepo.insert({
          ts,
          poleId: 'POLE-1',
          voltageV: v,
          currentA: 1,
          powerW: v,
          temperatureC: 40,
          relay: true,
          lcdText: 'OK',
          sensorErrors: [],
          rssi: -60,
          firmware: '1.0',
        });
      }

      const raw = await readingRepo.query({ poleId: 'POLE-1', limit: 2 });
      expect(raw).toHaveLength(2);
      expect(raw[0]!.ts.toISOString()).toBe(t2.toISOString());

      const range = await readingRepo.query({
        poleId: 'POLE-1',
        from: new Date('2026-01-01T10:00:10Z'),
        to: new Date('2026-01-01T10:01:30Z'),
      });
      expect(range).toHaveLength(2);

      // 60-second bucket averaging: (220 + 240)/2 = 230 in minute 10:00, 230 in minute 10:01
      const bucketed = await readingRepo.query({ poleId: 'POLE-1', bucketSeconds: 60 });
      expect(bucketed).toHaveLength(2);
      expect(bucketed[1]!.voltageV).toBe(230);
    });

    test('CommandRepository: insert, findById, findByPoleId, updateStatus, findPendingSentBefore', async () => {
      const tSent = new Date('2026-01-01T10:00:00Z');
      await commandRepo.insert({
        id: 'cmd-1',
        poleId: 'POLE-1',
        type: 'relay',
        payload: { state: true },
        status: 'PENDING',
        createdAt: tSent,
        sentAt: null,
        ackedAt: null,
        detail: null,
      });

      await commandRepo.updateStatus('cmd-1', 'SENT', { sentAt: tSent });
      const stale = await commandRepo.findPendingSentBefore(new Date('2026-01-01T10:00:05Z'));
      expect(stale).toHaveLength(1);

      await commandRepo.updateStatus('cmd-1', 'ACKED', { ackedAt: new Date('2026-01-01T10:00:02Z') });
      const fetched = await commandRepo.findById('cmd-1');
      expect(fetched!.status).toBe('ACKED');

      const byPole = await commandRepo.findByPoleId('POLE-1', 10);
      expect(byPole).toHaveLength(1);
    });

    test('CommandRepository: idempotency key returns the existing command', async () => {
      const command = {
        id: 'cmd-idempotent-1',
        idempotencyKey: 'request-1',
        poleId: 'POLE-1',
        type: 'relay' as const,
        payload: { state: true },
        status: 'PENDING' as const,
        createdAt: new Date('2026-01-01T10:00:00Z'),
        sentAt: null,
        ackedAt: null,
        detail: null,
      };

      const first = await commandRepo.insertOrGetByIdempotencyKey(command);
      const retry = await commandRepo.insertOrGetByIdempotencyKey({
        ...command,
        id: 'cmd-idempotent-2',
      });

      expect(first.inserted).toBe(true);
      expect(retry.inserted).toBe(false);
      expect(retry.command.id).toBe(command.id);
      expect(await commandRepo.findByPoleId('POLE-1')).toHaveLength(1);
    });

    test('AlertRepository: insert, findOpenByType, findActiveByType, query, updateStatus', async () => {
      const now = new Date('2026-01-01T10:00:00Z');
      await alertRepo.insert({
        id: 'alert-1',
        poleId: 'POLE-1',
        type: 'OVER_VOLTAGE',
        severity: 'high',
        message: 'Voltage high',
        value: 260,
        status: 'OPEN',
        source: 'backend',
        createdAt: now,
        acknowledgedAt: null,
        resolvedAt: null,
      });

      expect(await alertRepo.findOpenByType('POLE-1', 'OVER_VOLTAGE')).not.toBeNull();
      expect(await alertRepo.findActiveByType('POLE-1', 'OVER_VOLTAGE')).not.toBeNull();

      await alertRepo.updateStatus('alert-1', 'ACKNOWLEDGED', { acknowledgedAt: now });
      expect(await alertRepo.findOpenByType('POLE-1', 'OVER_VOLTAGE')).toBeNull();
      expect(await alertRepo.findActiveByType('POLE-1', 'OVER_VOLTAGE')).not.toBeNull();

      await alertRepo.updateStatus('alert-1', 'RESOLVED', { resolvedAt: now });
      expect(await alertRepo.findActiveByType('POLE-1', 'OVER_VOLTAGE')).toBeNull();

      const resolved = await alertRepo.query({ poleId: 'POLE-1', status: 'RESOLVED' });
      expect(resolved).toHaveLength(1);
    });
  });
}
