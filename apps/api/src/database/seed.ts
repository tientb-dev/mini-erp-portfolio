import { DataSource, EntityManager } from 'typeorm';
import dataSource from './data-source';
import { env } from './env';
import { hashPassword } from '../modules/identity/password';
import { OA3_DEFAULT_SCOPES } from './oa3-default-scopes';
import { lockGrantsExclusive } from '../modules/identity/authorization';
import { CANDIDATE_GROUPS } from '../modules/workflow/candidate-group-registry';

/**
 * Business roles for trying the flows per role (04 §2). Purchasing (PR/PO) is not named in 04 §2: assumption IM20.
 * Every role also views products and warehouses so forms can load their dropdowns. HĐ/PR permissions with Data Scope come
 * from the approved matrix (BA OA3.0, §7.1); HĐ access is no longer part of COMMON.
 */
const COMMON = ['PRODUCT.VIEW', 'WAREHOUSE.VIEW'];
/** 04 §Quyền xem giá (INV2.6b and INV3.1). */
const PRICE_ALL = ['PR.VIEW_PRICE', 'PO.VIEW_PRICE', 'GRR.VIEW_PRICE', 'GR.VIEW_PRICE', 'INVENTORY.VIEW_PRICE'];
const scoped = (code: string) => Object.keys(OA3_DEFAULT_SCOPES[code] ?? {});
export const ROLES: Record<string, { name: string; username: string; fullName: string; permissions: string[] }> = {
  SALES: {
    name: 'Sales', username: 'sales', fullName: 'Nhân viên Sales',
    permissions: [...COMMON, 'CUSTOMER.VIEW', 'CUSTOMER.CREATE', 'GIR.VIEW', 'PR.VIEW_PRICE', ...scoped('SALES')],
  },
  PM: {
    name: 'PM', username: 'pm', fullName: 'Quản lý dự án (PM)',
    permissions: [...COMMON, 'GIR.VIEW', 'GIR.CREATE', 'INVENTORY.VIEW', 'PR.VIEW_PRICE', ...scoped('PM')],
  },
  PURCHASING: {
    name: 'Mua hàng', username: 'purchaser', fullName: 'Nhân viên mua hàng',
    permissions: [...COMMON, 'SUPPLIER.VIEW', 'SUPPLIER.CREATE', 'PRODUCT.CREATE', ...PRICE_ALL, ...scoped('PURCHASING')],
  },
  SALES_HEAD: {
    name: 'Trưởng bộ phận Sales', username: 'sales-head', fullName: 'Trưởng bộ phận Sales',
    permissions: [...COMMON, 'PR.VIEW_PRICE', ...scoped('SALES_HEAD')],
  },
  PM_HEAD: {
    name: 'Trưởng bộ phận PM', username: 'pm-head', fullName: 'Trưởng bộ phận PM',
    permissions: [...COMMON, 'PR.VIEW_PRICE', ...scoped('PM_HEAD')],
  },
  WAREHOUSE_MANAGER: {
    name: 'Quản lý kho', username: 'warehouse', fullName: 'Quản lý kho HCM',
    permissions: [...COMMON, 'INVENTORY.VIEW', 'INVENTORY.UPDATE_INFO', ...scoped('WAREHOUSE_MANAGER'), 'GRR.VIEW_PRICE', 'GR.VIEW_PRICE', 'INVENTORY.VIEW_PRICE', 'GIR.VIEW', 'GIR.APPROVE', 'GIR.COMPLETE', 'GI.VIEW',
      'GI.CREATE', 'GI.APPROVE'],
  },
  WAREHOUSE_STAFF: {
    name: 'Nhân viên kho', username: 'warehouse-staff', fullName: 'Nhân viên kho HCM',
    permissions: [...COMMON, 'INVENTORY.VIEW', 'INVENTORY.UPDATE_INFO', 'GR.DECLARE_DETAILS', ...scoped('WAREHOUSE_STAFF')],
  },
  CHIEF_ACCOUNTANT: {
    name: 'Kế toán trưởng', username: 'chief-accountant', fullName: 'Kế toán trưởng', permissions: [...COMMON, ...PRICE_ALL, ...scoped('CHIEF_ACCOUNTANT')],
  },
  COO: { name: 'COO', username: 'coo', fullName: 'Giám đốc vận hành (COO)', permissions: [...COMMON, ...PRICE_ALL, ...scoped('COO')] },
};

/**
 * Creates a missing user with its role and warehouse; an existing user is left exactly as administered (BA-SEC-06).
 * A new interactive account must change its password at first sign-in (BA-N-15).
 */
async function upsertUser(m: EntityManager, employeeCode: string, username: string, password: string, fullName: string, role = 'ADMIN') {
  const hash = await hashPassword(password);
  // Username or employee code (both unique case-insensitively) already taken: leave that user as administered.
  const [created] = await m.query(`INSERT INTO users (employee_code, username, password_hash, full_name, must_change_password)
    VALUES ($1, $2, $3, $4, true) ON CONFLICT DO NOTHING RETURNING id`, [employeeCode, username, hash, fullName]);
  if (!created) return;
  await m.query('INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = $2', [created.id, role]);
  await m.query(`INSERT INTO user_warehouses (user_id, warehouse_id) SELECT $1, id FROM warehouses WHERE code = 'HCM'`, [created.id]);
}

