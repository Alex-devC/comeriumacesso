// Optional installation check: credential payload is accepted only over stdin.
// Never changes an operational database or preserves the supplied credential.
require('ts-node/register');
require('reflect-metadata');
const { readFileSync } = require('node:fs');
const { randomUUID, randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createInterface } = require('node:readline');
const { resolve } = require('node:path');
const { parse } = require('dotenv');
const { Logger } = require('@nestjs/common');
const { ConfigService } = require('@nestjs/config');
const { validateEnvironment } = require('../src/config/environment');
const { PostgreSQLAdapter } = require('../src/database/adapters/postgresql/postgresql.adapter');
const {
  postgresqlConfiguration,
} = require('../src/database/adapters/postgresql/postgresql.config');
const {
  PostgreSQLAccessRepository,
} = require('../src/database/adapters/postgresql/access.repository');
const {
  PostgreSQLMigrations,
} = require('../src/database/adapters/postgresql/postgresql.migrations');
const { PasswordService } = require('../src/access/password.service');
const { AuthService } = require('../src/access/auth.service');
const dto = require('../src/access/dto');

async function main() {
  if (!process.env.DB_NAME?.endsWith('_test') || process.env.DB_NAME === 'comerium_acesso')
    throw Error();
  Logger.overrideLogger(false);
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  const line = createInterface({ input: process.stdin, terminal: false });
  process.stdout.write('Aguardando dados privados em stdin, sem eco.\n');
  const payload = await new Promise((accept, reject) => {
    line.once('line', accept);
    line.once('error', reject);
    line.once('close', () => reject(Error()));
  });
  line.close();
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  process.stdin.pause();
  const input = dto.parse(dto.provisionInput, JSON.parse(payload));
  const local = parse(readFileSync(resolve(__dirname, '../.env')));
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    JWT_SECRET: randomBytes(48).toString('base64url'),
  };
  for (const k of ['DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_SSL'])
    if (env[k] === undefined && local[k] !== undefined) env[k] = local[k];
  const configuration = validateEnvironment(env);
  const adapter = new PostgreSQLAdapter(postgresqlConfiguration(configuration));
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  let created = false;
  try {
    await adapter.initialize();
    if (!(await adapter.isAvailable())) throw Error();
    await adapter.getPersistence().schema.createSchema(schema).execute();
    created = true;
    const isolated = { getPersistence: () => adapter.getPersistence().withSchema(schema) };
    await new PostgreSQLMigrations(isolated, undefined, schema).execute('up', 'test');
    const run = (body) =>
      spawnSync(process.execPath, ['--require', 'ts-node/register', 'src/access/provision.ts'], {
        cwd: resolve(__dirname, '..'),
        env: { ...env, PGOPTIONS: `-c search_path=${schema}` },
        input: JSON.stringify({ ...body, provision_platform_admin: true }),
        encoding: 'utf8',
        timeout: 15000,
        windowsHide: true,
      });
    const result = run(input);
    if (result.status !== 0 || (result.stdout + result.stderr).includes(input.password))
      throw Error();
    const repo = new PostgreSQLAccessRepository(isolated);
    const user = await repo.userByUsername(input.username);
    if (
      !user?.is_platform_admin ||
      !user.must_change_password ||
      !(await new PasswordService().matches(user.password_hash, input.password))
    )
      throw Error();
    const auth = new AuthService(repo, new PasswordService(), new ConfigService(configuration));
    const session = await auth.login(input.username, input.password);
    const principal = await auth.authenticate(session.access_token);
    await auth.changePassword(principal, input.password, randomBytes(24).toString('base64url'));
    if (
      (await repo.user(user.id)).must_change_password ||
      !(await repo.session(principal.sessionId)).revoked_at
    )
      throw Error();
    const second = run({ ...input, username: 'second_installation_check' });
    if (second.status !== 0 || (await repo.userByUsername('second_installation_check')))
      throw Error();
    process.stdout.write(
      'Validado: CLI real, hash, login, troca obrigatoria, revogacao e segundo provisionamento sem substituicao.\n',
    );
  } finally {
    try {
      if (created) await adapter.getPersistence().schema.dropSchema(schema).cascade().execute();
    } finally {
      await adapter.close();
    }
  }
}
void main().catch(() => {
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  process.stderr.write('Validacao privada falhou; nenhum detalhe sensivel registrado.\n');
  process.exitCode = 1;
});
