import type { ColumnType, Selectable } from 'kysely';
type Timestamp = ColumnType<Date, Date, Date>;
type Base = { id: string; created_at: Timestamp; updated_at: Timestamp };
export type Permission = { module_id: string; operation_id: string };
export type ProfileTable = Base & {
  company_id: string | null;
  key: string;
  name: string;
  description: string;
  status: 'active' | 'inactive';
  origin: string;
  basic_key: string | null;
};
export type Profile = Selectable<ProfileTable>;
export type ProfileInput = {
  key: string;
  name: string;
  description: string;
  permissions: Permission[];
};
export type Binding = { profile_id: string; unit_id: string | null };
export type SharingInput = {
  enabled: boolean;
  units: { unit_id: string; can_read: boolean; can_update: boolean }[];
};
export interface PolicySchema {
  access_modules: { id: string; name: string; description: string; status: 'active' | 'inactive' };
  access_operations: { id: string; name: string };
  access_permissions: Permission;
  access_profiles: ProfileTable;
  profile_permissions: Permission & { profile_id: string };
  user_profiles: Base & {
    user_id: string;
    company_id: string;
    unit_id: string | null;
    profile_id: string;
  };
  sharing_categories: { id: string; name: string };
  sharing_policies: Base & { company_id: string; category_id: string; enabled: boolean };
  sharing_units: {
    policy_id: string;
    company_id: string;
    unit_id: string;
    can_read: boolean;
    can_update: boolean;
  };
}
export type ProfilePackage = {
  package: {
    id: string;
    kind: 'comerium.configuration.profiles';
    version: 1;
    exported_at: string;
    catalog: Permission[];
  };
  configuration: { profiles: ProfileInput[] };
};
export const POLICY_REPOSITORY = Symbol('POLICY_REPOSITORY');
export interface PolicyRepository {
  catalog(): Promise<{
    modules: PolicySchema['access_modules'][];
    operations: PolicySchema['access_operations'][];
    permissions: Permission[];
    categories: PolicySchema['sharing_categories'][];
  }>;
  effective(userId: string, companyId: string, unitId?: string): Promise<Permission[]>;
  profiles(companyId: string): Promise<(Profile & { permissions: Permission[] })[]>;
  saveProfile(
    companyId: string,
    input: ProfileInput,
    id?: string,
    status?: Profile['status'],
  ): Promise<Profile>;
  importProfiles(
    companyId: string,
    profiles: ProfileInput[],
    strategy: 'reject' | 'skip' | 'replace',
    validateOnly: boolean,
  ): Promise<{ conflicts: string[]; created: string[]; updated: string[]; skipped: string[] }>;
  bindings(userId: string, companyId: string): Promise<Binding[]>;
  replaceBindings(
    userId: string,
    companyId: string,
    units: string[],
    profiles: Binding[],
    removeCompany?: boolean,
  ): Promise<void>;
  sharing(
    companyId: string,
    category: string,
  ): Promise<(SharingInput & { category_id: string }) | undefined>;
  saveSharing(companyId: string, category: string, input: SharingInput): Promise<void>;
}
