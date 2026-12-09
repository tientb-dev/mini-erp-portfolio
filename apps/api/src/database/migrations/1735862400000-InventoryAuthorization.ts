import { MigrationInterface, QueryRunner } from 'typeorm';

/** 04 §Quyền ĐNNK và PNK (INV-Q06): A/C/G/W. `GR.DECLARE_DETAILS` stays unscoped. Frozen here, independent of the seed. */
export const INBOUND_SCOPES: Record<string, string[]> = {
  'GRR.VIEW': ['ALL', 'CREATOR', 'ASSIGNED', 'WAREHOUSE'],
  'GRR.CREATE': ['ALL', 'CREATOR'],
  'GRR.APPROVE': ['ALL', 'ASSIGNED'],
  'GR.VIEW': ['ALL', 'CREATOR', 'ASSIGNED', 'WAREHOUSE'],
  'GR.CREATE': ['ALL', 'CREATOR'],
  'GR.REVIEW': ['ALL', 'ASSIGNED'],
  'GR.APPROVE': ['ALL', 'ASSIGNED'],
};
/** New default roles (INV-Q05); created only when the code is free (M1 stops if a custom role already uses one of these codes). */
export const NEW_ROLES: [string, string][] = [
  ['WAREHOUSE_STAFF', 'Nhân viên kho'], ['CHIEF_ACCOUNTANT', 'Kế toán trưởng'], ['COO', 'COO'],
];
const COMMON = ['PRODUCT.VIEW', 'WAREHOUSE.VIEW'];
/**
 * Default inbound grants (04 bảng mặc định) plus the dependencies a role needs to act. `[]` = unscoped grant.
 * Added to whatever each default role already holds; never removed.
 */
export const INBOUND_DEFAULTS: Record<string, Record<string, string[]>> = {
  PURCHASING: { 'GRR.CREATE': ['CREATOR'], 'GRR.VIEW': ['CREATOR'], 'GR.CREATE': ['CREATOR'], 'GR.VIEW': ['CREATOR'] },
  WAREHOUSE_STAFF: { 'GR.CREATE': ['CREATOR'], 'GR.DECLARE_DETAILS': [], 'GRR.VIEW': ['WAREHOUSE'], 'GR.VIEW': ['WAREHOUSE'],
    'INVENTORY.VIEW': [], ...Object.fromEntries(COMMON.map(c => [c, []])) },
  WAREHOUSE_MANAGER: { 'GRR.APPROVE': ['ASSIGNED'], 'GR.REVIEW': ['ASSIGNED'], 'GRR.VIEW': ['WAREHOUSE', 'ASSIGNED'],
    'GR.VIEW': ['WAREHOUSE', 'ASSIGNED'] },
  CHIEF_ACCOUNTANT: { 'GR.APPROVE': ['ASSIGNED'], 'GR.VIEW': ['ASSIGNED'], ...Object.fromEntries(COMMON.map(c => [c, []])) },
  COO: { 'GR.APPROVE': ['ASSIGNED'], 'GR.VIEW': ['ASSIGNED'], ...Object.fromEntries(COMMON.map(c => [c, []])) },
};

/**
 * M4 report (read-only, runbook INV2.5 §4): business-role grants of the inbound permissions that hold no scope row and so
 * act on no document, with the role's user count. Run before M4 (lists every such grant once the catalog is scoped: run
 * it after M4 on a restored copy, or read it as "all current grants") and after M4 as the INV4 configuration checklist.
 */
export const M4_UNSCOPED_GRANTS_SQL = `SELECT r.code AS role, r.is_active AS "roleActive", p.code AS permission,
    (SELECT count(*)::int FROM user_roles ur JOIN users u ON u.id = ur.user_id AND u.is_active WHERE ur.role_id = r.id) AS users
  FROM role_permissions rp JOIN roles r ON r.id = rp.role_id AND NOT r.is_system JOIN permissions p ON p.id = rp.permission_id
  WHERE p.code = ANY($1) AND NOT EXISTS (SELECT 1 FROM role_permission_scopes s WHERE s.role_id = rp.role_id AND s.permission_id = rp.permission_id)
  ORDER BY r.code, p.code`;
/** M1 preflight: an existing role already using a new default role code (stop and report to BA before M4). */
export const M4_ROLE_CODE_CONFLICT_SQL = `SELECT code, name, is_active AS "isActive" FROM roles WHERE code = ANY($1) ORDER BY code`;

/**
 * INV2.5 M4. GRR/GR permissions become scoped (the catalog trigger gives ADMIN ALL in the same statement); the three new
 * default roles are created if missing; default grants and their scopes are only ADDED (Q09): nothing is revoked or
 * narrowed. A grant of these permissions outside the defaults keeps its row without scope rows, i.e. fail-closed on data
 * until an Admin configures it (same convention as PO1), e.g. WAREHOUSE_MANAGER's legacy GRR.CREATE / GR.CREATE / GR.APPROVE.
 */
