import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { HttpExceptionFilter } from './common/http-exception.filter';
import { ApplicationConfigModule } from './config/config.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [ApplicationConfigModule, HealthModule],
  providers: [{ provide: APP_FILTER, useClass: HttpExceptionFilter }],
})
export class AppModule {}
