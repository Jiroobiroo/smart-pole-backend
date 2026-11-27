// ─────────────────────────────────────────────────────────────────────────────
// Shared: Loggers (Console, Rotating File, Composite)
// Implements ILogger from Domain (DIP + Open/Closed).
// RotatingFileLogger matches Design Doc §12: 1 MB max size x 3 backups.
// ─────────────────────────────────────────────────────────────────────────────

import * as fs from 'fs';
import * as path from 'path';
import { ILogger, LogLevel } from '../../domain';

export type { ILogger as Logger, LogLevel };

const LEVEL_ORDER: readonly LogLevel[] = ['debug', 'info', 'warn', 'error'];

function shouldLog(minLevel: LogLevel, level: LogLevel): boolean {
  return LEVEL_ORDER.indexOf(level) >= LEVEL_ORDER.indexOf(minLevel);
}

function formatLogLine(level: LogLevel, msg: string, meta?: Record<string, unknown>): string {
  const ts = new Date().toISOString();
  const metaStr =
    meta && Object.keys(meta).length > 0 ? ' ' + safeJsonStringify(meta) : '';
  return `${ts} [${level.toUpperCase()}] ${msg}${metaStr}`;
}

function safeJsonStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return '"[unserializable metadata]"';
  }
}

export class ConsoleLogger implements ILogger {
  constructor(private readonly minLevel: LogLevel = 'info') {}

  debug(msg: string, meta?: Record<string, unknown>): void {
    if (shouldLog(this.minLevel, 'debug')) console.debug(formatLogLine('debug', msg, meta));
  }

  info(msg: string, meta?: Record<string, unknown>): void {
    if (shouldLog(this.minLevel, 'info')) console.info(formatLogLine('info', msg, meta));
  }

  warn(msg: string, meta?: Record<string, unknown>): void {
    if (shouldLog(this.minLevel, 'warn')) console.warn(formatLogLine('warn', msg, meta));
  }

  error(msg: string, meta?: Record<string, unknown>): void {
    if (shouldLog(this.minLevel, 'error')) console.error(formatLogLine('error', msg, meta));
  }
}

export class RotatingFileLogger implements ILogger {
  constructor(
    private readonly filePath: string,
    private readonly minLevel: LogLevel = 'info',
    private readonly maxBytes = 1024 * 1024, // 1 MB
    private readonly backupCount = 3,
  ) {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
  }

  debug(msg: string, meta?: Record<string, unknown>): void {
    this.write('debug', msg, meta);
  }

  info(msg: string, meta?: Record<string, unknown>): void {
    this.write('info', msg, meta);
  }

  warn(msg: string, meta?: Record<string, unknown>): void {
    this.write('warn', msg, meta);
  }

  error(msg: string, meta?: Record<string, unknown>): void {
    this.write('error', msg, meta);
  }

  private write(level: LogLevel, msg: string, meta?: Record<string, unknown>): void {
    if (!shouldLog(this.minLevel, level)) return;
    const line = formatLogLine(level, msg, meta) + '\n';

    try {
      this.rotateIfNeeded(Buffer.byteLength(line, 'utf8'));
      fs.appendFileSync(this.filePath, line, 'utf8');
    } catch (err) {
      console.error(
        formatLogLine('error', 'Failed to write log entry', {
          err: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }

  private rotateIfNeeded(incomingBytes: number): void {
    if (!fs.existsSync(this.filePath)) return;
    const stats = fs.statSync(this.filePath);
    if (stats.size + incomingBytes <= this.maxBytes) return;

    for (let i = this.backupCount; i >= 1; i--) {
      const src = i === 1 ? this.filePath : `${this.filePath}.${i - 1}`;
      const dst = `${this.filePath}.${i}`;
      if (fs.existsSync(src)) {
        if (i === this.backupCount && fs.existsSync(dst)) {
          fs.unlinkSync(dst);
        }
        fs.renameSync(src, dst);
      }
    }
  }
}

export class CompositeLogger implements ILogger {
  constructor(private readonly loggers: readonly ILogger[]) {}

  debug(msg: string, meta?: Record<string, unknown>): void {
    for (const l of this.loggers) l.debug(msg, meta);
  }

  info(msg: string, meta?: Record<string, unknown>): void {
    for (const l of this.loggers) l.info(msg, meta);
  }

  warn(msg: string, meta?: Record<string, unknown>): void {
    for (const l of this.loggers) l.warn(msg, meta);
  }

  error(msg: string, meta?: Record<string, unknown>): void {
    for (const l of this.loggers) l.error(msg, meta);
  }
}
