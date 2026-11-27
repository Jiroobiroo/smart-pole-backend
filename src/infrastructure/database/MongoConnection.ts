// ─────────────────────────────────────────────────────────────────────────────
// Infrastructure: MongoDB Connection Manager & Error Translator
// Implements IDatabaseHealthChecker (DIP).
// Translates any Mongo driver failure into DatabaseUnavailableError (503).
// ─────────────────────────────────────────────────────────────────────────────

import { MongoClient, Db } from 'mongodb';
import { AppError, DatabaseUnavailableError, IDatabaseHealthChecker, ILogger } from '../../domain';

export async function withMongoErrors<T>(op: () => Promise<T>): Promise<T> {
  try {
    return await op();
  } catch (err) {
    if (err instanceof AppError) throw err;
    const message = err instanceof Error ? err.message : String(err);
    throw new DatabaseUnavailableError(message);
  }
}

export class MongoConnection implements IDatabaseHealthChecker {
  private client: MongoClient;
  private _db: Db | null = null;
  private connected = false;

  constructor(
    private readonly uri: string,
    private readonly dbName: string,
    private readonly logger: ILogger,
  ) {
    this.client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  }

  async connect(): Promise<void> {
    try {
      await this.client.connect();
      this._db = this.client.db(this.dbName);
      await this._db.command({ ping: 1 });
      this.connected = true;
      this.logger.info('Connected to MongoDB', { db: this.dbName });
    } catch (err) {
      this.logger.error('MongoDB connection failed', { err: String(err) });
      throw new DatabaseUnavailableError(err instanceof Error ? err.message : String(err));
    }
  }

  async disconnect(): Promise<void> {
    await this.client.close();
    this.connected = false;
    this.logger.info('Disconnected from MongoDB');
  }

  get db(): Db {
    if (!this._db) throw new DatabaseUnavailableError('Not connected');
    return this._db;
  }

  isConnected(): boolean {
    return this.connected;
  }

  /** Ping to check health */
  async ping(): Promise<boolean> {
    try {
      await this.db.command({ ping: 1 });
      this.connected = true;
      return true;
    } catch {
      this.connected = false;
      return false;
    }
  }
}
