import { z } from 'zod';
import { uuid } from '../access/dto';
const key = z.string().regex(/^[a-z][a-z0-9._-]{0,99}$/);
export const permission = z.strictObject({ module_id: key, operation_id: key });
export const profileInput = z.strictObject({
  key,
  name: z.string().trim().min(1).max(200),
  description: z.string().max(2000),
  permissions: z.array(permission).max(1000),
});
export const profilePatch = profileInput.extend({ status: z.enum(['active', 'inactive']) });
export const bindingsInput = z.strictObject({
  unit_ids: z.array(uuid).min(1).max(100),
  profiles: z
    .array(z.strictObject({ profile_id: uuid, unit_id: uuid.nullable() }))
    .min(1)
    .max(100),
});
export const sharingInput = z.strictObject({
  enabled: z.boolean(),
  units: z
    .array(z.strictObject({ unit_id: uuid, can_read: z.boolean(), can_update: z.boolean() }))
    .max(100),
});
export const sharingCheck = z.strictObject({
  category: key,
  origin_unit_id: uuid,
  target_unit_id: uuid,
  operation: z.enum(['read', 'update']),
  data_kind: z.enum(['registration', 'operational']),
});
export const profilePackage = z.strictObject({
  package: z.strictObject({
    id: uuid,
    kind: z.literal('comerium.configuration.profiles'),
    version: z.literal(1),
    exported_at: z.iso.datetime(),
    catalog: z.array(permission).max(1000),
  }),
  configuration: z.strictObject({ profiles: z.array(profileInput).min(1).max(100) }),
});
export const importInput = z.strictObject({
  package: profilePackage,
  strategy: z.enum(['reject', 'skip', 'replace']),
});
export const duplicateInput = z.strictObject({ key, name: z.string().trim().min(1).max(200) });
