// Real browser/API integration. Only a fresh schema in an explicitly selected test database.
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { randomBytes, randomUUID } = require('node:crypto');
const { Client } = require('pg');
const { setTimeout } = require('node:timers');
const { parse } = require('dotenv');
const { createServer } = require('node:net');
async function portAvailable(port) {
  await new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => server.close(resolvePort));
  });
}
async function main() {
  if (process.env.DB_NAME !== 'comerium_acesso_test') throw new Error();
  await portAvailable(3001);
  await portAvailable(5174);
  const local = parse(readFileSync(resolve(__dirname, '../.env')));
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    HOST: '127.0.0.1',
    PORT: '3001',
    DB_NAME: 'comerium_acesso_test',
    PGOPTIONS: `-c search_path=${schema}`,
    JWT_SECRET: randomBytes(48).toString('base64url'),
    AUTH_LOGIN_MAX_ATTEMPTS: '100',
    AUTH_LOGIN_IP_MAX_ATTEMPTS: '500',
    CLIENT_TEST_URL: 'http://127.0.0.1:5174',
    API_PROXY_TARGET: 'http://127.0.0.1:3001',
    TEST_INITIAL_PASSWORD: randomBytes(24).toString('base64url'),
    TEST_NEW_PASSWORD: randomBytes(24).toString('base64url'),
  };
  for (const key of ['DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_SSL'])
    env[key] ??= local[key];
  const db = new Client({
    host: env.DB_HOST,
    port: Number(env.DB_PORT || 5432),
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    connectionTimeoutMillis: 5000,
  });
  let api;
  let frontend;
  let created = false;
  try {
    await db.connect();
    if (
      (await db.query('select current_database() as name')).rows[0].name !== 'comerium_acesso_test'
    )
      throw new Error();
    await db.query(`create schema "${schema}"`);
    created = true;
    api = spawn(process.execPath, ['dist/main.js'], {
      cwd: resolve(__dirname, '..'),
      env,
      stdio: 'ignore',
      windowsHide: true,
    });
    let ready = false;
    for (let i = 0; i < 100; i++) {
      if (api.exitCode !== null) throw new Error();
      try {
        ready = (await fetch('http://127.0.0.1:3001/health/ready')).ok;
      } catch {
        /* retry */
      }
      if (ready) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    if (!ready) throw new Error();
    frontend = spawn(
      process.execPath,
      [
        'node_modules/vite/bin/vite.js',
        'preview',
        '--host',
        '127.0.0.1',
        '--port',
        '5174',
        '--strictPort',
      ],
      { cwd: resolve(__dirname, '../../cliente'), env, stdio: 'ignore', windowsHide: true },
    );
    ready = false;
    for (let i = 0; i < 100; i++) {
      if (frontend.exitCode !== null) throw new Error();
      try {
        ready = (await fetch(env.CLIENT_TEST_URL)).ok;
      } catch {
        /* retry */
      }
      if (ready) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    if (!ready) throw new Error();
    const provision = spawnSync(process.execPath, ['dist/access/provision.js'], {
      cwd: resolve(__dirname, '..'),
      env,
      input: JSON.stringify({
        full_name: 'Administrador de teste',
        username: 'stage05.test',
        password: env.TEST_INITIAL_PASSWORD,
        provision_platform_admin: true,
      }),
      encoding: 'utf8',
      windowsHide: true,
    });
    if (provision.status !== 0 || !provision.stdout.includes('Administrador provisionado'))
      throw new Error();
    await db.query(
      `insert into "${schema}".users (id, full_name, username, password_hash, status, is_platform_admin, must_change_password, created_at, updated_at) select $1, 'Inativo de teste', 'stage05.inactive', password_hash, 'inactive', false, false, now(), now() from "${schema}".users where username='stage05.test'`,
      [randomUUID()],
    );
    const result = await new Promise((resolveResult, reject) => {
      const runner = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', 'test'], {
        cwd: resolve(__dirname, '../../cliente'),
        env,
        stdio: 'inherit',
        windowsHide: true,
      });
      runner.on('error', reject);
      runner.on('exit', (code) => resolveResult(code ?? 1));
    });
    process.exitCode = result;
  } finally {
    for (const child of [frontend, api]) {
      if (child && child.exitCode === null) {
        const exited = new Promise((r) => child.once('exit', r));
        child.kill();
        await exited;
      }
    }
    if (created) await db.query(`drop schema "${schema}" cascade`);
    await db.end();
  }
}
main().catch(() => {
  process.stderr.write(
    'Integracao recusada ou indisponivel. Verifique banco de teste, builds e portas 3001/5174.\n',
  );
  process.exitCode = 1;
});
