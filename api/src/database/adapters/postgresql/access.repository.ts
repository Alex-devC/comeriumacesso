import {
  ConflictException,
  Inject,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { sql } from 'kysely';
import { randomUUID } from 'node:crypto';
import type { AccessRepository } from '../../../access/access.repository';
import type { CompanyInput, Membership, Page, UnitInput, User } from '../../../access/model';
import {
  DATABASE_ADAPTER,
  type DatabaseAdapter,
  type DatabaseSchema,
} from '../../contracts/database';

const base = () => ({ id: randomUUID(), created_at: new Date(), updated_at: new Date() });
const offset = (page: Page) => (page.page - 1) * page.pageSize;

@Injectable()
export class PostgreSQLAccessRepository implements AccessRepository {
  constructor(
    @Inject(DATABASE_ADAPTER) private readonly adapter: DatabaseAdapter<DatabaseSchema>,
  ) {}
  private get db() {
    return this.adapter.getPersistence();
  }

  async setPlatformAdmin(userId: string, enabled: boolean) {
    await this.write(() =>
      this.db.transaction().execute(async (db) => {
        await sql`select pg_advisory_xact_lock(4040001)`.execute(db);
        const user = await db
          .selectFrom('users')
          .selectAll()
          .where('id', '=', userId)
          .forUpdate()
          .executeTakeFirstOrThrow();
        if (!enabled) {
          const another = await db
            .selectFrom('users')
            .select('id')
            .where('is_platform_admin', '=', true)
            .where('status', '=', 'active')
            .where('id', '!=', userId)
            .executeTakeFirst();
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
          if (!another || !unit || !profile)
            throw new UnprocessableEntityException(
              'Preserve um administrador ativo e os vínculos obrigatórios.',
            );
        }
        if (user.is_platform_admin === enabled) return;
        await db
          .updateTable('users')
          .set({ is_platform_admin: enabled, updated_at: new Date() })
          .where('id', '=', userId)
          .execute();
        await db
          .updateTable('auth_sessions')
          .set({ revoked_at: new Date(), updated_at: new Date() })
          .where('user_id', '=', userId)
          .execute();
      }),
    );
  }

  private async write<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error: unknown) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      if (code === '23505') throw new ConflictException();
      if (code === '23503' || code === '23514') throw new UnprocessableEntityException();
      throw error;
    }
  }

  async hasPlatformAdmin() {
    return !!(await this.db
      .selectFrom('users')
      .select('id')
      .where('is_platform_admin', '=', true)
      .executeTakeFirst());
  }
  async userCompanyIds(userId: string) {
    return (
      await this.db
        .selectFrom('company_memberships')
        .select('company_id')
        .where('user_id', '=', userId)
        .execute()
    ).map((v) => v.company_id);
  }
  async hasValidAccess(userId: string) {
    return !!(await this.db
      .selectFrom('unit_memberships as um')
      .innerJoin('units as u', 'u.id', 'um.unit_id')
      .innerJoin('companies as c', 'c.id', 'um.company_id')
      .innerJoin('user_profiles as b', (j) =>
        j
          .onRef('b.user_id', '=', 'um.user_id')
          .onRef('b.company_id', '=', 'um.company_id')
          .on((eb) =>
            eb.or([eb('b.unit_id', 'is', null), eb('b.unit_id', '=', eb.ref('um.unit_id'))]),
          ),
      )
      .innerJoin('access_profiles as p', 'p.id', 'b.profile_id')
      .where('um.user_id', '=', userId)
      .where('u.status', '=', 'active')
      .where('c.status', '=', 'active')
      .where('p.status', '=', 'active')
      .select('um.id')
      .executeTakeFirst());
  }
  provisionInitial(input: { full_name: string; username: string; password_hash: string }) {
    return this.write(() =>
      this.db.transaction().execute(async (db) => {
        await sql`select pg_advisory_xact_lock(4040001)`.execute(db);
        if (
          await db
            .selectFrom('users')
            .select('id')
            .where('is_platform_admin', '=', true)
            .executeTakeFirst()
        )
          return undefined;
        return db
          .insertInto('users')
          .values({
            ...base(),
            ...input,
            status: 'active',
            is_platform_admin: true,
            must_change_password: true,
            last_login_at: null,
          })
          .returningAll()
          .executeTakeFirstOrThrow();
      }),
    );
  }
  async changePassword(userId: string, expectedHash: string, newHash: string) {
    return this.db.transaction().execute(async (db) => {
      const changed = await db
        .updateTable('users')
        .set({ password_hash: newHash, must_change_password: false, updated_at: new Date() })
        .where('id', '=', userId)
        .where('status', '=', 'active')
        .where('password_hash', '=', expectedHash)
        .returning('id')
        .executeTakeFirst();
      if (!changed) return false;
      await db
        .updateTable('auth_sessions')
        .set({ revoked_at: new Date(), updated_at: new Date() })
        .where('user_id', '=', userId)
        .execute();
      return true;
    });
  }
  userByUsername(username: string) {
    return this.db
      .selectFrom('users')
      .selectAll()
      .where('username', '=', username)
      .executeTakeFirst();
  }
  user(id: string) {
    return this.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst();
  }
  createUser(
    input: { full_name: string; username: string; password_hash: string },
    companyId?: string,
    platformAdmin = false,
    assignments?: { unit_ids: string[]; profile_ids: string[] },
  ) {
    return this.write(() =>
      this.db.transaction().execute(async (db) => {
        if (!platformAdmin) {
          if (!companyId || !assignments?.unit_ids.length || !assignments.profile_ids.length)
            throw new UnprocessableEntityException('Perfil e unidade obrigat?rios.');
          const units = await db
            .selectFrom('units')
            .select('id')
            .where('company_id', '=', companyId)
            .where('status', '=', 'active')
            .where('id', 'in', assignments.unit_ids)
            .execute();
          const profiles = await db
            .selectFrom('access_profiles')
            .select('id')
            .where('company_id', '=', companyId)
            .where('status', '=', 'active')
            .where('id', 'in', assignments.profile_ids)
            .execute();
          if (
            units.length !== assignments.unit_ids.length ||
            profiles.length !== assignments.profile_ids.length
          )
            throw new UnprocessableEntityException();
        }
        const user = await db
          .insertInto('users')
          .values({
            ...base(),
            ...input,
            status: 'active',
            is_platform_admin: platformAdmin,
            last_login_at: null,
          })
          .returningAll()
          .executeTakeFirstOrThrow();
        if (companyId)
          await db
            .insertInto('company_memberships')
            .values({ ...base(), user_id: user.id, company_id: companyId, role: 'member' })
            .execute();
        if (companyId && assignments) {
          await db
            .insertInto('unit_memberships')
            .values(
              assignments.unit_ids.map((unit_id) => ({
                ...base(),
                user_id: user.id,
                company_id: companyId,
                unit_id,
              })),
            )
            .execute();
          await db
            .insertInto('user_profiles')
            .values(
              assignments.profile_ids.map((profile_id) => ({
                ...base(),
                user_id: user.id,
                company_id: companyId,
                unit_id: null,
                profile_id,
              })),
            )
            .execute();
        }
        return user;
      }),
    );
  }
  updateUser(
    id: string,
    patch: Partial<
      Pick<User, 'full_name' | 'username' | 'password_hash' | 'status' | 'must_change_password'>
    >,
  ) {
    return this.write(() =>
      this.db.transaction().execute(async (db) => {
        if (patch.status === 'inactive') {
          await sql`select pg_advisory_xact_lock(4040001)`.execute(db);
          const current = await db
            .selectFrom('users')
            .select('is_platform_admin')
            .where('id', '=', id)
            .forUpdate()
            .executeTakeFirstOrThrow();
          if (
            current.is_platform_admin &&
            !(await db
              .selectFrom('users')
              .select('id')
              .where('is_platform_admin', '=', true)
              .where('status', '=', 'active')
              .where('id', '!=', id)
              .executeTakeFirst())
          )
            throw new UnprocessableEntityException('Preserve um administrador ativo.');
        }
        const user = await db
          .updateTable('users')
          .set({ ...patch, updated_at: new Date() })
          .where('id', '=', id)
          .returningAll()
          .executeTakeFirstOrThrow();
        if (patch.password_hash || patch.status === 'inactive')
          await db
            .updateTable('auth_sessions')
            .set({ revoked_at: new Date(), updated_at: new Date() })
            .where('user_id', '=', id)
            .where('revoked_at', 'is', null)
            .execute();
        return user;
      }),
    );
  }
  users(companyId: string, page: Page) {
    let q = this.db
      .selectFrom('users as u')
      .innerJoin('company_memberships as m', 'm.user_id', 'u.id')
      .selectAll('u')
      .where('m.company_id', '=', companyId);
    if (page.status) q = q.where('u.status', '=', page.status);
    return q
      .orderBy('u.username', page.order)
      .orderBy('u.id', page.order)
      .limit(page.pageSize + 1)
      .offset(offset(page))
      .execute();
  }
  company(id: string) {
    return this.db.selectFrom('companies').selectAll().where('id', '=', id).executeTakeFirst();
  }
  companies(userId: string, page: Page, all = false) {
    let q = this.db.selectFrom('companies as c').selectAll('c');
    if (!all)
      q = q.where((eb) =>
        eb.exists(
          eb
            .selectFrom('company_memberships as m')
            .select('m.id')
            .whereRef('m.company_id', '=', 'c.id')
            .where('m.user_id', '=', userId),
        ),
      );
    if (!all)
      q = q
        .where((eb) =>
          eb.exists(
            eb
              .selectFrom('user_profiles as b')
              .innerJoin('access_profiles as p', 'p.id', 'b.profile_id')
              .select('b.id')
              .where('b.user_id', '=', userId)
              .whereRef('b.company_id', '=', 'c.id')
              .where('p.status', '=', 'active'),
          ),
        )
        .where((eb) =>
          eb.exists(
            eb
              .selectFrom('unit_memberships as um')
              .innerJoin('units as u', 'u.id', 'um.unit_id')
              .select('um.id')
              .where('um.user_id', '=', userId)
              .whereRef('um.company_id', '=', 'c.id')
              .where('u.status', '=', 'active'),
          ),
        );
    if (page.status) q = q.where('c.status', '=', page.status);
    return q
      .orderBy('c.display_name', page.order)
      .orderBy('c.id', page.order)
      .limit(page.pageSize + 1)
      .offset(offset(page))
      .execute();
  }
  createCompany(input: CompanyInput, creatorId: string) {
    return this.write(() =>
      this.db.transaction().execute(async (db) => {
        const company = await db
          .insertInto('companies')
          .values({
            ...base(),
            ...input,
            tax_document: input.tax_document ?? null,
            status: 'active',
          })
          .returningAll()
          .executeTakeFirstOrThrow();
        await db
          .insertInto('company_memberships')
          .values({ ...base(), user_id: creatorId, company_id: company.id, role: 'admin' })
          .execute();
        const templates = await db
          .selectFrom('access_profiles')
          .selectAll()
          .where('company_id', 'is', null)
          .execute();
        for (const t of templates) {
          const id = randomUUID();
          await db
            .insertInto('access_profiles')
            .values({ ...t, ...base(), id, company_id: company.id })
            .execute();
          const permissions = await db
            .selectFrom('profile_permissions')
            .select(['module_id', 'operation_id'])
            .where('profile_id', '=', t.id)
            .execute();
          if (permissions.length)
            await db
              .insertInto('profile_permissions')
              .values(permissions.map((p) => ({ ...p, profile_id: id })))
              .execute();
        }
        return company;
      }),
    );
  }
  updateCompany(id: string, input: Partial<CompanyInput>) {
    return this.write(() =>
      this.db
        .updateTable('companies')
        .set({ ...input, updated_at: new Date() })
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirstOrThrow(),
    );
  }
  unit(companyId: string, id: string) {
    return this.db
      .selectFrom('units')
      .selectAll()
      .where('company_id', '=', companyId)
      .where('id', '=', id)
      .executeTakeFirst();
  }
  units(companyId: string, userId: string, page: Page, visibleToUserId?: string, all = false) {
    let q = this.db.selectFrom('units as u').selectAll('u').where('u.company_id', '=', companyId);
    if (!all)
      q = q.where((eb) =>
        eb.exists(
          eb
            .selectFrom('unit_memberships as m')
            .select('m.id')
            .whereRef('m.unit_id', '=', 'u.id')
            .where('m.user_id', '=', userId),
        ),
      );
    if (page.status) q = q.where('u.status', '=', page.status);
    if (visibleToUserId)
      q = q.where((eb) =>
        eb.exists(
          eb
            .selectFrom('unit_memberships as visibility')
            .select('visibility.id')
            .whereRef('visibility.unit_id', '=', 'u.id')
            .where('visibility.user_id', '=', visibleToUserId),
        ),
      );
    return q
      .orderBy('u.name', page.order)
      .orderBy('u.id', page.order)
      .limit(page.pageSize + 1)
      .offset(offset(page))
      .execute();
  }
  createUnit(companyId: string, input: UnitInput, creatorId: string) {
    return this.write(() =>
      this.db.transaction().execute(async (db) => {
        const unit = await db
          .insertInto('units')
          .values({
            ...base(),
            ...input,
            company_id: companyId,
            code: input.code ?? null,
            address: input.address ?? null,
            status: 'active',
          })
          .returningAll()
          .executeTakeFirstOrThrow();
        if (
          await db
            .selectFrom('company_memberships')
            .select('id')
            .where('user_id', '=', creatorId)
            .where('company_id', '=', companyId)
            .executeTakeFirst()
        )
          await db
            .insertInto('unit_memberships')
            .values({ ...base(), user_id: creatorId, company_id: companyId, unit_id: unit.id })
            .execute();
        return unit;
      }),
    );
  }
  updateUnit(companyId: string, id: string, input: Partial<UnitInput>) {
    return this.write(() =>
      this.db
        .updateTable('units')
        .set({ ...input, updated_at: new Date() })
        .where('company_id', '=', companyId)
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirstOrThrow(),
    );
  }
  membership(userId: string, companyId: string) {
    return this.db
      .selectFrom('company_memberships')
      .selectAll()
      .where('user_id', '=', userId)
      .where('company_id', '=', companyId)
      .executeTakeFirst();
  }
  async unitLinked(userId: string, companyId: string, unitId: string) {
    return !!(await this.db
      .selectFrom('unit_memberships')
      .select('id')
      .where('user_id', '=', userId)
      .where('company_id', '=', companyId)
      .where('unit_id', '=', unitId)
      .executeTakeFirst());
  }
  async linkCompany(userId: string, companyId: string, role: Membership['role']) {
    await this.write(() =>
      this.db
        .insertInto('company_memberships')
        .values({ ...base(), user_id: userId, company_id: companyId, role })
        .onConflict((c) =>
          c.columns(['user_id', 'company_id']).doUpdateSet({ role, updated_at: new Date() }),
        )
        .execute(),
    );
  }
  async linkUnit(userId: string, companyId: string, unitId: string) {
    await this.write(() =>
      this.db
        .insertInto('unit_memberships')
        .values({ ...base(), user_id: userId, company_id: companyId, unit_id: unitId })
        .onConflict((c) => c.columns(['user_id', 'unit_id']).doNothing())
        .execute(),
    );
  }
  startSession(userId: string, expiresAt: Date, expectedPasswordHash: string) {
    return this.db.transaction().execute(async (db) => {
      const user = await db
        .updateTable('users')
        .set({ last_login_at: new Date(), updated_at: new Date() })
        .where('id', '=', userId)
        .where('status', '=', 'active')
        .where('password_hash', '=', expectedPasswordHash)
        .returning('id')
        .executeTakeFirst();
      if (!user) return undefined;
      return db
        .insertInto('auth_sessions')
        .values({ ...base(), user_id: userId, expires_at: expiresAt, revoked_at: null })
        .returningAll()
        .executeTakeFirstOrThrow();
    });
  }
  session(id: string) {
    return this.db.selectFrom('auth_sessions').selectAll().where('id', '=', id).executeTakeFirst();
  }
  async revokeSession(id: string) {
    await this.db
      .updateTable('auth_sessions')
      .set({ revoked_at: new Date(), updated_at: new Date() })
      .where('id', '=', id)
      .execute();
  }
}
