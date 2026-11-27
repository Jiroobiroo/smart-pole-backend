// ─────────────────────────────────────────────────────────────────────────────
// Infrastructure: Debounce Tracker (In-Memory)
// Implements IDebounceTracker with a simple counter map.
// Single Responsibility: only tracks per-pole, per-type counts.
// ─────────────────────────────────────────────────────────────────────────────

import { IDebounceTracker } from '../../domain';
import { AlertType } from '../../domain';

interface Counters {
  hits: number;
  clears: number;
}

export class InMemoryDebounceTracker implements IDebounceTracker {
  private readonly store = new Map<string, Counters>();

  private key(poleId: string, type: AlertType): string {
    return `${poleId}::${type}`;
  }

  private getOrCreate(poleId: string, type: AlertType): Counters {
    const k = this.key(poleId, type);
    if (!this.store.has(k)) this.store.set(k, { hits: 0, clears: 0 });
    return this.store.get(k)!;
  }

  hit(poleId: string, type: AlertType): number {
    const c = this.getOrCreate(poleId, type);
    c.hits += 1;
    c.clears = 0;
    return c.hits;
  }

  clear(poleId: string, type: AlertType): number {
    const c = this.getOrCreate(poleId, type);
    c.clears += 1;
    c.hits = 0;
    return c.clears;
  }

  reset(poleId: string, type: AlertType): void {
    const k = this.key(poleId, type);
    this.store.delete(k);
  }
}
