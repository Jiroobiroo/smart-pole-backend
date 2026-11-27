// ─────────────────────────────────────────────────────────────────────────────
// Tests: Debounce Tracker
// ─────────────────────────────────────────────────────────────────────────────

import { InMemoryDebounceTracker } from '../../infrastructure/services/InMemoryDebounceTracker';

describe('InMemoryDebounceTracker', () => {
  let tracker: InMemoryDebounceTracker;

  beforeEach(() => {
    tracker = new InMemoryDebounceTracker();
  });

  test('hit increments counter', () => {
    expect(tracker.hit('P1', 'OVER_VOLTAGE')).toBe(1);
    expect(tracker.hit('P1', 'OVER_VOLTAGE')).toBe(2);
    expect(tracker.hit('P1', 'OVER_VOLTAGE')).toBe(3);
  });

  test('clear increments clear counter and resets hits', () => {
    tracker.hit('P1', 'OVER_VOLTAGE');
    tracker.hit('P1', 'OVER_VOLTAGE');
    expect(tracker.clear('P1', 'OVER_VOLTAGE')).toBe(1);
    expect(tracker.hit('P1', 'OVER_VOLTAGE')).toBe(1); // hits reset
  });

  test('reset clears all counters', () => {
    tracker.hit('P1', 'OVER_VOLTAGE');
    tracker.hit('P1', 'OVER_VOLTAGE');
    tracker.reset('P1', 'OVER_VOLTAGE');
    expect(tracker.hit('P1', 'OVER_VOLTAGE')).toBe(1);
  });

  test('tracks different poles independently', () => {
    tracker.hit('P1', 'OVER_VOLTAGE');
    tracker.hit('P1', 'OVER_VOLTAGE');
    expect(tracker.hit('P2', 'OVER_VOLTAGE')).toBe(1);
  });

  test('tracks different types independently', () => {
    tracker.hit('P1', 'OVER_VOLTAGE');
    tracker.hit('P1', 'OVER_VOLTAGE');
    expect(tracker.hit('P1', 'OVERCURRENT')).toBe(1);
  });
});
