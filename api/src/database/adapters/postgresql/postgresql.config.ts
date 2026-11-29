import type { Environment } from '../../../config/environment';
import type { ConfigService } from '@nestjs/config';
import type { ConnectionConfiguration } from '../../contracts/database';

export interface PostgreSQLConfiguration extends ConnectionConfiguration<'postgresql'> {
  readonly poolMin: number;
  readonly poolMax: number;
  readonly connectionTimeoutMs: number;
  readonly ssl: boolean;
  readonly adminDatabase?: string;
  readonly adminUser?: string;
  readonly adminPassword?: string;
}

export type DatabaseEnvironment = Pick<
  Environment,
  Extract<keyof Environment, `DB_${string}` | 'DATABASE_PROVIDER'>
>;

export function postgresqlConfiguration(environment: DatabaseEnvironment): PostgreSQLConfiguration {
  return {
    provider: environment.DATABASE_PROVIDER,
    host: environment.DB_HOST,
    port: environment.DB_PORT,
    database: environment.DB_NAME,
    user: environment.DB_USER,
    password: environment.DB_PASSWORD,
    poolMin: environment.DB_POOL_MIN,
    poolMax: environment.DB_POOL_MAX,
    connectionTimeoutMs: environment.DB_CONNECTION_TIMEOUT_MS,
    ssl: environment.DB_SSL,
    adminDatabase: environment.DB_ADMIN_DATABASE,
    adminUser: environment.DB_ADMIN_USER,
    adminPassword: environment.DB_ADMIN_PASSWORD,
  };
}

export function configuredPostgresql(
  config: ConfigService<Environment, true>,
): PostgreSQLConfiguration {
  return postgresqlConfiguration({
    DATABASE_PROVIDER: config.get('DATABASE_PROVIDER', { infer: true }),
    DB_HOST: config.get('DB_HOST', { infer: true }),
    DB_PORT: config.get('DB_PORT', { infer: true }),
    DB_NAME: config.get('DB_NAME', { infer: true }),
    DB_USER: config.get('DB_USER', { infer: true }),
    DB_PASSWORD: config.get('DB_PASSWORD', { infer: true }),
    DB_ADMIN_DATABASE: config.get('DB_ADMIN_DATABASE', { infer: true }),
    DB_ADMIN_USER: config.get('DB_ADMIN_USER', { infer: true }),
    DB_ADMIN_PASSWORD: config.get('DB_ADMIN_PASSWORD', { infer: true }),
    DB_POOL_MIN: config.get('DB_POOL_MIN', { infer: true }),
    DB_POOL_MAX: config.get('DB_POOL_MAX', { infer: true }),
    DB_CONNECTION_TIMEOUT_MS: config.get('DB_CONNECTION_TIMEOUT_MS', { infer: true }),
    DB_SSL: config.get('DB_SSL', { infer: true }),
  });
}
