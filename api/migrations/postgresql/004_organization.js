// PostgreSQL only. SQL and constraints belong to the persistence adapter boundary.
const { sql } = require('kysely');
exports.up = async (db) => {
  const base = (name) =>
    db.schema
      .createTable(name)
      .addColumn('id', 'uuid', (c) => c.primaryKey())
      .addColumn('created_at', 'timestamptz', (c) => c.notNull())
      .addColumn('updated_at', 'timestamptz', (c) => c.notNull());
  await base('companies')
    .addColumn('legal_name', 'varchar(200)', (c) => c.notNull())
    .addColumn('display_name', 'varchar(120)', (c) => c.notNull())
    .addColumn('tax_document', 'varchar(32)', (c) => c.unique())
    .addColumn('status', 'varchar(8)', (c) => c.notNull().defaultTo('active'))
    .addCheckConstraint('companies_status', sql`status in ('active', 'inactive')`)
    .addCheckConstraint(
      'companies_names',
      sql`length(trim(legal_name)) > 0 and length(trim(display_name)) > 0`,
    )
    .execute();
  await base('users')
    .addColumn('full_name', 'varchar(200)', (c) => c.notNull())
    .addColumn('username', 'varchar(64)', (c) => c.notNull().unique())
    .addColumn('password_hash', 'text', (c) => c.notNull())
    .addColumn('status', 'varchar(8)', (c) => c.notNull().defaultTo('active'))
    .addColumn('is_platform_admin', 'boolean', (c) => c.notNull().defaultTo(false))
    .addColumn('last_login_at', 'timestamptz')
    .addCheckConstraint('users_status', sql`status in ('active', 'inactive')`)
    .addCheckConstraint(
      'users_username_normalized',
      sql`username = lower(trim(username)) and username ~ '^[a-z0-9][a-z0-9._-]{2,63}$'`,
    )
    .execute();
  await base('units')
    .addColumn('company_id', 'uuid', (c) =>
      c.notNull().references('companies.id').onDelete('restrict'),
    )
    .addColumn('name', 'varchar(120)', (c) => c.notNull())
    .addColumn('code', 'varchar(64)')
    .addColumn('address', 'varchar(500)')
    .addColumn('status', 'varchar(8)', (c) => c.notNull().defaultTo('active'))
    .addUniqueConstraint('units_company_code', ['company_id', 'code'])
    .addUniqueConstraint('units_company_id', ['company_id', 'id'])
    .addCheckConstraint('units_status', sql`status in ('active', 'inactive')`)
    .execute();
  await base('company_memberships')
    .addColumn('user_id', 'uuid', (c) => c.notNull().references('users.id').onDelete('restrict'))
    .addColumn('company_id', 'uuid', (c) =>
      c.notNull().references('companies.id').onDelete('restrict'),
    )
    .addColumn('role', 'varchar(6)', (c) => c.notNull())
    .addUniqueConstraint('company_memberships_user_company', ['user_id', 'company_id'])
    .addCheckConstraint('company_memberships_role', sql`role in ('admin', 'member')`)
    .execute();
  await base('unit_memberships')
    .addColumn('user_id', 'uuid', (c) => c.notNull())
    .addColumn('company_id', 'uuid', (c) => c.notNull())
    .addColumn('unit_id', 'uuid', (c) => c.notNull())
    .addForeignKeyConstraint(
      'unit_memberships_company',
      ['user_id', 'company_id'],
      'company_memberships',
      ['user_id', 'company_id'],
      (c) => c.onDelete('restrict'),
    )
    .addForeignKeyConstraint(
      'unit_memberships_unit',
      ['company_id', 'unit_id'],
      'units',
      ['company_id', 'id'],
      (c) => c.onDelete('restrict'),
    )
    .addUniqueConstraint('unit_memberships_user_unit', ['user_id', 'unit_id'])
    .execute();
  await base('auth_sessions')
    .addColumn('user_id', 'uuid', (c) => c.notNull().references('users.id').onDelete('restrict'))
    .addColumn('expires_at', 'timestamptz', (c) => c.notNull())
    .addColumn('revoked_at', 'timestamptz')
    .execute();
  for (const [table, columns] of [
    ['company_memberships', ['company_id', 'user_id']],
    ['unit_memberships', ['company_id', 'unit_id', 'user_id']],
    ['auth_sessions', ['user_id', 'expires_at']],
  ])
    await db.schema.createIndex(`${table}_lookup`).on(table).columns(columns).execute();
};
exports.down = async () => {
  // Organizational history must not be physically erased by an automated down.
  throw new Error('Migração organizacional irreversível: preserve vínculos e histórico.');
};
