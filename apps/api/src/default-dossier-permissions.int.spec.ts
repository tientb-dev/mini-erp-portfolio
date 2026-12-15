import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { bootTestApp, migrationNames, revertTo } from './test-utils';

/** INV2.3 (04 DOSSIER-PERM-001, INV1 M5, 05 I-DP-01/03/04): default dossier grants in the seed and the additive migration. */
describe('INV2.3 Default dossier permissions (PostgreSQL)', () => {
  let app: INestApplication;
  let ds: DataSource;
  const dossierGrants = async () => ds.query(`SELECT r.code AS role, p.code AS permission,
      array_remove(array_agg(s.scope_type ORDER BY s.scope_type), NULL) AS scopes
    FROM role_permissions rp JOIN roles r ON r.id = rp.role_id AND NOT r.is_system JOIN permissions p ON p.id = rp.permission_id
    LEFT JOIN role_permission_scopes s ON s.role_id = rp.role_id AND s.permission_id = rp.permission_id
    WHERE p.code LIKE '%.DOSSIER_MANAGE' GROUP BY 1, 2 ORDER BY 1, 2`);
  const allGrants = async () => ds.query(`SELECT r.code AS role, p.code AS permission, s.scope_type AS scope FROM role_permissions rp
    JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
    LEFT JOIN role_permission_scopes s ON s.role_id = rp.role_id AND s.permission_id = rp.permission_id
    WHERE p.code !~ '^(GRR?|GIR?)\\.' AND p.code !~ 'VIEW_PRICE$' ORDER BY 1, 2, 3`); // separate inbound, outbound and price migrations replay too
  const grant = async (role: string, permission: string, scopes: string[]) => {
    await ds.query(`INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p
      WHERE r.code = $1 AND p.code = $2 ON CONFLICT DO NOTHING`, [role, permission]);
    await ds.query(`INSERT INTO role_permission_scopes (role_id, permission_id, scope_type)
      SELECT r.id, p.id, s FROM roles r, permissions p, unnest($3::text[]) s WHERE r.code = $1 AND p.code = $2`, [role, permission, scopes]);
  };
  const revoke = (role: string, permission: string) => ds.query(`DELETE FROM role_permissions rp USING roles r, permissions p
    WHERE rp.role_id = r.id AND rp.permission_id = p.id AND r.code = $1 AND p.code = $2`, [role, permission]);
  const version = async (role: string) => (await ds.query('SELECT version FROM roles WHERE code = $1', [role]))[0].version as number;

  beforeAll(async () => ({ app, ds } = await bootTestApp()), 120_000);
  afterAll(async () => app?.close());

  it('I-DP-01: a fresh seed grants X.DOSSIER_MANAGE CREATOR to the default roles holding X.CREATE, and nothing else', async () => {
    expect(await dossierGrants()).toEqual([
      { role: 'PM', permission: 'GIR.DOSSIER_MANAGE', scopes: ['CREATOR'] },
      { role: 'PM', permission: 'PR.DOSSIER_MANAGE', scopes: ['CREATOR'] },
      { role: 'PURCHASING', permission: 'GR.DOSSIER_MANAGE', scopes: ['CREATOR'] },
      { role: 'PURCHASING', permission: 'GRR.DOSSIER_MANAGE', scopes: ['CREATOR'] },
      { role: 'PURCHASING', permission: 'PO.DOSSIER_MANAGE', scopes: ['CREATOR'] },
      { role: 'SALES', permission: 'PR.DOSSIER_MANAGE', scopes: ['CREATOR'] },
      { role: 'WAREHOUSE_STAFF', permission: 'GI.DOSSIER_MANAGE', scopes: ['CREATOR'] },
      { role: 'WAREHOUSE_STAFF', permission: 'GR.DOSSIER_MANAGE', scopes: ['CREATOR'] },
    ]);
  });

  it('I-DP-03/04: the migration only adds missing CREATOR grants to default roles with CREATE; idempotent; down is a no-op', async () => {
    const name = 'DefaultDossierPermissions1735689600000';
    await revertTo(ds, name);
    await ds.undoLastMigration(); // down: no-op, the seeded grants stay
    // Pre-migration state of a deployed system administered by hand:
    await revoke('SALES', 'PR.DOSSIER_MANAGE'); // missing → added back (accepted by BA, INV-Q09)
    await revoke('PM', 'PR.DOSSIER_MANAGE');
    await grant('PM', 'PR.DOSSIER_MANAGE', ['ASSIGNED']); // customized scope → kept, CREATOR added
    await revoke('PURCHASING', 'PO.DOSSIER_MANAGE');
    await grant('PURCHASING', 'PO.DOSSIER_MANAGE', ['ALL', 'CREATOR']); // already complete → untouched, no duplicate
    await grant('SALES_HEAD', 'PR.VIEW', ['ALL']); // no PR.CREATE → nothing added
    await ds.query(`INSERT INTO roles (code, name) VALUES ('INV23_CUSTOM', 'Custom creator')`);
    await grant('INV23_CUSTOM', 'PR.CREATE', ['CREATOR']); // custom role → nothing added
    await ds.query(`INSERT INTO roles (code, name) VALUES ('INV23_NO_CREATE', 'Custom dossier only')`);
    await grant('INV23_NO_CREATE', 'PO.DOSSIER_MANAGE', ['ORG_UNIT']);
    const before = await allGrants();
    const versions = { PM: await version('PM'), SALES: await version('SALES'), PURCHASING: await version('PURCHASING') };

    expect((await ds.runMigrations()).map(m => m.name)).toEqual([name, ...(await migrationNames(name)).after]);
    expect(await dossierGrants()).toEqual([
      { role: 'INV23_NO_CREATE', permission: 'PO.DOSSIER_MANAGE', scopes: ['ORG_UNIT'] },
      { role: 'PM', permission: 'GIR.DOSSIER_MANAGE', scopes: ['CREATOR'] },
      { role: 'PM', permission: 'PR.DOSSIER_MANAGE', scopes: ['ASSIGNED', 'CREATOR'] },
      { role: 'PURCHASING', permission: 'GR.DOSSIER_MANAGE', scopes: ['CREATOR'] }, // INV2.7 M5 re-run
      { role: 'PURCHASING', permission: 'GRR.DOSSIER_MANAGE', scopes: ['CREATOR'] }, // INV2.6c M5 re-run
      { role: 'PURCHASING', permission: 'PO.DOSSIER_MANAGE', scopes: ['ALL', 'CREATOR'] },
      { role: 'SALES', permission: 'PR.DOSSIER_MANAGE', scopes: ['CREATOR'] },
      { role: 'WAREHOUSE_STAFF', permission: 'GI.DOSSIER_MANAGE', scopes: ['CREATOR'] },
      { role: 'WAREHOUSE_STAFF', permission: 'GR.DOSSIER_MANAGE', scopes: ['CREATOR'] },
    ]);
    const after = await allGrants();
    expect(after).toEqual(expect.arrayContaining(before)); // nothing removed or narrowed
    // INV3.5 is replayed along with M5 and adds exactly the three approved unscoped grants.
    const inventoryUpdates = after.filter((row: { permission: string }) => row.permission === 'INVENTORY.UPDATE_INFO');
    expect(inventoryUpdates).toEqual(['ADMIN', 'WAREHOUSE_MANAGER', 'WAREHOUSE_STAFF'].map(role => ({
      role, permission: 'INVENTORY.UPDATE_INFO', scope: null,
    })));
    // INV5.1a W2a is replayed too and adds the three Warehouse Group grants to ADMIN only.
    const groupGrants = after.filter((row: { permission: string }) => row.permission.startsWith('WAREHOUSE_GROUP.'));
    expect(groupGrants.map((row: { role: string }) => row.role)).toEqual(['ADMIN', 'ADMIN', 'ADMIN']);
    expect(after).toHaveLength(before.length + 2 + inventoryUpdates.length + groupGrants.length); // SALES grant + CREATOR, PM CREATOR
    // PURCHASING is bumped by M4, P2, the two inbound dossier grants, INV3.1's Inventory and INV5.5's goods issue price grants.
    expect({ PM: await version('PM'), SALES: await version('SALES'), PURCHASING: await version('PURCHASING') })
      .toEqual({ PM: versions.PM + 3, SALES: versions.SALES + 2, PURCHASING: versions.PURCHASING + 6 });

    // Re-run: nothing to add, no duplicate grant, no version change.
    await revertTo(ds, name);
    await ds.undoLastMigration();
    await ds.runMigrations();
    expect(await allGrants()).toEqual(after);
    expect(await version('PM')).toBe(versions.PM + 6); // P2 replay and W4 rollback/replay
  });
});
