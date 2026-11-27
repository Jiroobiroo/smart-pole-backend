// ─────────────────────────────────────────────────────────────────────────────
// Domain Repository Interfaces (Dependency Inversion Principle)
// Infrastructure MUST implement these contracts. Domain never imports infra.
// ─────────────────────────────────────────────────────────────────────────────

import { Pole } from '../entities/Pole';
import { Reading, ReadingQuery } from '../entities/Reading';
import { Command, CommandStatus } from '../entities/Command';
import { Alert, AlertQuery, AlertStatus, AlertType } from '../entities/Alert';

// ── Pole Repository ───────────────────────────────────────────────────────────
export interface IPoleRepository {
  findById(poleId: string): Promise<Pole | null>;
  findAll(): Promise<Pole[]>;
  upsert(pole: Pole): Promise<void>;
  markOffline(poleId: string, offlineAt: Date): Promise<void>;
}

// ── Reading Repository ────────────────────────────────────────────────────────
export interface IReadingRepository {
  insert(reading: Reading): Promise<void>;
  query(params: ReadingQuery): Promise<Reading[]>;
}

// ── Command Repository ────────────────────────────────────────────────────────
export interface ICommandRepository {
  findById(commandId: string): Promise<Command | null>;
  findByPoleId(poleId: string, limit?: number): Promise<Command[]>;
  findPendingSentBefore(cutoff: Date): Promise<Command[]>;
  insert(command: Command): Promise<void>;
  insertOrGetByIdempotencyKey(
    command: Command,
  ): Promise<{ command: Command; inserted: boolean }>;
  updateStatus(
    commandId: string,
    status: CommandStatus,
    extra?: { sentAt?: Date; ackedAt?: Date; detail?: string },
  ): Promise<void>;
}

// ── Alert Repository ──────────────────────────────────────────────────────────
export interface IAlertRepository {
  findById(alertId: string): Promise<Alert | null>;
  query(params: AlertQuery): Promise<Alert[]>;
  findOpenByType(poleId: string, type: AlertType): Promise<Alert | null>;
  findActiveByType(poleId: string, type: AlertType): Promise<Alert | null>;
  insert(alert: Alert): Promise<void>;
  updateStatus(
    alertId: string,
    status: AlertStatus,
    extra?: { acknowledgedAt?: Date; resolvedAt?: Date },
  ): Promise<void>;
}
