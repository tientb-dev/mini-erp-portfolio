import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { bootTestApp, hcmBranch, login } from './test-utils';
import { seed, seedProjectWarehouseGroup } from './database/seed';

/** INV5.1a Warehouse Group master data (WH-GROUP-001…003, ADR-0021 §1, §2, §10, §11). IDs refer to 05 §J. */
describe('INV5.1a Warehouse groups and project warehouse group (PostgreSQL, HTTP)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let admin: string;
  let warehouseManager: string;
  let sales: string;
  let branch: number;
  let project: number;
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const get = (path: string, token = admin) => http().get(path).set(as(token));
  const post = (path: string, body: object, token = admin) => http().post(path).set(as(token)).send(body);
  const patch = (path: string, body: object, token = admin) => http().patch(path).set(as(token)).send(body);
  const put = (path: string, body: object, token = admin) => http().put(path).set(as(token)).send(body);
  const group = async (code: string) => (await post('/warehouse-groups', { code, name: `Nhóm ${code}` }).expect(201)).body.id as number;
  const warehouse = async (code: string, warehouseGroupId: number) =>
    (await post('/warehouses', { code, name: `Kho ${code}`, branchId: branch, warehouseGroupId }).expect(201)).body.id as number;
  const errorCode = async (response: request.Test) => (await response.expect(422)).body.code;

  beforeAll(async () => {
    ({ app, ds } = await bootTestApp());
    admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    warehouseManager = await login(app, 'warehouse', 'role-users-test');
    sales = await login(app, 'sales', 'role-users-test');
    branch = await hcmBranch(ds);
    [{ id: project }] = await ds.query('SELECT id FROM warehouse_groups WHERE is_project');
  });
  afterAll(async () => { await app?.close(); });

  // Runs first: the template has only the seeded HCM warehouse in the project group and no warehouse document.
  it('J-MG-01: W2a ships a nullable column; an unmapped warehouse is never guessed and is mapped once through the API', async () => {
    expect((await ds.query(`SELECT is_nullable FROM information_schema.columns
      WHERE table_name = 'warehouses' AND column_name = 'warehouse_group_id'`))[0].is_nullable).toBe('YES');
    const [{ id }] = await ds.query(`INSERT INTO warehouses (code, name, branch_id) VALUES ('DA-LIKE', 'Kho dự án DA', $1) RETURNING id`, [branch]);
    expect((await get('/warehouses').expect(200)).body.find((w: { id: number }) => w.id === id))
      .toMatchObject({ warehouseGroupId: null, inProjectGroup: false });
    expect(await errorCode(patch(`/warehouses/${id}`, { name: 'Kho dự án DA' }))).toBe('WAREHOUSE_GROUP_REQUIRED');
    await patch(`/warehouses/${id}/status`, { isActive: false }).expect(204); // status alone needs no group
    await patch(`/warehouses/${id}/status`, { isActive: true }).expect(204);
    await patch(`/warehouses/${id}`, { warehouseGroupId: project }).expect(200);
    expect((await get(`/warehouses/${id}/history`).expect(200)).body.items[0]).toMatchObject({ action: 'WAREHOUSE_UPDATED',
      metadata: { before: { warehouseGroupId: null }, after: { warehouseGroupId: { code: 'PROJECT', name: 'Nhóm kho dự án' } } } });
  });

  it('J-WG-01/02: unique code ignoring case; rename recorded in Activity History', async () => {
    const id = await group('WG-A');
    expect((await post('/warehouse-groups', { code: 'wg-a', name: 'x' }).expect(409)).body.code).toBe('DUPLICATE_VALUE');
    await patch(`/warehouse-groups/${id}`, { code: 'WG-A', name: 'Nhóm đổi tên' }).expect(204);
    expect((await get('/warehouse-groups').expect(200)).body.find((g: { id: number }) => g.id === id).codeLocked).toBe(false);
    await patch(`/warehouse-groups/${id}`, { code: 'WG-A1', name: 'Nhóm đổi tên' }).expect(204); // J-WG-13: no document yet, code editable
    const items = (await get(`/warehouse-groups/${id}/history`).expect(200)).body.items;
    expect(items.map((h: { action: string }) => h.action)).toEqual(['GROUP_UPDATED', 'GROUP_UPDATED', 'GROUP_CREATED']);
    expect(items[1].metadata).toEqual({ before: { name: 'Nhóm WG-A' }, after: { name: 'Nhóm đổi tên' } });
    expect(items[0].metadata).toEqual({ before: { code: 'WG-A' }, after: { code: 'WG-A1' } });
  });

  it('J-WG-03: first mapping of a legacy warehouse is allowed; list exposes the lock flag shared with the branch', async () => {
    const other = await group('WG-FIRST');
    const [{ id }] = await ds.query(`INSERT INTO warehouses (code, name, branch_id) VALUES ('W-FIRST', 'Kho legacy', $1) RETURNING id`, [branch]);
    await patch(`/warehouses/${id}`, { warehouseGroupId: other }).expect(200);
    expect((await get('/warehouses').expect(200)).body.find((w: { id: number }) => w.id === id))
      .toMatchObject({ warehouseGroupId: other, warehouseGroupCode: 'WG-FIRST', branchLocked: false, inProjectGroup: false });
    await patch(`/warehouses/${id}`, { warehouseGroupId: project }).expect(200); // unused: still changeable
  });

  it('J-WG-05: an inactive group is not offered; deactivation blocked by active warehouses and by the project role', async () => {
    const g = await group('WG-OFF');
    const w = await warehouse('W-WG-OFF', g);
    expect(await errorCode(patch(`/warehouse-groups/${g}/status`, { isActive: false }))).toBe('WAREHOUSE_GROUP_HAS_ACTIVE_WAREHOUSE');
    await patch(`/warehouses/${w}/status`, { isActive: false }).expect(204);
    await patch(`/warehouse-groups/${g}/status`, { isActive: false }).expect(204);
    expect(await errorCode(patch(`/warehouses/${w}/status`, { isActive: true }))).toBe('WAREHOUSE_GROUP_INACTIVE');
    expect(await errorCode(post('/warehouses', { code: 'W-WG-X', name: 'x', branchId: branch, warehouseGroupId: g }))).toBe('WAREHOUSE_GROUP_INACTIVE');
    expect(await errorCode(put('/warehouse-groups/project', { warehouseGroupId: g }))).toBe('WAREHOUSE_GROUP_INACTIVE');
    expect(await errorCode(patch(`/warehouse-groups/${project}/status`, { isActive: false }))).toBe('WAREHOUSE_GROUP_IS_PROJECT');
    expect((await post('/warehouses', { code: 'W-WG-N', name: 'x', branchId: branch }).expect(400)).body).toBeDefined();
  });

  it('J-WG-10/11: the project group moves only while no related document exists, Canceled included; rename stays open', async () => {
    const target = await group('WG-NEXT');
    // The template holds no GRR/GR/GIR/GI at PROJECT warehouses: the move is allowed and recorded on both groups.
    expect((await ds.query(`SELECT count(*)::int AS n FROM goods_receipt_requests`))[0].n).toBe(0);
    await put('/warehouse-groups/project', { warehouseGroupId: target }).expect(204);
    expect((await get('/warehouse-groups/project').expect(200)).body).toMatchObject({ id: target, locked: false });
    expect((await get(`/warehouse-groups/${project}/history`).expect(200)).body.items[0].action).toBe('PROJECT_GROUP_UNSET');
    expect((await get(`/warehouse-groups/${target}/history`).expect(200)).body.items[0].action).toBe('PROJECT_GROUP_SET');
    await put('/warehouse-groups/project', { warehouseGroupId: project }).expect(204);
    await patch(`/warehouse-groups/${project}`, { code: 'PROJECT', name: 'Nhóm kho dự án' }).expect(204); // rename allowed (J-WG-11 lock: inbound spec)
  });

  it('permissions: WAREHOUSE_GROUP.* for the catalog; warehouse editors read the active lookup only (BA R03 pattern)', async () => {
    await get('/warehouse-groups', sales).expect(403);
    await get('/warehouse-groups/project', sales).expect(403);
    await post('/warehouse-groups', { code: 'WG-NO', name: 'x' }, warehouseManager).expect(403);
    await put('/warehouse-groups/project', { warehouseGroupId: project }, warehouseManager).expect(403);
    const [{ granted }] = await ds.query(`SELECT array_agg(p.code ORDER BY p.code) AS granted FROM role_permissions rp
      JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id WHERE p.code LIKE 'WAREHOUSE\\_GROUP.%' AND r.code <> 'ADMIN'`);
    expect(granted).toBeNull(); // W2a adds grants to ADMIN only
    await ds.query(`INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p
      WHERE r.code = 'WAREHOUSE_MANAGER' AND p.code = 'WAREHOUSE.UPDATE'`);
    const lookup = (await get('/warehouse-groups?activeOnly=true', warehouseManager).expect(200)).body;
    expect(lookup).toContainEqual({ id: project, code: 'PROJECT', name: 'Nhóm kho dự án', isActive: true });
    for (const row of lookup) expect(Object.keys(row).sort()).toEqual(['code', 'id', 'isActive', 'name']);
    await get('/warehouse-groups', warehouseManager).expect(403);
  });

  it('System Seeder: default PROJECT group only while unconfigured, idempotent, never overrides or maps warehouses', async () => {
    const groups = async () => (await ds.query('SELECT code, name, is_active, is_project FROM warehouse_groups ORDER BY id')) as object[];
    expect(await ds.query('SELECT code, name, is_active FROM warehouse_groups WHERE is_project'))
      .toEqual([{ code: 'PROJECT', name: 'Nhóm kho dự án', is_active: true }]); // fresh database via the standard seed
    const before = await groups();
    await seed(ds);
    expect(await groups()).toEqual(before); // re-run: no duplicate, nothing overwritten

    const runner = ds.createQueryRunner();
    await runner.startTransaction();
    try {
      const m = runner.manager;
      const [{ id: legacy }] = await m.query(`INSERT INTO warehouses (code, name, branch_id) VALUES ('SEED-LEGACY', 'Kho legacy', $1) RETURNING id`, [branch]);
      await m.query(`UPDATE warehouse_groups SET name = 'Tên Admin đặt' WHERE is_project`);
      expect(await seedProjectWarehouseGroup(m)).toBe('kept'); // existing configuration preserved
      expect((await m.query(`SELECT name FROM warehouse_groups WHERE is_project`))[0].name).toBe('Tên Admin đặt');

      await m.query(`UPDATE warehouse_groups SET is_project = false WHERE is_project`);
      expect(await seedProjectWarehouseGroup(m)).toBe('conflict'); // PROJECT code held by a non-project group: left for BA
      expect(await m.query('SELECT 1 FROM warehouse_groups WHERE is_project')).toEqual([]);

      await m.query(`UPDATE warehouse_groups SET code = 'OLD' WHERE code = 'PROJECT'`);
      expect(await seedProjectWarehouseGroup(m)).toBe('created'); // existing database without configuration
      expect(await seedProjectWarehouseGroup(m)).toBe('kept');
      expect(await m.query(`SELECT code, is_active FROM warehouse_groups WHERE is_project`)).toEqual([{ code: 'PROJECT', is_active: true }]);
      expect((await m.query('SELECT warehouse_group_id FROM warehouses WHERE id = $1', [legacy]))[0].warehouse_group_id).toBeNull();
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });
});
