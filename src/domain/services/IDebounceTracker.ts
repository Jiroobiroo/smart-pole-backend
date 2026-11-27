// ─────────────────────────────────────────────────────────────────────────────
// Domain Service Interface: Debounce Tracker
// Tracks per-pole, per-fault-type consecutive hit counts.
// Pure in-memory state; no I/O.
// ─────────────────────────────────────────────────────────────────────────────

import { AlertType } from '../entities/Alert';

export interface IDebounceTracker {
  /**
   * Record a fault hit for the given pole + type.
   * @returns how many consecutive hits have been seen (including this one)
   */
  hit(poleId: string, type: AlertType): number;

  /**
   * Record a clear (no fault) for the given pole + type.
   * @returns how many consecutive clears have been seen (including this one)
   */
  clear(poleId: string, type: AlertType): number;

  /** Reset both hit and clear counters (e.g. when an alert transitions state) */
  reset(poleId: string, type: AlertType): void;
}
