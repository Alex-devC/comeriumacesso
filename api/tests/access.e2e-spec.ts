import 'reflect-metadata';
import { type INestApplication, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { sign } from 'jsonwebtoken';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApplication } from '../src/application';
import { validateEnvironment } from '../src/config/environment';
import { ACCESS_REPOSITORY } from '../src/access/access.repository';
import { StartupMigrations } from '../src/database/startup-migrations';
import { DATABASE_ADAPTER } from '../src/database/contracts/database';
import { PasswordService } from '../src/access/password.service';
import type { Session, User } from '../src/access/model';
import { repositoryStub } from './repository.stub';

describe('Autenticação HTTP — sem dependência externa', () => {
  let app: INestApplication;
  let server: Server;
  const password = randomBytes(24).toString('base64url');
  const secret = randomBytes(48).toString('base64url');
  const user: User = {
    id: randomUUID(),
    username: 'http_user',
    full_name: 'Teste HTTP',
    status: 'active',
    password_hash: '',
    is_platform_admin: false,
    must_change_password: false,
    last_login_at: new Date(),
    created_at: new Date(),
    updated_at: new Date(),
  };
  const session: Session = {
    id: randomUUID(),
    user_id: user.id,
    revoked_at: null,
    expires_at: new Date(Date.now() + 600000),
    created_at: new Date(),
    updated_at: new Date(),
  };
  beforeAll(async () => {
    Logger.overrideLogger(false);
    user.password_hash = await new PasswordService().hash(password);
    const repo = repositoryStub({
      user: () => Promise.resolve(user),
      userByUsername: (v) => Promise.resolve(v === user.username ? user : undefined),
      startSession: () => Promise.resolve(session),
      session: () => Promise.resolve(session),
      revokeSession: () => {
        session.revoked_at = new Date();
        return Promise.resolve();
      },
    });
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StartupMigrations)
      .useValue({ run: jest.fn().mockResolvedValue(undefined) })
      .overrideProvider(DATABASE_ADAPTER)
      .useValue({
        initialize: () => Promise.resolve(),
        close: () => Promise.resolve(),
        isAvailable: () => Promise.resolve(true),
      })
      .overrideProvider(ACCESS_REPOSITORY)
      .useValue(repo)
      .overrideProvider(ConfigService)
      .useValue(
        new ConfigService(
          validateEnvironment({
            JWT_SECRET: secret,
            NODE_ENV: 'test',
            AUTH_LOGIN_MAX_ATTEMPTS: '3',
          }),
        ),
      )
      .compile();
    app = module.createNestApplication({ logger: false });
    configureApplication(app);
    await app.init();
    server = app.getHttpServer() as Server;
  });
  afterAll(async () => app?.close());
  it('login e identidade usam token real sem expor hash', async () => {
    const response = await request(server)
      .post('/auth/login')
      .send({ username: ' HTTP_USER ', password })
      .expect(200);
    const data = response.body as { access_token: string; expires_in: number };
    expect(data.expires_in).toBe(900);
    const me = await request(server)
      .get('/auth/me')
      .set('Authorization', `Bearer ${data.access_token}`)
      .expect(200);
    expect(me.body).toMatchObject({ id: user.id });
    expect(JSON.stringify(me.body)).not.toMatch(/password_hash|"password"/);
    await request(server)
      .post('/auth/logout')
      .set('Authorization', `Bearer ${data.access_token}`)
      .expect(204);
    await request(server)
      .get('/auth/me')
      .set('Authorization', `Bearer ${data.access_token}`)
      .expect(401);
    session.revoked_at = null;
  });
  it('JWT expirado, assinatura inválida e ausência de token retornam 401', async () => {
    const payload = { sub: user.id, jti: session.id };
    const expired = sign(payload, secret, { expiresIn: -10 });
    const invalid = sign(payload, randomBytes(48), { expiresIn: 900 });
    for (const token of [expired, invalid, 'invalid.token'])
      await request(server).get('/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
    await request(server).get('/auth/me').expect(401);
    await request(server).get('/users').expect(401);
  });
  it('limita tentativas incluindo variantes de maiúsculas e espaços externos', async () => {
    for (let i = 0; i < 3; i++)
      await request(server)
        .post('/auth/login')
        .send({ username: i % 2 ? ' MISSING ' : 'missing', password })
        .expect(401);
    const blocked = await request(server)
      .post('/auth/login')
      .send({ username: 'Missing', password })
      .expect(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(blocked.body).toMatchObject({
      retryAfterSeconds: Number(blocked.headers['retry-after']),
    });
    expect((blocked.body as { message: string }).message).toContain('segundos');
    expect(JSON.stringify(blocked.body)).not.toContain('Missing');
  });
  it('recusa campos extras e formato inválido sem refletir conteúdo sensível', async () => {
    const response = await request(server)
      .post('/auth/login')
      .send({ username: 'other', password, privilege: 'admin' })
      .expect(400);
    expect(JSON.stringify(response.body)).not.toContain(password);
  });
});
