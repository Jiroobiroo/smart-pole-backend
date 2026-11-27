// ─────────────────────────────────────────────────────────────────────────────
// Infrastructure: MongoDB Reading Repository (Time Series + TTL Fallback + Bucketing)
// ─────────────────────────────────────────────────────────────────────────────

import { Collection, Document } from 'mongodb';
import {
  DatabaseUnavailableError,
  ILogger,
  IReadingRepository,
  Reading,
  ReadingQuery,
} from '../../domain';
import { MongoConnection, withMongoErrors } from '../database/MongoConnection';

interface ReadingDoc {
  ts: Date;
  meta: { pole_id: string };
  voltage_v: number | null;
  current_a: number | null;
  power_w: number | null;
  temperature_c: number | null;
  relay: boolean;
  lcd_text: string;
  sensor_errors: string[];
  rssi: number | null;
  firmware: string | null;
}

export class MongoReadingRepository implements IReadingRepository {
  private get col(): Collection<ReadingDoc> {
    return this.mongo.db.collection<ReadingDoc>('readings');
  }

  constructor(
    private readonly mongo: MongoConnection,
    private readonly logger: ILogger,
  ) {}

  /**
   * Creates the readings time-series collection at startup.
   * Falls back to a normal collection with a TTL index if unsupported (Design Doc §8).
   */
  async ensureCollection(ttlDays: number): Promise<void> {
    const expireAfterSeconds = ttlDays * 86400;
    try {
      await this.mongo.db.createCollection('readings', {
        timeseries: {
          timeField: 'ts',
          metaField: 'meta',
          granularity: 'seconds',
        },
        expireAfterSeconds,
      });
      this.logger.info('Created readings time-series collection', { ttlDays });
    } catch (err: unknown) {
      const code = getMongoErrorCode(err);
      if (code === 48) {
        return; // NamespaceExists – already initialized
      }
      if (code !== 72 && code !== 303) {
        this.logger.error('Failed to create readings time-series collection', {
          err: err instanceof Error ? err.message : String(err),
        });
        throw new DatabaseUnavailableError(err instanceof Error ? err.message : String(err));
      }

      this.logger.warn(
        'Time-series collections are unsupported; falling back to a standard collection with a TTL index',
      );
      await withMongoErrors(async () => {
        try {
          await this.mongo.db.createCollection('readings');
        } catch (createError) {
          if (getMongoErrorCode(createError) !== 48) throw createError;
        }
        await this.col.createIndex({ ts: 1 }, { expireAfterSeconds });
        await this.col.createIndex({ 'meta.pole_id': 1, ts: -1 });
      });
    }
  }

  async insert(reading: Reading): Promise<void> {
    return withMongoErrors(async () => {
      await this.col.insertOne({
        ts: reading.ts,
        meta: { pole_id: reading.poleId },
        voltage_v: reading.voltageV,
        current_a: reading.currentA,
        power_w: reading.powerW,
        temperature_c: reading.temperatureC,
        relay: reading.relay,
        lcd_text: reading.lcdText,
        sensor_errors: reading.sensorErrors,
        rssi: reading.rssi,
        firmware: reading.firmware,
      });
    });
  }

  async query(params: ReadingQuery): Promise<Reading[]> {
    return withMongoErrors(async () => {
      const filter: Document = { 'meta.pole_id': params.poleId };
      if (params.from || params.to) {
        filter['ts'] = {};
        if (params.from) filter['ts']['$gte'] = params.from;
        if (params.to) filter['ts']['$lte'] = params.to;
      }

      const limit = params.limit ?? 500;

      if (params.bucketSeconds && params.bucketSeconds > 0) {
        return this.queryBucketed(filter, params.poleId, params.bucketSeconds, limit);
      }

      const docs = await this.col.find(filter).sort({ ts: -1 }).limit(limit).toArray();
      return docs.map(d => ({
        ts: new Date(d.ts),
        poleId: d.meta?.pole_id ?? params.poleId,
        voltageV: d.voltage_v ?? null,
        currentA: d.current_a ?? null,
        powerW: d.power_w ?? null,
        temperatureC: d.temperature_c ?? null,
        relay: Boolean(d.relay),
        lcdText: d.lcd_text ?? '',
        sensorErrors: d.sensor_errors ?? [],
        rssi: d.rssi ?? null,
        firmware: d.firmware ?? null,
      }));
    });
  }

  private async queryBucketed(
    matchFilter: Document,
    poleId: string,
    bucketSeconds: number,
    limit: number,
  ): Promise<Reading[]> {
    const bucketMs = bucketSeconds * 1000;
    const pipeline: Document[] = [
      { $match: matchFilter },
      { $sort: { ts: 1 } },
      {
        $group: {
          _id: {
            $subtract: [
              { $toLong: '$ts' },
              { $mod: [{ $toLong: '$ts' }, bucketMs] },
            ],
          },
          voltage_v: { $avg: '$voltage_v' },
          current_a: { $avg: '$current_a' },
          power_w: { $avg: '$power_w' },
          temperature_c: { $avg: '$temperature_c' },
          relay: { $last: '$relay' },
          lcd_text: { $last: '$lcd_text' },
          sensor_errors: { $last: '$sensor_errors' },
          rssi: { $avg: '$rssi' },
          firmware: { $last: '$firmware' },
        },
      },
      { $sort: { _id: -1 } },
      { $limit: limit },
    ];

    const rows = await this.col.aggregate(pipeline).toArray();
    return rows.map(r => ({
      ts: new Date(r['_id'] as number),
      poleId,
      voltageV: roundNullable(r['voltage_v']),
      currentA: roundNullable(r['current_a']),
      powerW: roundNullable(r['power_w']),
      temperatureC: roundNullable(r['temperature_c']),
      relay: Boolean(r['relay']),
      lcdText: (r['lcd_text'] as string | undefined) ?? '',
      sensorErrors: (r['sensor_errors'] as string[] | undefined) ?? [],
      rssi: roundNullable(r['rssi']),
      firmware: (r['firmware'] as string | null | undefined) ?? null,
    }));
  }
}

function roundNullable(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? +val.toFixed(2) : null;
}

function getMongoErrorCode(err: unknown): number | undefined {
  if (typeof err !== 'object' || err === null || !('code' in err)) return undefined;
  return typeof err.code === 'number' ? err.code : undefined;
}