/**
 * Seeds the minimum local setup. Fixture users are available only on the dedicated test database.
 * `production` (PROD2) skips the PCS unit and HCM warehouse: the owner creates real Master Data through the UI.
 */
export const DEFAULT_PROJECT_GROUP = { code: 'PROJECT', name: 'Nhóm kho dự án' };

/**
 * INV5.1a system data: the default project warehouse group, only while none is configured. Never renames, re-activates
 * or moves an existing configuration, never maps warehouses; a non-project group already holding the code is a conflict for BA.
 */
export async function seedProjectWarehouseGroup(m: EntityManager): Promise<'created' | 'kept' | 'conflict'> {
  if ((await m.query('SELECT 1 FROM warehouse_groups WHERE is_project')).length) return 'kept';
  if ((await m.query('SELECT 1 FROM warehouse_groups WHERE lower(code) = lower($1)', [DEFAULT_PROJECT_GROUP.code])).length) {
    console.warn(`Seed: warehouse group ${DEFAULT_PROJECT_GROUP.code} exists but is not the project group; project group left unset for BA review`);
    return 'conflict';
  }
  await m.query('INSERT INTO warehouse_groups (code, name, is_project) VALUES ($1, $2, true)', [DEFAULT_PROJECT_GROUP.code, DEFAULT_PROJECT_GROUP.name]);
  return 'created';
}

export async function seed(ds: DataSource = dataSource, fixtureUsers = false, production = false): Promise<void> {
  if (fixtureUsers && production) throw new Error('Fixture users are not allowed in production');
  await ds.transaction(async m => {
    if (fixtureUsers) {
      const [{ database }] = await m.query('SELECT current_database() AS database');
      if (database !== 'mini_erp_test') throw new Error('Fixture users require mini_erp_test');
    }
    await lockGrantsExclusive(m);
    const groups = Object.entries(CANDIDATE_GROUPS);
    await m.query(`INSERT INTO workflow_candidate_groups (code, document_type, process_permission, configure_permission, name, branch_scoped)
      SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::boolean[]) ON CONFLICT (code) DO NOTHING`,
    [groups.map(([code]) => code), groups.map(([, group]) => group.documentType), groups.map(([, group]) => group.processPermission),
      groups.map(([, group]) => group.configurePermission), groups.map(([, group]) => group.name), groups.map(([, group]) => group.branchScoped)]);
    await seedProjectWarehouseGroup(m);
    if (!production) {
      await m.query(`INSERT INTO units_of_measure (code, name) VALUES ('PCS', 'Cái') ON CONFLICT (code) DO NOTHING`);
      await m.query(`INSERT INTO branches (code, name) VALUES ('HCM', 'Chi nhánh HCM') ON CONFLICT DO NOTHING`);
      // Demo warehouse only when it is created here; an existing (legacy) warehouse is never mapped (W2b).
      await m.query(`INSERT INTO warehouses (code, name, branch_id, warehouse_group_id)
        SELECT 'HCM', 'Kho HCM', b.id, (SELECT id FROM warehouse_groups WHERE is_project) FROM branches b WHERE lower(b.code) = 'hcm'
        ON CONFLICT (code) DO NOTHING`);
    }
    await upsertUser(m, process.env.SEED_ADMIN_EMPLOYEE_CODE || 'ADMIN', env('SEED_ADMIN_USERNAME'), env('SEED_ADMIN_PASSWORD'), 'Administrator');
    for (const [code, role] of Object.entries(ROLES)) {
      const [created] = await m.query('INSERT INTO roles (code, name) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id', [code, role.name]);
      if (!created) continue;
      await m.query('INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE code = ANY($2)', [created.id, role.permissions]);
      const scopes = Object.entries(OA3_DEFAULT_SCOPES[code]).flatMap(([permission, list]) => list.map(scope => [permission, scope]));
      await m.query(`INSERT INTO role_permission_scopes (role_id, permission_id, scope_type)
        SELECT $1, p.id, s.scope FROM unnest($2::text[], $3::text[]) AS s(code, scope) JOIN permissions p ON p.code = s.code`,
      [created.id, scopes.map(s => s[0]), scopes.map(s => s[1])]);
    }
    if (fixtureUsers) {
      await upsertUser(m, process.env.SEED_APPROVER_EMPLOYEE_CODE || 'APPROVER', env('SEED_APPROVER_USERNAME'), env('SEED_APPROVER_PASSWORD'), 'Người phê duyệt');
      const password = env('SEED_ROLE_USERS_PASSWORD');
      for (const [code, role] of Object.entries(ROLES)) await upsertUser(m, code, role.username, password, role.fullName, code);
    }
  });
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && !['--fixture-users', '--production'].includes(args[0]))) {
    throw new Error('Usage: seed [--fixture-users | --production]');
  }
  dataSource
    .initialize()
    .then(() => seed(dataSource, args[0] === '--fixture-users', args[0] === '--production'))
    .then(() => console.log('Seed completed'))
    .finally(() => dataSource.destroy());
}
