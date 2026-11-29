import 'reflect-metadata';
import { Logger, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';
import type { Server } from 'node:http';
import { sql } from 'kysely';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApplication } from '../src/application';
import { validateEnvironment } from '../src/config/environment';
import { PostgreSQLAdapter } from '../src/database/adapters/postgresql/postgresql.adapter';
import { postgresqlConfiguration } from '../src/database/adapters/postgresql/postgresql.config';
import { PostgreSQLMigrations } from '../src/database/adapters/postgresql/postgresql.migrations';
import { DATABASE_ADAPTER } from '../src/database/contracts/database';
import { StartupMigrations } from '../src/database/startup-migrations';

describe('Startup obrigatório — PostgreSQL e advisory lock reais', () => {
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  let adapter: PostgreSQLAdapter;
  let folder: string;
  let created = false;
  let runner: StartupMigrations;
  const applications: INestApplication[] = [];
  const db = () => adapter.getPersistence().withSchema(schema);
  const isolated = {
    provider: 'postgresql' as const,
    isInitialized: true,
    initialize: async () => {},
    close: async () => {},
    isAvailable: () => adapter.isAvailable(),
    getPersistence: db,
    transaction: <T>(operation: Parameters<PostgreSQLAdapter['transaction']>[0]) =>
      adapter.transaction(operation) as Promise<T>,
  };
  beforeAll(async () => {
    if (!process.env.DB_NAME?.endsWith('_test') || process.env.DB_NAME === 'comerium_acesso')
      throw new Error('Banco isolado obrigatório.');
    Logger.overrideLogger(false);
    adapter = new PostgreSQLAdapter(
      postgresqlConfiguration(validateEnvironment({ ...process.env, NODE_ENV: 'test' })),
    );
    await adapter.initialize();
    if (!(await adapter.isAvailable())) throw new Error('Banco de testes indisponível.');
    await adapter.getPersistence().schema.createSchema(schema).execute();
    created = true;
    folder = await mkdtemp(path.resolve(__dirname, '../.startup-test-'));
    runner = new StartupMigrations(isolated);
  });
  afterAll(async () => {
    try {
      for (const app of applications) await app.close();
      if (created) await adapter.getPersistence().schema.dropSchema(schema).cascade().execute();
    } finally {
      await adapter?.close();
      if (folder) await rm(folder, { recursive: true, force: true });
    }
  });
  const migration = (n: string, source: string) => writeFile(path.join(folder, `${n}.js`), source);
  const history = async () =>
    (await new PostgreSQLMigrations(isolated, folder, schema).execute('status', 'test')) as {
      migrations: { name: string; status: string }[];
    };
  async function application() {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DATABASE_ADAPTER)
      .useValue(isolated)
      .overrideProvider(StartupMigrations)
      .useValue({ run: () => runner.run(folder, schema) })
      .overrideProvider(ConfigService)
      .useValue(new ConfigService(validateEnvironment({ ...process.env, NODE_ENV: 'test' })))
      .compile();
    const app = module.createNestApplication({ logger: false });
    configureApplication(app);
    applications.push(app);
    return app;
  }
  it('aplica uma pendente antes de disponibilizar HTTP', async () => {
    await migration(
      '001',
      "exports.up=async db=>{await db.schema.createTable('startup_probe').addColumn('id','integer',c=>c.primaryKey()).execute();await db.insertInto('startup_probe').values({id:1}).execute();};",
    );
    const app = await application();
    await app.init();
    expect(
      (
        await sql<{
          count: string;
        }>`select count(*) from ${sql.table(`${schema}.startup_probe`)}`.execute(db())
      ).rows[0]?.count,
    ).toBe('1');
    await request(app.getHttpServer() as Server)
      .get('/health/ready')
      .expect(200);
    expect((await history()).migrations).toMatchObject([{ name: '001', status: 'applied' }]);
  });
  it('startup sem pendentes não reaplica nem altera histórico', async () => {
    const before = await db()
      .selectFrom(sql.table(`${schema}.kysely_migration`).as('history'))
      .selectAll()
      .execute();
    await runner.run(folder, schema);
    const after = await db()
      .selectFrom(sql.table(`${schema}.kysely_migration`).as('history'))
      .selectAll()
      .execute();
    expect(after).toEqual(before);
  });
  it('aplica várias pendentes na ordem', async () => {
    await migration(
      '002',
      "exports.up=async db=>{await db.insertInto('startup_probe').values({id:2}).execute();};",
    );
    await migration(
      '003',
      "exports.up=async db=>{const r=await db.selectFrom('startup_probe').select('id').where('id','=',2).executeTakeFirstOrThrow();await db.insertInto('startup_probe').values({id:r.id+1}).execute();};",
    );
    await runner.run(folder, schema);
    expect((await history()).migrations.map((v) => v.status)).toEqual([
      'applied',
      'applied',
      'applied',
    ]);
  });
  it('duas instâncias iniciam simultaneamente sem duplicar execução', async () => {
    await migration(
      '004',
      "exports.up=async db=>{await db.insertInto('startup_probe').values({id:4}).execute();};",
    );
    const first = await application();
    const second = await application();
    await Promise.all([first.init(), second.init()]);
    await request(first.getHttpServer() as Server)
      .get('/health/ready')
      .expect(200);
    await request(second.getHttpServer() as Server)
      .get('/health/ready')
      .expect(200);
    expect((await history()).migrations.filter((v) => v.name === '004')).toMatchObject([
      { name: '004', status: 'applied' },
    ]);
  });
  it('falha não abre HTTP, preserva histórico anterior e permite corrigir e repetir', async () => {
    await migration(
      '005',
      "exports.up=async db=>{await db.insertInto('startup_probe').values({id:5}).execute();throw Error('PRIVATE_MIGRATION_SECRET');};",
    );
    const app = await application();
    await expect(app.init()).rejects.toThrow('Inicializa');
    expect((app.getHttpServer() as Server).listening).toBe(false);
    expect((await history()).migrations.slice(0, 4).every((v) => v.status === 'applied')).toBe(
      true,
    );
    expect(
      (
        await sql<{
          count: string;
        }>`select count(*) from ${sql.table(`${schema}.startup_probe`)} where id=5`.execute(db())
      ).rows[0]?.count,
    ).toBe('0');
    // A fresh process must read the repaired version, independent of module caches.
    await writeFile(
      path.join(folder, '005.js'),
      "exports.up=async db=>{await db.insertInto('startup_probe').values({id:5}).execute();};",
    );
    const source = `
      require('reflect-metadata');
      const {Logger}=require('@nestjs/common'); Logger.overrideLogger(false);
      const {PostgreSQLAdapter}=require('./src/database/adapters/postgresql/postgresql.adapter');
      const {postgresqlConfiguration}=require('./src/database/adapters/postgresql/postgresql.config');
      const {validateEnvironment}=require('./src/config/environment');
      const {StartupMigrations}=require('./src/database/startup-migrations');
      (async()=>{const a=new PostgreSQLAdapter(postgresqlConfiguration(validateEnvironment(process.env)));try{await a.initialize(); await new StartupMigrations({isAvailable:()=>a.isAvailable(),getPersistence:()=>a.getPersistence().withSchema(process.argv[2])}).run(process.argv[1],process.argv[2]);}finally{await a.close();}})().catch(()=>{process.exitCode=1;});
    `;
    const repaired = spawnSync(
      process.execPath,
      ['--require', 'ts-node/register', '-e', source, folder, schema],
      {
        cwd: path.resolve(__dirname, '..'),
        env: { ...process.env, NODE_ENV: 'test' },
        encoding: 'utf8',
        windowsHide: true,
        timeout: 15000,
      },
    );
    expect(repaired.status).toBe(0);
    expect((await history()).migrations.at(-1)?.status).toBe('applied');
  });
  it('banco indisponível impede o startup e produz erro sanitizado', async () => {
    const unavailable = new PostgreSQLAdapter({
      ...postgresqlConfiguration(validateEnvironment({ ...process.env, NODE_ENV: 'test' })),
      host: '127.0.0.1',
      port: 1,
      connectionTimeoutMs: 200,
    });
    try {
      await unavailable.initialize();
      await expect(new StartupMigrations(unavailable).run()).rejects.toThrow('Migra');
    } finally {
      await unavailable.close();
    }
  });
  it('upgrade preserva identidades e vínculos legados sem inventar unidades', async () => {
    const legacySchema = `test_${randomUUID().replaceAll('-', '')}`;
    const legacyFolder = await mkdtemp(path.resolve(__dirname, '../.legacy-test-'));
    await adapter.getPersistence().schema.createSchema(legacySchema).execute();
    try {
      await copyFile(
        path.resolve(__dirname, '../migrations/postgresql/004_organization.js'),
        path.join(legacyFolder, '004_organization.js'),
      );
      const legacy = adapter.getPersistence().withSchema(legacySchema);
      await new PostgreSQLMigrations(
        { getPersistence: () => legacy },
        legacyFolder,
        legacySchema,
      ).execute('up', 'test');
      const userId = randomUUID();
      const companyId = randomUUID();
      const stamp = { created_at: new Date(), updated_at: new Date() };
      await legacy
        .insertInto('users')
        .values({
          ...stamp,
          id: userId,
          full_name: 'Legado',
          username: 'legacy',
          password_hash: 'legacy-preserved',
          status: 'active',
          is_platform_admin: false,
          last_login_at: null,
        })
        .execute();
      await legacy
        .insertInto('companies')
        .values({
          ...stamp,
          id: companyId,
          legal_name: 'Legado',
          display_name: 'Legado',
          status: 'active',
          tax_document: null,
        })
        .execute();
      await legacy
        .insertInto('company_memberships')
        .values({
          ...stamp,
          id: randomUUID(),
          company_id: companyId,
          user_id: userId,
          role: 'admin',
        })
        .execute();
      await new PostgreSQLMigrations(
        { getPersistence: () => legacy },
        undefined,
        legacySchema,
      ).execute('up', 'test');
      expect(
        await legacy
          .selectFrom('users')
          .select(['username', 'password_hash'])
          .where('id', '=', userId)
          .executeTakeFirst(),
      ).toEqual({ username: 'legacy', password_hash: 'legacy-preserved' });
      expect(await legacy.selectFrom('unit_memberships').selectAll().execute()).toEqual([]);
      expect(await legacy.selectFrom('user_profiles').selectAll().execute()).toHaveLength(1);
    } finally {
      await adapter.getPersistence().schema.dropSchema(legacySchema).cascade().execute();
      await rm(legacyFolder, { recursive: true, force: true });
    }
  });
});
