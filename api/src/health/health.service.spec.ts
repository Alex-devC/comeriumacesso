import { ServiceUnavailableException } from '@nestjs/common';
import { HealthService } from './health.service';
import type { DatabaseAvailability } from '../database/contracts/database';

describe('Ciclo de vida e prontidão', () => {
  it('mantém vivacidade e só fica pronta após a inicialização', async () => {
    const database: DatabaseAvailability = {
      provider: 'postgresql',
      isInitialized: true,
      isAvailable: jest.fn().mockResolvedValue(true),
    };
    const service = new HealthService(database);
    expect(service.checkLiveness()).toEqual({ status: 'ok' });
    await expect(service.checkReadiness()).rejects.toThrow(ServiceUnavailableException);
    service.onApplicationBootstrap();
    await expect(service.checkReadiness()).resolves.toEqual({ status: 'ready' });
    service.onModuleDestroy();
    await expect(service.checkReadiness()).rejects.toThrow(ServiceUnavailableException);
    expect(service.checkLiveness()).toEqual({ status: 'ok' });
  });

  it.each([true, false])(
    'recusa banco indisponível ou não inicializado (%s)',
    async (isInitialized) => {
      const service = new HealthService({
        provider: 'postgresql',
        isInitialized,
        isAvailable: jest.fn().mockResolvedValue(false),
      });
      service.onApplicationBootstrap();
      await expect(service.checkReadiness()).rejects.toThrow('banco de dados indisponível');
      expect(service.checkLiveness()).toEqual({ status: 'ok' });
    },
  );
});
