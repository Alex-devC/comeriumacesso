import type { ColumnType, Generated, Selectable } from 'kysely';

type Timestamp = ColumnType<Date, Date, Date>;
type Base = { id: string; created_at: Timestamp; updated_at: Timestamp };
export type Status = 'active' | 'inactive';
export type CompanyTable = Base & {
  legal_name: string;
  display_name: string;
  tax_document: string | null;
  status: Status;
};
export type UnitTable = Base & {
  company_id: string;
  name: string;
  code: string | null;
  address: string | null;
  status: Status;
};
export type UserTable = Base & {
  full_name: string;
  username: string;
  password_hash: string;
  status: Status;
  is_platform_admin: Generated<boolean>;
  must_change_password: Generated<boolean>;
  last_login_at: Timestamp | null;
};
export type CompanyMembershipTable = Base & {
  user_id: string;
  company_id: string;
  role: 'admin' | 'member';
};
export type UnitMembershipTable = Base & { user_id: string; company_id: string; unit_id: string };
export type SessionTable = Base & {
  user_id: string;
  expires_at: Timestamp;
  revoked_at: Timestamp | null;
};
export interface AccessSchema {
  companies: CompanyTable;
  units: UnitTable;
  users: UserTable;
  company_memberships: CompanyMembershipTable;
  unit_memberships: UnitMembershipTable;
  auth_sessions: SessionTable;
}
export type Company = Selectable<CompanyTable>;
export type Unit = Selectable<UnitTable>;
export type User = Selectable<UserTable>;
export type Membership = Selectable<CompanyMembershipTable>;
export type Session = Selectable<SessionTable>;
export type Principal = { user: User; sessionId: string };
export type Page = { page: number; pageSize: number; order: 'asc' | 'desc'; status?: Status };
export type CompanyInput = Pick<Company, 'legal_name' | 'display_name'> & {
  tax_document?: string | null;
  status?: Status;
};
export type UnitInput = Pick<Unit, 'name'> & {
  code?: string | null;
  address?: string | null;
  status?: Status;
};
export type UserInput = {
  full_name: string;
  username: string;
  password: string;
  unit_ids: string[];
  profile_ids: string[];
};
export type UserPatch = Partial<Pick<UserInput, 'full_name' | 'username' | 'password'>> & {
  status?: Status;
};
export function publicUser(user: User) {
  return {
    id: user.id,
    full_name: user.full_name,
    username: user.username,
    status: user.status,
    created_at: user.created_at,
    updated_at: user.updated_at,
    last_login_at: user.last_login_at,
    must_change_password: user.must_change_password,
  };
}
