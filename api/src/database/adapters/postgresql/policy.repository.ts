import {
  ConflictException,
  Inject,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Kysely, Transaction } from 'kysely';
import {
  DATABASE_ADAPTER,
  type DatabaseAdapter,
  type DatabaseSchema,
} from '../../contracts/database';
import type {
  Binding,
  Permission,
  PolicyRepository,
  Profile,
  ProfileInput,
  SharingInput,
} from '../../../profiles/model';
import { ProfileImportConflictException } from '../../../profiles/import-conflict.exception';
const base = () => ({ id: randomUUID(), created_at: new Date(), updated_at: new Date() });
type DB = Kysely<DatabaseSchema> | Transaction<DatabaseSchema>;
@Injectable()
export class PostgreSQLPolicyRepository implements PolicyRepository {
  constructor(
    @Inject(DATABASE_ADAPTER) private readonly adapter: DatabaseAdapter<DatabaseSchema>,
  ) {}
  private get db() {
    return this.adapter.getPersistence();
  }
  private async write<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (e: unknown) {
      const code = e && typeof e === 'object' && 'code' in e ? e.code : undefined;
      if (code === '23505') throw new ConflictException();
      if (code === '23503' || code === '23514') throw new UnprocessableEntityException();
      throw e;
    }
  }
  async catalog() {
    const [modules, operations, permissions, categories] = await Promise.all([
      this.db.selectFrom('access_modules').selectAll().orderBy('id').execute(),
      this.db.selectFrom('access_operations').selectAll().orderBy('id').execute(),
      this.db
        .selectFrom('access_permissions')
        .selectAll()
        .orderBy('module_id')
        .orderBy('operation_id')
        .execute(),
      this.db.selectFrom('sharing_categories').selectAll().orderBy('id').execute(),
    ]);
    return { modules, operations, permissions, categories };
  }
  async effective(userId: string, companyId: string, unitId?: string): Promise<Permission[]> {
    let q = this.db
      .selectFrom('user_profiles as b')
      .innerJoin('access_profiles as p', 'p.id', 'b.profile_id')
      .innerJoin('profile_permissions as pp', 'pp.profile_id', 'p.id')
      .innerJoin('access_modules as m', 'm.id', 'pp.module_id')
      .where('b.user_id', '=', userId)
      .where('b.company_id', '=', companyId)
      .where('p.status', '=', 'active')
      .where('m.status', '=', 'active');
    q = unitId
      ? q.where((eb) => eb.or([eb('b.unit_id', 'is', null), eb('b.unit_id', '=', unitId)]))
      : q.where('b.unit_id', 'is', null);
    return q.select(['pp.module_id', 'pp.operation_id']).distinct().execute();
  }
  async profiles(companyId: string) {
    const rows = await this.db
      .selectFrom('access_profiles')
      .selectAll()
      .where('company_id', '=', companyId)
      .orderBy('key')
      .execute();
    if (!rows.length) return [];
    const permissions = await this.db
      .selectFrom('profile_permissions')
      .selectAll()
      .where(
        'profile_id',
        'in',
        rows.map((r) => r.id),
      )
      .execute();
    return rows.map((row) => ({
      ...row,
      permissions: permissions
        .filter((p) => p.profile_id === row.id)
        .map(({ module_id, operation_id }) => ({ module_id, operation_id })),
    }));
  }
  private async validatePermissions(db: DB, permissions: Permission[]) {
    const catalog = await db.selectFrom('access_permissions').selectAll().execute();
    const keys = permissions.map((p) => p.module_id + ':' + p.operation_id);
    if (
      new Set(keys).size !== keys.length ||
      permissions.some(
        (p) =>
          !catalog.some((c) => c.module_id === p.module_id && c.operation_id === p.operation_id),
      )
    )
      throw new UnprocessableEntityException('Permissoes invalidas.');
  }
  private async save(
    db: DB,
    companyId: string,
    input: ProfileInput,
    id?: string,
    status: Profile['status'] = 'active',
  ) {
    await this.validatePermissions(db, input.permissions);
    const { permissions, ...fields } = input;
    const profile = id
      ? await db
          .updateTable('access_profiles')
          .set({ ...fields, status, updated_at: new Date() })
          .where('id', '=', id)
          .where('company_id', '=', companyId)
          .returningAll()
          .executeTakeFirstOrThrow()
      : await db
          .insertInto('access_profiles')
          .values({
            ...base(),
            ...fields,
            company_id: companyId,
            status,
            origin: 'custom',
            basic_key: null,
          })
          .returningAll()
          .executeTakeFirstOrThrow();
    await db.deleteFrom('profile_permissions').where('profile_id', '=', profile.id).execute();
    if (permissions.length)
      await db
        .insertInto('profile_permissions')
        .values(permissions.map((p) => ({ ...p, profile_id: profile.id })))
        .execute();
    return profile;
  }
  saveProfile(companyId: string, input: ProfileInput, id?: string, status?: Profile['status']) {
    return this.write(() =>
      this.db.transaction().execute(async (db) => {
        await db
          .selectFrom('companies')
          .select('id')
          .where('id', '=', companyId)
          .forUpdate()
          .executeTakeFirstOrThrow();
        return this.save(db, companyId, input, id, status);
      }),
    );
  }
  importProfiles(
    companyId: string,
    profiles: ProfileInput[],
    strategy: 'reject' | 'skip' | 'replace',
    validateOnly: boolean,
  ) {
    return this.write(() =>
      this.db.transaction().execute(async (db) => {
        // Serialize imports and direct profile creates for this company using a parent row lock.
        await db
          .selectFrom('companies')
          .select('id')
          .where('id', '=', companyId)
          .forUpdate()
          .executeTakeFirstOrThrow();
        for (const input of profiles) await this.validatePermissions(db, input.permissions);
        const existing = await db
          .selectFrom('access_profiles')
          .select(['id', 'key'])
          .where('company_id', '=', companyId)
          .execute();
        const conflicts = profiles
          .filter((p) => existing.some((e) => e.key === p.key))
          .map((p) => p.key);
        const result = {
          conflicts,
          created: [] as string[],
          updated: [] as string[],
          skipped: [] as string[],
        };
        if (validateOnly) return result;
        if (conflicts.length && strategy === 'reject')
          throw new ProfileImportConflictException(conflicts);
        for (const p of profiles) {
          const found = existing.find((e) => e.key === p.key);
          if (found && strategy === 'skip') {
            result.skipped.push(p.key);
            continue;
          }
          await this.save(db, companyId, p, found?.id);
          (found ? result.updated : result.created).push(p.key);
        }
        return result;
      }),
    );
  }
  bindings(userId: string, companyId: string) {
    return this.db
      .selectFrom('user_profiles')
      .select(['profile_id', 'unit_id'])
      .where('user_id', '=', userId)
      .where('company_id', '=', companyId)
      .execute();
  }
  replaceBindings(
    userId: string,
    companyId: string,
    units: string[],
    profiles: Binding[],
    removeCompany = false,
  ) {
    return this.write(() =>
      this.db.transaction().execute(async (db) => {
        const user = await db
          .selectFrom('users')
          .selectAll()
          .where('id', '=', userId)
          .forUpdate()
          .executeTakeFirstOrThrow();
        if (!removeCompany) {
          if (
            !units.length ||
            !profiles.length ||
            new Set(units).size !== units.length ||
            new Set(profiles.map((p) => p.profile_id + ':' + p.unit_id)).size !== profiles.length
          )
            throw new UnprocessableEntityException();
          const validUnits = await db
            .selectFrom('units')
            .select('id')
            .where('company_id', '=', companyId)
            .where('status', '=', 'active')
            .where('id', 'in', units)
            .execute();
          const validProfiles = await db
            .selectFrom('access_profiles')
            .select('id')
            .where('company_id', '=', companyId)
            .where('status', '=', 'active')
            .where(
              'id',
              'in',
              profiles.map((p) => p.profile_id),
            )
            .execute();
          if (
            validUnits.length !== units.length ||
            profiles.some(
              (p) =>
                !validProfiles.some((v) => v.id === p.profile_id) ||
                (p.unit_id !== null && !units.includes(p.unit_id)),
            )
          )
            throw new UnprocessableEntityException();
          await db
            .insertInto('company_memberships')
            .values({ ...base(), user_id: userId, company_id: companyId, role: 'member' })
            .onConflict((c) => c.columns(['user_id', 'company_id']).doNothing())
            .execute();
        }
        await db
          .deleteFrom('user_profiles')
          .where('user_id', '=', userId)
          .where('company_id', '=', companyId)
          .execute();
        await db
          .deleteFrom('unit_memberships')
          .where('user_id', '=', userId)
          .where('company_id', '=', companyId)
          .execute();
        if (removeCompany)
          await db
            .deleteFrom('company_memberships')
            .where('user_id', '=', userId)
            .where('company_id', '=', companyId)
            .execute();
        else {
          await db
            .insertInto('unit_memberships')
            .values(
              units.map((unit_id) => ({
                ...base(),
                user_id: userId,
                company_id: companyId,
                unit_id,
              })),
            )
            .execute();
          await db
            .insertInto('user_profiles')
            .values(
              profiles.map((p) => ({ ...base(), ...p, user_id: userId, company_id: companyId })),
            )
            .execute();
        }
        if (!user.is_platform_admin) {
          const unit = await db
            .selectFrom('unit_memberships')
            .select('id')
            .where('user_id', '=', userId)
            .executeTakeFirst();
          const profile = await db
            .selectFrom('user_profiles')
            .select('id')
            .where('user_id', '=', userId)
            .executeTakeFirst();
          if (!unit || !profile)
            throw new UnprocessableEntityException('Usuario deve manter unidade e perfil.');
        }
      }),
    );
  }
  async sharing(companyId: string, category: string) {
    const p = await this.db
      .selectFrom('sharing_policies')
      .selectAll()
      .where('company_id', '=', companyId)
      .where('category_id', '=', category)
      .executeTakeFirst();
    if (!p) return undefined;
    const units = await this.db
      .selectFrom('sharing_units')
      .select(['unit_id', 'can_read', 'can_update'])
      .where('policy_id', '=', p.id)
      .execute();
    return { category_id: category, enabled: p.enabled, units };
  }
  saveSharing(companyId: string, category: string, input: SharingInput) {
    return this.write(() =>
      this.db.transaction().execute(async (db) => {
        if (new Set(input.units.map((u) => u.unit_id)).size !== input.units.length)
          throw new UnprocessableEntityException();
        if (input.units.length) {
          const units = await db
            .selectFrom('units')
            .select('id')
            .where('company_id', '=', companyId)
            .where('status', '=', 'active')
            .where(
              'id',
              'in',
              input.units.map((u) => u.unit_id),
            )
            .execute();
          if (units.length !== input.units.length) throw new UnprocessableEntityException();
        }
        const p = await db
          .insertInto('sharing_policies')
          .values({
            ...base(),
            company_id: companyId,
            category_id: category,
            enabled: input.enabled,
          })
          .onConflict((c) =>
            c
              .columns(['company_id', 'category_id'])
              .doUpdateSet({ enabled: input.enabled, updated_at: new Date() }),
          )
          .returningAll()
          .executeTakeFirstOrThrow();
        await db.deleteFrom('sharing_units').where('policy_id', '=', p.id).execute();
        if (input.units.length)
          await db
            .insertInto('sharing_units')
            .values(input.units.map((u) => ({ ...u, policy_id: p.id, company_id: companyId })))
            .execute();
      }),
    );
  }
}
