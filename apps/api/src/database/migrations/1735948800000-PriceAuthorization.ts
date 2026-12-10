import { MigrationInterface, QueryRunner } from 'typeorm';

/** ADR-0020 §1, 04 §Quyền xem giá: one unscoped VIEW_PRICE per document type, listed right after its VIEW. Frozen here. */
export const PRICE_PERMISSIONS: [string, string][] = [
  ['PR.VIEW_PRICE', 'Xem giá đề nghị mua hàng'], ['PO.VIEW_PRICE', 'Xem giá đơn mua hàng'],
  ['GRR.VIEW_PRICE', 'Xem giá đề nghị nhập kho'], ['GR.VIEW_PRICE', 'Xem giá phiếu nhập kho'],
];
/** Default grants (04 bảng mặc định, BA-IMP-12); `INVENTORY.VIEW_PRICE` follows at INV3. ADMIN gets every key via the catalog trigger. */
export const PRICE_DEFAULTS: Record<string, string[]> = {
  SALES_HEAD: ['PR.VIEW_PRICE'], SALES: ['PR.VIEW_PRICE'], PM_HEAD: ['PR.VIEW_PRICE'], PM: ['PR.VIEW_PRICE'],
  PURCHASING: ['PR.VIEW_PRICE', 'PO.VIEW_PRICE', 'GRR.VIEW_PRICE', 'GR.VIEW_PRICE'],
  WAREHOUSE_MANAGER: ['GRR.VIEW_PRICE', 'GR.VIEW_PRICE'],
  CHIEF_ACCOUNTANT: ['PR.VIEW_PRICE', 'PO.VIEW_PRICE', 'GRR.VIEW_PRICE', 'GR.VIEW_PRICE'],
  COO: ['PR.VIEW_PRICE', 'PO.VIEW_PRICE', 'GRR.VIEW_PRICE', 'GR.VIEW_PRICE'],
};
/** PRICE-AUTH-09 pairs, frozen here (the live rule is PRICE_DEPENDENCIES in identity/authorization.ts). */
const DEPENDENCY_PAIRS: [string, string][] = [['PR.CREATE', 'PR.VIEW_PRICE'], ['PO.CREATE', 'PO.VIEW_PRICE']];

/** P1 preflight / P2 report (read-only): every business role holding a CREATE of a pair, its VIEW_PRICE state and user count. */
export const P2_CREATE_HOLDERS_SQL = `SELECT r.code AS role, r.is_active AS "roleActive", c.code AS "create",
    EXISTS (SELECT 1 FROM role_permissions x JOIN permissions v ON v.id = x.permission_id
      WHERE x.role_id = r.id AND v.code = split_part(c.code, '.', 1) || '.VIEW_PRICE') AS "hasViewPrice",
    (SELECT count(*)::int FROM user_roles ur JOIN users u ON u.id = ur.user_id AND u.is_active WHERE ur.role_id = r.id) AS users
  FROM role_permissions rp JOIN roles r ON r.id = rp.role_id AND NOT r.is_system JOIN permissions c ON c.id = rp.permission_id
  WHERE c.code IN ('PR.CREATE', 'PO.CREATE') ORDER BY r.code, c.code`;

/**
 * INV2.6b P2 (runbook INV2.6a §7, PQ15). Adds the four VIEW_PRICE keys (ADMIN through the catalog trigger), the default
 * grants of 04 and VIEW_PRICE for every role, custom ones included, that holds the matching CREATE. Additive and
 * idempotent (ON CONFLICT DO NOTHING); no Data Scope row is touched; nothing is revoked. Changed roles get a version bump
 * so a role form opened before the migration cannot drop the new grants. The added grants are reported on the console.
 */
