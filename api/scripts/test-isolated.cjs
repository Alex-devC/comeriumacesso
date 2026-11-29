// Explicit opt-in runner: never inherits the operational database name.
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { spawnSync } = require('node:child_process');
const { parse } = require('dotenv');
if (!process.env.DB_NAME?.endsWith('_test') || process.env.DB_NAME === 'comerium_acesso') {
  process.stderr.write('DB_NAME explicito terminado em _test obrigatorio.\n');
  process.exit(1);
}
const env = { ...process.env, NODE_ENV: 'test' };
let local = {};
try {
  local = parse(readFileSync(resolve(__dirname, '../.env')));
} catch {
  /* Process env remains authoritative. */
}
for (const k of ['DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_SSL'])
  if (env[k] === undefined && local[k] !== undefined) env[k] = local[k];
const args =
  process.argv[2] === 'smoke'
    ? ['--test', 'tests/production.smoke.cjs']
    : ['node_modules/jest/bin/jest.js', '--config', 'jest.postgresql.config.cjs', '--runInBand'];
const result = spawnSync(process.execPath, args, {
  cwd: resolve(__dirname, '..'),
  env,
  stdio: 'inherit',
  windowsHide: true,
});
process.exitCode = result.status ?? 1;
