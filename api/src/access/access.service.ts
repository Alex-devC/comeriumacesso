import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ACCESS_REPOSITORY, type AccessRepository } from './access.repository';
import { AuthorizationService } from '../profiles/authorization.service';
import { PasswordService } from './password.service';
import {
  publicUser,
  type CompanyInput,
  type Page,
  type Principal,
  type UnitInput,
  type UserInput,
  type UserPatch,
} from './model';

@Injectable()
export class AccessService {
  constructor(
    @Inject(ACCESS_REPOSITORY) private readonly repo: AccessRepository,
    private readonly passwords: PasswordService,
    private readonly authorization: AuthorizationService,
  ) {}
  platform(p: Principal): void {
    if (!p.user.is_platform_admin) throw new ForbiddenException();
  }
  async companyAccess(p: Principal, id: string, admin = false, active = false) {
    const company = await this.repo.company(id);
    if (p.user.is_platform_admin) {
      if (!company) throw new NotFoundException();
      if (active && company.status !== 'active') throw new ForbiddenException();
      return company;
    }
    if (!company || company.status !== 'active') throw new ForbiddenException();
    await this.authorization.assert(p, id, admin ? 'users' : 'companies', admin ? 'admin' : 'read');
    return company;
  }
  async unitAccess(p: Principal, companyId: string, unitId: string, active = false) {
    if (!p.user.is_platform_admin)
      await this.authorization.assert(p, companyId, 'units', 'read', unitId);
    else await this.companyAccess(p, companyId, false, active);
    if (!p.user.is_platform_admin && !(await this.repo.unitLinked(p.user.id, companyId, unitId)))
      throw new ForbiddenException();
    const unit = await this.repo.unit(companyId, unitId);
    if (!unit) throw new NotFoundException();
    if (active && unit.status !== 'active') throw new ForbiddenException();
    return unit;
  }
  async context(p: Principal, companyId: string, unitId?: string) {
    await this.authorization.context(p, companyId, unitId);
    const company = await this.repo.company(companyId);
    const unit = unitId ? await this.repo.unit(companyId, unitId) : null;
    return {
      company: company ? { id: company.id, display_name: company.display_name } : null,
      unit: unit ? { id: unit.id, company_id: unit.company_id, name: unit.name } : null,
    };
  }
  paginate<T>(rows: T[], page: Page) {
    return {
      data: rows.slice(0, page.pageSize),
      page: page.page,
      pageSize: page.pageSize,
      hasMore: rows.length > page.pageSize,
    };
  }
  async companies(p: Principal, page: Page, forSelection = false) {
    if (!p.user.is_platform_admin) page = { ...page, status: 'active' };
    const rows = await this.repo.companies(p.user.id, page, p.user.is_platform_admin);
    const visible = [];
    for (const company of rows) {
      if (!p.user.is_platform_admin && !forSelection) {
        const permissions = await this.authorization.policies.effective(p.user.id, company.id);
        if (!permissions.some((v) => v.module_id === 'companies' && v.operation_id === 'read'))
          continue;
      }
      visible.push(company);
    }
    return forSelection
      ? this.paginate(
          visible.map((c) => ({ id: c.id, display_name: c.display_name })),
          page,
        )
      : this.paginate(visible, page);
  }
  async authorizedUnits(p: Principal, companyId: string, page: Page) {
    const company = await this.repo.company(companyId);
    if (
      !company ||
      company.status !== 'active' ||
      (!p.user.is_platform_admin && !(await this.repo.membership(p.user.id, companyId)))
    )
      throw new ForbiddenException();
    const rows = await this.repo.units(
      companyId,
      p.user.id,
      { ...page, status: 'active' },
      undefined,
      p.user.is_platform_admin,
    );
    const visible = [];
    for (const unit of rows) {
      try {
        await this.authorization.context(p, companyId, unit.id);
        visible.push({ id: unit.id, company_id: companyId, name: unit.name });
      } catch (error) {
        if (!(error instanceof ForbiddenException)) throw error;
      }
    }
    return this.paginate(visible, page);
  }
  createCompany(p: Principal, input: CompanyInput) {
    this.platform(p);
    return this.repo.createCompany(input, p.user.id);
  }
  async updateCompany(p: Principal, id: string, input: Partial<CompanyInput>) {
    const current = await this.companyAccess(p, id);
    if (!p.user.is_platform_admin) await this.authorization.assert(p, id, 'companies', 'update');
    if (current.status === 'inactive' && Object.keys(input).some((key) => key !== 'status'))
      throw new ForbiddenException();
    if (input.status) this.platform(p);
    return this.repo.updateCompany(id, input);
  }
  async units(p: Principal, companyId: string, page: Page) {
    await this.authorization.assert(p, companyId, 'units', 'read');
    const permissions = await this.authorization.effective(p, companyId);
    const all =
      p.user.is_platform_admin ||
      permissions.some((v) => v.module_id === 'units' && v.operation_id === 'admin');
    if (!all) page = { ...page, status: 'active' };
    return this.paginate(await this.repo.units(companyId, p.user.id, page, undefined, all), page);
  }
  async createUnit(p: Principal, companyId: string, input: UnitInput) {
    await this.authorization.assert(p, companyId, 'units', 'create');
    return this.repo.createUnit(companyId, input, p.user.id);
  }
  async updateUnit(p: Principal, companyId: string, id: string, input: Partial<UnitInput>) {
    await this.authorization.assert(p, companyId, 'units', 'update');
    const current = await this.repo.unit(companyId, id);
    if (!current) throw new NotFoundException();
    if (current.status === 'inactive' && Object.keys(input).some((key) => key !== 'status'))
      throw new ForbiddenException();
    return this.repo.updateUnit(companyId, id, input);
  }
  async users(p: Principal, companyId: string, page: Page) {
    await this.authorization.assert(p, companyId, 'users', 'read');
    return this.paginate((await this.repo.users(companyId, page)).map(publicUser), page);
  }
  async target(p: Principal, companyId: string, userId: string) {
    if (p.user.id === userId) await this.companyAccess(p, companyId, false, true);
    else await this.authorization.assert(p, companyId, 'users', 'read');
    if (!(await this.repo.membership(userId, companyId))) throw new NotFoundException();
    const user = await this.repo.user(userId);
    if (!user) throw new NotFoundException();
    return user;
  }
  async createUser(p: Principal, companyId: string, input: UserInput) {
    await this.authorization.assert(p, companyId, 'users', 'create');
    await this.authorization.grant(p, companyId, input.profile_ids);
    return publicUser(
      await this.repo.createUser(
        {
          full_name: input.full_name,
          username: input.username,
          password_hash: await this.passwords.hash(input.password),
        },
        companyId,
        false,
        { unit_ids: input.unit_ids, profile_ids: input.profile_ids },
      ),
    );
  }
  async updateUser(p: Principal, companyId: string, userId: string, input: UserPatch) {
    await this.authorization.assert(p, companyId, 'users', 'update');
    const target = await this.target(p, companyId, userId);
    if (
      !p.user.is_platform_admin &&
      (target.is_platform_admin ||
        (await this.repo.userCompanyIds(userId)).some((c) => c !== companyId))
    )
      throw new ForbiddenException();
    const { password, ...fields } = input;
    return publicUser(
      await this.repo.updateUser(userId, {
        ...fields,
        ...(password
          ? { password_hash: await this.passwords.hash(password), must_change_password: true }
          : {}),
      }),
    );
  }
  async linkCompany(p: Principal, companyId: string, userId: string, role: 'admin' | 'member') {
    this.platform(p);
    await this.companyAccess(p, companyId, true, true);
    if (!(await this.repo.user(userId))) throw new NotFoundException();
    await this.repo.linkCompany(userId, companyId, role);
  }
  async linkUnit(p: Principal, companyId: string, userId: string, unitId: string) {
    await this.companyAccess(p, companyId, true, true);
    await this.target(p, companyId, userId);
    const unit = await this.repo.unit(companyId, unitId);
    if (!unit || unit.status !== 'active') throw new ForbiddenException();
    await this.repo.linkUnit(userId, companyId, unitId);
  }
  async memberships(p: Principal, companyId: string, userId: string, page: Page) {
    await this.target(p, companyId, userId);
    const membership = await this.repo.membership(userId, companyId);
    // Own links or an authorized company administrator; always bounded by company.
    const units = await this.repo.units(companyId, userId, page);
    return {
      membership,
      profiles: await this.authorization.policies.bindings(userId, companyId),
      units: this.paginate(units, page),
    };
  }
}
