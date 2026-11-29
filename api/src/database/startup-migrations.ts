import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { DATABASE_ADAPTER, type DatabaseAdapter, type DatabaseSchema } from './contracts/database';
import { PostgreSQLMigrations } from './adapters/postgresql/postgresql.migrations';
@Injectable()
export class StartupMigrations {
  private readonly logger = new Logger('StartupMigrations');
  constructor(
    @Inject(DATABASE_ADAPTER) private readonly adapter: DatabaseAdapter<DatabaseSchema>,
  ) {}
  async run(folder?: string, migrationTableSchema?: string): Promise<void> {
    try {
      if (!(await this.adapter.isAvailable())) throw new Error();
      const db = this.adapter.getPersistence();
      const schema =
        migrationTableSchema ??
        (await sql<{ name: string }>`select current_schema() as name`.execute(db)).rows[0]?.name;
      if (!schema) throw new Error();
      // Kysely's PostgreSQL Migrator acquires and releases a dedicated advisory lock
      // on the same connection; it rechecks history under lock and never calls down.
      const result = await new PostgreSQLMigrations(this.adapter, folder, schema).execute(
        'up',
        'production',
      );
      this.logger.log({ event: 'startup_migrations_completed', ...result });
    } catch {
      this.logger.error({
        event: 'startup_migrations_failed',
        message: 'Migracao obrigatoria falhou. Inicializacao interrompida.',
      });
      throw new Error('Migracao obrigatoria falhou.');
    }
  }
}
