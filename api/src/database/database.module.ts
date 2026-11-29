import {
  Inject,
  Injectable,
  Module,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../config/environment';
import { ApplicationConfigModule } from '../config/config.module';
import { PostgreSQLAdapter } from './adapters/postgresql/postgresql.adapter';
import { configuredPostgresql } from './adapters/postgresql/postgresql.config';
import { StartupMigrations } from './startup-migrations';
import { DatabaseBootstrapError } from './adapters/postgresql/postgresql.bootstrap';
import { DATABASE_ADAPTER, type DatabaseAdapter, type DatabaseSchema } from './contracts/database';

@Injectable()
class DatabaseLifecycle implements OnModuleInit, OnModuleDestroy {
  constructor(
    @Inject(DATABASE_ADAPTER) private readonly adapter: DatabaseAdapter<DatabaseSchema>,
    private readonly migrations: StartupMigrations,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.adapter.ensureDatabase?.();
      await this.adapter.initialize();
      await this.migrations.run();
    } catch (error) {
      await this.adapter.close();
      if (error instanceof DatabaseBootstrapError) throw error;
      throw new Error('Inicializacao do banco falhou.', { cause: error });
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.adapter.close();
  }
}

@Module({
  imports: [ApplicationConfigModule],
  providers: [
    {
      provide: DATABASE_ADAPTER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>): DatabaseAdapter<DatabaseSchema> => {
        // A validação central recusa provedores ainda sem implementação.
        return new PostgreSQLAdapter(configuredPostgresql(config));
      },
    },
    StartupMigrations,
    DatabaseLifecycle,
  ],
  exports: [DATABASE_ADAPTER],
})
export class DatabaseModule {}
