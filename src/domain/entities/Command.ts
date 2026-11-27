// ─────────────────────────────────────────────────────────────────────────────
// Domain Entity: Command
// A control instruction dispatched from the backend to a pole.
// ─────────────────────────────────────────────────────────────────────────────

export type CommandType = 'relay' | 'lcd';
export type CommandStatus = 'PENDING' | 'SENT' | 'ACKED' | 'FAILED';

export interface RelayPayload {
  state: boolean;
}

export interface LcdPayload {
  mode: 'text' | 'char';
  text?: string;
  char?: string;
}

export type CommandPayload = RelayPayload | LcdPayload;

export interface Command {
  id: string;
  idempotencyKey?: string;
  poleId: string;
  type: CommandType;
  payload: CommandPayload;
  status: CommandStatus;
  createdAt: Date;
  sentAt: Date | null;
  ackedAt: Date | null;
  detail: string | null;
}
