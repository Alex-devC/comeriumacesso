import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { ACCESS_REPOSITORY, type AccessRepository } from '../access/access.repository';
import type { Principal } from '../access/model';
import { POLICY_REPOSITORY, type PolicyRepository, type Permission } from './model';
@Injectable()
export class AuthorizationService {
  constructor(
    @Inject(POLICY_REPOSITORY) readonly policies: PolicyRepository,
    @Inject(ACCESS_REPOSITORY) readonly access: AccessRepository,
  ) {}
  async context(p: Principal, companyId: string, unitId?: string) {
    if (p.user.status !== 'active' || p.user.must_change_password) throw new ForbiddenException();
    const company = await this.access.company(companyId);
    if (!company || company.status !== 'active') throw new ForbiddenException();
    if (!p.user.is_platform_admin && !(await this.access.membership(p.user.id, companyId)))
      throw new ForbiddenException();
    if (unitId) {
      const unit = await this.access.unit(companyId, unitId);
      if (!unit || unit.status !== 'active') throw new ForbiddenException();
      if (
        !p.user.is_platform_admin &&
        !(await this.access.unitLinked(p.user.id, companyId, unitId))
      )
        throw new ForbiddenException();
    }
    if (!p.user.is_platform_admin) {
      const permissions = await this.policies.effective(p.user.id, companyId, unitId);
      if (!permissions.length) throw new ForbiddenException();
    }
  }
  async assert(
    p: Principal,
    companyId: string,
    module: string,
    operation: string,
    unitId?: string,
  ) {
    await this.context(p, companyId, unitId);
    if (p.user.is_platform_admin) return;
    const permissions = await this.policies.effective(p.user.id, companyId, unitId);
    if (!permissions.some((v) => v.module_id === module && v.operation_id === operation))
      throw new ForbiddenException();
  }
  async grant(p: Principal, companyId: string, profileIds: string[]) {
    if (p.user.is_platform_admin) return;
    const available = await this.policies.effective(p.user.id, companyId);
    const profiles = await this.policies.profiles(companyId);
    for (const id of profileIds) {
      const profile = profiles.find((r) => r.id === id && r.status === 'active');
      if (
        !profile ||
        profile.permissions.some(
          (v) =>
            !available.some(
              (a) => a.module_id === v.module_id && a.operation_id === v.operation_id,
            ),
        )
      )
        throw new ForbiddenException();
    }
  }
  async effective(p: Principal, companyId: string, unitId?: string): Promise<Permission[]> {
    await this.context(p, companyId, unitId);
    return p.user.is_platform_admin
      ? (await this.policies.catalog()).permissions
      : this.policies.effective(p.user.id, companyId, unitId);
  }
}
