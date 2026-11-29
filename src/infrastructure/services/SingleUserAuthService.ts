// ─────────────────────────────────────────────────────────────────────────────
// Infrastructure: Single-User Authentication Service & In-Memory Credential Store
// Uses Node's built-in crypto (scrypt + HMAC-SHA256 + timingSafeEqual).
// Env credentials (AUTH_PASSWORD) always take precedence over claimed setup.
// ─────────────────────────────────────────────────────────────────────────────

import * as crypto from 'crypto';
import {
  AuthIdentity,
  AuthSession,
  AuthStatus,
  ConflictError,
  IAuthCredentialStore,
  IAuthService,
  StoredAuthCredential,
  UnauthorizedError,
  ValidationError,
} from '../../domain';

export interface SingleUserAuthConfig {
  username: string;
  password: string;
  tokenSecret?: string;
  tokenTtlSeconds: number;
}

export class InMemoryAuthCredentialStore implements IAuthCredentialStore {
  private credential: StoredAuthCredential | null = null;

  async getCredential(): Promise<StoredAuthCredential | null> {
    return this.credential ? { ...this.credential } : null;
  }

  async claimCredential(username: string, passwordHash: string): Promise<boolean> {
    if (this.credential !== null) return false;
    this.credential = { username, passwordHash };
    return true;
  }
}

export class SingleUserAuthService implements IAuthService {
  private readonly signingSecret: string;

  constructor(
    private readonly config: SingleUserAuthConfig,
    private readonly credentialStore: IAuthCredentialStore,
  ) {
    this.signingSecret =
      config.tokenSecret && config.tokenSecret.length > 0
        ? config.tokenSecret
        : crypto.randomBytes(32).toString('hex');
  }

  async getStatus(): Promise<AuthStatus> {
    if (this.hasEnvPassword()) {
      return { configured: true, requiresSetup: false, source: 'env' };
    }
    const claimed = await this.credentialStore.getCredential();
    if (claimed) {
      return { configured: true, requiresSetup: false, source: 'claimed' };
    }
    return { configured: false, requiresSetup: true, source: 'none' };
  }

  async setup(username: string, password: string): Promise<AuthSession> {
    if (this.hasEnvPassword()) {
      throw new ConflictError('Credentials are already configured via environment variables');
    }

    const cleanUsername = validateSetupUsername(username);
    validateSetupPassword(password);

    const existing = await this.credentialStore.getCredential();
    if (existing) {
      throw new ConflictError('Admin credentials have already been claimed');
    }

    const passwordHash = await hashPassword(password);
    const claimed = await this.credentialStore.claimCredential(cleanUsername, passwordHash);
    if (!claimed) {
      throw new ConflictError('Admin credentials have already been claimed');
    }

    return this.issueSession(cleanUsername);
  }

  async login(username: string, password: string): Promise<AuthSession> {
    if (typeof username !== 'string' || typeof password !== 'string') {
      throw new ValidationError("'username' and 'password' must be strings");
    }
    const cleanUsername = username.trim();
    if (!cleanUsername || !password) {
      throw new ValidationError("'username' and 'password' are required");
    }

    if (this.hasEnvPassword()) {
      const userMatches = safeCompareStrings(cleanUsername, this.config.username);
      const passMatches = safeCompareStrings(password, this.config.password);
      if (!userMatches || !passMatches) {
        throw new UnauthorizedError('Invalid username or password');
      }
      return this.issueSession(this.config.username);
    }

    const stored = await this.credentialStore.getCredential();
    if (!stored) {
      throw new UnauthorizedError('Admin account has not been configured yet');
    }

    const userMatches = safeCompareStrings(cleanUsername, stored.username);
    const passMatches = await verifyPassword(password, stored.passwordHash);
    if (!userMatches || !passMatches) {
      throw new UnauthorizedError('Invalid username or password');
    }

    return this.issueSession(stored.username);
  }

  async verifyToken(token: string): Promise<AuthIdentity> {
    if (typeof token !== 'string' || !token) {
      throw new UnauthorizedError('Authentication required');
    }

    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new UnauthorizedError('Invalid authentication token');
    }

    const [encodedHeader, encodedPayload, encodedSignature] = parts as [string, string, string];
    const signingInput = `${encodedHeader}.${encodedPayload}`;
    const expectedSignature = signHmac(signingInput, this.signingSecret);

    if (!safeCompareStrings(encodedSignature, expectedSignature)) {
      throw new UnauthorizedError('Invalid authentication token');
    }

    let payload: unknown;
    try {
      payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    } catch {
      throw new UnauthorizedError('Invalid authentication token');
    }

    if (
      typeof payload !== 'object' ||
      payload === null ||
      typeof (payload as { sub?: unknown }).sub !== 'string' ||
      typeof (payload as { exp?: unknown }).exp !== 'number'
    ) {
      throw new UnauthorizedError('Invalid authentication token');
    }

    const { sub, exp } = payload as { sub: string; exp: number };
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (exp <= nowSeconds) {
      throw new UnauthorizedError('Authentication token expired');
    }

    const activeUsername = await this.getActiveUsername();
    if (!activeUsername || !safeCompareStrings(sub, activeUsername)) {
      throw new UnauthorizedError('Authentication token is no longer valid');
    }

    return { username: activeUsername };
  }

  private hasEnvPassword(): boolean {
    return typeof this.config.password === 'string' && this.config.password.length > 0;
  }

  private async getActiveUsername(): Promise<string | null> {
    if (this.hasEnvPassword()) {
      return this.config.username;
    }
    const stored = await this.credentialStore.getCredential();
    return stored ? stored.username : null;
  }

  private issueSession(username: string): AuthSession {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const expiresIn = this.config.tokenTtlSeconds;
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: username,
        iat: nowSeconds,
        exp: nowSeconds + expiresIn,
      }),
    ).toString('base64url');
    const signature = signHmac(`${header}.${payload}`, this.signingSecret);

    return {
      token: `${header}.${payload}.${signature}`,
      expiresIn,
      username,
    };
  }
}

function validateSetupUsername(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new ValidationError("'username' must be a string");
  }
  const trimmed = raw.trim();
  if (!/^[A-Za-z0-9._@-]{2,64}$/.test(trimmed)) {
    throw new ValidationError(
      "'username' must be 2-64 characters using letters, numbers, '.', '_', '@', or '-'",
    );
  }
  return trimmed;
}

function validateSetupPassword(raw: unknown): void {
  if (typeof raw !== 'string' || raw.length < 8 || raw.length > 128) {
    throw new ValidationError("'password' must be between 8 and 128 characters");
  }
}

function signHmac(input: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(input).digest('base64url');
}

function safeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`scrypt$${salt}$${derivedKey.toString('hex')}`);
    });
  });
}

function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return Promise.resolve(false);
  }
  const [, salt, hexHash] = parts as [string, string, string];
  let expectedBuf: Buffer;
  try {
    expectedBuf = Buffer.from(hexHash, 'hex');
  } catch {
    return Promise.resolve(false);
  }
  if (expectedBuf.length !== 64) {
    return Promise.resolve(false);
  }

  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(crypto.timingSafeEqual(derivedKey, expectedBuf));
    });
  });
}
