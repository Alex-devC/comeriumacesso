import type {
  Company,
  CompanyInput,
  Membership,
  Page,
  Session,
  Unit,
  UnitInput,
  User,
} from './model';

export const ACCESS_REPOSITORY = Symbol('ACCESS_REPOSITORY');
export interface AccessRepository {
  setPlatformAdmin(userId: string, enabled: boolean): Promise<void>;
  hasValidAccess(userId: string): Promise<boolean>;
  hasPlatformAdmin(): Promise<boolean>;
  userCompanyIds(userId: string): Promise<string[]>;
  provisionInitial(input: {
    full_name: string;
    username: string;
    password_hash: string;
  }): Promise<User | undefined>;
  changePassword(userId: string, expectedHash: string, newHash: string): Promise<boolean>;
  userByUsername(username: string): Promise<User | undefined>;
  user(id: string): Promise<User | undefined>;
  createUser(
    input: { full_name: string; username: string; password_hash: string },
    companyId?: string,
    platformAdmin?: boolean,
    assignments?: { unit_ids: string[]; profile_ids: string[] },
  ): Promise<User>;
  updateUser(
    id: string,
    patch: Partial<
      Pick<User, 'full_name' | 'username' | 'password_hash' | 'status' | 'must_change_password'>
    >,
  ): Promise<User>;
  users(companyId: string, page: Page): Promise<User[]>;
  company(id: string): Promise<Company | undefined>;
  companies(userId: string, page: Page, all?: boolean): Promise<Company[]>;
  createCompany(input: CompanyInput, creatorId: string): Promise<Company>;
  updateCompany(id: string, input: Partial<CompanyInput>): Promise<Company>;
  unit(companyId: string, id: string): Promise<Unit | undefined>;
  units(
    companyId: string,
    userId: string,
    page: Page,
    visibleToUserId?: string,
    all?: boolean,
  ): Promise<Unit[]>;
  createUnit(companyId: string, input: UnitInput, creatorId: string): Promise<Unit>;
  updateUnit(companyId: string, id: string, input: Partial<UnitInput>): Promise<Unit>;
  membership(userId: string, companyId: string): Promise<Membership | undefined>;
  unitLinked(userId: string, companyId: string, unitId: string): Promise<boolean>;
  linkCompany(userId: string, companyId: string, role: Membership['role']): Promise<void>;
  linkUnit(userId: string, companyId: string, unitId: string): Promise<void>;
  startSession(
    userId: string,
    expiresAt: Date,
    expectedPasswordHash: string,
  ): Promise<Session | undefined>;
  session(id: string): Promise<Session | undefined>;
  revokeSession(id: string): Promise<void>;
}
