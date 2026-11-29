import 'reflect-metadata';
import { Logger, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import type { Server } from 'node:http';
import path from 'node:path';
import { sql } from 'kysely';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApplication } from '../src/application';
import { validateEnvironment } from '../src/config/environment';
import { PasswordService } from '../src/access/password.service';
import type { Company, Unit, User } from '../src/access/model';
import { PostgreSQLAdapter } from '../src/database/adapters/postgresql/postgresql.adapter';
import { PostgreSQLAccessRepository } from '../src/database/adapters/postgresql/access.repository';
import { postgresqlConfiguration } from '../src/database/adapters/postgresql/postgresql.config';
import { PostgreSQLMigrations } from '../src/database/adapters/postgresql/postgresql.migrations';
import { StartupMigrations } from '../src/database/startup-migrations';
import { DATABASE_ADAPTER } from '../src/database/contracts/database';

describe('Etapa 04 — PostgreSQL real e HTTP', () => {
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const password = randomBytes(24).toString('base64url');
  const passwords = new PasswordService();
  let adapter: PostgreSQLAdapter;
  let repo: PostgreSQLAccessRepository;
  let app: INestApplication;
  let server: Server;
  let schemaCreated = false;
  let admin: User;
  let adminToken: string;
  let company: Company;
  let otherCompany: Company;
  let unit: Unit;
  let initialUnit: Unit;
  let readProfile: string;
  let adminProfile: string;
  let otherUnit: Unit;
  let member: User;
  let memberToken: string;
  let companyAdmin: User;
  let companyAdminToken: string;

  const auth = (token = adminToken) => ({ Authorization: `Bearer ${token}` });
  const scoped = (token = adminToken) => ({ ...auth(token), 'X-Company-Id': company.id });
  async function login(username: string) {
    const response = await request(server)
      .post('/auth/login')
      .send({ username, password })
      .expect(200);
    return (response.body as { access_token: string }).access_token;
  }
  beforeAll(async () => {
    if (!process.env.DB_NAME?.endsWith('_test') || process.env.DB_NAME === 'comerium_acesso')
      throw new Error('DB_NAME explícito terminado em _test é obrigatório.');
    Logger.overrideLogger(false);
    const env = validateEnvironment({
      ...process.env,
      NODE_ENV: 'test',
      AUTH_LOGIN_MAX_ATTEMPTS: '20',
    });
    adapter = new PostgreSQLAdapter(postgresqlConfiguration(env));
    await adapter.initialize();
    if (!(await adapter.isAvailable())) throw new Error('PostgreSQL de teste indisponível.');
    await adapter.getPersistence().schema.createSchema(schema).execute();
    schemaCreated = true;
    const isolated = {
      provider: 'postgresql' as const,
      isInitialized: true,
      initialize: () => Promise.resolve(),
      close: () => Promise.resolve(),
      isAvailable: () => adapter.isAvailable(),
      getPersistence: () => adapter.getPersistence().withSchema(schema),
      transaction: adapter.transaction.bind(adapter),
    };
    const migrations = new PostgreSQLMigrations(
      isolated,
      path.resolve(__dirname, '../migrations/postgresql'),
      schema,
    );
    await expect(migrations.execute('up', 'test')).resolves.toMatchObject({
      results: [{ status: 'Success' }, { status: 'Success' }],
    });
    await expect(migrations.execute('up', 'test')).resolves.toEqual({ results: [] });
    await expect(migrations.execute('status', 'test')).resolves.toMatchObject({
      migrations: [{ status: 'applied' }, { status: 'applied' }],
    });
    repo = new PostgreSQLAccessRepository(isolated);
    admin = await repo.createUser(
      {
        full_name: 'Admin de teste',
        username: 'admin_test',
        password_hash: await passwords.hash(password),
      },
      undefined,
      true,
    );
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StartupMigrations)
      .useValue({ run: () => migrations.execute('up', 'test') })
      .overrideProvider(DATABASE_ADAPTER)
      .useValue(isolated)
      .overrideProvider(ConfigService)
      .useValue(new ConfigService(env))
      .compile();
    app = module.createNestApplication({ logger: false });
    configureApplication(app);
    await app.init();
    server = app.getHttpServer() as Server;
    adminToken = await login('  ADMIN_TEST  ');
  });
  afterAll(async () => {
    try {
      await app?.close();
      if (schemaCreated) {
        await adapter.getPersistence().schema.dropSchema(schema).cascade().execute();
        const result = await sql<{
          exists: boolean;
        }>`select exists(select 1 from pg_namespace where nspname = ${schema}) as exists`.execute(
          adapter.getPersistence(),
        );
        expect(result.rows[0]?.exists).toBe(false);
      }
    } finally {
      await adapter?.close();
    }
  });

  it('persiste empresas válidas, valida dados e unicidade de documento', async () => {
    const response = await request(server)
      .post('/companies')
      .set(auth())
      .send({
        legal_name: 'Empresa Um Ltda',
        display_name: 'Empresa Um',
        tax_document: '12345678000100',
      })
      .expect(201);
    company = response.body as Company;
    otherCompany = (
      await request(server)
        .post('/companies')
        .set(auth())
        .send({ legal_name: 'Empresa Dois Ltda', display_name: 'Empresa Dois' })
        .expect(201)
    ).body as Company;
    expect(await repo.company(company.id)).toMatchObject({ legal_name: 'Empresa Um Ltda' });
    await request(server)
      .post('/companies')
      .set(auth())
      .send({ legal_name: '', display_name: 'Inválida' })
      .expect(400);
    await request(server)
      .post('/companies')
      .set(auth())
      .send({ legal_name: 'Duplicada', display_name: 'Duplicada', tax_document: '12345678000100' })
      .expect(409);
    await request(server)
      .post('/companies')
      .send({ legal_name: 'Public', display_name: 'Public' })
      .expect(401);
  });
  it('persiste várias unidades e impede código duplicado na mesma empresa', async () => {
    unit = (
      await request(server)
        .post(`/companies/${company.id}/units`)
        .set(auth())
        .send({ name: 'Matriz', code: 'MATRIZ' })
        .expect(201)
    ).body as Unit;
    initialUnit = (
      await request(server)
        .post(`/companies/${company.id}/units`)
        .set(auth())
        .send({ name: 'Filial', code: 'FILIAL' })
        .expect(201)
    ).body as Unit;
    const profiles = await adapter
      .getPersistence()
      .withSchema(schema)
      .selectFrom('access_profiles')
      .selectAll()
      .where('company_id', '=', company.id)
      .execute();
    readProfile = profiles.find((p) => p.key === 'read-only')!.id;
    adminProfile = profiles.find((p) => p.key === 'company-admin')!.id;
    otherUnit = (
      await request(server)
        .post(`/companies/${otherCompany.id}/units`)
        .set(auth())
        .send({ name: 'Outra', code: 'MATRIZ' })
        .expect(201)
    ).body as Unit;
    await request(server)
      .post(`/companies/${company.id}/units`)
      .set(auth())
      .send({ name: 'Duplicada', code: 'MATRIZ' })
      .expect(409);
    await request(server)
      .post(`/companies/${randomUUID()}/units`)
      .set(auth())
      .send({ name: 'Órfã' })
      .expect(403);
    await expect(repo.createUnit(randomUUID(), { name: 'Órfã' }, admin.id)).rejects.toThrow(
      'Unprocessable',
    );
    await request(server)
      .get(`/companies/${company.id}/units/${otherUnit.id}`)
      .set(auth())
      .expect(404);
  });
  it('cria usuário normalizado, persiste só hash e rejeita duplicidade e privilégios injetados', async () => {
    const response = await request(server)
      .post('/users')
      .set(scoped())
      .send({
        full_name: 'Membro',
        username: '  MEMBRO  ',
        password,
        unit_ids: [initialUnit.id],
        profile_ids: [readProfile],
      })
      .expect(201);
    member = response.body as User;
    expect(member.username).toBe('membro');
    const stored = await repo.user(member.id);
    expect(stored?.password_hash).toMatch(/^\$argon2id\$/);
    expect(stored?.password_hash).not.toContain(password);
    expect(JSON.stringify(response.body)).not.toMatch(/password_hash|"password"|is_platform_admin/);
    expect(await passwords.matches(stored?.password_hash, password)).toBe(true);
    await request(server)
      .post('/users')
      .set(scoped())
      .send({
        full_name: 'Outro',
        username: ' MEMBRO ',
        password,
        unit_ids: [initialUnit.id],
        profile_ids: [readProfile],
      })
      .expect(409);
    await request(server)
      .post('/users')
      .set(scoped())
      .send({ full_name: 'Outro', username: 'outro', password, is_platform_admin: true })
      .expect(400);
    memberToken = await login('membro');
  });
  it('exige token, valida identidade e não expõe hash nas consultas/listagens', async () => {
    await request(server).get('/auth/me').expect(401);
    await request(server).get('/auth/me').set(auth('invalid.token.here')).expect(401);
    const me = await request(server).get('/auth/me').set(auth(memberToken)).expect(200);
    expect(me.body).toMatchObject({
      id: member.id,
      username: 'membro',
      last_login_at: expect.any(String) as string,
    });
    for (const url of ['/users', `/users/${member.id}`]) {
      const response = await request(server).get(url).set(scoped()).expect(200);
      expect(JSON.stringify(response.body)).not.toMatch(
        /password_hash|"password"|is_platform_admin/,
      );
    }
    await request(server).get('/users').set(auth()).expect(400);
  });
  it('rejeita senha incorreta e usuário inexistente com a mesma resposta', async () => {
    const wrong = await request(server)
      .post('/auth/login')
      .send({ username: 'membro', password: 'wrong' })
      .expect(401);
    const missing = await request(server)
      .post('/auth/login')
      .send({ username: 'missing', password })
      .expect(401);
    expect(wrong.body).toMatchObject({ statusCode: 401, message: 'Unauthorized' });
    expect(missing.body).toMatchObject({ statusCode: 401, message: 'Unauthorized' });
  });
  it('consulta contextos e rejeita unidade sem vínculo explícito', async () => {
    const response = await request(server).get('/auth/contexts').set(auth(memberToken)).expect(200);
    expect(response.body).toMatchObject({ data: [{ id: company.id }] });
    await request(server)
      .post('/auth/context')
      .set(auth(memberToken))
      .send({ company_id: company.id })
      .expect(200);
    await request(server)
      .post('/auth/context')
      .set(auth(memberToken))
      .send({ company_id: company.id, unit_id: unit.id })
      .expect(403);
    await request(server)
      .get(`/companies/${company.id}/units/${unit.id}`)
      .set(auth(memberToken))
      .expect(403);
    await request(server).get(`/companies/${otherCompany.id}`).set(auth(memberToken)).expect(403);
    await request(server)
      .get('/auth/me')
      .set({ ...auth(memberToken), 'X-Unit-Id': unit.id })
      .expect(400);
  });
  it('impede operações administrativas e alterações de vínculos por membro', async () => {
    await request(server)
      .post('/companies')
      .set(auth(memberToken))
      .send({ legal_name: 'A', display_name: 'A' })
      .expect(403);
    await request(server)
      .post('/users')
      .set(scoped(memberToken))
      .send({
        full_name: 'A',
        username: 'novo',
        password,
        unit_ids: [unit.id],
        profile_ids: [readProfile],
      })
      .expect(403);
    await request(server)
      .patch(`/users/${member.id}/status`)
      .set(scoped(memberToken))
      .send({ status: 'inactive' })
      .expect(403);
    await request(server)
      .post(`/users/${member.id}/companies/${company.id}`)
      .set(auth(memberToken))
      .send({ role: 'admin' })
      .expect(403);
    await request(server)
      .post(`/users/${member.id}/companies/${company.id}/units`)
      .set(auth(memberToken))
      .send({ unit_id: unit.id })
      .expect(403);
    await request(server)
      .patch(`/companies/${company.id}`)
      .set(auth(memberToken))
      .send({ status: 'inactive' })
      .expect(403);
  });
  it('valida vínculo de unidade e FK composta contra outra empresa', async () => {
    await request(server)
      .post(`/users/${member.id}/companies/${company.id}/units`)
      .set(auth())
      .send({ unit_id: otherUnit.id })
      .expect(403);
    await expect(repo.linkUnit(member.id, company.id, otherUnit.id)).rejects.toThrow(
      'Unprocessable',
    );
    await request(server)
      .post(`/users/${member.id}/companies/${company.id}/units`)
      .set(auth())
      .send({ unit_id: unit.id })
      .expect(204);
    await request(server)
      .post('/auth/context')
      .set(auth(memberToken))
      .send({ company_id: company.id, unit_id: unit.id })
      .expect(200);
    await request(server)
      .get(`/auth/contexts?company_id=${company.id}`)
      .set(auth(memberToken))
      .expect(200)
      .expect((r) => {
        expect(r.body).toMatchObject({ data: [{ id: initialUnit.id }, { id: unit.id }] });
      });
    await request(server)
      .get('/auth/me')
      .set({ ...scoped(memberToken), 'X-Unit-Id': unit.id })
      .expect(200);
    await request(server)
      .get('/auth/me')
      .set({ ...scoped(memberToken), 'X-Unit-Id': otherUnit.id })
      .expect(403);
  });
  it('não concede unidades automaticamente a administrador de empresa', async () => {
    companyAdmin = await repo.createUser(
      {
        full_name: 'Admin empresa',
        username: 'company_admin',
        password_hash: await passwords.hash(password),
      },
      company.id,
      false,
      { unit_ids: [initialUnit.id], profile_ids: [adminProfile] },
    );
    await request(server)
      .post(`/users/${companyAdmin.id}/companies/${company.id}`)
      .set(auth())
      .send({ role: 'admin' })
      .expect(204);
    companyAdminToken = await login(companyAdmin.username);
    await request(server)
      .get(`/companies/${company.id}/units/${unit.id}`)
      .set(auth(companyAdminToken))
      .expect(403);
    await request(server)
      .patch(`/users/${member.id}`)
      .set(scoped(companyAdminToken))
      .send({ full_name: 'Alteração global' })
      .expect(200);
    await request(server)
      .post(`/users/${companyAdmin.id}/companies/${company.id}`)
      .set(auth(companyAdminToken))
      .send({ role: 'admin' })
      .expect(403);
    await request(server)
      .get(`/users/${admin.id}/companies/${otherCompany.id}/memberships`)
      .set(auth(companyAdminToken))
      .expect(403);
    await request(server)
      .post(`/users/${member.id}/companies/${company.id}/units`)
      .set(auth(companyAdminToken))
      .send({ unit_id: unit.id })
      .expect(204);
    const response = await request(server)
      .post(`/companies/${company.id}/units`)
      .set(auth(companyAdminToken))
      .send({ name: 'Nova explícita' })
      .expect(201);
    const created = response.body as Unit;
    expect(await repo.unitLinked(companyAdmin.id, company.id, created.id)).toBe(true);
    expect(await repo.unitLinked(admin.id, company.id, created.id)).toBe(false);
  });
  it('permite múltiplas empresas com vínculo explícito e mantém consultas no escopo', async () => {
    await request(server)
      .post(`/users/${member.id}/companies/${otherCompany.id}`)
      .set(auth())
      .send({ role: 'member' })
      .expect(204);
    await request(server).get(`/companies/${otherCompany.id}`).set(auth(memberToken)).expect(403); // role alone grants no permissions
    await request(server)
      .get(`/companies/${otherCompany.id}/units/${otherUnit.id}`)
      .set(auth(memberToken))
      .expect(403);
    const links = await request(server)
      .get(`/users/${member.id}/companies/${company.id}/memberships`)
      .set(auth(memberToken))
      .expect(200);
    expect(JSON.stringify(links.body)).not.toContain(otherCompany.id);
    await request(server)
      .get(`/users/${companyAdmin.id}`)
      .set({ ...auth(), 'X-Company-Id': otherCompany.id })
      .expect(404);
  });
  it('paginação, filtro e ordenação são limitados e documentados', async () => {
    const response = await request(server)
      .get('/companies?pageSize=1&order=desc&status=active')
      .set(auth())
      .expect(200);
    expect(response.body).toMatchObject({ page: 1, pageSize: 1, hasMore: true });
    await request(server).get('/companies?sort=password_hash').set(auth()).expect(400);
    await request(server).get('/users?pageSize=101').set(scoped()).expect(400);
    await request(server).get('/companies/not-uuid').set(auth()).expect(400);
  });
  it('atualiza somente campos permitidos de empresa, unidade e usuário', async () => {
    await request(server)
      .patch(`/companies/${company.id}`)
      .set(auth())
      .send({ display_name: 'Nome novo' })
      .expect(200);
    await request(server)
      .patch(`/companies/${company.id}/units/${unit.id}`)
      .set(auth())
      .send({ address: 'Rua Um' })
      .expect(200);
    await request(server)
      .patch(`/users/${member.id}`)
      .set(scoped())
      .send({ full_name: 'Nome atualizado' })
      .expect(200);
    await request(server)
      .patch(`/users/${member.id}`)
      .set(scoped())
      .send({ is_platform_admin: true })
      .expect(400);
  });
  it('inativação de unidade impede seleção e novas operações; reativação autorizada funciona', async () => {
    await request(server)
      .patch(`/companies/${company.id}/units/${unit.id}`)
      .set(auth())
      .send({ status: 'inactive' })
      .expect(200);
    await request(server)
      .post('/auth/context')
      .set(auth(memberToken))
      .send({ company_id: company.id, unit_id: unit.id })
      .expect(403);
    await request(server)
      .post(`/users/${companyAdmin.id}/companies/${company.id}/units`)
      .set(auth())
      .send({ unit_id: unit.id })
      .expect(403);
    await request(server)
      .get('/users')
      .set({ ...scoped(), 'X-Unit-Id': unit.id })
      .expect(403);
    await request(server)
      .patch(`/companies/${company.id}/units/${unit.id}`)
      .set(auth())
      .send({ status: 'active' })
      .expect(200);
  });
  it('inativação de empresa impede operações e seleção; leitura histórica permanece', async () => {
    await request(server)
      .patch(`/companies/${company.id}`)
      .set(auth())
      .send({ status: 'inactive' })
      .expect(200);
    await request(server)
      .post(`/companies/${company.id}/units`)
      .set(auth())
      .send({ name: 'Bloqueada' })
      .expect(403);
    await request(server)
      .post('/users')
      .set(scoped())
      .send({ full_name: 'A', username: 'blocked', password })
      .expect(403);
    await request(server)
      .post('/auth/context')
      .set(auth(memberToken))
      .send({ company_id: company.id })
      .expect(401);
    await request(server).get(`/companies/${company.id}`).set(auth(memberToken)).expect(401);
    await request(server)
      .patch(`/companies/${company.id}`)
      .set(auth())
      .send({ status: 'active' })
      .expect(200);
  });
  it('inativa usuário e revoga suas sessões; reativar não ressuscita token antigo', async () => {
    await request(server)
      .patch(`/users/${member.id}/status`)
      .set(scoped())
      .send({ status: 'inactive' })
      .expect(200);
    await request(server).get('/auth/me').set(auth(memberToken)).expect(401);
    await request(server).post('/auth/login').send({ username: 'membro', password }).expect(401);
    await request(server)
      .patch(`/users/${member.id}/status`)
      .set(scoped())
      .send({ status: 'active' })
      .expect(200);
    await request(server).get('/auth/me').set(auth(memberToken)).expect(401);
    memberToken = await login('membro');
  });
  it('troca de senha revoga sessões e logout invalida de fato o JWT', async () => {
    const previous = await repo.user(member.id);
    await request(server).patch(`/users/${member.id}`).set(scoped()).send({ password }).expect(200);
    // A login that verified the old hash before a concurrent reset cannot create a session.
    expect(
      await repo.startSession(member.id, new Date(Date.now() + 60000), previous!.password_hash),
    ).toBeUndefined();
    await request(server).get('/auth/me').set(auth(memberToken)).expect(401);
    memberToken = await login('membro');
    await request(server).get('/auth/contexts').set(auth(memberToken)).expect(403);
    const nextPassword = randomBytes(24).toString('base64url');
    await request(server)
      .post('/auth/password')
      .set(auth(memberToken))
      .send({ current_password: password, new_password: nextPassword })
      .expect(200);
    const next = await request(server)
      .post('/auth/login')
      .send({ username: 'membro', password: nextPassword })
      .expect(200);
    memberToken = (next.body as { access_token: string }).access_token;
    await request(server).post('/auth/logout').set(auth(memberToken)).expect(204);
    await request(server).get('/auth/me').set(auth(memberToken)).expect(401);
    await request(server).post('/auth/logout').set(auth(memberToken)).expect(401);
  });
  it('não permite exclusão física de empresa com histórico/vínculos', async () => {
    await expect(
      adapter
        .getPersistence()
        .withSchema(schema)
        .deleteFrom('companies')
        .where('id', '=', company.id)
        .execute(),
    ).rejects.toMatchObject({ code: '23503' });
    await request(server).delete(`/companies/${company.id}`).set(auth()).expect(404);
  });
  it('CLI provisiona só com dados explícitos, no schema isolado, sem revelar credenciais', async () => {
    const input = {
      full_name: 'Operador CLI',
      username: 'cli_operator',
      password: randomBytes(24).toString('base64url'),
      provision_platform_admin: true,
    };
    const run = (body: unknown) =>
      spawnSync(process.execPath, ['--require', 'ts-node/register', 'src/access/provision.ts'], {
        cwd: path.resolve(__dirname, '..'),
        env: { ...process.env, NODE_ENV: 'test', PGOPTIONS: `-c search_path=${schema}` },
        input: JSON.stringify(body),
        encoding: 'utf8',
        windowsHide: true,
        timeout: 15000,
      });
    const result = run(input);
    expect(result.status).toBe(0);
    expect(result.stdout + result.stderr).not.toContain(input.password);
    expect(result.stdout + result.stderr).not.toContain('argon2');
    expect(await repo.userByUsername(input.username)).toBeUndefined();
    expect(await repo.user(admin.id)).toMatchObject({ is_platform_admin: true });
    const invalid = run({
      ...input,
      username: 'missing_confirmation',
      provision_platform_admin: false,
    });
    expect(invalid.status).toBe(0); // Existing platform administrator makes provisioning a no-op.
    expect(invalid.stdout + invalid.stderr).not.toContain(input.password);
    expect(await repo.userByUsername('missing_confirmation')).toBeUndefined();
  });
  it('não registra senha, hash, token ou cabeçalhos e preserva saúde', async () => {
    const spy = jest.spyOn(Logger.prototype, 'log');
    try {
      const token = await login('admin_test');
      await request(server).get('/auth/me').set(auth(token)).expect(200);
      await request(server).get('/health').expect(200).expect({ status: 'ok' });
      await request(server).get('/health/ready').expect(200).expect({ status: 'ready' });
      const logs = JSON.stringify(spy.mock.calls);
      expect(logs).not.toContain(password);
      expect(logs).not.toContain(token);
      expect(logs).not.toMatch(/argon2|authorization|bearer|password_hash/i);
    } finally {
      spy.mockRestore();
    }
  });
});
