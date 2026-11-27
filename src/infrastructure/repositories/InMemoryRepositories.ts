// ─────────────────────────────────────────────────────────────────────────────
// Infrastructure: In-Memory Repository Implementations
// Matches Design Doc §3.1, §4, §13:
//   "Storage interface: services and the API never use MongoDB directly.
//    The same contract tests run against the in-memory and MongoDB implementations."
// ─────────────────────────────────────────────────────────────────────────────

import {
  IPoleRepository,
  IReadingRepository,
  ICommandRepository,
  IAlertRepository,
  IDatabaseHealthChecker,
  Pole,
  Reading,
  ReadingQuery,
  Command,
  CommandStatus,
  Alert,
  AlertQuery,
  AlertStatus,
  AlertType,
  createPole,
} from '../../domain';

export class InMemoryHealthChecker implements IDatabaseHealthChecker {
  private healthy = true;

  setHealthy(val: boolean): void {
    this.healthy = val;
  }

  async ping(): Promise<boolean> {
    return this.healthy;
  }
}

export class InMemoryPoleRepository implements IPoleRepository {
  private readonly store = new Map<string, Pole>();

  async findById(poleId: string): Promise<Pole | null> {
    const p = this.store.get(poleId);
    return p ? structuredClone(p) : null;
  }

  async findAll(): Promise<Pole[]> {
    return Array.from(this.store.values())
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(p => structuredClone(p));
  }

  async upsert(pole: Pole): Promise<void> {
    this.store.set(pole.id, structuredClone(pole));
  }

  async markOffline(poleId: string, offlineAt: Date): Promise<void> {
    const existing = this.store.get(poleId) ?? createPole(poleId);
    existing.status = 'offline';
    existing.offlineAt = new Date(offlineAt);
    this.store.set(poleId, structuredClone(existing));
  }
}

export class InMemoryReadingRepository implements IReadingRepository {
  private readonly items: Reading[] = [];

  async insert(reading: Reading): Promise<void> {
    this.items.push(structuredClone(reading));
  }

  async query(params: ReadingQuery): Promise<Reading[]> {
    const filtered = this.items.filter(r => {
      if (r.poleId !== params.poleId) return false;
      if (params.from && r.ts < params.from) return false;
      if (params.to && r.ts > params.to) return false;
      return true;
    });

    const limit = params.limit ?? 500;

    if (params.bucketSeconds && params.bucketSeconds > 0) {
      return this.bucketAverage(filtered, params.poleId, params.bucketSeconds, limit);
    }

    return filtered
      .sort((a, b) => b.ts.getTime() - a.ts.getTime())
      .slice(0, limit)
      .map(r => structuredClone(r));
  }

  private bucketAverage(
    readings: Reading[],
    poleId: string,
    bucketSeconds: number,
    limit: number,
  ): Reading[] {
    const bucketMs = bucketSeconds * 1000;
    const sortedAsc = [...readings].sort((a, b) => a.ts.getTime() - b.ts.getTime());
    const buckets = new Map<number, Reading[]>();

    for (const r of sortedAsc) {
      const t = r.ts.getTime();
      const bucketStart = t - (t % bucketMs);
      const list = buckets.get(bucketStart) ?? [];
      list.push(r);
      buckets.set(bucketStart, list);
    }

    const averaged: Reading[] = [];
    for (const [bucketStart, list] of buckets.entries()) {
      const last = list[list.length - 1]!;
      averaged.push({
        ts: new Date(bucketStart),
        poleId,
        voltageV: avgNullable(list.map(x => x.voltageV)),
        currentA: avgNullable(list.map(x => x.currentA)),
        powerW: avgNullable(list.map(x => x.powerW)),
        temperatureC: avgNullable(list.map(x => x.temperatureC)),
        relay: last.relay,
        lcdText: last.lcdText,
        sensorErrors: [...last.sensorErrors],
        rssi: avgNullable(list.map(x => x.rssi)),
        firmware: last.firmware,
      });
    }

    return averaged
      .sort((a, b) => b.ts.getTime() - a.ts.getTime())
      .slice(0, limit);
  }
}

