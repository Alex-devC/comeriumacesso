import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ExceptionFilter,
} from '@nestjs/common';
import { STATUS_CODES } from 'node:http';
import type { Response } from 'express';
import { DatabaseUnavailableException } from '../database/contracts/database-unavailable.exception';
import { ProfileImportConflictException } from '../profiles/import-conflict.exception';
import { LoginBlockedException } from '../access/login-limiter';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const requestId: unknown = response.locals.requestId;
    if (status >= 500) {
      this.logger.error({
        event: 'http_exception',
        requestId,
        statusCode: status,
        // Não expõe mensagens internas, stack traces ou valores de configuração.
        exceptionType: exception instanceof Error ? exception.name : 'UnknownError',
      });
    }
    if (response.headersSent) return;
    const message = STATUS_CODES[status] ?? 'Error';
    if (exception instanceof LoginBlockedException)
      response.setHeader('Retry-After', exception.retryAfterSeconds);
    response.status(status).json({
      statusCode: status,
      error: message,
      message:
        exception instanceof DatabaseUnavailableException ||
        exception instanceof LoginBlockedException
          ? exception.message
          : message,
      ...(exception instanceof LoginBlockedException
        ? { retryAfterSeconds: exception.retryAfterSeconds }
        : {}),
      requestId,
      timestamp: new Date().toISOString(),
      ...(exception instanceof ProfileImportConflictException
        ? { conflicts: exception.conflicts }
        : {}),
    });
  }
}