export class InventoryAuthorization1735862400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`SELECT pg_advisory_xact_lock(hashtext('grants'))`);
    for (const [code, scopes] of Object.entries(INBOUND_SCOPES)) {
      await q.query('UPDATE permissions SET supported_scopes = $2 WHERE code = $1', [code, scopes]);
    }
    await q.query(`INSERT INTO roles (code, name) SELECT * FROM unnest($1::text[], $2::text[]) ON CONFLICT DO NOTHING`,
      [NEW_ROLES.map(r => r[0]), NEW_ROLES.map(r => r[1])]);
    const rows = Object.keys(INBOUND_DEFAULTS).flatMap(role => Object.entries(INBOUND_DEFAULTS[role]).map(([permission, scopes]) => ({ role, permission, scopes })));
    const grants = { roles: rows.map(r => r.role), permissions: rows.map(r => r.permission) };
    const changedGrants: { role_id: number }[] = await q.query(`INSERT INTO role_permissions (role_id, permission_id)
      SELECT r.id, p.id FROM unnest($1::text[], $2::text[]) d(role, permission)
      JOIN roles r ON r.code = d.role AND NOT r.is_system JOIN permissions p ON p.code = d.permission
      ON CONFLICT DO NOTHING RETURNING role_id`, [grants.roles, grants.permissions]);
    const scoped = rows.flatMap(r => r.scopes.map(scope => [r.role, r.permission, scope]));
    const changedScopes: { role_id: number }[] = await q.query(`INSERT INTO role_permission_scopes (role_id, permission_id, scope_type)
      SELECT r.id, p.id, d.scope FROM unnest($1::text[], $2::text[], $3::text[]) d(role, permission, scope)
      JOIN roles r ON r.code = d.role AND NOT r.is_system JOIN permissions p ON p.code = d.permission
      ON CONFLICT DO NOTHING RETURNING role_id`, [scoped.map(s => s[0]), scoped.map(s => s[1]), scoped.map(s => s[2])]);
    // A role form opened before the migration must not silently drop the new grants.
    const changed = [...new Set([...changedGrants, ...changedScopes].map(r => r.role_id))];
    if (changed.length) await q.query('UPDATE roles SET version = version + 1 WHERE id = ANY($1)', [changed]);
  }

  /**
   * Unscopes the catalog (business-role scope rows of these permissions removed first, as PO1) and drops the new roles
   * nobody holds or configures. Grants added to existing roles stay (no provenance, Q09); a full rollback restores M0 (M9).
   */
  async down(q: QueryRunner): Promise<void> {
    await q.query(`SELECT pg_advisory_xact_lock(hashtext('grants'))`);
    const codes = Object.keys(INBOUND_SCOPES);
    // Lossless only: a scope an Admin configured after M4 could not be recreated by up, so stop (restore M0 instead).
    const defaults = Object.entries(INBOUND_DEFAULTS).flatMap(([role, grants]) =>
      Object.entries(grants).flatMap(([permission, scopes]) => scopes.map(scope => `${role}>${permission}>${scope}`)));
    const [custom] = await q.query(`SELECT r.code || '>' || p.code || '>' || s.scope_type AS grant FROM role_permission_scopes s
      JOIN roles r ON r.id = s.role_id AND NOT r.is_system JOIN permissions p ON p.id = s.permission_id
      WHERE p.code = ANY($1) AND r.code || '>' || p.code || '>' || s.scope_type <> ALL($2) ORDER BY 1 LIMIT 1`, [codes, defaults]);
    if (custom) throw new Error(`M4 down stopped: administered scope ${custom.grant} would be lost; restore the M0 backup instead`);
    await q.query(`DELETE FROM role_permission_scopes s USING roles r, permissions p
      WHERE r.id = s.role_id AND NOT r.is_system AND p.id = s.permission_id AND p.code = ANY($1)`, [codes]);
    await q.query(`UPDATE permissions SET supported_scopes = '{}' WHERE code = ANY($1)`, [codes]);
    const roles = NEW_ROLES.map(r => r[0]);
    const unused = (await q.query(`SELECT r.id FROM roles r WHERE r.code = ANY($1) AND NOT r.is_system
      AND NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.role_id = r.id)
      AND NOT EXISTS (SELECT 1 FROM workflow_candidate_members m WHERE m.role_id = r.id)`, [roles])).map((r: { id: number }) => r.id);
    await q.query('DELETE FROM role_permissions WHERE role_id = ANY($1)', [unused]);
    await q.query('DELETE FROM roles WHERE id = ANY($1)', [unused]);
  }
}
