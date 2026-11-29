import 'reflect-metadata';
import { Controller, Get, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApplication } from '../src/application';
import { validateEnvironment } from '../src/config/environment';
import { HealthService } from '../src/health/health.service';
import { StartupMigrations } from '../src/database/startup-migrations';
import { DATABASE_ADAPTER } from '../src/database/contracts/database';

// Controller exclusivo de testes; nunca faz parte da API publicada.
@Controller('__test')
class FailureController {
  @Get('failure')
  fail(): never {
    throw new Error('SECRET_DATABASE_PASSWORD');
  }
}

describe('API técnica (HTTP real)', () => {
  let app: INestApplication;
  let server: Server;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [FailureController],
    })
      // Conectividade real é coberta exclusivamente pela suíte PostgreSQL.
      .overrideProvider(StartupMigrations)
      .useValue({ run: jest.fn().mockResolvedValue(undefined) })
      .overrideProvider(DATABASE_ADAPTER)
      .useValue({
        initialize: jest.fn(),
        close: jest.fn(),
        isInitialized: true,
        isAvailable: jest.fn().mockResolvedValue(true),
      })
      .overrideProvider(ConfigService)
      .useValue(
        new ConfigService(
          validateEnvironment({
            NODE_ENV: 'test',
            JWT_SECRET: process.env.JWT_SECRET,
            CORS_ORIGINS: 'https://portal.example.com',
            CORS_CREDENTIALS: 'true',
          }),
        ),
      )
      .compile();
    app = module.createNestApplication({ logger: false });
    configureApplication(app);
    await app.init();
    server = app.getHttpServer() as Server;
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health retorna 200 e identificador de requisição', async () => {
    const response = await request(server).get('/health').expect(200).expect({ status: 'ok' });
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('GET /health/ready retorna 200 com a dependência disponível', async () => {
    await request(server).get('/health/ready').expect(200).expect({ status: 'ready' });
  });

  it('retorna 503 durante indisponibilidade e recupera prontidão', async () => {
    const health = app.get(HealthService);
    health.onModuleDestroy();
    try {
      await request(server).get('/health/ready').expect(503);
      await request(server).get('/health').expect(200);
    } finally {
      health.onApplicationBootstrap();
    }
    await request(server).get('/health/ready').expect(200);
  });

  it('centraliza o erro 404 com o mesmo identificador do header', async () => {
    const response = await request(server).get('/unknown?password=SECRET').expect(404);
    expect(response.body).toEqual({
      statusCode: 404,
      error: 'Not Found',
      message: 'Not Found',
      requestId: response.headers['x-request-id'],
      timestamp: expect.any(String) as string,
    });
    expect(JSON.stringify(response.body)).not.toContain('SECRET');
  });

  it('não expõe mensagem ou stack em erros inesperados', async () => {
    const response = await request(server).get('/__test/failure').expect(500);
    expect(response.body).toMatchObject({ statusCode: 500, message: 'Internal Server Error' });
    expect(JSON.stringify(response.body)).not.toMatch(/SECRET|stack|FailureController/);
  });

  it('centraliza JSON malformado e mantém correlação', async () => {
    const response = await request(server)
      .post('/health')
      .set('Content-Type', 'application/json')
      .send('{invalid')
      .expect(400);
    expect(response.body).toMatchObject({
      statusCode: 400,
      requestId: response.headers['x-request-id'],
    });
    expect(response.headers['x-request-id']).toBeDefined();
  });

  it('permite somente a origem CORS configurada', async () => {
    await request(server)
      .get('/health')
      .set('Origin', 'https://portal.example.com')
      .expect('Access-Control-Allow-Origin', 'https://portal.example.com')
      .expect('Access-Control-Allow-Credentials', 'true')
      .expect(200);
    const rejected = await request(server)
      .get('/health')
      .set('Origin', 'https://untrusted.example.com')
      .expect(200);
    expect(rejected.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('responde a preflight apenas com métodos técnicos', async () => {
    await request(server)
      .options('/health')
      .set('Origin', 'https://portal.example.com')
      .set('Access-Control-Request-Method', 'GET')
      .expect(204)
      .expect('Access-Control-Allow-Methods', 'GET,HEAD,OPTIONS,POST,PATCH,DELETE');
  });

  it('gera identificadores próprios em vez de confiar no cliente', async () => {
    const first = await request(server).get('/health').set('X-Request-Id', 'untrusted');
    const second = await request(server).get('/health');
    expect(first.headers['x-request-id']).not.toBe('untrusted');
    expect(first.headers['x-request-id']).not.toBe(second.headers['x-request-id']);
  });

  it('não publica endpoints de negócio nem escrita', async () => {
    await request(server).get('/users').expect(401);
    await request(server).post('/health').expect(404);
    await request(server).get('/').expect(404);
  });
});
