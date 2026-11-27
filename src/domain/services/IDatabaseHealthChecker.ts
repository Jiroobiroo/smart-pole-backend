// ─────────────────────────────────────────────────────────────────────────────
// Domain Service Interface: Database Health Checker
// Decouples Presentation/Application from concrete MongoConnection (DIP).
// ─────────────────────────────────────────────────────────────────────────────

export interface IDatabaseHealthChecker {
  ping(): Promise<boolean>;
}
