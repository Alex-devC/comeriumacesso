import { BadRequestException, type PipeTransform } from '@nestjs/common';
import { z } from 'zod';

export const uuid = z.uuid();
export const username = z
  .string()
  .max(128)
  .transform((v) => v.trim().toLowerCase())
  .pipe(z.string().regex(/^[a-z0-9][a-z0-9._-]{2,63}$/));
export const password = z.string().min(8).max(128);
const name = (max: number) => z.string().trim().min(1).max(max);
const status = z.enum(['active', 'inactive']);
const nonempty = <T extends z.ZodRawShape>(shape: T) =>
  z
    .strictObject(shape)
    .partial()
    .refine((v) => Object.keys(v).length > 0);
const companyFields = {
  legal_name: name(200),
  display_name: name(120),
  tax_document: z
    .string()
    .trim()
    .regex(/^[0-9]{8,32}$/)
    .nullable()
    .optional(),
};
const unitFields = {
  name: name(120),
  code: name(64).nullable().optional(),
  address: name(500).nullable().optional(),
};
export const companyCreate = z.strictObject(companyFields);
export const companyPatch = nonempty({ ...companyFields, status });
export const unitCreate = z.strictObject(unitFields);
export const unitPatch = nonempty({ ...unitFields, status });
export const provisionInput = z.strictObject({ full_name: name(200), username, password });
export const userCreate = provisionInput.extend({
  unit_ids: z.array(uuid).min(1).max(100),
  profile_ids: z.array(uuid).min(1).max(100),
});
export const passwordChange = z.strictObject({
  current_password: z.string().min(1).max(128),
  new_password: password,
});
export const userPatch = nonempty({ full_name: name(200), username, password });
export const statusBody = z.strictObject({ status });
export const loginBody = z.strictObject({ username, password: z.string().min(1).max(128) });
export const contextBody = z.strictObject({ company_id: uuid, unit_id: uuid.optional() });
export const companyLink = z.strictObject({ role: z.enum(['admin', 'member']) });
export const unitLink = z.strictObject({ unit_id: uuid });
export const pageQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  order: z.enum(['asc', 'desc']).default('asc'),
  status: status.optional(),
});
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: z.ZodType<T>) {}
  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) throw new BadRequestException();
    return result.data;
  }
}
export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  return new ZodPipe(schema).transform(value);
}
