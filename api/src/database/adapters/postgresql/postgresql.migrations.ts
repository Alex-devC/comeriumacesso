import { promises as fs } from 'node:fs';
import path from 'node:path';
import { FileMigrationProvider, Migrator } from 'kysely';
import type { DatabaseSchema } from '../../contracts/database';
import type { PostgreSQLAdapter } from './postgresql.adapter';

export type MigrationAction = 'up' | 'status' | 'down';

export function validateMigrationAction(
  action: string | undefined,
  environment: string,
  confirm: boolean,
): MigrationAction {
  if (action !== 'up' && action !== 'status' && action !== 'down') {
    throw new Error('Use up, status ou down.');
  }
  if (action === 'down' && (environment !== 'development' || !confirm)) {
    throw new Error('Reversão exige NODE_ENV=development e --confirm explícito.');
  }
  return action;
}

export class PostgreSQLMigrations {
  private readonly migrator: Migrator;

  constructor(
    adapter: Pick<PostgreSQLAdapter<DatabaseSchema>, 'getPersistence'>,
    folder = path.resolve(__dirname, '../../../../migrations/postgresql'),
    migrationTableSchema?: string,
  ) {
    this.migrator = new Migrator({
      db: adapter.getPersistence(),
      provider: new FileMigrationProvider({ fs, path, migrationFolder: folder }),
      migrationTableSchema,
    });
  }

  async execute(action: MigrationAction, environment: string, confirm = false): Promise<object> {
    validateMigrationAction(action, environment, confirm);
    if (action === 'status') {
      const migrations = await this.migrator.getMigrations();
      return {
        migrations: migrations.map(({ name, executedAt }) => ({
          name,
          status: executedAt ? 'applied' : 'pending',
          executedAt,
        })),
      };
    }
    const result =
      action === 'up' ? await this.migrator.migrateToLatest() : await this.migrator.migrateDown();
    // O Migrator retorna erros em vez de lançá-los. Nunca imprimir seu conteúdo.
    if (result.error)
      throw new Error('Falha na migração PostgreSQL. Verifique as migrações e a conexão.');
    return { results: result.results ?? [] };
  }
}
