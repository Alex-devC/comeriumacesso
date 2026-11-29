import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { createLogger } from './common/logging';
import { requestLoggingMiddleware } from './common/request-logging.middleware';
import type { Environment } from './config/environment';

export function configureApplication(app: INestApplication): void {
  const config = app.get<ConfigService<Environment, true>>(ConfigService);
  const origins = config.get('CORS_ORIGINS', { infer: true });
  app.use(requestLoggingMiddleware);
  app.enableCors({
    origin: origins.length > 0 ? origins : false,
    credentials: config.get('CORS_CREDENTIALS', { infer: true }),
    methods: ['GET', 'HEAD', 'OPTIONS', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Company-Id', 'X-Unit-Id'],
    exposedHeaders: ['X-Request-Id', 'Retry-After'],
  });
  app.enableShutdownHooks();
}

export async function createApplication(): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule, {
    logger: createLogger('log'),
    bufferLogs: true,
    abortOnError: false,
  });
  const config = app.get<ConfigService<Environment, true>>(ConfigService);
  app.useLogger(
    config.get('NODE_ENV', { infer: true }) === 'test'
      ? false
      : createLogger(config.get('LOG_LEVEL', { infer: true })),
  );
  configureApplication(app);
  return app;
}
