// ─────────────────────────────────────────────────────────────────────────────
// Domain Service Interface: Single-User Authentication
// Pure TypeScript abstraction with zero infrastructure dependencies.
// ─────────────────────────────────────────────────────────────────────────────

export interface AuthStatus {
  configured: boolean;
  requiresSetup: boolean;
  source: 'env' | 'claimed' | 'none';
}

export interface AuthSession {
  token: string;
  expiresIn: number;
  username: string;
}

export interface AuthIdentity {
  username: string;
}

export interface StoredAuthCredential {
  username: string;
  passwordHash: string;
}

export interface IAuthCredentialStore {
  getCredential(): Promise<StoredAuthCredential | null>;
  claimCredential(username: string, passwordHash: string): Promise<boolean>;
}

export interface IAuthService {
  getStatus(): Promise<AuthStatus>;
  setup(username: string, password: string): Promise<AuthSession>;
  login(username: string, password: string): Promise<AuthSession>;
  verifyToken(token: string): Promise<AuthIdentity>;
}
