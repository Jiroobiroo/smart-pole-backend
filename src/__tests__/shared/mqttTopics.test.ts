// ─────────────────────────────────────────────────────────────────────────────
// Tests: MqttTopics utility
// ─────────────────────────────────────────────────────────────────────────────

import { MqttTopics } from '../../shared/mqtt/MqttTopics';

describe('MqttTopics', () => {
  test('telemetry returns correct topic', () => {
    expect(MqttTopics.telemetry('POLE-001')).toBe('poles/POLE-001/telemetry');
  });

  test('status returns correct topic', () => {
    expect(MqttTopics.status('POLE-001')).toBe('poles/POLE-001/status');
  });

  test('commandTopic for relay', () => {
    expect(MqttTopics.commandTopic('POLE-001', 'relay')).toBe('poles/POLE-001/cmd/relay');
  });

  test('commandTopic for lcd', () => {
    expect(MqttTopics.commandTopic('POLE-001', 'lcd')).toBe('poles/POLE-001/cmd/lcd');
  });

  test('dashboard requests and responses use per-client topics', () => {
    expect(MqttTopics.dashboardRequest('dash-test')).toBe('dashboard/dash-test/request');
    expect(MqttTopics.dashboardResponse('dash-test')).toBe('dashboard/dash-test/response');
    expect(MqttTopics.DASHBOARD_REQUEST_WILDCARD).toBe('dashboard/+/request');
  });

  test('parsePoleId extracts pole ID', () => {
    expect(MqttTopics.parsePoleId('poles/POLE-001/telemetry')).toBe('POLE-001');
  });

  test('parsePoleId returns null for unrelated topics', () => {
    expect(MqttTopics.parsePoleId('other/POLE-001/telemetry')).toBeNull();
  });

  test('wildcard topics contain +', () => {
    expect(MqttTopics.TELEMETRY_WILDCARD).toContain('+');
    expect(MqttTopics.STATUS_WILDCARD).toContain('+');
  });
});
