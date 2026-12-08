import { MigrationInterface, QueryRunner } from 'typeorm';

/** Seeded default roles (stable codes, seed ROLES), frozen here so later seed changes do not alter this migration. */
export const DEFAULT_ROLES = ['SALES', 'PM', 'PURCHASING', 'SALES_HEAD', 'PM_HEAD', 'WAREHOUSE_MANAGER'];
/** CREATE → DOSSIER_MANAGE pairs that exist in the catalog today. GRR/GR follow at INV2.6/INV2.7 with their keys. */
export const DOSSIER_PAIRS: [string, string][] = [['PR.CREATE', 'PR.DOSSIER_MANAGE'], ['PO.CREATE', 'PO.DOSSIER_MANAGE']];

/**
 * INV2.3 M5 (04 DOSSIER-PERM-001, INV-Q09): a default role holding X.CREATE gains X.DOSSIER_MANAGE with scope CREATOR.
 * Additive only: existing grants and scopes are never changed or removed; custom roles are untouched. Without grant
 * provenance it may re-add a grant an Admin once revoked (accepted by BA, Q09). Role version is bumped so a role form
 * opened before the migration cannot silently drop the new grant.
 */
export class DefaultDossierPermissions1735689600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`SELECT pg_advisory_xact_lock(hashtext('grants'))`);
    const targets = `SELECT r.id AS role_id, d.id AS permission_id FROM roles r
      JOIN role_permissions rp ON rp.role_id = r.id JOIN permissions c ON c.id = rp.permission_id
      JOIN unnest($2::text[], $3::text[]) m(create_code, dossier_code) ON m.create_code = c.code
      JOIN permissions d ON d.code = m.dossier_code
      WHERE r.code = ANY($1) AND NOT r.is_system`;
    const params = [DEFAULT_ROLES, DOSSIER_PAIRS.map(p => p[0]), DOSSIER_PAIRS.map(p => p[1])];
    await q.query(`INSERT INTO role_permissions (role_id, permission_id) ${targets} ON CONFLICT DO NOTHING`, params);
    const changed = await q.query(`WITH s AS (INSERT INTO role_permission_scopes (role_id, permission_id, scope_type)
      SELECT role_id, permission_id, 'CREATOR' FROM (${targets}) t ON CONFLICT DO NOTHING RETURNING role_id)
      SELECT DISTINCT role_id FROM s`, params);
    // A new scope row implies a new or widened grant; the role_permissions row alone is never added without one.
    if (changed.length) {
      await q.query('UPDATE roles SET version = version + 1 WHERE id = ANY($1)', [changed.map((r: { role_id: number }) => r.role_id)]);
    }
  }

  /** No-op: without provenance the added grants cannot be told apart from Admin grants. Rollback = restore M0 backup. */
  async down(): Promise<void> {}
}
