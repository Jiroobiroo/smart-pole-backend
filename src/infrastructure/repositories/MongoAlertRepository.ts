// ─────────────────────────────────────────────────────────────────────────────
// Infrastructure: MongoDB Alert Repository
// ─────────────────────────────────────────────────────────────────────────────

import { Collection, Document } from 'mongodb';
import {
  IAlertRepository,
  Alert,
  AlertQuery,
  AlertSeverity,
  AlertSource,
  AlertStatus,
  AlertType,
} from '../../domain';
import { MongoConnection, withMongoErrors } from '../database/MongoConnection';

interface AlertDoc {
  _id: string;
  pole_id: string;
  type: AlertType;
  severity: AlertSeverity;
  message: string;
  value: number | null;
  status: AlertStatus;
  source: AlertSource;
  created_at: Date;
  acknowledged_at: Date | null;
  resolved_at: Date | null;
}

export class MongoAlertRepository implements IAlertRepository {
  private get col(): Collection<AlertDoc> {
    return this.mongo.db.collection<AlertDoc>('alerts');
  }

  constructor(private readonly mongo: MongoConnection) { }

  async ensureIndexes(): Promise<void> {
    return withMongoErrors(async () => {
      await this.col.createIndex({ status: 1, created_at: -1 });
      await this.col.createIndex(
        { pole_id: 1, type: 1, status: 1 },
        {
          unique: true,
          partialFilterExpression: { status: 'OPEN' },
        },
      );
    });
  }

  async findById(alertId: string): Promise<Alert | null> {
    return withMongoErrors(async () => {
      const doc = await this.col.findOne({ _id: alertId });
      return doc ? this.toEntity(doc) : null;
    });
  }

  async query(params: AlertQuery): Promise<Alert[]> {
    return withMongoErrors(async () => {
      const filter: Document = {};
      if (params.status) filter['status'] = params.status;
      if (params.poleId) filter['pole_id'] = params.poleId;
      const limit = params.limit ?? 100;
      const docs = await this.col.find(filter).sort({ created_at: -1 }).limit(limit).toArray();
      return docs.map(d => this.toEntity(d));
    });
  }

  async findOpenByType(poleId: string, type: AlertType): Promise<Alert | null> {
    return withMongoErrors(async () => {
      const doc = await this.col.findOne({ pole_id: poleId, type, status: 'OPEN' });
      return doc ? this.toEntity(doc) : null;
    });
  }

  async findActiveByType(poleId: string, type: AlertType): Promise<Alert | null> {
    return withMongoErrors(async () => {
      const doc = await this.col.findOne({
        pole_id: poleId,
        type,
        status: { $in: ['OPEN', 'ACKNOWLEDGED'] },
      });
      return doc ? this.toEntity(doc) : null;
    });
  }

  async insert(alert: Alert): Promise<void> {
    return withMongoErrors(async () => {
      await this.col.insertOne({
        _id: alert.id,
        pole_id: alert.poleId,
        type: alert.type,
        severity: alert.severity,
        message: alert.message,
        value: alert.value,
        status: alert.status,
        source: alert.source,
        created_at: alert.createdAt,
        acknowledged_at: alert.acknowledgedAt,
        resolved_at: alert.resolvedAt,
      });
    });
  }

  async updateStatus(
    alertId: string,
    status: AlertStatus,
    extra: { acknowledgedAt?: Date; resolvedAt?: Date } = {},
  ): Promise<void> {
    return withMongoErrors(async () => {
      const $set: Document = { status };
      if (extra.acknowledgedAt !== undefined) $set['acknowledged_at'] = extra.acknowledgedAt;
      if (extra.resolvedAt !== undefined) $set['resolved_at'] = extra.resolvedAt;
      await this.col.updateOne({ _id: alertId }, { $set });
    });
  }

  private toEntity(doc: AlertDoc): Alert {
    return {
      id: doc._id,
      poleId: doc.pole_id,
      type: doc.type,
      severity: doc.severity,
      message: doc.message,
      value: doc.value ?? null,
      status: doc.status,
      source: doc.source,
      createdAt: new Date(doc.created_at),
      acknowledgedAt: doc.acknowledged_at ? new Date(doc.acknowledged_at) : null,
      resolvedAt: doc.resolved_at ? new Date(doc.resolved_at) : null,
    };
  }
}