function avgNullable(vals: (number | null)[]): number | null {
  const nums = vals.filter((v): v is number => v !== null && Number.isFinite(v));
  if (nums.length === 0) return null;
  const sum = nums.reduce((acc, v) => acc + v, 0);
  return +(sum / nums.length).toFixed(2);
}

export class InMemoryCommandRepository implements ICommandRepository {
  private readonly store = new Map<string, Command>();

  async findById(commandId: string): Promise<Command | null> {
    const cmd = this.store.get(commandId);
    return cmd ? structuredClone(cmd) : null;
  }

  async findByPoleId(poleId: string, limit = 50): Promise<Command[]> {
    return Array.from(this.store.values())
      .filter(c => c.poleId === poleId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map(c => structuredClone(c));
  }

  async findPendingSentBefore(cutoff: Date): Promise<Command[]> {
    return Array.from(this.store.values())
      .filter(c => c.status === 'SENT' && c.sentAt !== null && c.sentAt <= cutoff)
      .map(c => structuredClone(c));
  }

  async insert(command: Command): Promise<void> {
    this.store.set(command.id, structuredClone(command));
  }

  async insertOrGetByIdempotencyKey(
    command: Command,
  ): Promise<{ command: Command; inserted: boolean }> {
    if (command.idempotencyKey) {
      const existing = Array.from(this.store.values()).find(
        stored => stored.idempotencyKey === command.idempotencyKey,
      );
      if (existing) return { command: structuredClone(existing), inserted: false };
    }

    await this.insert(command);
    return { command: structuredClone(command), inserted: true };
  }

  async updateStatus(
    commandId: string,
    status: CommandStatus,
    extra: { sentAt?: Date; ackedAt?: Date; detail?: string } = {},
  ): Promise<void> {
    const cmd = this.store.get(commandId);
    if (!cmd) return;
    cmd.status = status;
    if (extra.sentAt !== undefined) cmd.sentAt = new Date(extra.sentAt);
    if (extra.ackedAt !== undefined) cmd.ackedAt = new Date(extra.ackedAt);
    if (extra.detail !== undefined) cmd.detail = extra.detail;
  }
}

export class InMemoryAlertRepository implements IAlertRepository {
  private readonly store = new Map<string, Alert>();

  async findById(alertId: string): Promise<Alert | null> {
    const a = this.store.get(alertId);
    return a ? structuredClone(a) : null;
  }

  async query(params: AlertQuery): Promise<Alert[]> {
    const limit = params.limit ?? 100;
    return Array.from(this.store.values())
      .filter(a => {
        if (params.status && a.status !== params.status) return false;
        if (params.poleId && a.poleId !== params.poleId) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map(a => structuredClone(a));
  }

  async findOpenByType(poleId: string, type: AlertType): Promise<Alert | null> {
    for (const a of this.store.values()) {
      if (a.poleId === poleId && a.type === type && a.status === 'OPEN') {
        return structuredClone(a);
      }
    }
    return null;
  }

  async findActiveByType(poleId: string, type: AlertType): Promise<Alert | null> {
    for (const a of this.store.values()) {
      if (
        a.poleId === poleId &&
        a.type === type &&
        (a.status === 'OPEN' || a.status === 'ACKNOWLEDGED')
      ) {
        return structuredClone(a);
      }
    }
    return null;
  }

  async insert(alert: Alert): Promise<void> {
    this.store.set(alert.id, structuredClone(alert));
  }

  async updateStatus(
    alertId: string,
    status: AlertStatus,
    extra: { acknowledgedAt?: Date; resolvedAt?: Date } = {},
  ): Promise<void> {
    const alert = this.store.get(alertId);
    if (!alert) return;
    alert.status = status;
    if (extra.acknowledgedAt !== undefined) alert.acknowledgedAt = new Date(extra.acknowledgedAt);
    if (extra.resolvedAt !== undefined) alert.resolvedAt = new Date(extra.resolvedAt);
  }
}
