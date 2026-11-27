// ─────────────────────────────────────────────────────────────────────────────
// Domain Service Interface: MQTT Publisher
// Application layer depends on this abstraction, not on the mqtt library.
// (Dependency Inversion Principle)
// ─────────────────────────────────────────────────────────────────────────────

export interface IMqttPublisher {
  publish(topic: string, payload: string | Buffer, qos?: 0 | 1 | 2): Promise<void>;
  isConnected(): boolean;
}