export class PriceAuthorization1735948800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`SELECT pg_advisory_xact_lock(hashtext('grants'))`);
    for (const [code, name] of PRICE_PERMISSIONS) {
      const view = code.replace('.VIEW_PRICE', '.VIEW');
      await q.query(`INSERT INTO permissions (code, module, name, admin_only, supported_scopes, sort_order)
        SELECT $1, module, $2, false, '{}', sort_order + 1 FROM permissions WHERE code = $3 ON CONFLICT (code) DO NOTHING`, [code, name, view]);
    }
    const defaults = Object.entries(PRICE_DEFAULTS).flatMap(([role, codes]) => codes.map(code => [role, code]));
    const added: { role: string; permission: string }[] = await q.query(`WITH wanted AS (
        SELECT r.id AS role_id, p.id AS permission_id FROM unnest($1::text[], $2::text[]) d(role, permission)
          JOIN roles r ON r.code = d.role AND NOT r.is_system JOIN permissions p ON p.code = d.permission
        UNION
        SELECT rp.role_id, v.id FROM role_permissions rp JOIN roles r ON r.id = rp.role_id AND NOT r.is_system
          JOIN permissions c ON c.id = rp.permission_id JOIN unnest($3::text[], $4::text[]) dep(create_code, price_code) ON dep.create_code = c.code
          JOIN permissions v ON v.code = dep.price_code),
      ins AS (INSERT INTO role_permissions (role_id, permission_id) SELECT role_id, permission_id FROM wanted
        ON CONFLICT DO NOTHING RETURNING role_id, permission_id)
      SELECT r.code AS role, p.code AS permission FROM ins JOIN roles r ON r.id = ins.role_id JOIN permissions p ON p.id = ins.permission_id
      ORDER BY 1, 2`,
    [defaults.map(d => d[0]), defaults.map(d => d[1]), DEPENDENCY_PAIRS.map(p => p[0]), DEPENDENCY_PAIRS.map(p => p[1])]);
    if (added.length) {
      await q.query('UPDATE roles SET version = version + 1 WHERE code = ANY($1)', [[...new Set(added.map(a => a.role))]]);
    }
    console.info(`P2 report: ${added.length} VIEW_PRICE grant(s) added${added.map(a => `\n  ${a.role} ${a.permission}`).join('')}`);
  }

  /**
   * Removes the keys only when every business-role grant of them is one `up` would have made (defaults, or the pair of a
   * CREATE still held); a grant an Admin added beyond that would be lost, so stop and restore the M0 backup instead (as M4).
   */
  async down(q: QueryRunner): Promise<void> {
    await q.query(`SELECT pg_advisory_xact_lock(hashtext('grants'))`);
    const codes = PRICE_PERMISSIONS.map(p => p[0]);
    const defaults = Object.entries(PRICE_DEFAULTS).flatMap(([role, list]) => list.map(code => `${role}>${code}`));
    const [custom] = await q.query(`SELECT r.code || '>' || p.code AS grant FROM role_permissions rp
        JOIN roles r ON r.id = rp.role_id AND NOT r.is_system JOIN permissions p ON p.id = rp.permission_id
      WHERE p.code = ANY($1) AND r.code || '>' || p.code <> ALL($2)
        AND NOT EXISTS (SELECT 1 FROM role_permissions x JOIN permissions c ON c.id = x.permission_id
          WHERE x.role_id = rp.role_id AND c.code = split_part(p.code, '.', 1) || '.CREATE' AND p.code IN ('PR.VIEW_PRICE', 'PO.VIEW_PRICE'))
      ORDER BY 1 LIMIT 1`, [codes, defaults]);
    if (custom) throw new Error(`P2 down stopped: administered grant ${custom.grant} would be lost; restore the M0 backup instead`);
    await q.query('ALTER TABLE role_permissions DISABLE TRIGGER guard_role_permission_rows');
    await q.query('DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code = ANY($1))', [codes]);
    await q.query('DELETE FROM permissions WHERE code = ANY($1)', [codes]);
    await q.query('ALTER TABLE role_permissions ENABLE TRIGGER guard_role_permission_rows');
  }
}
