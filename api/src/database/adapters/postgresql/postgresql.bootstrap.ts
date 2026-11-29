import { Logger } from '@nestjs/common';
import { Client } from 'pg';
import type { PostgreSQLConfiguration } from './postgresql.config';

export class DatabaseBootstrapError extends Error {}

export function databaseIdentifier(name: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(name))
    throw new DatabaseBootstrapError(
      'Nome de banco inválido; use até 63 caracteres ASCII, letras, números e sublinhado.',
    );
  return `"${name.replaceAll('"', '""')}"`;
}

// CREATE DATABASE cannot run in a transaction. A session lock serializes creators
// on the maintenance database; migration locking remains on the application DB.
export async function ensurePostgresqlDatabase(config: PostgreSQLConfiguration): Promise<void> {
  const name = databaseIdentifier(config.database);
  if (process.env.NODE_ENV === 'test' && !config.database.endsWith('_test'))
    throw new DatabaseBootstrapError(
      'Startup de teste exige banco terminado em _test; banco operacional proibido.',
    );
  databaseIdentifier(config.adminDatabase ?? 'postgres');
  if (!config.user || config.user.includes('\0') || Buffer.byteLength(config.user) > 63)
    throw new DatabaseBootstrapError('DB_USER inválido para proprietário PostgreSQL.');
  const owner = `"${config.user.replaceAll('"', '""')}"`;
  const logger = new Logger('PostgreSQLBootstrap');
  const admin = new Client({
    host: config.host,
    port: config.port,
    database: config.adminDatabase ?? 'postgres',
    user: config.adminUser ?? config.user,
    password: config.adminPassword ?? config.password,
    ssl: config.ssl ? { rejectUnauthorized: true } : false,
    connectionTimeoutMillis: config.connectionTimeoutMs,
    query_timeout: config.connectionTimeoutMs,
    statement_timeout: config.connectionTimeoutMs,
    options: '-c search_path=public',
    application_name: 'comerium_acesso_bootstrap',
  });
  // Never log driver errors, which can include connection details.
  admin.on('error', () => undefined);
  try {
    await admin.connect();
    await admin.query('select pg_advisory_lock(194306, hashtext($1))', [config.database]);
    const exists = await admin.query('select 1 from pg_database where datname=$1', [
      config.database,
    ]);
    if (exists.rowCount === 0) {
      try {
        await admin.query(`create database ${name} owner ${owner}`);
        logger.log({ event: 'database_created', provider: 'postgresql' });
      } catch (error) {
        const code = (error as { code?: string }).code;
        // An external creator may not use our advisory lock. Confirm existence.
        if (
          code === '42P04' &&
          (await admin.query('select 1 from pg_database where datname=$1', [config.database]))
            .rowCount
        )
          return;
        if (code === '42501')
          throw new DatabaseBootstrapError(
            'Sem permissão para criar o banco. Configure DB_ADMIN_USER/DB_ADMIN_PASSWORD com CREATEDB e permissão para atribuir DB_USER como proprietário. Startup interrompido.',
          );
        throw error;
      }
    } else logger.log({ event: 'database_exists', provider: 'postgresql' });
  } catch (error) {
    if (error instanceof DatabaseBootstrapError) throw error;
    throw new DatabaseBootstrapError(
      'Não foi possível verificar/criar o banco PostgreSQL. Verifique disponibilidade, configuração e credencial administrativa. Startup interrompido.',
    );
  } finally {
    // Closing the session releases its advisory lock even after a failed query.
    await admin.end().catch(() => undefined);
  }
}
