import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { bootTestApp, hcmBranch, login } from './test-utils';
import { WarehouseBranchRequired1735516800000 } from './database/migrations/1735516800000-WarehouseBranchRequired';

/** INV2.1 Branch catalog and warehouse integration (BRANCH-001/002, ADR-0019 §3). IDs refer to 05 §I (I-BR-*, I-MG-01). */
describe('INV2.1 Branch master data and warehouse branch (PostgreSQL, HTTP)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let admin: string;
  let warehouseManager: string;
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const get = (path: string, token = admin) => http().get(path).set(as(token));
  const post = (path: string, body: object, token = admin) => http().post(path).set(as(token)).send(body);
  const patch = (path: string, body: object, token = admin) => http().patch(path).set(as(token)).send(body);
  const branch = async (code: string, extra: object = {}) => (await post('/branches', { code, name: `Branch ${code}`, ...extra }).expect(201)).body.id as number;
  const warehouse = async (code: string, branchId: number) => (await post('/warehouses', { code, name: `Warehouse ${code}`, branchId }).expect(201)).body.id as number;
  const nullable = async () => (await ds.query(`SELECT is_nullable FROM information_schema.columns
    WHERE table_name = 'warehouses' AND column_name = 'branch_id'`))[0]?.is_nullable;

  beforeAll(async () => {
    ({ app, ds } = await bootTestApp());
    admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    warehouseManager = await login(app, 'warehouse', 'role-users-test');
  });
  afterAll(async () => { await app?.close(); });

  // Runs first: the template has the seeded HCM mapping and no BRANCH/WAREHOUSE activity yet.
  it('release 1 ships M2a only; Admin mapping; release 2 M2d stops on unmapped warehouses, nothing guessed (R01, I-MG-01, M9)', async () => {
    // INV2.2 M3, INV2.3 M5, INV2.4 M7 and INV2.5 M4 run after M2a; M2d stays unregistered.
    expect((await ds.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 6')).map((m: { name: string }) => m.name))
      .toEqual(['DocumentDraftApprovers1736467200000', 'GrDraftAssignees1736380800000', 'StorageLocations1736294400000', 'GrCommonWorkflow1736208000000', 'PurchaseTypeGrrFinance1736121600000', 'GrrCommonWorkflow1736035200000']);
    expect(await nullable()).toBe('YES');
    const m2d = new WarehouseBranchRequired1735516800000();
    const runM2d = async () => {
      const runner = ds.createQueryRunner();
      await runner.startTransaction();
      try { await m2d.up(runner); await runner.commitTransaction(); } catch (error) { await runner.rollbackTransaction(); throw error; } finally { await runner.release(); }
    };
    // An existing, unmapped warehouse whose name hints at HCM: never mapped by name, and blocked from new inbound workflows.
    await ds.query(`INSERT INTO warehouses (code, name) VALUES ('ZZ-NEW', 'Kho HCM 2')`);
    await expect(runM2d()).rejects.toThrow(/M2d stopped: warehouses without a branch: ZZ-NEW/);
    expect(await nullable()).toBe('YES');
    expect(await ds.query(`SELECT w.code, b.code AS branch FROM warehouses w LEFT JOIN branches b ON b.id = w.branch_id ORDER BY w.code`))
      .toEqual([{ code: 'HCM', branch: 'HCM' }, { code: 'ZZ-NEW', branch: null }]);
    // M2b through the normal API: editing without a branch is refused, mapping is recorded in Activity History.
    const zz = (await ds.query(`SELECT id FROM warehouses WHERE code = 'ZZ-NEW'`))[0].id;
    expect((await patch(`/warehouses/${zz}`, { name: 'Kho HCM 2' }).expect(422)).body.code).toBe('WAREHOUSE_BRANCH_REQUIRED');
    await patch(`/warehouses/${zz}`, { branchId: await hcmBranch(ds) }).expect(200);
    expect((await get(`/warehouses/${zz}/history`).expect(200)).body.items[0]).toMatchObject({ action: 'WAREHOUSE_UPDATED',
      metadata: { before: { branchId: null }, after: { branchId: { code: 'HCM', name: 'Chi nhánh HCM' } } } });
    await runM2d();
    expect(await nullable()).toBe('NO');
    await expect(ds.query(`INSERT INTO warehouses (code, name) VALUES ('NO-BR', 'x')`)).rejects.toThrow(/null value/);
    // M2d down, then M2a down/up (M9): the mapping goes with M2a once exported; append-only activity blocks it.
    const runner = ds.createQueryRunner();
    await m2d.down(runner);
    await runner.release();
    await ds.query('DELETE FROM storage_locations'); // Test fixture locations (INV2.7 BA07)
    await ds.undoLastMigration(); // B23 draft approvers
    await ds.undoLastMigration(); // INV2.7 GR14 draft assignees
    await ds.undoLastMigration(); // INV2.7 storage locations
    await ds.undoLastMigration(); // INV2.7 GR workflow
    await ds.undoLastMigration(); // INV2.6d P3/P4
    await ds.undoLastMigration(); // INV2.6c GRR workflow
    await ds.undoLastMigration(); // INV2.6b P2
    await ds.undoLastMigration(); // INV2.5 M4
    await ds.undoLastMigration(); // INV2.4 M7: widen quantities back
    await ds.undoLastMigration(); // INV2.3 M5: no-op down
    await ds.query('DELETE FROM workflow_candidate_members WHERE branch_id IS NOT NULL'); // Test fixture GRR_APPROVE (INV2.6c), GR_REVIEW/GR_APPROVE (INV2.7)
    await ds.undoLastMigration(); // INV2.2 M3: no branch candidate configuration on this database
    await expect(ds.undoLastMigration()).rejects.toThrow(/activity exists/);
  });

  it('M2a down/up on a clean clone keeps every warehouse and restores the catalog (M9)', async () => {
    await app.close(); // the clone below replaces this suite's database
    const fresh = await bootTestApp();
    try {
      await fresh.ds.query('DELETE FROM storage_locations'); // Test fixture locations (INV2.7 BA07)
      await fresh.ds.undoLastMigration(); // B23 draft approvers
      await fresh.ds.undoLastMigration(); // INV2.7 GR14 draft assignees
      await fresh.ds.undoLastMigration(); // INV2.7 storage locations
      await fresh.ds.undoLastMigration(); // INV2.7 GR workflow
      await fresh.ds.undoLastMigration(); // INV2.6d P3/P4
      await fresh.ds.undoLastMigration(); // INV2.6c GRR workflow
      await fresh.ds.undoLastMigration(); // INV2.6b P2
      await fresh.ds.undoLastMigration(); // INV2.5 M4
      await fresh.ds.undoLastMigration(); // INV2.4 M7
      await fresh.ds.undoLastMigration(); // INV2.3 M5 (no-op down)
      await fresh.ds.query('DELETE FROM workflow_candidate_members WHERE branch_id IS NOT NULL'); // Test fixture GRR_APPROVE (INV2.6c)
      await fresh.ds.undoLastMigration(); // INV2.2 M3
      await fresh.ds.undoLastMigration();
      expect(await fresh.ds.query(`SELECT to_regclass('branches') AS t, (SELECT count(*)::int FROM permissions WHERE code LIKE 'BRANCH.%') AS p`))
        .toEqual([{ t: null, p: 0 }]);
      expect(await fresh.ds.query('SELECT code FROM warehouses')).toEqual([{ code: 'HCM' }]);
      expect((await fresh.ds.runMigrations()).map(m => m.name)).toEqual(['Branches1735430400000', 'BranchWorkflowCandidates1735603200000', 'DefaultDossierPermissions1735689600000',
        'QuantityPrecision1735776000000', 'InventoryAuthorization1735862400000', 'PriceAuthorization1735948800000', 'GrrCommonWorkflow1736035200000', 'PurchaseTypeGrrFinance1736121600000', 'GrCommonWorkflow1736208000000', 'StorageLocations1736294400000', 'GrDraftAssignees1736380800000', 'DocumentDraftApprovers1736467200000']);
      expect(await fresh.ds.query(`SELECT count(*)::int AS n FROM permissions WHERE code LIKE 'BRANCH.%'`)).toEqual([{ n: 3 }]);
    } finally {
      await fresh.app.close();
      ({ app, ds } = await bootTestApp());
      admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
      warehouseManager = await login(app, 'warehouse', 'role-users-test');
    }
  });

  it('enforces BRANCH.* on every endpoint; warehouse editors get only the reference lookup (I-BR-05, R03)', async () => {
    const id = await hcmBranch(ds);
    await get('/branches', warehouseManager).expect(403);
    await get('/branches?activeOnly=true', warehouseManager).expect(403);
    await get(`/branches/${id}/history`, warehouseManager).expect(403);
    await post('/branches', { code: 'X', name: 'X' }, warehouseManager).expect(403);
    await patch(`/branches/${id}`, { code: 'HCM', name: 'X' }, warehouseManager).expect(403);
    await patch(`/branches/${id}/status`, { isActive: false }, warehouseManager).expect(403);
    const unused = await branch('LOOKUP-OFF');
    await patch(`/branches/${unused}/status`, { isActive: false }).expect(204);
    const usedOff = await branch('LOOKUP-USED');
    const w = await warehouse('W-LOOKUP', usedOff);
    await patch(`/warehouses/${w}/status`, { isActive: false }).expect(204);
    await patch(`/branches/${usedOff}/status`, { isActive: false }).expect(204);

    // A role with WAREHOUSE.UPDATE but no BRANCH.VIEW fills the Branch field of the warehouse form, nothing more.
    await ds.query(`INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p
      WHERE r.code = 'WAREHOUSE_MANAGER' AND p.code = 'WAREHOUSE.UPDATE'`);
    const lookup = (await get('/branches?activeOnly=true', warehouseManager).expect(200)).body;
    expect(lookup).toContainEqual({ id, code: 'HCM', name: 'Chi nhánh HCM', isActive: true });
    for (const row of lookup) expect(Object.keys(row).sort()).toEqual(['code', 'id', 'isActive', 'name']);
    expect(lookup.map((b: { code: string }) => b.code)).not.toContain('LOOKUP-OFF');
    // includeId: only the stored branch of a warehouse (visible on /warehouses anyway), never an arbitrary inactive branch.
    expect((await get(`/branches?activeOnly=true&includeId=${usedOff}`, warehouseManager).expect(200)).body)
      .toContainEqual({ id: usedOff, code: 'LOOKUP-USED', name: 'Branch LOOKUP-USED', isActive: false });
    expect((await get(`/branches?activeOnly=true&includeId=${unused}`, warehouseManager).expect(200)).body.map((b: { id: number }) => b.id))
      .not.toContain(unused);
    await get('/branches', warehouseManager).expect(403);
    await get(`/branches?activeOnly=false`, warehouseManager).expect(403);
    // BRANCH.VIEW keeps the administrative list.
    expect((await get('/branches?activeOnly=true').expect(200)).body).toContainEqual(expect.objectContaining({ id, activeWarehouses: expect.any(Array) }));
    // WAREHOUSE.VIEW alone still shows the branch of each warehouse.
    expect((await get('/warehouses', warehouseManager).expect(200)).body).toContainEqual(
      expect.objectContaining({ code: 'HCM', branchCode: 'HCM', branchName: 'Chi nhánh HCM', branchActive: true, branchLocked: false }));
  });

  it('records warehouse create, edit, branch change, deactivate and reactivate; nothing when unchanged (R04)', async () => {
    const a = await branch('H-A', { name: 'Chi nhánh A' });
    const b = await branch('H-B', { name: 'Chi nhánh B' });
    const w = await warehouse('W-HIST', a);
    await patch(`/warehouses/${w}`, { code: 'W-HIST', name: 'Warehouse W-HIST', description: '', branchId: a }).expect(200); // no change
    await patch(`/warehouses/${w}`, { name: 'Kho lịch sử', description: 'Mô tả', branchId: b }).expect(200);
    await patch(`/warehouses/${w}/status`, { isActive: false }).expect(204);
    await patch(`/warehouses/${w}/status`, { isActive: false }).expect(204); // no change
    await patch(`/warehouses/${w}/status`, { isActive: true }).expect(204);
    const items = (await get(`/warehouses/${w}/history`).expect(200)).body.items;
    expect(items.map((h: { action: string }) => h.action)).toEqual(['WAREHOUSE_ENABLED', 'WAREHOUSE_DISABLED', 'WAREHOUSE_UPDATED', 'WAREHOUSE_CREATED']);
    expect(items[2]).toMatchObject({ actorName: 'Administrator', metadata: {
      before: { name: 'Warehouse W-HIST', description: null, branchId: { code: 'H-A', name: 'Chi nhánh A' } },
      after: { name: 'Kho lịch sử', description: 'Mô tả', branchId: { code: 'H-B', name: 'Chi nhánh B' } } } });
    expect(items[3].metadata.after).toEqual({ code: 'W-HIST', name: 'Warehouse W-HIST', description: null, branchId: { code: 'H-A', name: 'Chi nhánh A' } });
    // A failed change writes nothing (same transaction).
    const closed = await branch('H-OFF');
    await patch(`/branches/${closed}/status`, { isActive: false }).expect(204);
    await patch(`/warehouses/${w}`, { name: 'Không lưu', branchId: closed }).expect(422);
    expect((await get(`/warehouses/${w}/history`).expect(200)).body.items).toHaveLength(4);
    // History follows WAREHOUSE.VIEW (Common).
    await get(`/warehouses/${w}/history`, warehouseManager).expect(200);
    const sales = await login(app, 'sales', 'role-users-test');
    await ds.query(`DELETE FROM role_permissions WHERE role_id = (SELECT id FROM roles WHERE code = 'SALES')
      AND permission_id = (SELECT id FROM permissions WHERE code = 'WAREHOUSE.VIEW')`);
    await get(`/warehouses/${w}/history`, sales).expect(403);
  });

  it('validates input and rejects duplicate codes case-insensitively (I-BR-01)', async () => {
    await branch('HN', { address: ' 1 Tràng Tiền ', description: '' });
    expect((await post('/branches', { code: ' hn ', name: 'Other' }).expect(409)).body.code).toBe('DUPLICATE_VALUE');
    await post('/branches', { code: '   ', name: 'x' }).expect(400);
    await post('/branches', { code: 'A'.repeat(51), name: 'x' }).expect(400);
    await post('/branches', { code: 'OK', name: '' }).expect(400);
    await post('/branches', { code: 'OK', name: 'x', hacked: true }).expect(400);
    expect((await get('/branches').expect(200)).body).toContainEqual(
      expect.objectContaining({ code: 'HN', name: 'Branch HN', address: '1 Tràng Tiền', description: null, isActive: true }));
  });

  it('requires an active branch on warehouse create and edit (I-BR-02)', async () => {
    const hcm = await hcmBranch(ds);
    const closed = await branch('CLOSED');
    await patch(`/branches/${closed}/status`, { isActive: false }).expect(204);
    await post('/warehouses', { code: 'W-NOBR', name: 'No branch' }).expect(400);
    expect((await post('/warehouses', { code: 'W-NOBR', name: 'x', branchId: closed }).expect(422)).body.code).toBe('BRANCH_INACTIVE');
    expect((await post('/warehouses', { code: 'W-NOBR', name: 'x', branchId: 999999 }).expect(422)).body.code).toBe('BRANCH_INACTIVE');
    const w = await warehouse('W-BR2', hcm);
    expect((await patch(`/warehouses/${w}`, { branchId: closed }).expect(422)).body.code).toBe('BRANCH_INACTIVE');
    expect((await get('/branches?activeOnly=true').expect(200)).body.map((b: { code: string }) => b.code)).not.toContain('CLOSED');
    expect((await get(`/branches?activeOnly=true&includeId=${closed}`).expect(200)).body.map((b: { code: string }) => b.code)).toContain('CLOSED');
  });

  it('changes the branch of an unused warehouse; deactivation waits for its active warehouses; history kept (I-BR-03, 06, 07)', async () => {
    const a = await branch('BR-A');
    const b = await branch('BR-B');
    const w = await warehouse('W-MOVE', a);
    expect((await patch(`/warehouses/${w}`, { branchId: b }).expect(200)).body).toMatchObject({ branchId: b }); // I-BR-07
    const blocked = await patch(`/branches/${b}/status`, { isActive: false }).expect(422); // I-BR-06 (direct API)
    expect(blocked.body).toMatchObject({ code: 'BRANCH_HAS_ACTIVE_WAREHOUSE', detail: expect.stringContaining('W-MOVE') });
    expect((await get('/branches').expect(200)).body).toContainEqual(expect.objectContaining({ id: b, isActive: true, activeWarehouses: ['W-MOVE'] }));
    await patch(`/warehouses/${w}/status`, { isActive: false }).expect(204);
    await patch(`/branches/${b}/status`, { isActive: false }).expect(204);
    // I-BR-03: the warehouse keeps showing its inactive branch; the branch leaves the picker; the warehouse cannot be reactivated under it.
    expect((await get('/warehouses').expect(200)).body).toContainEqual(expect.objectContaining({ id: w, branchCode: 'BR-B', branchActive: false }));
    expect((await patch(`/warehouses/${w}/status`, { isActive: true }).expect(422)).body.code).toBe('BRANCH_INACTIVE');
    await patch(`/warehouses/${w}`, { name: 'Renamed while inactive' }).expect(200); // an unchanged inactive branch does not block other edits
    await patch(`/branches/${b}`, { code: 'BR-B', name: 'Renamed', address: 'Đà Nẵng' }).expect(204);
    await patch(`/branches/${b}`, { code: 'BR-B', name: 'Renamed', address: 'Đà Nẵng' }).expect(204); // no change, no activity

    const history = (await get(`/branches/${b}/history`).expect(200)).body.items;
    expect(history.map((h: { action: string }) => h.action)).toEqual(['BRANCH_UPDATED', 'BRANCH_DISABLED', 'BRANCH_CREATED']);
    expect(history[0].metadata).toEqual({ before: { name: 'Branch BR-B', address: null }, after: { name: 'Renamed', address: 'Đà Nẵng' } });
  });

  it('has no delete; the database refuses deleting a referenced branch (I-BR-04)', async () => {
    const hcm = await hcmBranch(ds);
    await http().delete(`/branches/${hcm}`).set(as(admin)).expect(404);
    await expect(ds.query('DELETE FROM branches WHERE id = $1', [hcm])).rejects.toThrow(/foreign key/);
  });

  it('serializes branch deactivation with a concurrent warehouse activation (I-BR-09)', async () => {
    const br = await branch('BR-RACE');
    const w = await warehouse('W-RACE', br);
    await patch(`/warehouses/${w}/status`, { isActive: false }).expect(204);
    // Activation holds the branch FOR SHARE (assertActiveBranch) until it commits.
    const runner = ds.createQueryRunner();
    await runner.startTransaction();
    const [{ pid }] = await runner.query('SELECT pg_backend_pid() AS pid');
    await runner.query('SELECT is_active FROM branches WHERE id = $1 FOR SHARE', [br]);
    await runner.query('UPDATE warehouses SET is_active = true WHERE id = $1', [w]);
    const deactivate = patch(`/branches/${br}/status`, { isActive: false }).then(res => res);
    let waited = false;
    for (let i = 0; i < 200 && !waited; i++) {
      waited = (await ds.query('SELECT 1 FROM pg_locks WHERE NOT granted AND $1::int = ANY(pg_blocking_pids(pid))', [pid])).length > 0;
      if (!waited) await new Promise(resolve => setTimeout(resolve, 20));
    }
    expect(waited).toBe(true);
    await runner.commitTransaction();
    await runner.release();
    const result = await deactivate;
    expect(result.status).toBe(422);
    expect(result.body.code).toBe('BRANCH_HAS_ACTIVE_WAREHOUSE');
    expect(await ds.query('SELECT count(*)::int AS n FROM branches b JOIN warehouses w ON w.branch_id = b.id WHERE NOT b.is_active AND w.is_active'))
      .toEqual([{ n: 0 }]);
  });
});
