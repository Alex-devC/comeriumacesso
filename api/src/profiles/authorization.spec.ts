import { randomUUID } from 'node:crypto';
import { repositoryStub } from '../../tests/repository.stub';
import { policyStub } from '../../tests/policy.stub';
import type { Principal, User } from '../access/model';
import { parse } from '../access/dto';
import { AuthorizationService } from './authorization.service';
import { profilePackage, sharingInput } from './dto';

describe('Autorização reutilizável e contratos de configuração', () => {
  const companyId = randomUUID();
  const unitId = randomUUID();
  const user: User = {
    id: randomUUID(),
    full_name: 'Operador',
    username: 'operator',
    password_hash: '',
    status: 'active',
    is_platform_admin: false,
    must_change_password: false,
    last_login_at: null,
    created_at: new Date(),
    updated_at: new Date(),
  };
  const principal: Principal = { user, sessionId: randomUUID() };
  const access = () =>
    repositoryStub({
      company: jest.fn().mockResolvedValue({ id: companyId, status: 'active' }),
      unit: jest.fn().mockResolvedValue({ id: unitId, company_id: companyId, status: 'active' }),
      membership: jest
        .fn()
        .mockResolvedValue({ user_id: user.id, company_id: companyId, role: 'member' }),
      unitLinked: jest.fn().mockResolvedValue(true),
    });
  it('perfil ou papel chamado administrador não substitui a condição de plataforma', async () => {
    const repo = access();
    repo.membership = jest.fn().mockResolvedValue({ role: 'admin' });
    const policy = policyStub({
      effective: jest.fn().mockResolvedValue([{ module_id: 'companies', operation_id: 'read' }]),
    });
    const service = new AuthorizationService(policy, repo);
    await expect(service.assert(principal, companyId, 'users', 'admin')).rejects.toThrow(
      'Forbidden',
    );
  });
  it('não concede acesso por falta de contexto, perfil ou vínculo de unidade', async () => {
    const repo = access();
    const policy = policyStub();
    const service = new AuthorizationService(policy, repo);
    await expect(service.context(principal, companyId)).rejects.toThrow('Forbidden');
    policy.effective = jest.fn().mockResolvedValue([{ module_id: 'units', operation_id: 'read' }]);
    repo.unitLinked = jest.fn().mockResolvedValue(false);
    await expect(service.assert(principal, companyId, 'units', 'read', unitId)).rejects.toThrow(
      'Forbidden',
    );
  });
  it.each(['user', 'company', 'unit', 'password'])(
    'bloqueia situação inválida: %s',
    async (kind) => {
      const repo = access();
      const p = {
        ...principal,
        user: {
          ...user,
          status: kind === 'user' ? ('inactive' as const) : ('active' as const),
          must_change_password: kind === 'password',
        },
      };
      if (kind === 'company') repo.company = jest.fn().mockResolvedValue({ status: 'inactive' });
      if (kind === 'unit') repo.unit = jest.fn().mockResolvedValue({ status: 'inactive' });
      const policy = policyStub({
        effective: jest.fn().mockResolvedValue([{ module_id: 'units', operation_id: 'read' }]),
      });
      await expect(
        new AuthorizationService(policy, repo).context(p, companyId, unitId),
      ).rejects.toThrow('Forbidden');
    },
  );
  it('plataforma dispensa perfil e vínculos, mas valida a existência e situação do contexto', async () => {
    const repo = access();
    repo.membership = jest.fn().mockResolvedValue(undefined);
    repo.unitLinked = jest.fn().mockResolvedValue(false);
    const p = { ...principal, user: { ...user, is_platform_admin: true } };
    const effective = jest.fn();
    const policy = policyStub({ effective });
    const service = new AuthorizationService(policy, repo);
    await expect(service.assert(p, companyId, 'users', 'admin', unitId)).resolves.toBeUndefined();
    expect(effective).not.toHaveBeenCalled();
    repo.company = jest.fn().mockResolvedValue(undefined);
    await expect(service.context(p, companyId)).rejects.toThrow('Forbidden');
  });
  it('não permite conceder perfil com permissões superiores às próprias', async () => {
    const id = randomUUID();
    const policy = policyStub({
      effective: jest.fn().mockResolvedValue([{ module_id: 'users', operation_id: 'create' }]),
      profiles: jest
        .fn()
        .mockResolvedValue([
          { id, status: 'active', permissions: [{ module_id: 'users', operation_id: 'admin' }] },
        ]),
    });
    await expect(
      new AuthorizationService(policy, access()).grant(principal, companyId, [id]),
    ).rejects.toThrow('Forbidden');
  });
  it('contrato versionado recusa dados sensíveis e categorias não misturam consulta com alteração', () => {
    const pack = {
      package: {
        id: randomUUID(),
        kind: 'comerium.configuration.profiles',
        version: 1,
        exported_at: new Date().toISOString(),
        catalog: [],
      },
      configuration: {
        profiles: [{ key: 'empty', name: 'Vazio', description: '', permissions: [] }],
      },
    };
    expect(parse(profilePackage, pack)).toEqual(pack);
    expect(() => parse(profilePackage, { ...pack, users: [] })).toThrow();
    expect(() =>
      parse(profilePackage, { ...pack, package: { ...pack.package, version: 2 } }),
    ).toThrow();
    expect(
      parse(sharingInput, {
        enabled: true,
        units: [{ unit_id: unitId, can_read: false, can_update: true }],
      }).units[0],
    ).toMatchObject({ can_read: false, can_update: true });
  });
});
