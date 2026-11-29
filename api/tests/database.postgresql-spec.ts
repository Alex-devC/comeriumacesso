import 'reflect-metadata';
import { Logger, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { sql } from 'kysely';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createConnection, createServer, type Socket } from 'node:net';
import path from 'node:path';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApplication } from '../src/application';
import { validateEnvironment } from '../src/config/environment';
import { PostgreSQLAdapter } from '../src/database/adapters/postgresql/postgresql.adapter';
import {
  postgresqlConfiguration,
  type PostgreSQLConfiguration,
} from '../src/database/adapters/postgresql/postgresql.config';
import { PostgreSQLMigrations } from '../src/database/adapters/postgresql/postgresql.migrations';
import { StartupMigrations } from '../src/database/startup-migrations';
import { DATABASE_ADAPTER } from '../src/database/contracts/database';

type ProbeDatabase = { probe_record: { id: number } };

describe('PostgreSQL real — banco isolado', () => {
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  let config: PostgreSQLConfiguration;
  let adapter: PostgreSQLAdapter;
  let fixtureFolder: string | undefined;
  let schemaCreated = false;

  beforeAll(async () => {
    // Recusa antes de abrir qualquer conexão; nunca usa o banco de desenvolvimento.
    if (!process.env.DB_NAME?.endsWith('_test') || process.env.DB_NAME === 'comerium_acesso') {
      throw new Error(
        'Defina DB_NAME explicitamente para um banco isolado terminado em _test; disponibilize comerium_acesso_test se necessário.',
      );
    }
    Logger.overrideLogger(false);
    config = postgresqlConfiguration(validateEnvironment({ ...process.env, NODE_ENV: 'test' }));
    adapter = new PostgreSQLAdapter(config);
    await adapter.initialize();
    if (!(await adapter.isAvailable()))
      throw new Error(
        'PostgreSQL de teste indisponível; disponibilize comerium_acesso_test. Testes reais não foram aprovados.',
      );
    await adapter.getPersistence().schema.createSchema(schema).execute();
    schemaCreated = true;
    await adapter
      .getPersistence()
      .schema.withSchema(schema)
      .createTable('probe_record')
      .addColumn('id', 'integer', (column) => column.primaryKey())
      .execute();
  });

  afterAll(async () => {
    try {
      if (schemaCreated) {
        await adapter.getPersistence().schema.dropSchema(schema).cascade().execute();
        const remaining = await sql<{ exists: boolean }>`
          select exists(select 1 from pg_namespace where nspname = ${schema}) as exists
        `.execute(adapter.getPersistence());
        expect(remaining.rows[0]?.exists).toBe(false);
      }
    } finally {
      await adapter?.close();
      if (fixtureFolder) await rm(fixtureFolder, { recursive: true, force: true });
    }
  });

  it('conecta, inicializa uma única instância, verifica disponibilidade e executa consulta real', async () => {
    expect(adapter.isInitialized).toBe(true);
    const db = adapter.getPersistence();
    await adapter.initialize();
    expect(adapter.getPersistence()).toBe(db);
    expect(await adapter.isAvailable()).toBe(true);
    expect((await sql<{ value: number }>`select 42::integer as value`.execute(db)).rows).toEqual([
      { value: 42 },
    ]);
    expect(adapter.poolStatus().total).toBeGreaterThan(0);
    expect(adapter.poolStatus().total).toBeLessThanOrEqual(config.poolMax);
  });

  async function checkFailure(overrides: Partial<PostgreSQLConfiguration>): Promise<void> {
    const failed = new PostgreSQLAdapter({ ...config, ...overrides });
    try {
      await expect(failed.initialize()).resolves.toBeUndefined();
      expect(failed.isInitialized).toBe(true);
      expect(await failed.isAvailable()).toBe(false);
    } finally {
      await failed.close();
    }
    expect(failed.poolStatus()).toEqual({ total: 0, idle: 0, waiting: 0, closed: true });
  }

  it('trata conexão recusada sem impedir inicialização', async () => {
    const server = createServer();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Porta indisponível.');
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await checkFailure({ host: '127.0.0.1', port: address.port, connectionTimeoutMs: 200 });
  });

  it('recusa credenciais incorretas contra PostgreSQL real', async () => {
    await checkFailure({ password: `incorrect_${randomUUID()}` });
    await checkFailure({ password: '' });
  });

  it('recusa banco inexistente sem criar ou apagar bancos', async () => {
    await checkFailure({ database: `missing_${randomUUID().replaceAll('-', '')}` });
  });

  it('limita o tempo de conexão ao PostgreSQL real através de proxy com handshake atrasado', async () => {
    const sockets = new Set<Socket>();
    const proxy = createServer((client) => {
      const upstream = createConnection({ host: config.host, port: config.port });
      sockets.add(client);
      sockets.add(upstream);
      upstream.on('error', () => client.destroy());
      client.on('error', () => upstream.destroy());
      client.on('close', () => upstream.destroy());
      upstream.on('close', () => client.destroy());
      client.pipe(upstream);
      // O servidor real recebe o handshake; retemos sua resposta além do timeout.
      upstream.pause();
    });
    proxy.listen(0, '127.0.0.1');
    await once(proxy, 'listening');
    const address = proxy.address();
    if (!address || typeof address === 'string') throw new Error('Proxy indisponível.');
    const failed = new PostgreSQLAdapter({
      ...config,
      host: '127.0.0.1',
      port: address.port,
      connectionTimeoutMs: 150,
    });
    try {
      const start = Date.now();
      await failed.initialize();
      expect(Date.now() - start).toBeGreaterThanOrEqual(100);
      expect(Date.now() - start).toBeLessThan(3000);
      expect(await failed.isAvailable()).toBe(false);
    } finally {
      await failed.close();
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => proxy.close(() => resolve()));
    }
  });

  it('confirma transação com commit', async () => {
    await adapter.transaction(async (transaction) => {
      await transaction
        .withTables<ProbeDatabase>()
        .withSchema(schema)
        .insertInto('probe_record')
        .values({ id: 1 })
        .execute();
    });
    expect(
      await adapter
        .getPersistence()
        .withTables<ProbeDatabase>()
        .withSchema(schema)
        .selectFrom('probe_record')
        .selectAll()
        .execute(),
    ).toEqual([{ id: 1 }]);
  });

  it('reverte transação com rollback real', async () => {
    await expect(
      adapter.transaction(async (transaction) => {
        await transaction
          .withTables<ProbeDatabase>()
          .withSchema(schema)
          .insertInto('probe_record')
          .values({ id: 2 })
          .execute();
        throw new Error('rollback solicitado');
      }),
    ).rejects.toThrow('rollback solicitado');
    expect(
      await adapter
        .getPersistence()
        .withTables<ProbeDatabase>()
        .withSchema(schema)
        .selectFrom('probe_record')
        .selectAll()
        .where('id', '=', 2)
        .execute(),
    ).toEqual([]);
  });

  it('executa migração temporária, consulta status e reverte explicitamente só em desenvolvimento', async () => {
    const base = path.resolve(__dirname, '../tmp');
    await mkdir(base, { recursive: true });
    fixtureFolder = await mkdtemp(path.join(base, 'migrations-'));
    await writeFile(
      path.join(fixtureFolder, '001_infrastructure_probe.js'),
      `exports.up = async (db) => { await db.schema.withSchema('${schema}').createTable('migration_probe').addColumn('id', 'integer').execute(); };\nexports.down = async (db) => { await db.schema.withSchema('${schema}').dropTable('migration_probe').execute(); };\n`,
    );
    const migrations = new PostgreSQLMigrations(adapter, fixtureFolder, schema);
    await expect(migrations.execute('status', 'test')).resolves.toMatchObject({
      migrations: [{ status: 'pending' }],
    });
    await expect(migrations.execute('up', 'test')).resolves.toMatchObject({
      results: [{ status: 'Success', direction: 'Up' }],
    });
    expect(
      (
        await sql<{
          name: string | null;
        }>`select to_regclass(${`${schema}.migration_probe`})::text as name`.execute(
          adapter.getPersistence(),
        )
      ).rows[0]?.name,
    ).not.toBeNull();
    await expect(migrations.execute('status', 'test')).resolves.toMatchObject({
      migrations: [{ status: 'applied' }],
    });
    await expect(migrations.execute('down', 'production', true)).rejects.toThrow('Reversão exige');
    await expect(migrations.execute('down', 'test', true)).rejects.toThrow('Reversão exige');
    await expect(migrations.execute('down', 'development')).rejects.toThrow('--confirm');
    await expect(migrations.execute('status', 'test')).resolves.toMatchObject({
      migrations: [{ status: 'applied' }],
    });
    await expect(migrations.execute('down', 'development', true)).resolves.toMatchObject({
      results: [{ status: 'Success', direction: 'Down' }],
    });
    expect(
      (
        await sql<{
          name: string | null;
        }>`select to_regclass(${`${schema}.migration_probe`})::text as name`.execute(
          adapter.getPersistence(),
        )
      ).rows[0]?.name,
    ).toBeNull();
    await expect(migrations.execute('status', 'test')).resolves.toMatchObject({
      migrations: [{ status: 'pending' }],
    });
  });

  async function application(
    overrides: Partial<PostgreSQLConfiguration> = {},
  ): Promise<INestApplication> {
    const database = new PostgreSQLAdapter({ ...config, ...overrides });
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      .useValue(new ConfigService(validateEnvironment({ ...process.env, NODE_ENV: 'test' })))
      .overrideProvider(StartupMigrations)
      .useValue({
        run: async () => {
          if (!(await database.isAvailable())) throw new Error('Banco indisponivel.');
          return new PostgreSQLMigrations(
            { getPersistence: () => database.getPersistence().withSchema(schema) },
            undefined,
            schema,
          ).execute('up', 'test');
        },
      })
      .overrideProvider(DATABASE_ADAPTER)
      .useValue(database)
      .compile();
    const app = module.createNestApplication({ logger: false });
    configureApplication(app);
    try {
      await app.init();
      return app;
    } catch (e) {
      await app.close();
      throw e;
    }
  }

  it('health disponível, perda de conexão e recuperação com o mesmo pool, liberando recursos no close', async () => {
    let online = true;
    const sockets = new Set<Socket>();
    const proxy = createServer((client) => {
      if (!online) {
        client.destroy();
        return;
      }
      const upstream = createConnection({ host: config.host, port: config.port });
      sockets.add(client);
      sockets.add(upstream);
      client.on('error', () => upstream.destroy());
      upstream.on('error', () => client.destroy());
      client.on('close', () => {
        sockets.delete(client);
        upstream.destroy();
      });
      upstream.on('close', () => {
        sockets.delete(upstream);
        client.destroy();
      });
      client.pipe(upstream).pipe(client);
    });
    proxy.listen(0, '127.0.0.1');
    await once(proxy, 'listening');
    const address = proxy.address();
    if (!address || typeof address === 'string') throw new Error('Proxy indisponível.');
    const app = await application({
      host: '127.0.0.1',
      port: address.port,
      connectionTimeoutMs: 300,
    });
    const database = app.get<PostgreSQLAdapter>(DATABASE_ADAPTER);
    try {
      const server = app.getHttpServer() as Server;
      await request(server).get('/health').expect(200).expect({ status: 'ok' });
      await request(server).get('/health/ready').expect(200).expect({ status: 'ready' });
      online = false;
      for (const socket of sockets) socket.destroy();
      await request(server).get('/health/ready').expect(503);
      await request(server).get('/health').expect(200);
      online = true;
      await request(server).get('/health/ready').expect(200);
    } finally {
      await app.close();
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => proxy.close(() => resolve()));
    }
    expect(database.isInitialized).toBe(false);
    expect(database.poolStatus()).toEqual({ total: 0, idle: 0, waiting: 0, closed: true });
    await expect(database.close()).resolves.toBeUndefined();
    expect(await database.isAvailable()).toBe(false);
    expect(() => database.getPersistence()).toThrow('Persistência não inicializada');
  });

  it('recusa inicializacao com servidor indisponível e nao disponibiliza HTTP', async () => {
    await expect(
      application({ host: '127.0.0.1', port: 1, connectionTimeoutMs: 200 }),
    ).rejects.toThrow('Startup interrompido');
  });
});
