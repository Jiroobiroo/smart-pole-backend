// ─────────────────────────────────────────────────────────────────────────────
// Tests: Pole Simulator Model
// ─────────────────────────────────────────────────────────────────────────────

import { PoleModel } from '../../../simulator/PoleModel';
import { executeSimulatorCommand, parseSimulatorCliArgs } from '../../../simulator/cliParser';

describe('PoleModel simulator', () => {
  test('produces nominal telemetry and handles relay + LCD commands', () => {
    const model = new PoleModel('POLE-SIM-1');

    const relayRes = model.handleRelayCommand({ cmd_id: 'cmd_1', state: true });
    expect(relayRes.ack.result).toBe('ok');

    const lcdTextRes = model.handleLcdCommand({ cmd_id: 'cmd_2', mode: 'text', text: 'HI ' });
    expect(lcdTextRes.ack.result).toBe('ok');

    const lcdCharRes = model.handleLcdCommand({ cmd_id: 'cmd_3', mode: 'char', char: '!' });
    expect(lcdCharRes.ack.result).toBe('ok');

    const { telemetry, localAlert } = model.sampleTelemetry();
    expect(telemetry.relay).toBe(true);
    expect(telemetry.lcd_text).toBe('HI !');
    expect(telemetry.power_w).toBeCloseTo(telemetry.voltage_v * telemetry.current_a, 1);
    expect(localAlert).toBeUndefined();
  });

  test('triggers local safety cut-off and latches relay OFF on overtemperature', () => {
    const model = new PoleModel('POLE-SIM-2');
    model.handleRelayCommand({ cmd_id: 'cmd_1', state: true });
    model.injectFault('overtemperature');

    const { telemetry, localAlert } = model.sampleTelemetry();
    expect(telemetry.relay).toBe(false);
    expect(localAlert?.type).toBe('LOCAL_CUTOFF');

    // Subsequent ON command is rejected while safety latch/fault is active
    const retry = model.handleRelayCommand({ cmd_id: 'cmd_2', state: true });
    expect(retry.ack.result).toBe('error');
    expect(retry.ack.detail).toContain('safety');
  });

  test('CLI argument parser validates pole, port, fault, and interval', () => {
    const opts = parseSimulatorCliArgs([
      '--pole',
      'POLE-007',
      '--port',
      '1884',
      '--fault',
      'over_voltage',
      '--interval',
      '1000',
    ]);
    expect(opts).toEqual({
      poleId: 'POLE-007',
      host: 'localhost',
      port: 1884,
      fault: 'over_voltage',
      intervalMs: 1000,
    });

    expect(() => parseSimulatorCliArgs(['--port', 'not-a-port'])).toThrow();
    expect(() => parseSimulatorCliArgs(['--fault', 'invalid_fault'])).toThrow();
    expect(() => parseSimulatorCliArgs(['--pole', '../bad'])).toThrow();
    expect(() => parseSimulatorCliArgs(['--interval', '10'])).toThrow();
  });

  test('Interactive CLI commands mutate model cleanly and report invalid usage', () => {
    const model = new PoleModel('POLE-CLI');
    expect(executeSimulatorCommand('fault overcurrent', model).action).toBe('fault');
    expect(model.activeFault).toBe('overcurrent');

    expect(executeSimulatorCommand('relay invalid', model).action).toBe('error');
    expect(executeSimulatorCommand('relay on', model).action).toBe('relay');
    expect(model.relay).toBe(true);

    expect(executeSimulatorCommand('lcd STREET OK', model).action).toBe('lcd');
    expect(model.lcdText).toBe('STREET OK');

    expect(executeSimulatorCommand('unknowncmd', model).action).toBe('error');
    expect(executeSimulatorCommand('quit', model).action).toBe('quit');
  });
});
