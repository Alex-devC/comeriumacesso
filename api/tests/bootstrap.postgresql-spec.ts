import 'reflect-metadata';
import { Logger, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { validateEnvironment } from '../src/config/environment';
import { DATABASE_ADAPTER } from '../src/database/contracts/database';
import { PostgreSQLAdapter } from '../src/database/adapters/postgresql/postgresql.adapter';
import { postgresqlConfiguration } from '../src/database/adapters/postgresql/postgresql.config';
import {
  databaseIdentifier,
  ensurePostgresqlDatabase,
} from '../src/database/adapters/postgresql/postgresql.bootstrap';
import { StartupMigrations } from '../src/database/startup-migrations';

describe('Criação PostgreSQL real — bancos descartáveis explicitamente isolados', () => {
  const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
  const name = `comerium_bootstrap_${suffix}_test`;
  const deniedName = `comerium_denied_${suffix}_test`;
  const role = `test_bootstrap_${suffix}`;
  const password = randomBytes(32).toString('base64url');
  const config = () => ({
    ...postgresqlConfiguration(validateEnvironment(process.env)),
    database: name,
  });
  let admin: Client;
  let owned = false;
  let roleCreated = false;
  const adapters: PostgreSQLAdapter[] = [];
  const apps: INestApplication[] = [];
  beforeAll(async () => {
    if (process.env.DB_NAME !== 'comerium_acesso_test')
      throw new Error('Exige DB_NAME=comerium_acesso_test.');
    Logger.overrideLogger(false);
    const c = config();
    admin = new Client({
      host: c.host,
      port: c.port,
      user: c.adminUser ?? c.user,
      password: c.adminPassword ?? c.password,
      database: c.adminDatabase ?? 'postgres',
      connectionTimeoutMillis: 3000,
    });
    await admin.connect();
    // Never touch an existing database, even a test database with this random name.
    expect(
      (await admin.query('select 1 from pg_database where datname=any($1)', [[name, deniedName]]))
        .rowCount,
    ).toBe(0);
    expect((await admin.query('select 1 from pg_roles where rolname=$1', [role])).rowCount).toBe(0);
    owned = true;
  });
  afterAll(async () => {
    try {
      for (const app of apps) await app.close();
      for (const adapter of adapters) await adapter.close();
      // Only this run's absent-before-start UUID database, never the shared test DB.
      if (owned && /^comerium_bootstrap_[a-f0-9]{12}_test$/.test(name))
        await admin.query(`drop database if exists ${databaseIdentifier(name)}`);
      if (roleCreated) await admin.query(`drop role ${databaseIdentifier(role)}`);
    } finally {
      await admin?.end();
    }
  });
  async function application(adapter: PostgreSQLAdapter) {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DATABASE_ADAPTER)
      .useValue(adapter)
      .compile();
    const app = module.createNestApplication({ logger: false });
    apps.push(app);
    return app;
  }
  it('cria banco ausente, atribui proprietário e executa migrações antes de ficar pronto', async () => {
    const adapter = new PostgreSQLAdapter(config());
    adapters.push(adapter);
    const concurrent = new PostgreSQLAdapter(config());
    adapters.push(concurrent);
    const app = await application(adapter),
      other = await application(concurrent);
    await Promise.all([app.init(), other.init()]);
    const db = adapter.getPersistence();
    const history = await db
      .selectFrom('kysely_migration' as never)
      .selectAll()
      .execute();
    expect(history).toHaveLength(2);
    expect(JSON.stringify(history)).toContain('005_profiles');
    await db.schema
      .createTable('bootstrap_preserved')
      .addColumn('id', 'integer', (c) => c.primaryKey())
      .execute();
    await admin.query(
      `comment on database ${databaseIdentifier(name)} is 'isolated-bootstrap-test'`,
    );
  });
  it('banco existente e starts simultâneos preservam dados e histórico sem reaplicar', async () => {
    const db = adapters[0]!.getPersistence();
    const before = await db
      .selectFrom('kysely_migration' as never)
      .selectAll()
      .execute();
    const first = new PostgreSQLAdapter(config()),
      second = new PostgreSQLAdapter(config());
    adapters.push(first, second);
    const a = await application(first),
      b = await application(second);
    await Promise.all([a.init(), b.init()]);
    expect(
      await db
        .selectFrom('kysely_migration' as never)
        .selectAll()
        .execute(),
    ).toEqual(before);
    expect(await db.introspection.getTables()).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'bootstrap_preserved' })]),
    );
  });
  it('credencial sem CREATEDB falha com mensagem segura e não libera HTTP', async () => {
    // Password is generated in memory and quoted as a SQL literal, never logged.
    await admin.query(
      `create role ${databaseIdentifier(role)} login nocreatedb password '${password}'`,
    );
    roleCreated = true;
    const adapter = new PostgreSQLAdapter({
      ...config(),
      database: deniedName,
      user: role,
      password,
      adminUser: role,
      adminPassword: password,
    });
    adapters.push(adapter);
    const app = await application(adapter);
    await expect(app.init()).rejects.toThrow('Sem permissão para criar o banco');
    expect((app.getHttpServer() as { listening: boolean }).listening).toBe(false);
    expect(
      (await admin.query('select 1 from pg_database where datname=$1', [deniedName])).rowCount,
    ).toBe(0);
  });
  it('servidor indisponível impede inicialização e não expõe credenciais', async () => {
    const adapter = new PostgreSQLAdapter({
      ...config(),
      host: '127.0.0.1',
      port: 1,
      connectionTimeoutMs: 200,
    });
    adapters.push(adapter);
    const app = await application(adapter);
    await expect(app.init()).rejects.toThrow('Não foi possível verificar/criar');
    expect((app.getHttpServer() as { listening: boolean }).listening).toBe(false);
  });
  it('criadores simultâneos coordenam a verificação por advisory lock', async () => {
    await Promise.all([ensurePostgresqlDatabase(config()), ensurePostgresqlDatabase(config())]);
    expect((await admin.query('select 1 from pg_database where datname=$1', [name])).rowCount).toBe(
      1,
    );
    await new StartupMigrations(adapters[0]!).run();
  });
  it('recusa identificador SQL inseguro antes de conectar', async () => {
    for (const database of ['x";drop database comerium_acesso;--', 'x'.repeat(64), ''])
      await expect(ensurePostgresqlDatabase({ ...config(), database })).rejects.toThrow(
        'Nome de banco inválido',
      );
  });
});
