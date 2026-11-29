// ─────────────────────────────────────────────────────────────────────────────
// Infrastructure: MongoDB Credential Store for First-Run Single-User Setup
// Atomically stores the claimed admin username & scrypt hash when STORAGE_MODE=mongo.
// ─────────────────────────────────────────────────────────────────────────────

import { IAuthCredentialStore, StoredAuthCredential } from '../../domain';
import { MongoConnection, withMongoErrors } from '../database/MongoConnection';

interface AuthCredentialDoc {
  _id: string;
  username: string;
  password_hash: string;
  created_at: Date;
}

const SINGLE_ADMIN_DOC_ID = 'single_admin';

export class MongoAuthCredentialStore implements IAuthCredentialStore {
  constructor(private readonly mongo: MongoConnection) {}

  private collection() {
    return this.mongo.db.collection<AuthCredentialDoc>('auth_credentials');
  }

  async getCredential(): Promise<StoredAuthCredential | null> {
    return withMongoErrors(async () => {
      const doc = await this.collection().findOne({ _id: SINGLE_ADMIN_DOC_ID });
      if (!doc) return null;
      return { username: doc.username, passwordHash: doc.password_hash };
    });
  }

  async claimCredential(username: string, passwordHash: string): Promise<boolean> {
    return withMongoErrors(async () => {
      try {
        await this.collection().insertOne({
          _id: SINGLE_ADMIN_DOC_ID,
          username,
          password_hash: passwordHash,
          created_at: new Date(),
        });
        return true;
      } catch (err) {
        const code = (err as { code?: number }).code;
        if (code === 11000) return false;
        throw err;
      }
    });
  }
}
