import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Principal } from '../access/model';
import { AuthorizationService } from './authorization.service';
import {
  POLICY_REPOSITORY,
  type PolicyRepository,
  type ProfileInput,
  type ProfilePackage,
  type SharingInput,
} from './model';
@Injectable()
export class ProfilesService {
  constructor(
    @Inject(POLICY_REPOSITORY) private readonly repo: PolicyRepository,
    readonly authorization: AuthorizationService,
  ) {}
  async list(p: Principal, c: string) {
    await this.authorization.assert(p, c, 'profiles', 'read');
    return this.repo.profiles(c);
  }
  async get(p: Principal, c: string, id: string) {
    const profile = (await this.list(p, c)).find((v) => v.id === id);
    if (!profile) throw new NotFoundException();
    return profile;
  }
  async save(
    p: Principal,
    c: string,
    input: ProfileInput,
    id?: string,
    status?: 'active' | 'inactive',
  ) {
    await this.authorization.assert(p, c, 'profiles', id ? 'update' : 'create');
    // Profile editing can grant permissions: require explicit module administration.
    await this.authorization.assert(p, c, 'profiles', 'admin');
    if (id) await this.get(p, c, id);
    return this.repo.saveProfile(c, input, id, status);
  }
  async export(p: Principal, c: string): Promise<ProfilePackage> {
    await this.authorization.assert(p, c, 'profiles', 'execute');
    const profiles = await this.list(p, c);
    return {
      package: {
        id: randomUUID(),
        kind: 'comerium.configuration.profiles',
        version: 1,
        exported_at: new Date().toISOString(),
        catalog: (await this.repo.catalog()).permissions,
      },
      configuration: {
        profiles: profiles.map(({ key, name, description, permissions }) => ({
          key,
          name,
          description,
          permissions,
        })),
      },
    };
  }
  async import(
    p: Principal,
    c: string,
    pack: ProfilePackage,
    strategy: 'reject' | 'skip' | 'replace',
    validateOnly: boolean,
  ) {
    await this.authorization.assert(p, c, 'profiles', 'admin');
    const catalog = (await this.repo.catalog()).permissions;
    const known = new Set(catalog.map((v) => v.module_id + ':' + v.operation_id));
    const manifest = pack.package.catalog.map((v) => v.module_id + ':' + v.operation_id);
    const keys = pack.configuration.profiles.map((v) => v.key);
    if (
      new Set(keys).size !== keys.length ||
      new Set(manifest).size !== manifest.length ||
      manifest.some((v) => !known.has(v)) ||
      pack.configuration.profiles.some((p) =>
        p.permissions.some((v) => !manifest.includes(v.module_id + ':' + v.operation_id)),
      )
    )
      throw new UnprocessableEntityException('Pacote incompativel ou identificadores duplicados.');
    return this.repo.importProfiles(c, pack.configuration.profiles, strategy, validateOnly);
  }
  async sharing(p: Principal, c: string, category: string) {
    await this.authorization.assert(p, c, 'sharing', 'read');
    if (!(await this.repo.catalog()).categories.some((v) => v.id === category))
      throw new NotFoundException();
    return (
      (await this.repo.sharing(c, category)) ?? { category_id: category, enabled: false, units: [] }
    );
  }
  async saveSharing(p: Principal, c: string, category: string, input: SharingInput) {
    await this.authorization.assert(p, c, 'sharing', 'admin');
    await this.sharing(p, c, category);
    await this.repo.saveSharing(c, category, input);
  }
  async sharedAccess(
    p: Principal,
    c: string,
    category: string,
    origin: string,
    target: string,
    op: 'read' | 'update',
    kind: 'registration' | 'operational',
  ) {
    await this.authorization.assert(p, c, 'sharing', op, target);
    const source = await this.authorization.access.unit(c, origin);
    if (!source || source.status !== 'active' || kind !== 'registration')
      throw new ForbiddenException();
    // Cross-unit data never inherits the platform exception or exposes operational records.
    const policy = await this.repo.sharing(c, category);
    const destination = policy?.units.find((v) => v.unit_id === target);
    if (
      !policy?.enabled ||
      !policy.units.some((v) => v.unit_id === origin) ||
      !destination ||
      (op === 'read' ? !destination.can_read : !destination.can_update)
    )
      throw new ForbiddenException();
    return { allowed: true, data_kind: 'registration', operation: op };
  }
}
