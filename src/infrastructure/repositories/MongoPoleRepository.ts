// ─────────────────────────────────────────────────────────────────────────────
// Infrastructure: MongoDB Pole Repository
// ─────────────────────────────────────────────────────────────────────────────

import { Collection } from 'mongodb';
import { IPoleRepository, Pole, PoleStatus, createDefaultPoleState } from '../../domain';
import { MongoConnection, withMongoErrors } from '../database/MongoConnection';

interface PoleDoc {
  _id: string;
  status: PoleStatus;
  last_seen: Date | null;
  offline_at: Date | null;
  created_at: Date;
  state: {
    voltage_v: number | null;
    current_a: number | null;
    power_w: number | null;
    temperature_c: number | null;
    relay: boolean;
    lcd_text: string;
    sensor_errors: string[];
    rssi: number | null;
    firmware: string | null;
  };
}

export class MongoPoleRepository implements IPoleRepository {
  private get col(): Collection<PoleDoc> {
    return this.mongo.db.collection<PoleDoc>('poles');
  }

  constructor(private readonly mongo: MongoConnection) {}

  async findById(poleId: string): Promise<Pole | null> {
    return withMongoErrors(async () => {
      const doc = await this.col.findOne({ _id: poleId });
      return doc ? this.toEntity(doc) : null;
    });
  }

  async findAll(): Promise<Pole[]> {
    return withMongoErrors(async () => {
      const docs = await this.col.find({}).sort({ _id: 1 }).toArray();
      return docs.map(d => this.toEntity(d));
    });
  }

  async upsert(pole: Pole): Promise<void> {
    return withMongoErrors(async () => {
      await this.col.replaceOne(
        { _id: pole.id },
        {
          status: pole.status,
          last_seen: pole.lastSeen,
          offline_at: pole.offlineAt,
          created_at: pole.createdAt,
          state: {
            voltage_v: pole.state.voltageV,
            current_a: pole.state.currentA,
            power_w: pole.state.powerW,
            temperature_c: pole.state.temperatureC,
            relay: pole.state.relay,
            lcd_text: pole.state.lcdText,
            sensor_errors: pole.state.sensorErrors,
            rssi: pole.state.rssi,
            firmware: pole.state.firmware,
          },
        },
        { upsert: true },
      );
    });
  }

  async markOffline(poleId: string, offlineAt: Date): Promise<void> {
    return withMongoErrors(async () => {
      const defaultState = createDefaultPoleState();
      await this.col.updateOne(
        { _id: poleId },
        {
          $set: { status: 'offline', offline_at: offlineAt },
          $setOnInsert: {
            last_seen: null,
            created_at: offlineAt,
            state: {
              voltage_v: defaultState.voltageV,
              current_a: defaultState.currentA,
              power_w: defaultState.powerW,
              temperature_c: defaultState.temperatureC,
              relay: defaultState.relay,
              lcd_text: defaultState.lcdText,
              sensor_errors: defaultState.sensorErrors,
              rssi: defaultState.rssi,
              firmware: defaultState.firmware,
            },
          },
        },
        { upsert: true },
      );
    });
  }

  private toEntity(doc: PoleDoc): Pole {
    return {
      id: doc._id,
      status: doc.status ?? 'offline',
      lastSeen: doc.last_seen ? new Date(doc.last_seen) : null,
      offlineAt: doc.offline_at ? new Date(doc.offline_at) : null,
      createdAt: doc.created_at ? new Date(doc.created_at) : new Date(),
      state: doc.state
        ? {
            voltageV: doc.state.voltage_v ?? null,
            currentA: doc.state.current_a ?? null,
            powerW: doc.state.power_w ?? null,
            temperatureC: doc.state.temperature_c ?? null,
            relay: Boolean(doc.state.relay),
            lcdText: doc.state.lcd_text ?? '',
            sensorErrors: doc.state.sensor_errors ?? [],
            rssi: doc.state.rssi ?? null,
            firmware: doc.state.firmware ?? null,
          }
        : createDefaultPoleState(),
    };
  }
}
