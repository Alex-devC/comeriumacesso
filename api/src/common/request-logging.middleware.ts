import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

const logger = new Logger('HTTP');

export const requestLoggingMiddleware: RequestHandler = (request, response, next): void => {
  const requestId = randomUUID();
  const started = performance.now();
  response.locals.requestId = requestId;
  response.setHeader('X-Request-Id', requestId);
  if (/^\/(auth|users|companies|profiles)(\/|$)/.test(request.path)) {
    response.setHeader('Cache-Control', 'no-store');
  }
  response.once('finish', () => {
    // Corpos, URLs, queries, cookies e headers não são registrados.
    logger.log({
      event: 'http_request',
      requestId,
      method: request.method,
      statusCode: response.statusCode,
      durationMs: Math.round((performance.now() - started) * 100) / 100,
    });
  });
  next();
};
