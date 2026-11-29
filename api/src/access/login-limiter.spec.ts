import { Logger, UnauthorizedException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { validateEnvironment, type Environment } from '../config/environment';
import { LoginBlockedException, LoginLimiter } from './login-limiter';

describe('LoginLimiter — falhas, janela e concorrência', () => {
  const config = new ConfigService<Environment, true>(
    validateEnvironment({ JWT_SECRET: process.env.JWT_SECRET }),
  );
  const invalid = () => Promise.reject(new UnauthorizedException());
  beforeAll(() => {
    Logger.overrideLogger(false);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });
  it('logins válidos repetidos não consomem o contador; sucesso limpa falhas do usuário', async () => {
    const limiter = new LoginLimiter(config);
    for (let i = 0; i < 30; i++)
      expect(await limiter.run('ip', 'user', () => Promise.resolve(true))).toBe(true);
    for (let i = 0; i < 4; i++)
      await expect(limiter.run('ip', 'user', invalid)).rejects.toThrow(UnauthorizedException);
    await expect(limiter.run('ip', ' USER ', () => Promise.resolve(true))).resolves.toBe(true);
    for (let i = 0; i < 4; i++)
      await expect(limiter.run('ip', 'user', invalid)).rejects.toThrow(UnauthorizedException);
    await expect(limiter.run('ip', 'user', () => Promise.resolve(true))).resolves.toBe(true);
  });
  it('bloqueia usuário normalizado por janela fixa sem prolongar com tentativas bloqueadas', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1000);
    const limiter = new LoginLimiter(config);
    for (let i = 0; i < 5; i++)
      await expect(limiter.run(`ip${i}`, ' USER ', invalid)).rejects.toThrow(UnauthorizedException);
    clock.mockReturnValue(2000);
    await expect(limiter.run('other', 'user', () => Promise.resolve(true))).rejects.toMatchObject({
      retryAfterSeconds: 299,
    });
    clock.mockReturnValue(301000);
    await expect(limiter.run('other', 'user', () => Promise.resolve(true))).resolves.toBe(true);
  });
  it('limita ataques que alternam usuários no mesmo IP', async () => {
    const limiter = new LoginLimiter(config);
    for (let i = 0; i < 25; i++)
      await expect(limiter.run('shared', `user${i}`, invalid)).rejects.toThrow(
        UnauthorizedException,
      );
    await expect(limiter.run('shared', 'another', invalid)).rejects.toThrow(LoginBlockedException);
    await expect(limiter.run('other', 'another', () => Promise.resolve(true))).resolves.toBe(true);
  });
  it('serializa solicitações concorrentes de uma conta e de um IP sem ultrapassar limites', async () => {
    const limiter = new LoginLimiter(config);
    const operation = jest.fn(invalid);
    const result = await Promise.allSettled(
      Array.from({ length: 12 }, (_, i) => limiter.run(`ip${i}`, 'user', operation)),
    );
    expect(operation).toHaveBeenCalledTimes(5);
    expect(
      result.filter((r) => r.status === 'rejected' && r.reason instanceof LoginBlockedException),
    ).toHaveLength(7);
    const ipOperation = jest.fn(invalid);
    await Promise.allSettled(
      Array.from({ length: 30 }, (_, i) => limiter.run('shared', `other${i}`, ipOperation)),
    );
    expect(ipOperation).toHaveBeenCalledTimes(25);
  });
  it('indisponibilidade interna não conta como credencial inválida', async () => {
    const limiter = new LoginLimiter(config);
    for (let i = 0; i < 6; i++)
      await expect(
        limiter.run('ip', 'user', () => Promise.reject(new ServiceUnavailableException())),
      ).rejects.toThrow(ServiceUnavailableException);
    await expect(limiter.run('ip', 'user', () => Promise.resolve(true))).resolves.toBe(true);
  });
});
