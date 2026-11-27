// ─────────────────────────────────────────────────────────────────────────────
// Tests: Config & Rotating File Logger
// ─────────────────────────────────────────────────────────────────────────────

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { loadConfig } from '../../infrastructure/config/config';
import { RotatingFileLogger } from '../../shared/logger/Logger';

describe('loadConfig', () => {
  test('loads defaults cleanly', () => {
    const cfg = loadConfig({});
    expect(cfg.storageMode).toBe('mongo');
    expect(cfg.httpHost).toBe('127.0.0.1');
    expect(cfg.httpPort).toBe(3000);
    expect(cfg.faultConfig.voltageMax).toBe(250);
    expect(cfg.debounceSamples).toBe(3);
  });

  test('stops startup on invalid config values', () => {
    expect(() => loadConfig({ VOLTAGE_MIN: '260', VOLTAGE_MAX: '250' })).toThrow();
    expect(() => loadConfig({ DEBOUNCE_SAMPLES: '0' })).toThrow();
    expect(() => loadConfig({ LOG_LEVEL: 'verbose' })).toThrow();
    expect(() => loadConfig({ STORAGE_MODE: 'redis' })).toThrow();
    expect(() => loadConfig({ MQTT_KEEP_ALIVE: '0' })).toThrow();
    expect(() => loadConfig({ MQTT_RECONNECT_PERIOD: '-1' })).toThrow();
    expect(() => loadConfig({ TEMPERATURE_MAX: '-1' })).toThrow();
    expect(() => loadConfig({ HTTP_PORT: '70000' })).toThrow();
  });
});

describe('RotatingFileLogger', () => {
  test('writes log lines and rotates files when exceeding maxBytes', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smart-pole-log-'));
    const logPath = path.join(tmpDir, 'smart_pole.log');

    try {
      const logger = new RotatingFileLogger(logPath, 'info', 120, 3);
      for (let i = 0; i < 10; i++) {
        logger.info(`Log message number ${i} with padding for rotation`);
      }

      expect(fs.existsSync(logPath)).toBe(true);
      expect(fs.existsSync(`${logPath}.1`)).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
