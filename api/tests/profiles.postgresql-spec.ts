import 'reflect-metadata';
import { Logger, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApplication } from '../src/application';
import { validateEnvironment } from '../src/config/environment';
import { PasswordService } from '../src/access/password.service';
import { PostgreSQLAdapter } from '../src/database/adapters/postgresql/postgresql.adapter';
import { PostgreSQLAccessRepository } from '../src/database/adapters/postgresql/access.repository';
import { PostgreSQLPolicyRepository } from '../src/database/adapters/postgresql/policy.repository';
import { postgresqlConfiguration } from '../src/database/adapters/postgresql/postgresql.config';
import { PostgreSQLMigrations } from '../src/database/adapters/postgresql/postgresql.migrations';
import { DATABASE_ADAPTER } from '../src/database/contracts/database';
import { StartupMigrations } from '../src/database/startup-migrations';
import type { Profile, ProfilePackage } from '../src/profiles/model';

describe('Revisão Etapa 04 — perfis, isolamento e instalação reais', () => {
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const password = randomBytes(24).toString('base64url');
  const initialPassword = randomBytes(24).toString('base64url');
  let adapter: PostgreSQLAdapter;
  let repo: PostgreSQLAccessRepository;
  let policies: PostgreSQLPolicyRepository;
  let migrations: PostgreSQLMigrations;
  let app: INestApplication;
  let server: Server;
  let created = false;
  let platformId: string;
  let platformToken: string;
  let company: string;
  let otherCompany: string;
  let first: string;
  let second: string;
  let foreignUnit: string;
  let adminId: string;
  let adminToken: string;
  let conciergeId: string;
  let conciergeToken: string;
  let basic: (Profile & { permissions: { module_id: string; operation_id: string }[] })[];
  const auth = (token = platformToken) => ({ Authorization: `Bearer ${token}` });
  const scope = (token = platformToken, c = company) => ({ ...auth(token), 'X-Company-Id': c });
  const login = async (username: string, pass = password) => {
    const response = await request(server)
      .post('/auth/login')
      .send({ username, password: pass })
      .expect(200);
    return (response.body as { access_token: string }).access_token;
  };
  beforeAll(async () => {
    if (!process.env.DB_NAME?.endsWith('_test') || process.env.DB_NAME === 'comerium_acesso')
      throw new Error('DB_NAME de teste obrigatório.');
    Logger.overrideLogger(false);
    const env = validateEnvironment({
      ...process.env,
      NODE_ENV: 'test',
      AUTH_LOGIN_MAX_ATTEMPTS: '100',
      AUTH_LOGIN_IP_MAX_ATTEMPTS: '500',
    });
    adapter = new PostgreSQLAdapter(postgresqlConfiguration(env));
    await adapter.initialize();
    if (!(await adapter.isAvailable())) throw new Error('Banco de testes indisponível.');
    await adapter.getPersistence().schema.createSchema(schema).execute();
    created = true;
    const isolated = {
      provider: 'postgresql' as const,
      isInitialized: true,
      initialize: async () => {},
      close: async () => {},
      isAvailable: () => adapter.isAvailable(),
      getPersistence: () => adapter.getPersistence().withSchema(schema),
      transaction: adapter.transaction.bind(adapter),
    };
    migrations = new PostgreSQLMigrations(isolated, undefined, schema);
    await migrations.execute('up', 'test');
    repo = new PostgreSQLAccessRepository(isolated);
    policies = new PostgreSQLPolicyRepository(isolated);
    const platform = await repo.provisionInitial({
      full_name: 'Instalador',
      username: 'installer',
      password_hash: await new PasswordService().hash(initialPassword),
    });
    platformId = platform!.id;
    expect(platform).toMatchObject({ is_platform_admin: true, must_change_password: true });
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DATABASE_ADAPTER)
      .useValue(isolated)
      .overrideProvider(StartupMigrations)
      .useValue({ run: () => migrations.execute('up', 'test') })
      .overrideProvider(ConfigService)
      .useValue(new ConfigService(env))
      .compile();
    app = module.createNestApplication({ logger: false });
    configureApplication(app);
    await app.init();
    server = app.getHttpServer() as Server;
    platformToken = await login('installer', initialPassword);
  });
  afterAll(async () => {
    try {
      await app?.close();
      if (created) await adapter.getPersistence().schema.dropSchema(schema).cascade().execute();
    } finally {
      await adapter?.close();
    }
  });
  it('bloqueia funcionalidades enquanto a senha inicial não for alterada', async () => {
    await request(server).get('/companies').set(auth()).expect(403);
    await request(server).get('/auth/contexts').set(auth()).expect(403);
    const me = await request(server).get('/auth/me').set(auth()).expect(200);
    expect(me.body).toMatchObject({ is_platform_admin: true, must_change_password: true });
    expect(JSON.stringify(me.body)).not.toMatch(/password_hash|access_token/);
    await request(server)
      .post('/auth/password')
      .set(auth())
      .send({ current_password: 'incorrect', new_password: password })
      .expect(401);
    await request(server)
      .post('/auth/password')
      .set(auth())
      .send({ current_password: initialPassword, new_password: password })
      .expect(200);
    await request(server).get('/auth/me').set(auth()).expect(401);
    platformToken = await login('installer');
  });
  it('segundo provisionamento concorrente não substitui nem duplica administrador', async () => {
    const input = {
      full_name: 'Outro',
      username: 'another',
      password_hash: await new PasswordService().hash(password),
    };
    expect(await Promise.all([repo.provisionInitial(input), repo.provisionInitial(input)])).toEqual(
      [undefined, undefined],
    );
    expect(await repo.userByUsername('another')).toBeUndefined();
    expect((await repo.user(platformId))?.username).toBe('installer');
  });
  it('plataforma opera sem perfil ou vínculo e tem acesso às empresas de qualquer criador', async () => {
    expect(await policies.bindings(platformId, randomUUID())).toEqual([]);
    const a = await request(server)
      .post('/companies')
      .set(auth())
      .send({ legal_name: 'Dahma', display_name: 'Dahma' })
      .expect(201);
    company = (a.body as { id: string }).id;
    const b = await request(server)
      .post('/companies')
      .set(auth())
      .send({ legal_name: 'Outra', display_name: 'Outra' })
      .expect(201);
    otherCompany = (b.body as { id: string }).id;
    for (const [c, name] of [
      [company, 'Dahma 1'],
      [company, 'Dahma 2'],
      [otherCompany, 'Outra 1'],
    ]) {
      const result = await request(server)
        .post(`/companies/${c}/units`)
        .set(auth())
        .send({ name })
        .expect(201);
      const id = (result.body as { id: string }).id;
      if (name === 'Dahma 1') first = id;
      else if (name === 'Dahma 2') second = id;
      else foreignUnit = id;
    }
    // Remove incidental creator links: the platform exception must stand on its own.
    await policies.replaceBindings(platformId, company, [], [], true);
    await request(server).get(`/companies/${company}/units/${first}`).set(auth()).expect(200);
    await request(server)
      .post(`/companies/${company}/units`)
      .set(auth())
      .send({ name: 'Dahma 3' })
      .expect(201);
  });
  it('instala cinco modelos editáveis por empresa, com origem e seed idempotente', async () => {
    basic = await policies.profiles(company);
    expect(basic).toHaveLength(5);
    expect(basic.every((p) => p.origin === 'installation' && p.basic_key)).toBe(true);
    expect(basic.find((p) => p.key === 'company-admin')!.permissions).toHaveLength(19);
    expect(
      basic.some((p) =>
        p.permissions.some(
          (v) =>
            v.operation_id === 'delete' ||
            (v.module_id === 'companies' && v.operation_id === 'create'),
        ),
      ),
    ).toBe(false);
    expect(
      basic.find((p) => p.key === 'concierge')!.permissions.every((p) => p.operation_id === 'read'),
    ).toBe(true);
    await migrations.execute('up', 'test');
    expect(await policies.profiles(company)).toHaveLength(5);
  });
  it('exige perfil e unidade e impede promoção por cadastro comum', async () => {
    const body = { full_name: 'Usuário', username: 'invaliduser', password };
    for (const invalid of [
      body,
      { ...body, unit_ids: [first] },
      { ...body, profile_ids: [basic[0]!.id] },
      { ...body, unit_ids: [foreignUnit], profile_ids: [basic[0]!.id] },
      { ...body, unit_ids: [first], profile_ids: [basic[0]!.id], is_platform_admin: true },
    ]) {
      const result = await request(server).post('/users').set(scope()).send(invalid);
      expect([400, 422]).toContain(result.status);
    }
    expect(await repo.userByUsername('invaliduser')).toBeUndefined();
  });
  it('cria administradores e porteiro por perfis, sem conferir privilégio de plataforma', async () => {
    for (const [username, key] of [
      ['orgadmin', 'company-admin'],
      ['concierge', 'concierge'],
    ] as const) {
      const result = await request(server)
        .post('/users')
        .set(scope())
        .send({
          full_name: username,
          username,
          password,
          unit_ids: [first],
          profile_ids: [basic.find((p) => p.key === key)!.id],
        })
        .expect(201);
      const id = (result.body as { id: string }).id;
      expect((await repo.user(id))?.is_platform_admin).toBe(false);
      if (key === 'company-admin') {
        adminId = id;
        adminToken = await login(username);
      } else {
        conciergeId = id;
        conciergeToken = await login(username);
      }
    }
    await request(server)
      .post('/companies')
      .set(auth(adminToken))
      .send({ legal_name: 'Escalada', display_name: 'Escalada' })
      .expect(403);
  });
  it('administrador concede Dahma 2 sem vínculo pessoal e não administra outra empresa', async () => {
    expect(await repo.unitLinked(adminId, company, second)).toBe(false);
    await request(server)
      .post(`/users/${conciergeId}/companies/${company}/units`)
      .set(auth(adminToken))
      .send({ unit_id: second })
      .expect(204);
    await request(server)
      .post(`/users/${conciergeId}/companies/${otherCompany}/units`)
      .set(auth(adminToken))
      .send({ unit_id: foreignUnit })
      .expect(403);
    await request(server).get(`/companies/${otherCompany}`).set(auth(adminToken)).expect(403);
    await request(server)
      .post(`/users/${conciergeId}/companies/${company}/bindings`)
      .set(auth(adminToken))
      .send({
        unit_ids: [first],
        profiles: [{ profile_id: basic.find((p) => p.key === 'concierge')!.id, unit_id: null }],
      })
      .expect(204);
  });
  it('porteiro só acessa sua unidade e a chamada HTTP direta respeita permissões', async () => {
    await request(server)
      .get(`/companies/${company}/units/${first}`)
      .set(auth(conciergeToken))
      .expect(200);
    await request(server)
      .get(`/companies/${company}/units/${second}`)
      .set(auth(conciergeToken))
      .expect(403);
    await request(server).get('/users').set(scope(conciergeToken)).expect(403);
    await request(server)
      .patch(`/companies/${company}`)
      .set(auth(conciergeToken))
      .send({ display_name: 'Ataque' })
      .expect(403);
    await request(server).get('/profiles').set(scope(conciergeToken)).expect(403);
  });
  it('mesmo usuário tem perfis distintos por unidade e alterações valem na sessão atual', async () => {
    const custom = await request(server)
      .post('/profiles')
      .set(scope())
      .send({
        key: 'sharing-reader',
        name: 'Consulta compartilhada',
        description: '',
        permissions: [{ module_id: 'sharing', operation_id: 'read' }],
      })
      .expect(201);
    const profileId = (custom.body as { id: string }).id;
    await request(server)
      .post(`/users/${conciergeId}/companies/${company}/bindings`)
      .set(auth(adminToken))
      .send({
        unit_ids: [first, second],
        profiles: [
          { profile_id: basic.find((p) => p.key === 'concierge')!.id, unit_id: first },
          { profile_id: profileId, unit_id: second },
        ],
      })
      .expect(204);
    const effective = await request(server)
      .get('/auth/permissions')
      .set({ ...scope(conciergeToken), 'X-Unit-Id': second })
      .expect(200);
    expect(effective.body).toEqual([{ module_id: 'sharing', operation_id: 'read' }]);
    await request(server)
      .get(`/auth/contexts?company_id=${company}`)
      .set(auth(conciergeToken))
      .expect(200);
    const selected = await request(server)
      .post('/auth/context')
      .set(auth(conciergeToken))
      .send({ company_id: company, unit_id: second })
      .expect(200);
    expect(Object.keys((selected.body as { company: object }).company).sort()).toEqual([
      'display_name',
      'id',
    ]);
    await request(server).get(`/companies/${company}/units`).set(auth(conciergeToken)).expect(403);
    await request(server)
      .get(`/companies/${company}/units/${second}`)
      .set(auth(conciergeToken))
      .expect(403);
    await request(server)
      .patch(`/profiles/${profileId}`)
      .set(scope())
      .send({
        key: 'sharing-reader',
        name: 'Consulta compartilhada',
        description: '',
        status: 'inactive',
        permissions: [{ module_id: 'sharing', operation_id: 'read' }],
      })
      .expect(200);
    await request(server)
      .post('/auth/context')
      .set(auth(conciergeToken))
      .send({ company_id: company, unit_id: second })
      .expect(403);
    await request(server)
      .patch(`/profiles/${profileId}`)
      .set(scope())
      .send({
        key: 'sharing-reader',
        name: 'Consulta compartilhada',
        description: '',
        status: 'active',
        permissions: [{ module_id: 'sharing', operation_id: 'read' }],
      })
      .expect(200);
  });
  it('compartilhamento separa consulta/alteração e sempre recusa históricos operacionais', async () => {
    await request(server)
      .patch(`/companies/${company}/sharing/residents`)
      .set(auth(adminToken))
      .send({
        enabled: true,
        units: [
          { unit_id: first, can_read: false, can_update: true },
          { unit_id: second, can_read: true, can_update: false },
        ],
      })
      .expect(204);
    const check = {
      category: 'residents',
      origin_unit_id: first,
      target_unit_id: second,
      operation: 'read',
      data_kind: 'registration',
    };
    await request(server)
      .post(`/companies/${company}/sharing/check`)
      .set(auth(conciergeToken))
      .send(check)
      .expect(200);
    await request(server)
      .post(`/companies/${company}/sharing/check`)
      .set(auth(conciergeToken))
      .send({ ...check, operation: 'update' })
      .expect(403);
    await request(server)
      .post(`/companies/${company}/sharing/check`)
      .set(auth())
      .send({ ...check, operation: 'update' })
      .expect(403);
    await request(server)
      .post(`/companies/${company}/sharing/check`)
      .set(auth())
      .send({ ...check, origin_unit_id: second, target_unit_id: first, operation: 'update' })
      .expect(200);
    await request(server)
      .post(`/companies/${company}/sharing/check`)
      .set(auth())
      .send({ ...check, origin_unit_id: second, target_unit_id: first, operation: 'read' })
      .expect(403);
    await request(server)
      .post(`/companies/${company}/sharing/check`)
      .set(auth())
      .send({ ...check, data_kind: 'operational' })
      .expect(403);
    await request(server)
      .patch(`/companies/${company}/sharing/residents`)
      .set(auth(adminToken))
      .send({ enabled: true, units: [{ unit_id: foreignUnit, can_read: true, can_update: true }] })
      .expect(422);
    await request(server)
      .patch(`/companies/${otherCompany}/sharing/residents`)
      .set(auth(adminToken))
      .send({ enabled: false, units: [] })
      .expect(403);
  });
  it('exporta somente configurações versionadas e identifica conflitos sem gravação', async () => {
    const result = await request(server).post('/profiles/export').set(scope()).expect(200);
    const pack = result.body as ProfilePackage;
    expect(pack.package.version).toBe(1);
    expect(pack.configuration.profiles).toHaveLength(6);
    expect(JSON.stringify(pack)).not.toMatch(/password|username|token|history|user_id|company_id/);
    const validation = await request(server)
      .post('/profiles/import/validate')
      .set(scope())
      .send({ package: pack, strategy: 'reject' })
      .expect(200);
    expect((validation.body as { conflicts: string[] }).conflicts).toHaveLength(6);
    const conflict = await request(server)
      .post('/profiles/import')
      .set(scope())
      .send({ package: pack, strategy: 'reject' })
      .expect(409);
    expect((conflict.body as { conflicts: string[] }).conflicts).toHaveLength(6);
    await request(server)
      .post('/profiles/import')
      .set(scope())
      .send({ package: pack, strategy: 'skip' })
      .expect(200);
    expect(await policies.profiles(company)).toHaveLength(6);
  });
  it('importa, substitui somente por opção explícita e rejeita pacote inválido sem aplicação parcial', async () => {
    const pack = (await request(server).post('/profiles/export').set(scope()).expect(200))
      .body as ProfilePackage;
    pack.configuration.profiles = [
      {
        key: 'imported',
        name: 'Importado',
        description: '',
        permissions: [{ module_id: 'units', operation_id: 'read' }],
      },
    ];
    await request(server)
      .post('/profiles/import')
      .set(scope())
      .send({ package: pack, strategy: 'reject' })
      .expect(200);
    pack.configuration.profiles[0]!.name = 'Substituído';
    await request(server)
      .post('/profiles/import')
      .set(scope())
      .send({ package: pack, strategy: 'replace' })
      .expect(200);
    expect((await policies.profiles(company)).find((p) => p.key === 'imported')?.name).toBe(
      'Substituído',
    );
    const original = structuredClone(pack);
    for (const invalid of [
      { ...pack, package: { ...pack.package, version: 2 } },
      { ...pack, users: [] },
      {
        ...pack,
        configuration: {
          profiles: [pack.configuration.profiles[0], pack.configuration.profiles[0]],
        },
      },
      {
        ...pack,
        configuration: {
          profiles: [
            { key: 'partial', name: 'Parcial', description: '', permissions: [] },
            {
              key: 'unknown',
              name: 'Inválido',
              description: '',
              permissions: [{ module_id: 'unknown', operation_id: 'read' }],
            },
          ],
        },
      },
    ]) {
      const response = await request(server)
        .post('/profiles/import')
        .set(scope())
        .send({ package: invalid, strategy: 'replace' });
      expect([400, 422]).toContain(response.status);
    }
    expect(
      (await policies.profiles(company)).some((p) => ['partial', 'unknown'].includes(p.key)),
    ).toBe(false);
    // Force a late SQL failure after the first insert: the transaction must undo it.
    await expect(
      policies.importProfiles(
        company,
        [
          { key: 'rolled-back', name: 'Rollback', description: '', permissions: [] },
          { ...original.configuration.profiles[0]!, key: 'invalid', name: 'x'.repeat(201) },
        ],
        'reject',
        false,
      ),
    ).rejects.toThrow();
    expect((await policies.profiles(company)).some((p) => p.key === 'rolled-back')).toBe(false);
  });
  it('duplica perfil, inativa sem apagar vínculos e impede remoção do último contexto', async () => {
    const profile = basic.find((p) => p.key === 'concierge')!;
    const result = await request(server)
      .post(`/profiles/${profile.id}/duplicate`)
      .set(scope())
      .send({ key: 'concierge-copy', name: 'Cópia' })
      .expect(201);
    expect((result.body as Profile).id).not.toBe(profile.id);
    await request(server)
      .delete(`/users/${conciergeId}/companies/${company}`)
      .set(auth(adminToken))
      .expect(422);
    expect(await repo.membership(conciergeId, company)).toBeDefined();
    await request(server).get('/auth/me').set(auth(conciergeToken)).expect(200);
  });
  it('alteração de privilégio de plataforma é exclusiva, revoga sessões e preserva o último administrador', async () => {
    await request(server)
      .patch(`/users/${conciergeId}/platform-admin`)
      .set(auth(adminToken))
      .send({ enabled: true })
      .expect(403);
    await request(server)
      .patch(`/users/${platformId}/platform-admin`)
      .set(auth())
      .send({ enabled: false })
      .expect(422);
    await request(server)
      .patch(`/users/${conciergeId}/platform-admin`)
      .set(auth())
      .send({ enabled: true })
      .expect(204);
    expect((await repo.user(conciergeId))?.is_platform_admin).toBe(true);
    await request(server).get('/auth/me').set(auth(conciergeToken)).expect(401);
    await request(server)
      .patch(`/users/${conciergeId}/platform-admin`)
      .set(auth())
      .send({ enabled: false })
      .expect(204);
    expect((await repo.user(conciergeId))?.is_platform_admin).toBe(false);
  });
  it('CLI real provisiona uma instalação vazia, exige troca e não substitui o administrador', async () => {
    const cliSchema = `test_${randomUUID().replaceAll('-', '')}`;
    await adapter.getPersistence().schema.createSchema(cliSchema).execute();
    try {
      const cliDb = adapter.getPersistence().withSchema(cliSchema);
      await new PostgreSQLMigrations({ getPersistence: () => cliDb }, undefined, cliSchema).execute(
        'up',
        'test',
      );
      const input = {
        full_name: 'Instalador CLI',
        username: 'cli_installer',
        password: randomBytes(24).toString('base64url'),
        provision_platform_admin: true,
      };
      const run = (body: unknown) =>
        spawnSync(process.execPath, ['--require', 'ts-node/register', 'src/access/provision.ts'], {
          cwd: path.resolve(__dirname, '..'),
          env: { ...process.env, NODE_ENV: 'test', PGOPTIONS: `-c search_path=${cliSchema}` },
          input: JSON.stringify(body),
          encoding: 'utf8',
          windowsHide: true,
          timeout: 15000,
        });
      expect(run({ ...input, provision_platform_admin: false }).status).toBe(1);
      const result = run(input);
      expect(result.status).toBe(0);
      expect(result.stdout + result.stderr).not.toContain(input.password);
      const user = await cliDb
        .selectFrom('users')
        .selectAll()
        .where('username', '=', input.username)
        .executeTakeFirstOrThrow();
      expect(user).toMatchObject({ is_platform_admin: true, must_change_password: true });
      expect(await new PasswordService().matches(user.password_hash, input.password)).toBe(true);
      expect(await cliDb.selectFrom('unit_memberships').selectAll().execute()).toEqual([]);
      expect(await cliDb.selectFrom('user_profiles').selectAll().execute()).toEqual([]);
      expect(run({ ...input, username: 'second_installer' }).status).toBe(0);
      expect(await cliDb.selectFrom('users').select('id').execute()).toHaveLength(1);
    } finally {
      await adapter.getPersistence().schema.dropSchema(cliSchema).cascade().execute();
    }
  }, 60000);
});
