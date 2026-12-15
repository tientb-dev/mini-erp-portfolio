import { MigrationInterface, QueryRunner } from 'typeorm';

/** INV5.5, 04 §Quyền xem giá, BA O3/C: additive default grants only; custom roles and DIRECTOR are granted by Admin. */
const CODE = 'GI.VIEW_PRICE';
const DEFAULT_ROLES = ['CHIEF_ACCOUNTANT', 'COO', 'PURCHASING', 'WAREHOUSE_MANAGER'];

export class GoodsIssueViewPrice1737158400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query("SELECT pg_advisory_xact_lock(hashtext('grants'))");
    await q.query(`INSERT INTO permissions (code, module, name, admin_only, supported_scopes, sort_order)
      SELECT $1, module, 'Xem giá phiếu xuất kho', false, '{}', sort_order + 1
      FROM permissions WHERE code = 'GI.VIEW' ON CONFLICT (code) DO NOTHING`, [CODE]);
    const added: { role_id: number }[] = await q.query(`INSERT INTO role_permissions (role_id, permission_id)
      SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
      WHERE r.code = ANY($1) AND NOT r.is_system AND p.code = $2
      ON CONFLICT DO NOTHING RETURNING role_id`, [DEFAULT_ROLES, CODE]);
    await q.query('UPDATE roles SET version = version + 1 WHERE id = ANY($1)', [added.map(row => row.role_id)]);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query("SELECT pg_advisory_xact_lock(hashtext('grants'))");
    const grants: { id: number; code: string }[] = await q.query(`SELECT r.id, r.code
      FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
      WHERE p.code = $1 AND NOT r.is_system`, [CODE]);
    const custom = grants.find(role => !DEFAULT_ROLES.includes(role.code));
    if (custom) throw new Error(`Goods issue price rollback would remove an administered grant for ${custom.code}`);
    await q.query('ALTER TABLE role_permissions DISABLE TRIGGER guard_role_permission_rows');
    await q.query('DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code = $1)', [CODE]);
    await q.query('DELETE FROM permissions WHERE code = $1', [CODE]);
    await q.query('ALTER TABLE role_permissions ENABLE TRIGGER guard_role_permission_rows');
    await q.query('UPDATE roles SET version = version + 1 WHERE id = ANY($1)', [grants.map(role => role.id)]);
  }
}
