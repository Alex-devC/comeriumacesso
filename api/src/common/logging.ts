import { ConsoleLogger, type LogLevel } from '@nestjs/common';
import type { Environment } from '../config/environment';

export function createLogger(level: Environment['LOG_LEVEL']): ConsoleLogger {
  const levels: LogLevel[] = ['fatal', 'error', 'warn', 'log', 'debug', 'verbose'];
  return new ConsoleLogger({
    json: true,
    colors: false,
    logLevels: levels.slice(0, levels.indexOf(level) + 1),
  });
}
