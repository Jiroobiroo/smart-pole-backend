// ─────────────────────────────────────────────────────────────────────────────
// Shared: MQTT Topic Layout
// Single source of truth for all topic strings. (DRY + Open/Closed)
// ─────────────────────────────────────────────────────────────────────────────

export class MqttTopics {
  static readonly PREFIX = 'poles';
  static readonly DASHBOARD_PREFIX = 'dashboard';

  static telemetry(poleId: string): string {
    return `${this.PREFIX}/${poleId}/telemetry`;
  }

  static status(poleId: string): string {
    return `${this.PREFIX}/${poleId}/status`;
  }

  static localAlert(poleId: string): string {
    return `${this.PREFIX}/${poleId}/alerts/local`;
  }

  static ack(poleId: string): string {
    return `${this.PREFIX}/${poleId}/cmd/ack`;
  }

  static commandTopic(poleId: string, type: 'relay' | 'lcd'): string {
    return `${this.PREFIX}/${poleId}/cmd/${type}`;
  }

  static dashboardRequest(clientId: string): string {
    return `${this.DASHBOARD_PREFIX}/${clientId}/request`;
  }

  static dashboardResponse(clientId: string): string {
    return `${this.DASHBOARD_PREFIX}/${clientId}/response`;
  }

  // Wildcard subscriptions
  static TELEMETRY_WILDCARD = `${this.PREFIX}/+/telemetry`;
  static STATUS_WILDCARD = `${this.PREFIX}/+/status`;
  static LOCAL_ALERT_WILDCARD = `${this.PREFIX}/+/alerts/local`;
  static ACK_WILDCARD = `${this.PREFIX}/+/cmd/ack`;
  static DASHBOARD_REQUEST_WILDCARD = `${this.DASHBOARD_PREFIX}/+/request`;

  /**
   * Parse pole ID from a topic string.
   * Returns null if the topic doesn't match the expected pattern.
   */
  static parsePoleId(topic: string): string | null {
    const parts = topic.split('/');
    if (parts.length < 3 || parts[0] !== this.PREFIX) return null;
    return parts[1];
  }
}
