import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { z } from 'zod';
import { ApplicationConfigModule } from '../config/config.module';
import type { Environment } from '../config/environment';
import { PostgreSQLAdapter } from '../database/adapters/postgresql/postgresql.adapter';
import { configuredPostgresql } from '../database/adapters/postgresql/postgresql.config';
import { PostgreSQLAccessRepository } from '../database/adapters/postgresql/access.repository';
import { parse, provisionInput } from './dto';
import { PasswordService } from './password.service';

async function main(): Promise<void> {
  const checkOnly =
    process.argv.length === 3 && ['--check', '--check-operational'].includes(process.argv[2]!);
  if (!checkOnly && (process.argv.length !== 2 || process.stdin.isTTY)) throw new Error();
  const app = await NestFactory.createApplicationContext(ApplicationConfigModule, {
    logger: false,
    abortOnError: false,
  });
  const config = app.get<ConfigService<Environment, true>>(ConfigService);
  const adapter = new PostgreSQLAdapter(configuredPostgresql(config));
  try {
    const database = config.get('DB_NAME', { infer: true });
    if (process.argv[2] === '--check-operational' && database !== 'comerium_acesso')
      throw new Error();
    if (process.env.PROVISION_DATABASE !== undefined && process.env.PROVISION_DATABASE !== database)
      throw new Error();
    if (!checkOnly && database === 'comerium_acesso' && process.env.PROVISION_DATABASE !== database)
      throw new Error();
    await adapter.initialize();
    if (!(await adapter.isAvailable())) throw new Error();
    const repo = new PostgreSQLAccessRepository(adapter);
    if (await repo.hasPlatformAdmin()) {
      process.stdout.write('Administrador da plataforma existente. Nenhuma alteracao.\n');
      return;
    }
    if (checkOnly) {
      process.stdout.write('Provisionamento inicial necessario.\n');
      process.exitCode = 2;
      return;
    }
    let input = '';
    for await (const chunk of process.stdin) {
      input += String(chunk);
      if (Buffer.byteLength(input) > 4096) throw new Error();
    }
    const data = parse(
      provisionInput.extend({ provision_platform_admin: z.literal(true) }),
      JSON.parse(input) as unknown,
    );
    if (await repo.userByUsername(data.username)) throw new Error();
    const created = await repo.provisionInitial({
      full_name: data.full_name,
      username: data.username,
      password_hash: await new PasswordService().hash(data.password),
    });
    process.stdout.write(
      created
        ? 'Administrador provisionado. Troca de senha obrigatoria.\n'
        : 'Administrador existente. Nenhuma alteracao.\n',
    );
  } finally {
    await adapter.close();
    await app.close();
  }
}
void main().catch(() => {
  process.stderr.write(
    'Provisionamento recusado. Verifique dados, configuração, migrações e unicidade. Nenhum detalhe sensível foi registrado.\n',
  );
  process.exitCode = 1;
});
