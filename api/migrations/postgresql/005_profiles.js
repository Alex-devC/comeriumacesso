// Additive upgrade: existing identities and organizational links are preserved.
const { sql } = require('kysely');
const { randomUUID } = require('node:crypto');
const stamp = () => ({ id: randomUUID(), created_at: new Date(), updated_at: new Date() });
exports.up = async (db) => {
  await db.schema
    .alterTable('users')
    .addColumn('must_change_password', 'boolean', (c) => c.notNull().defaultTo(false))
    .execute();
  const base = (name) =>
    db.schema
      .createTable(name)
      .addColumn('id', 'uuid', (c) => c.primaryKey())
      .addColumn('created_at', 'timestamptz', (c) => c.notNull())
      .addColumn('updated_at', 'timestamptz', (c) => c.notNull());
  await db.schema
    .createTable('access_modules')
    .addColumn('id', 'varchar(64)', (c) => c.primaryKey())
    .addColumn('name', 'text', (c) => c.notNull())
    .addColumn('description', 'text', (c) => c.notNull())
    .addColumn('status', 'varchar(8)', (c) => c.notNull().defaultTo('active'))
    .addCheckConstraint('module_status', sql`status in ('active','inactive')`)
    .execute();
  await db.schema
    .createTable('access_operations')
    .addColumn('id', 'varchar(64)', (c) => c.primaryKey())
    .addColumn('name', 'text', (c) => c.notNull())
    .execute();
  await db.schema
    .createTable('access_permissions')
    .addColumn('module_id', 'varchar(64)', (c) => c.notNull().references('access_modules.id'))
    .addColumn('operation_id', 'varchar(64)', (c) => c.notNull().references('access_operations.id'))
    .addPrimaryKeyConstraint('permission_pk', ['module_id', 'operation_id'])
    .execute();
  await base('access_profiles')
    .addColumn('company_id', 'uuid', (c) => c.references('companies.id').onDelete('restrict'))
    .addColumn('key', 'varchar(100)', (c) => c.notNull())
    .addColumn('name', 'varchar(200)', (c) => c.notNull())
    .addColumn('description', 'text', (c) => c.notNull())
    .addColumn('status', 'varchar(8)', (c) => c.notNull().defaultTo('active'))
    .addColumn('origin', 'varchar(20)', (c) => c.notNull())
    .addColumn('basic_key', 'varchar(100)')
    .addUniqueConstraint('profile_company_id', ['company_id', 'id'])
    .addUniqueConstraint('profile_company_key', ['company_id', 'key'])
    .addCheckConstraint('profile_status', sql`status in ('active','inactive')`)
    .execute();
  await db.schema
    .createIndex('profile_template_key')
    .on('access_profiles')
    .column('key')
    .unique()
    .where('company_id', 'is', null)
    .execute();
  await db.schema
    .createTable('profile_permissions')
    .addColumn('profile_id', 'uuid', (c) =>
      c.notNull().references('access_profiles.id').onDelete('restrict'),
    )
    .addColumn('module_id', 'varchar(64)', (c) => c.notNull())
    .addColumn('operation_id', 'varchar(64)', (c) => c.notNull())
    .addPrimaryKeyConstraint('profile_permission_pk', ['profile_id', 'module_id', 'operation_id'])
    .addForeignKeyConstraint(
      'profile_permission_catalog',
      ['module_id', 'operation_id'],
      'access_permissions',
      ['module_id', 'operation_id'],
    )
    .execute();
  await base('user_profiles')
    .addColumn('user_id', 'uuid', (c) => c.notNull())
    .addColumn('company_id', 'uuid', (c) => c.notNull())
    .addColumn('unit_id', 'uuid')
    .addColumn('profile_id', 'uuid', (c) => c.notNull())
    .addForeignKeyConstraint(
      'user_profile_membership',
      ['user_id', 'company_id'],
      'company_memberships',
      ['user_id', 'company_id'],
    )
    .addForeignKeyConstraint(
      'user_profile_company',
      ['company_id', 'profile_id'],
      'access_profiles',
      ['company_id', 'id'],
    )
    .addForeignKeyConstraint('user_profile_link', ['user_id', 'unit_id'], 'unit_memberships', [
      'user_id',
      'unit_id',
    ])
    .addForeignKeyConstraint('user_profile_unit', ['company_id', 'unit_id'], 'units', [
      'company_id',
      'id',
    ])
    .execute();
  await db.schema
    .createIndex('user_profile_scope')
    .on('user_profiles')
    .columns(['user_id', 'company_id', 'profile_id', 'unit_id'])
    .unique()
    .nullsNotDistinct()
    .execute();
  await db.schema
    .createIndex('user_profile_lookup')
    .on('user_profiles')
    .columns(['user_id', 'company_id', 'unit_id'])
    .execute();
  await db.schema
    .createTable('sharing_categories')
    .addColumn('id', 'varchar(64)', (c) => c.primaryKey())
    .addColumn('name', 'text', (c) => c.notNull())
    .execute();
  await base('sharing_policies')
    .addColumn('company_id', 'uuid', (c) => c.notNull().references('companies.id'))
    .addColumn('category_id', 'varchar(64)', (c) => c.notNull().references('sharing_categories.id'))
    .addColumn('enabled', 'boolean', (c) => c.notNull())
    .addUniqueConstraint('sharing_company_category', ['company_id', 'category_id'])
    .addUniqueConstraint('sharing_policy_company', ['company_id', 'id'])
    .execute();
  await db.schema
    .createTable('sharing_units')
    .addColumn('policy_id', 'uuid', (c) => c.notNull())
    .addColumn('company_id', 'uuid', (c) => c.notNull())
    .addColumn('unit_id', 'uuid', (c) => c.notNull())
    .addColumn('can_read', 'boolean', (c) => c.notNull())
    .addColumn('can_update', 'boolean', (c) => c.notNull())
    .addPrimaryKeyConstraint('sharing_unit_pk', ['policy_id', 'unit_id'])
    .addForeignKeyConstraint(
      'sharing_unit_policy',
      ['company_id', 'policy_id'],
      'sharing_policies',
      ['company_id', 'id'],
    )
    .addForeignKeyConstraint('sharing_unit_company', ['company_id', 'unit_id'], 'units', [
      'company_id',
      'id',
    ])
    .execute();
  const modules = [
    ['companies', 'Empresas'],
    ['units', 'Unidades'],
    ['users', 'Usuários'],
    ['profiles', 'Perfis'],
    ['sharing', 'Compartilhamento'],
  ];
  const operations = [
    ['read', 'Consultar'],
    ['create', 'Criar'],
    ['update', 'Editar'],
    ['delete', 'Excluir'],
    ['execute', 'Executar'],
    ['admin', 'Administrar'],
  ];
  await db
    .insertInto('access_modules')
    .values(
      modules.map(([id, name]) => ({
        id,
        name,
        description: `Gestão de ${name.toLowerCase()}`,
        status: 'active',
      })),
    )
    .execute();
  await db
    .insertInto('access_operations')
    .values(operations.map(([id, name]) => ({ id, name })))
    .execute();
  const catalog = modules.flatMap(([module_id]) =>
    operations.map(([operation_id]) => ({ module_id, operation_id })),
  );
  await db.insertInto('access_permissions').values(catalog).execute();
  // Installation data grants only implemented organizational actions. Global
  // company creation and future delete/execute operations are not granted here.
  const administrativeOperations = {
    companies: ['read', 'update', 'admin'],
    units: ['read', 'create', 'update', 'admin'],
    users: ['read', 'create', 'update', 'admin'],
    profiles: ['read', 'create', 'update', 'execute', 'admin'],
    sharing: ['read', 'update', 'admin'],
  };
  const templates = [
    [
      'company-admin',
      'Administrador da empresa',
      catalog.filter((p) => administrativeOperations[p.module_id].includes(p.operation_id)),
    ],
    [
      'administration',
      'Administração',
      catalog.filter(
        (p) =>
          ['read', 'create', 'update'].includes(p.operation_id) &&
          ['companies', 'units', 'users'].includes(p.module_id) &&
          !(p.module_id === 'companies' && p.operation_id === 'create'),
      ),
    ],
    [
      'manager',
      'Síndico',
      catalog.filter(
        (p) =>
          p.operation_id === 'read' || (p.module_id === 'companies' && p.operation_id === 'update'),
      ),
    ],
    [
      'concierge',
      'Porteiro',
      catalog.filter(
        (p) => p.operation_id === 'read' && ['companies', 'units'].includes(p.module_id),
      ),
    ],
    [
      'read-only',
      'Consulta',
      catalog.filter(
        (p) => p.operation_id === 'read' && ['companies', 'units'].includes(p.module_id),
      ),
    ],
  ];
  const companies = await db.selectFrom('companies').select('id').execute();
  for (const company_id of [null, ...companies.map((c) => c.id)])
    for (const [key, name, permissions] of templates) {
      const profile = {
        ...stamp(),
        company_id,
        key,
        name,
        description: `Modelo inicial: ${name}. Editável após instalação.`,
        status: 'active',
        origin: 'installation',
        basic_key: key,
      };
      await db.insertInto('access_profiles').values(profile).execute();
      if (permissions.length)
        await db
          .insertInto('profile_permissions')
          .values(permissions.map((p) => ({ ...p, profile_id: profile.id })))
          .execute();
      if (company_id) {
        const memberships = await db
          .selectFrom('company_memberships')
          .selectAll()
          .where('company_id', '=', company_id)
          .execute();
        for (const m of memberships)
          if (
            (m.role === 'admin' && key === 'company-admin') ||
            (m.role === 'member' && key === 'read-only')
          )
            await db
              .insertInto('user_profiles')
              .values({
                ...stamp(),
                user_id: m.user_id,
                company_id,
                unit_id: null,
                profile_id: profile.id,
              })
              .execute();
      }
    }
  await db
    .insertInto('sharing_categories')
    .values(
      [
        ['residents', 'Moradores'],
        ['employees', 'Funcionários'],
        ['visitors', 'Visitantes'],
        ['contractors', 'Prestadores de serviços'],
        ['couriers', 'Entregadores'],
        ['credentials', 'Credenciais'],
      ].map(([id, name]) => ({ id, name })),
    )
    .execute();
};
exports.down = async () => {
  throw new Error('Migração irreversível: preserve configurações e vínculos.');
};
