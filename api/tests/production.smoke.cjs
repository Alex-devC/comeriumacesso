const { randomBytes, randomUUID } = require('node:crypto');
const { Client } = require('pg');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createServer } = require('node:net');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');

function launch(environment) {
  const child = spawn(process.execPath, [resolve(__dirname, '../dist/main.js')], {
    cwd: resolve(__dirname, '..'),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      JWT_SECRET: randomBytes(48).toString('base64url'),
      HOST: '127.0.0.1',
      CORS_ORIGINS: '',
      CORS_CREDENTIALS: 'false',
      LOG_LEVEL: 'log',
      // Os cenários sem banco nunca herdam a conexão de desenvolvimento/produção.
      DATABASE_PROVIDER: 'postgresql',
      DB_HOST: '127.0.0.1',
      DB_PORT: '1',
      DB_NAME: 'comerium_smoke_test',
      DB_USER: 'PRIVATE_TEST_USER',
      DB_PASSWORD: 'PRIVATE_TEST_PASSWORD',
      DB_POOL_MIN: '0',
      DB_POOL_MAX: '1',
      DB_CONNECTION_TIMEOUT_MS: '300',
      DB_SSL: 'false',
      ...environment,
    },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const output = { stdout: '', stderr: '' };
  child.stdout.on('data', (data) => {
    output.stdout += data.toString();
  });
  child.stderr.on('data', (data) => {
    output.stderr += data.toString();
  });
  return { child, output };
}

async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill();
  await exited;
}

async function availablePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address === 'object');
  const port = address.port;
  await new Promise((resolveClose, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolveClose();
    });
  });
  return port;
}

async function waitForHealth(child, base) {
  for (let attempt = 0; attempt < 100; attempt++) {
    assert.equal(child.exitCode, null, 'O processo terminou antes do diagnóstico HTTP.');
    try {
      return await fetch(`${base}/health?token=PRIVATE_QUERY`, {
        signal: AbortSignal.timeout(500),
      });
    } catch {
      await delay(50);
    }
  }
  assert.fail('O processo não ficou disponível dentro do prazo.');
}

function assertNoSensitiveData(output, responses, credentials = {}) {
  const text = `${output.stdout}${output.stderr}${JSON.stringify(responses)}`;
  const values = [
    'PRIVATE_QUERY',
    'PRIVATE_TEST_USER',
    'PRIVATE_TEST_PASSWORD',
    'comerium_smoke_test',
    credentials.DB_NAME,
    credentials.DB_USER,
    credentials.DB_PASSWORD,
  ].filter(Boolean);
  for (const value of values) {
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert(
      !new RegExp(`(?<![\\w])${escaped}(?![\\w])`).test(text),
      'Credencial ou dado sensível exposto na resposta HTTP ou nos logs.',
    );
  }
}

async function readResponse(response) {
  return { headers: Object.fromEntries(response.headers), body: await response.json() };
}

async function isolatedDatabase() {
  assert(
    process.env.DB_NAME?.endsWith('_test') && process.env.DB_NAME !== 'comerium_acesso',
    'DB_NAME de teste explícito obrigatório.',
  );
  const credentials = Object.fromEntries(
    ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD', 'DB_SSL']
      .filter((k) => process.env[k] !== undefined)
      .map((k) => [k, process.env[k]]),
  );
  const client = new Client({
    host: credentials.DB_HOST ?? 'localhost',
    port: Number(credentials.DB_PORT ?? 5432),
    database: credentials.DB_NAME,
    user: credentials.DB_USER ?? 'postgres',
    password: credentials.DB_PASSWORD ?? '',
    ssl: credentials.DB_SSL === 'true' ? { rejectUnauthorized: true } : false,
  });
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  await client.connect();
  await client.query(`create schema "${schema}"`);
  return {
    credentials,
    environment: {
      ...credentials,
      PGOPTIONS: `-c search_path=${schema}`,
      DB_CONNECTION_TIMEOUT_MS: '5000',
    },
    close: async () => {
      try {
        await client.query(`drop schema "${schema}" cascade`);
      } finally {
        await client.end();
      }
    },
  };
}

