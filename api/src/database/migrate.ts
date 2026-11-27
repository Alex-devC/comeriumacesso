import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { createLogger } from '../common/logging';
import { ApplicationConfigModule } from '../config/config.module';
import type { Environment } from '../config/environment';
import { PostgreSQLAdapter } from './adapters/postgresql/postgresql.adapter';
import { configuredPostgresql } from './adapters/postgresql/postgresql.config';
import {
  PostgreSQLMigrations,
  validateMigrationAction,
} from './adapters/postgresql/postgresql.migrations';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(ApplicationConfigModule, {
    logger: false,
    abortOnError: false,
  });
  let adapter: PostgreSQLAdapter | undefined;
  try {
    const config = app.get<ConfigService<Environment, true>>(ConfigService);
    const environment = config.get('NODE_ENV', { infer: true });
    const args = process.argv.slice(2);
    if (args.slice(1).some((arg) => arg !== '--confirm') || args.length > 2)
      throw new Error('Argumentos de migração inválidos.');
    const confirm = args[1] === '--confirm';
    const action = validateMigrationAction(args[0], environment, confirm);
    adapter = new PostgreSQLAdapter(configuredPostgresql(config));
    await adapter.initialize();
    if (!(await adapter.isAvailable())) throw new Error('Banco de dados indisponível.');
    const result = await new PostgreSQLMigrations(adapter).execute(action, environment, confirm);
    createLogger('log').log({
      event: 'database_migrations',
      provider: 'postgresql',
      action,
      ...result,
    });
  } finally {
    await adapter?.close();
    await app.close();
  }
}

void main().catch(() => {
  createLogger('error').error({
    event: 'database_migrations_failed',
    message:
      'Migrações não concluídas. Verifique configuração, conexão e arquivos. Down exige development e --confirm.',
  });
  process.exitCode = 1;
});
