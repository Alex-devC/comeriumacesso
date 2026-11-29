// Explicit installation diagnostic: starts only this build, checks health/auth,
// then closes its own process. No credentials for an application user required.
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createServer } = require('node:net');
const { setTimeout: delay } = require('node:timers/promises');
const { parse } = require('dotenv');
async function main() {
  if (process.env.DB_NAME !== 'comerium_acesso')
    throw new Error('Alvo operacional explícito obrigatório.');
  const local = parse(readFileSync(resolve(__dirname, '../.env')));
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise((resolveClose) => server.close(resolveClose));
  const env = {
    ...local,
    ...process.env,
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(port),
  };
  // Never inherit a test schema selection in an operational check.
  delete env.PGOPTIONS;
  const child = spawn(process.execPath, ['dist/main.js'], {
    cwd: resolve(__dirname, '..'),
    env,
    stdio: 'ignore',
    windowsHide: true,
  });
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw new Error('Startup interrompido.');
      try {
        ready =
          (
            await fetch(`http://127.0.0.1:${port}/health/ready`, {
              signal: AbortSignal.timeout(1000),
            })
          ).status === 200;
      } catch {
        /* retry */
      }
      if (ready) break;
      await delay(100);
    }
    if (!ready) throw new Error('Readiness indisponível.');
    for (const [path, expected] of [
      ['/health', 200],
      ['/health/ready', 200],
      ['/auth/me', 401],
    ]) {
      const status = (await fetch(`http://127.0.0.1:${port}${path}`)).status;
      if (status !== expected) throw new Error('Contrato HTTP divergente.');
      process.stdout.write(`${path}: HTTP ${status}\n`);
    }
  } finally {
    if (child.exitCode === null) {
      const closed = once(child, 'exit');
      child.kill();
      await closed;
    }
    process.stdout.write('Processo operacional de verificação encerrado.\n');
  }
}
main().catch(() => {
  process.stderr.write('Verificação operacional falhou; confira ambiente, banco e build.\n');
  process.exitCode = 1;
});