test(
  'build de produção serve os endpoints e escreve JSON sem dados sensíveis',
  { timeout: 15000 },
  async () => {
    const port = await availablePort();
    const database = await isolatedDatabase();
    const { child, output } = launch({
      ...database.environment,
      PORT: String(port),
    });
    try {
      const base = `http://127.0.0.1:${port}`;
      const live = await waitForHealth(child, base);
      assert.equal(live.status, 200);
      const diagnostic = await readResponse(live);
      assert.deepEqual(diagnostic.body, { status: 'ok' });
      const missing = await fetch(`${base}/__test/failure`);
      assert.equal(
        missing.status,
        404,
        'Controllers exclusivos de teste não podem ser publicados.',
      );
      const cors = await fetch(`${base}/health`, {
        headers: { Origin: 'https://untrusted.example.com' },
      });
      assert.equal(cors.headers.get('access-control-allow-origin'), null);
      await delay(50);
      const records = output.stdout
        .trim()
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => JSON.parse(line));
      assert(records.some((record) => record.message?.event === 'http_request'));
      assertNoSensitiveData(output, [
        diagnostic,
        await readResponse(missing),
        await readResponse(cors),
      ]);
    } finally {
      await stop(child);
      await database.close();
    }
  },
);

test(
  'produção retorna prontidão 200 com PostgreSQL real em banco isolado de teste',
  { timeout: 15000 },
  async () => {
    // Falha antes de iniciar o processo; não usa .env nem banco padrão.
    assert(
      process.env.DB_NAME?.endsWith('_test') && process.env.DB_NAME !== 'comerium_acesso',
      'Defina DB_NAME explicitamente para um banco existente terminado em _test; disponibilize comerium_acesso_test se necessário.',
    );
    const database = await isolatedDatabase();
    const credentials = database.credentials;
    const port = await availablePort();
    const { child, output } = launch({ ...database.environment, PORT: String(port) });
    try {
      const base = `http://127.0.0.1:${port}`;
      const live = await waitForHealth(child, base);
      assert.equal(live.status, 200);
      const ready = await fetch(`${base}/health/ready`, { signal: AbortSignal.timeout(2000) });
      const diagnostic = await readResponse(ready);
      await delay(50);
      assertNoSensitiveData(output, [await readResponse(live), diagnostic], credentials);
      assert.equal(ready.status, 200);
      assert.deepEqual(diagnostic.body, { status: 'ready' });
    } finally {
      await stop(child);
      await database.close();
    }
  },
);

test('produção recusa ambiente inválido sem revelar o valor', { timeout: 10000 }, async () => {
  const { child, output } = launch({ PORT: 'PRIVATE_INVALID_PORT' });
  try {
    const [code] = await once(child, 'exit');
    assert.equal(code, 1);
    const text = `${output.stdout}${output.stderr}`;
    assert(text.includes('PORT'));
    assert(!text.includes('PRIVATE_INVALID_PORT'));
    const records = text
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    assert(records.some((record) => record.message?.event === 'startup_failed'));
  } finally {
    await stop(child);
  }
});

test('produção recusa startup sem banco e não abre a porta HTTP', { timeout: 15000 }, async () => {
  const port = await availablePort();
  const { child, output } = launch({
    PORT: String(port),
    DB_PORT: String(await availablePort()),
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    const [code] = await once(child, 'exit');
    assert.equal(code, 1);
    await assert.rejects(fetch(`${base}/health/ready`, { signal: AbortSignal.timeout(500) }));
    assert(output.stdout.concat(output.stderr).includes('startup_failed'));
    assertNoSensitiveData(output, []);
  } finally {
    await stop(child);
  }
});
