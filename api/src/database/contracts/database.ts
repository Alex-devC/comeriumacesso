import type { Kysely, Transaction } from 'kysely';
import type { PolicySchema } from '../../profiles/model';
import type { AccessSchema } from '../../access/model';

export type DatabaseProvider = 'postgresql' | 'mysql' | 'sqlserver';

// As próximas etapas acrescentarão somente tabelas efetivamente especificadas.
export type DatabaseSchema = AccessSchema & PolicySchema;

export interface ConnectionConfiguration<Provider extends DatabaseProvider> {
  readonly provider: Provider;
  readonly host: string;
  readonly port: number;
  readonly database: string;
  readonly user: string;
  readonly password: string;
}

export interface DatabaseAvailability {
  readonly provider: DatabaseProvider;
  readonly isInitialized: boolean;
  isAvailable(): Promise<boolean>;
}

// Apenas recursos comuns do Kysely; opções como isolamento e tipos são do adaptador.
export interface DatabaseAdapter<Schema> extends DatabaseAvailability {
  ensureDatabase?(): Promise<void>;
  initialize(): Promise<void>;
  close(): Promise<void>;
  getPersistence(): Kysely<Schema>;
  transaction<Result>(
    operation: (transaction: Transaction<Schema>) => Promise<Result>,
  ): Promise<Result>;
}

export const DATABASE_ADAPTER = Symbol('DATABASE_ADAPTER');
