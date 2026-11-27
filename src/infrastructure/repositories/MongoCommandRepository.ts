// ─────────────────────────────────────────────────────────────────────────────
// Infrastructure: MongoDB Command Repository
// ─────────────────────────────────────────────────────────────────────────────

import { Collection, Document, MongoServerError } from 'mongodb';
import { ICommandRepository, Command, CommandPayload, CommandStatus, CommandType } from '../../domain';
import { MongoConnection, withMongoErrors } from '../database/MongoConnection';

interface CommandDoc {
  _id: string;
  pole_id: string;
  type: CommandType;
  payload: CommandPayload;
  status: CommandStatus;
  created_at: Date;
  sent_at: Date | null;
  acked_at: Date | null;
  detail: string | null;
  idempotency_key?: string;
}

export class MongoCommandRepository implements ICommandRepository {
  private get col(): Collection<CommandDoc> {
    return this.mongo.db.collection<CommandDoc>('commands');
  }

  constructor(private readonly mongo: MongoConnection) {}

  async ensureIndexes(): Promise<void> {
    return withMongoErrors(async () => {
      await this.col.createIndex({ pole_id: 1, created_at: -1 });
      await this.col.createIndex({ status: 1, sent_at: 1 });
      await this.col.createIndex({ idempotency_key: 1 }, { unique: true, sparse: true });
    });
  }

  async findById(commandId: string): Promise<Command | null> {
    return withMongoErrors(async () => {
      const doc = await this.col.findOne({ _id: commandId });
      return doc ? this.toEntity(doc) : null;
    });
  }

  async findByPoleId(poleId: string, limit = 50): Promise<Command[]> {
    return withMongoErrors(async () => {
      const docs = await this.col.find({ pole_id: poleId }).sort({ created_at: -1 }).limit(limit).toArray();
      return docs.map(d => this.toEntity(d));
    });
  }

  async findPendingSentBefore(cutoff: Date): Promise<Command[]> {
    return withMongoErrors(async () => {
      const docs = await this.col.find({ status: 'SENT', sent_at: { $lte: cutoff } }).toArray();
      return docs.map(d => this.toEntity(d));
    });
  }

  async insert(command: Command): Promise<void> {
    return withMongoErrors(async () => {
      await this.col.insertOne(this.toDocument(command));
    });
  }

  async insertOrGetByIdempotencyKey(
    command: Command,
  ): Promise<{ command: Command; inserted: boolean }> {
    return withMongoErrors(async () => {
      if (!command.idempotencyKey) {
        await this.col.insertOne(this.toDocument(command));
        return { command, inserted: true };
      }

      try {
        const result = await this.col.findOneAndUpdate(
          { idempotency_key: command.idempotencyKey },
          { $setOnInsert: this.toDocument(command) },
          { upsert: true, returnDocument: 'after', includeResultMetadata: true },
        );
        if (!result.value) throw new Error('Idempotent command upsert returned no document');
        return {
          command: this.toEntity(result.value),
          inserted: result.lastErrorObject?.upserted !== undefined,
        };
      } catch (error) {
        if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
        const existing = await this.col.findOne({ idempotency_key: command.idempotencyKey });
        if (!existing) throw error;
        return { command: this.toEntity(existing), inserted: false };
      }
    });
  }

  async updateStatus(
    commandId: string,
    status: CommandStatus,
    extra: { sentAt?: Date; ackedAt?: Date; detail?: string } = {},
  ): Promise<void> {
    return withMongoErrors(async () => {
      const $set: Document = { status };
      if (extra.sentAt !== undefined) $set['sent_at'] = extra.sentAt;
      if (extra.ackedAt !== undefined) $set['acked_at'] = extra.ackedAt;
      if (extra.detail !== undefined) $set['detail'] = extra.detail;
      await this.col.updateOne({ _id: commandId }, { $set });
    });
  }

  private toEntity(doc: CommandDoc): Command {
    return {
      id: doc._id,
      idempotencyKey: doc.idempotency_key,
      poleId: doc.pole_id,
      type: doc.type,
      payload: doc.payload,
      status: doc.status,
      createdAt: new Date(doc.created_at),
      sentAt: doc.sent_at ? new Date(doc.sent_at) : null,
      ackedAt: doc.acked_at ? new Date(doc.acked_at) : null,
      detail: doc.detail ?? null,
    };
  }

  private toDocument(command: Command): CommandDoc {
    return {
      _id: command.id,
      pole_id: command.poleId,
      type: command.type,
      payload: command.payload,
      status: command.status,
      created_at: command.createdAt,
      sent_at: command.sentAt,
      acked_at: command.ackedAt,
      detail: command.detail,
      ...(command.idempotencyKey ? { idempotency_key: command.idempotencyKey } : {}),
    };
  }
}
