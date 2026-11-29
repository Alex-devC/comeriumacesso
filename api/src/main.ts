import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { createApplication } from './application';
import { createLogger } from './common/logging';
import type { Environment } from './config/environment';
import { DatabaseBootstrapError } from './database/adapters/postgresql/postgresql.bootstrap';

async function bootstrap(): Promise<void> {
  const app = await createApplication();
  const config = app.get<ConfigService<Environment, true>>(ConfigService);
  try {
    await app.listen(config.get('PORT', { infer: true }), config.get('HOST', { infer: true }));
  } catch (error: unknown) {
    await app.close();
    throw error;
  }
}

void bootstrap().catch((error: unknown) => {
  const logger = createLogger('error');
  logger.error({
    event: 'startup_failed',
    message:
      'Não foi possível iniciar a API. Verifique o ambiente e a disponibilidade do endereço/porta.',
    reason:
      error instanceof DatabaseBootstrapError ||
      (error instanceof Error && error.message.startsWith('Variáveis de ambiente inválidas:'))
        ? error.message
        : 'Falha na inicialização.',
  });
  process.exitCode = 1;
});
