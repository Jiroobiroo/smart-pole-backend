// ─────────────────────────────────────────────────────────────────────────────
// Domain Entity: Pole
// Represents a smart pole and its latest observed state.
// ─────────────────────────────────────────────────────────────────────────────

export type PoleStatus = 'online' | 'offline';

export interface PoleState {
  voltageV: number | null;
  currentA: number | null;
  powerW: number | null;
  temperatureC: number | null;
  relay: boolean;
  lcdText: string;
  sensorErrors: string[];
  rssi: number | null;
  firmware: string | null;
}

export interface Pole {
  id: string;
  status: PoleStatus;
  lastSeen: Date | null;
  offlineAt: Date | null;
  createdAt: Date;
  state: PoleState;
}

export function createDefaultPoleState(): PoleState {
  return {
    voltageV: null,
    currentA: null,
    powerW: null,
    temperatureC: null,
    relay: false,
    lcdText: '',
    sensorErrors: [],
    rssi: null,
    firmware: null,
  };
}

export function createPole(id: string): Pole {
  return {
    id,
    status: 'offline',
    lastSeen: null,
    offlineAt: null,
    createdAt: new Date(),
    state: createDefaultPoleState(),
  };
}
