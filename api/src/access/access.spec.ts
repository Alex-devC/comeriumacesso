import { ConfigService } from '@nestjs/config';
import { randomBytes, randomUUID } from 'node:crypto';
import { sign } from 'jsonwebtoken';
import { type Environment, validateEnvironment } from '../config/environment';
import { repositoryStub } from '../../tests/repository.stub';
import { PasswordService } from './password.service';
import { AuthService } from './auth.service';
import { AuthorizationService } from '../profiles/authorization.service';
import { policyStub } from '../../tests/policy.stub';
import { AccessService } from './access.service';
import { parse, username, userCreate, companyPatch, pageQuery } from './dto';
import type { Principal, Session, User } from './model';

describe('Contratos e segurança de acesso', () => {
  const secret = randomBytes(48).toString('base64url');
  const config = new ConfigService<Environment, true>(
    validateEnvironment({ JWT_SECRET: secret, JWT_ISSUER: 'acesso', JWT_AUDIENCE: 'cliente' }),
  );
  const passwords = new PasswordService();
  const user: User = {
    id: randomUUID(),
    full_name: 'Operador',
    username: 'operador',
    password_hash: '',
    status: 'active',
    is_platform_admin: false,
    must_change_password: false,
    last_login_at: null,
    created_at: new Date(),
    updated_at: new Date(),
  };
  const session: Session = {
    id: randomUUID(),
    user_id: user.id,
    expires_at: new Date(Date.now() + 600000),
    revoked_at: null,
    created_at: new Date(),
    updated_at: new Date(),
  };
  const p: Principal = { user, sessionId: session.id };

  it('normaliza username, recusa espaços internos, e-mail e campos de privilégio', () => {
    expect(parse(username, '  OPERADOR  ')).toBe('operador');
    for (const value of ['a b', 'a@b.com', 'ábc']) expect(() => parse(username, value)).toThrow();
    expect(() =>
      parse(userCreate, {
        full_name: 'Nome',
        username: 'novo',
        password: randomBytes(18).toString('hex'),
        is_platform_admin: true,
      }),
    ).toThrow();
    expect(() => parse(companyPatch, {})).toThrow();
    expect(() => parse(pageQuery, { pageSize: 101 })).toThrow();
  });
  it('exige segredo e validade limitada sem revelar valores', () => {
    expect(() => validateEnvironment({})).toThrow('JWT_SECRET');
    expect(() => validateEnvironment({ JWT_SECRET: 'short' })).toThrow('JWT_SECRET');
    expect(() => validateEnvironment({ JWT_SECRET: secret, JWT_TTL_SECONDS: '0' })).toThrow(
      'JWT_TTL_SECONDS',
    );
  });
  it('armazena Argon2id com sal aleatório e compara corretamente', async () => {
    const plain = randomBytes(20).toString('hex');
    const encoded = await passwords.hash(plain);
    expect(encoded).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=1\$/);
    expect(encoded).not.toContain(plain);
    expect(await passwords.hash(plain)).not.toBe(encoded);
    expect(await passwords.matches(encoded, plain)).toBe(true);
    expect(await passwords.matches(encoded, 'incorrect')).toBe(false);
    expect(await passwords.matches(undefined, plain)).toBe(false);
    expect(await passwords.matches('invalid hash', plain)).toBe(false);
  });
  it.each(['missing', 'inactive', 'wrong'])('credencial inválida genérica: %s', async (kind) => {
    const encoded = await passwords.hash('test-password-only');
    const startSession = jest.fn();
    const repo = repositoryStub({
      startSession,
      userByUsername: () =>
        Promise.resolve(
          kind === 'missing'
            ? undefined
            : {
                ...user,
                password_hash: encoded,
                status: kind === 'inactive' ? 'inactive' : 'active',
              },
        ),
    });
    const auth = new AuthService(repo, passwords, config);
    await expect(
      auth.login('operador', kind === 'wrong' ? 'wrong' : 'test-password-only'),
    ).rejects.toThrow('Unauthorized');
    expect(startSession).not.toHaveBeenCalled();
  });
  it('valida assinatura, expiração, algoritmo, emissor, audiência e sessão real', async () => {
    const repo = repositoryStub({
      user: () => Promise.resolve(user),
      session: () => Promise.resolve(session),
    });
    const auth = new AuthService(repo, passwords, config);
    const claims = { sub: user.id, jti: session.id };
    const options = { expiresIn: 600, issuer: 'acesso', audience: 'cliente' };
    const valid = sign(claims, secret, options);
    expect((await auth.authenticate(valid)).user.id).toBe(user.id);
    for (const invalid of [
      sign(claims, secret, { ...options, expiresIn: -1 }),
      sign(claims, randomBytes(48), options),
      sign(claims, secret, { ...options, algorithm: 'HS512' }),
      sign(claims, secret, { ...options, issuer: 'other' }),
      sign(claims, secret, { ...options, audience: 'other' }),
      sign(claims, secret, { issuer: 'acesso', audience: 'cliente' }),
    ])
      await expect(auth.authenticate(invalid)).rejects.toThrow('Unauthorized');
    repo.session = () => Promise.resolve({ ...session, revoked_at: new Date() });
    await expect(auth.authenticate(valid)).rejects.toThrow('Unauthorized');
    repo.session = () => Promise.resolve(session);
    repo.user = () => Promise.resolve({ ...user, status: 'inactive' });
    await expect(auth.authenticate(valid)).rejects.toThrow('Unauthorized');
  });
  it('não presume privilégio global nem vínculo de unidade', async () => {
    const access = new AccessService(
      repositoryStub(),
      passwords,
      new AuthorizationService(policyStub(), repositoryStub()),
    );
    expect(() => access.platform(p)).toThrow('Forbidden');
    await expect(access.companyAccess(p, randomUUID())).rejects.toThrow('Forbidden');
    await expect(access.linkCompany(p, randomUUID(), randomUUID(), 'admin')).rejects.toThrow(
      'Forbidden',
    );
  });
});
