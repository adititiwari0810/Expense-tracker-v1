/**
 * Structured logger for production observability.
 * Outputs JSON lines for easy parsing by log aggregators.
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LOG_LEVELS: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };
const CURRENT_LEVEL: number = LOG_LEVELS[(process.env.LOG_LEVEL as LogLevel) || 'info'] ?? LOG_LEVELS.info;

function formatLog(level: LogLevel, message: string, meta: Record<string, unknown> = {}): string {
  return JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    message,
    ...meta,
  });
}

const logger = {
  debug(message: string, meta?: Record<string, unknown>): void {
    if (CURRENT_LEVEL <= LOG_LEVELS.debug) {
      console.debug(formatLog('debug', message, meta));
    }
  },
  info(message: string, meta?: Record<string, unknown>): void {
    if (CURRENT_LEVEL <= LOG_LEVELS.info) {
      console.info(formatLog('info', message, meta));
    }
  },
  warn(message: string, meta?: Record<string, unknown>): void {
    if (CURRENT_LEVEL <= LOG_LEVELS.warn) {
      console.warn(formatLog('warn', message, meta));
    }
  },
  error(message: string, meta?: Record<string, unknown>): void {
    if (CURRENT_LEVEL <= LOG_LEVELS.error) {
      console.error(formatLog('error', message, meta));
    }
  },
};

export default logger;
