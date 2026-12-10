import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { bootTestApp, login, withPriceDependencies } from './test-utils';

jest.setTimeout(20_000);

const PW = 'initial passphrase 1';

/** PO1 (po0-ba-specification §5, §6, §9): PO schema, PO header catalogs and PO Data Scope on every PO read/action. */
describe('PO1 foundation (PostgreSQL)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let admin: string;
  let titleId: number;
  let seq = 0;
  const http = () => request(app.getHttpServer());
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const get = (t: string, url: string) => http().get(url).set(as(t));
  const post = (t: string, url: string, body: object = {}) => http().post(url).set(as(t)).send(body);
  const patch = (t: string, url: string, body: object) => http().patch(url).set(as(t)).send(body);

  const unit = async () => (await post(admin, '/admin/org-units', { code: `PO1-${++seq}`, name: `PO unit ${seq}` }).expect(201)).body.id as number;
  const role = async (permissions: string[], scopes: Record<string, string[]>) =>
    (await post(admin, '/admin/roles', { code: `PO1_${++seq}`, name: `PO role ${seq}`, permissions: withPriceDependencies(permissions), scopes, userIds: [] }).expect(201)).body.id as number;
  const employee = async (roleIds: number[], units: number[] = []) => {
    const i = ++seq;
    const res = await post(admin, '/admin/users', {
      profile: { employeeCode: `PO1-${i}`, fullName: `PO employee ${i}` }, account: { username: `po1-${i}`, initialPassword: PW }, roleIds,
      memberships: units.map((orgUnitId, k) => ({ orgUnitId, jobTitleId: titleId, isPrimary: k === 0 })) });
    expect(res.status).toBe(201);
    await ds.query('UPDATE users SET must_change_password = false WHERE id = $1', [res.body.id]);
    return { id: res.body.id as number, token: await login(app, `po1-${i}`, PW) };
  };
  /** Read scope is the subject here, so the PO header is written directly (PO creation from PR lines is PO2). */
  const po = async (createdBy: number, ownerOrgUnitId: number | null, approverId: number | null = null) =>
    (await ds.query(`INSERT INTO purchase_orders (document_number, supplier_id, supplier_name, created_by, owner_org_unit_id, assigned_approver_id,
        approval_status) VALUES ($1, 900001, 'Supplier snapshot', $2, $3, $4, $5) RETURNING id`,
    [`PO-T-${++seq}`, createdBy, ownerOrgUnitId, approverId, approverId ? 'WAITING_FOR_APPROVE' : 'DRAFT']))[0].id as number;
  const listed = async (t: string) => ((await get(t, '/purchase-orders').expect(200)).body as { id: number }[]).map(row => row.id);

  beforeAll(async () => {
    ({ app, ds } = await bootTestApp());
    admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    titleId = (await post(admin, '/admin/job-titles', { code: 'TPO1', name: 'Title PO1' }).expect(201)).body.id;
  }, 120_000);
  afterAll(async () => app?.close());

  it('declares the PO permission catalog: scoped PO keys, new keys, no PO.CONFIRM, seed defaults', async () => {
    const rows: { code: string; admin_only: boolean; supported_scopes: string[] }[] = await ds.query(
      `SELECT code, admin_only, supported_scopes FROM permissions WHERE module = 'PO' ORDER BY sort_order`);
    expect(rows).toEqual([
      { code: 'PO.VIEW', admin_only: false, supported_scopes: ['ALL', 'CREATOR', 'ASSIGNED', 'ORG_UNIT', 'ORG_UNIT_TREE'] },
      { code: 'PO.VIEW_PRICE', admin_only: false, supported_scopes: [] }, // INV2.6b
      { code: 'PO.CREATE', admin_only: false, supported_scopes: ['CREATOR', 'ORG_UNIT', 'ORG_UNIT_TREE'] },
      { code: 'PO.APPROVE', admin_only: false, supported_scopes: ['ALL', 'ASSIGNED', 'ORG_UNIT', 'ORG_UNIT_TREE'] },
      { code: 'PO.REASSIGN', admin_only: false, supported_scopes: ['ALL', 'CREATOR', 'ASSIGNED', 'ORG_UNIT', 'ORG_UNIT_TREE'] },
      { code: 'PO.DOSSIER_MANAGE', admin_only: false, supported_scopes: ['ALL', 'CREATOR', 'ASSIGNED', 'ORG_UNIT', 'ORG_UNIT_TREE'] },
      { code: 'PO.CONFIGURE', admin_only: true, supported_scopes: [] },
    ]);
    expect(await ds.query(`SELECT r.code AS role, p.code AS permission, array_agg(s.scope_type ORDER BY s.scope_type) AS scopes
      FROM role_permission_scopes s JOIN roles r ON r.id = s.role_id JOIN permissions p ON p.id = s.permission_id
      WHERE p.module = 'PO' AND NOT r.is_system AND r.code IN ('PURCHASING', 'WAREHOUSE_MANAGER') GROUP BY 1, 2 ORDER BY 1, 2`)).toEqual([
      { role: 'PURCHASING', permission: 'PO.CREATE', scopes: ['CREATOR'] },
      { role: 'PURCHASING', permission: 'PO.DOSSIER_MANAGE', scopes: ['CREATOR'] }, // INV2.3 DOSSIER-PERM-001
      { role: 'PURCHASING', permission: 'PO.VIEW', scopes: ['CREATOR', 'ORG_UNIT'] },
      { role: 'WAREHOUSE_MANAGER', permission: 'PO.VIEW', scopes: ['ALL'] },
    ]);
  });

  it('keeps commercial snapshots, one PR line per PO, and a reasoned replacement at the database', async () => {
    const reject = (sql: string, params: unknown[]) => expect(ds.query(sql, params)).rejects.toThrow();
    const creator = (await ds.query(`SELECT id FROM users WHERE username = 'purchaser'`))[0].id;
    const id = await po(creator, null);
    await reject(`UPDATE purchase_orders SET payment_term_id = NULL, payment_term_name = 'Net 30' WHERE id = $1`, [id]);
    await reject(`UPDATE purchase_orders SET currency_code = 'USD' WHERE id = $1`, [id]);
    await reject(`UPDATE purchase_orders SET supplier_contract_number = '  ' WHERE id = $1`, [id]);
    expect((await ds.query('SELECT order_date = current_date AS today FROM purchase_orders WHERE id = $1', [id]))[0].today).toBe(true);
    const columns = (await ds.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'purchase_order_lines'`))
      .map((c: { column_name: string }) => c.column_name);
    expect(columns).toEqual(expect.arrayContaining(['order_description', 'unit_price', 'tax_rate_id', 'tax_rate', 'replacement_product_id', 'replacement_reason']));
    expect(await ds.query(`SELECT conname FROM pg_constraint WHERE conname IN ('uq_purchase_order_lines_source', 'chk_purchase_order_lines_replacement') ORDER BY 1`))
      .toEqual([{ conname: 'chk_purchase_order_lines_replacement' }, { conname: 'uq_purchase_order_lines_source' }]);
    expect(await ds.query(`SELECT column_name, is_nullable FROM information_schema.columns WHERE table_name = 'purchase_requisition_line_products'
      AND column_name IN ('product_id', 'reason', 'source_type') ORDER BY 1`)).toEqual([
      { column_name: 'product_id', is_nullable: 'NO' }, { column_name: 'reason', is_nullable: 'NO' }, { column_name: 'source_type', is_nullable: 'NO' },
    ]);
  });

  it('reads POs only inside PO.VIEW scope: list, detail, lines (404 outside, 403 without VIEW)', async () => {
    const [u1, u2] = [await unit(), await unit()];
    const viewer = await role(['PO.VIEW'], { 'PO.VIEW': ['ORG_UNIT'] });
    const a = await employee([viewer], [u1]);
    const b = await employee([viewer], [u2]);
    const own = await role(['PO.VIEW'], { 'PO.VIEW': ['CREATOR'] });
    const c = await employee([own]);
    const assigned = await employee([await role(['PO.VIEW'], { 'PO.VIEW': ['ASSIGNED'] })]);
    const none = await employee([]);
    const inU1 = await po(c.id, u1);
    const inU2 = await po(c.id, u2, assigned.id);
    await ds.query(`INSERT INTO po_workflow_nodes (po_id, round, step, assignee_role_label, assignee_id)
      SELECT id, approval_round, 'APPROVAL', 'PO approver', $2 FROM purchase_orders WHERE id = $1`, [inU2, assigned.id]);
    const noOwner = await po(c.id, null);

    expect(await listed(a.token)).toEqual(expect.arrayContaining([inU1]));
    expect(await listed(a.token)).not.toEqual(expect.arrayContaining([inU2]));
    expect(await listed(b.token)).toEqual(expect.arrayContaining([inU2]));
    expect(await listed(c.token)).toEqual([noOwner, inU2, inU1]);
    expect(await listed(assigned.token)).toEqual([inU2]);
    expect((await get(a.token, `/purchase-orders/list?supplierId=900001&buyerId=${c.id}`).expect(200)).body)
      .toMatchObject({ total: 1, items: [{ id: inU1, handlerName: expect.stringContaining('PO employee') }] });
    await get(none.token, '/purchase-orders/list').expect(403);
    await get(a.token, `/purchase-orders/${inU2}/dossier`).expect(403);
    await get(a.token, `/purchase-orders/${inU2}/notes`).expect(403);
    await get(a.token, `/purchase-orders/${inU1}`).expect(200);
    await get(a.token, `/purchase-orders/${inU2}`).expect(403);
    await get(a.token, `/purchase-orders/${noOwner}/lines`).expect(403);
    await get(a.token, `/purchase-orders/999999`).expect(404);
    await get(none.token, '/purchase-orders').expect(403);
    await get(none.token, `/purchase-orders/${inU1}`).expect(403);
    expect((await get(c.token, `/purchase-orders/${inU1}`).expect(200)).body).toMatchObject({ supplierName: 'Supplier snapshot' });
    const warehouse = await login(app, 'warehouse', 'role-users-test');
    expect(await listed(warehouse)).toEqual(expect.arrayContaining([inU1, inU2, noOwner]));
  });

  it('offers PO filters from all readable orders before pagination, with exact supplier and buyer IDs', async () => {
    const owner = await unit();
    const viewer = await employee([await role(['PO.VIEW'], { 'PO.VIEW': ['ORG_UNIT'] })], [owner]);
    const olderBuyer = await employee([]);
    const recentBuyer = await employee([]);
    const hiddenBuyer = await employee([]);
    const [{ id: olderSupplier }] = await ds.query("INSERT INTO suppliers (code, name) VALUES ('OLD-PO', 'Older supplier') RETURNING id");
    const [{ id: hiddenSupplier }] = await ds.query("INSERT INTO suppliers (code, name) VALUES ('HIDDEN-PO', 'Hidden supplier') RETURNING id");
    const older = await po(olderBuyer.id, owner);
    const hidden = await po(hiddenBuyer.id, null);
    await ds.query('UPDATE purchase_orders SET supplier_id = $2 WHERE id = $1', [older, olderSupplier]);
    await ds.query('UPDATE purchase_orders SET supplier_id = $2 WHERE id = $1', [hidden, hiddenSupplier]);
    for (let n = 0; n < 25; n++) await po(recentBuyer.id, owner);

    const page = '/purchase-orders/list';
    const path = '/purchase-orders/filter-options';
    expect((await get(viewer.token, page).expect(200)).body.items.map((row: { id: number }) => row.id)).not.toContain(older);
    const { suppliers, buyers } = (await get(viewer.token, path).expect(200)).body;
    expect(suppliers.map((option: { id: number }) => option.id).sort()).toEqual([olderSupplier, 900001].sort());
    expect(buyers.map((option: { id: number }) => option.id).sort()).toEqual([olderBuyer.id, recentBuyer.id].sort());
    expect((await get(viewer.token, `${page}?supplierId=${olderSupplier}&buyerId=${olderBuyer.id}`).expect(200)).body)
      .toMatchObject({ total: 1, items: [{ id: older }] });
    expect((await get(viewer.token, `${page}?supplierId=${hiddenSupplier}&buyerId=${hiddenBuyer.id}`).expect(200)).body)
      .toEqual({ total: 0, items: [] });
    await get(hiddenBuyer.token, path).expect(403);
  });

  it('checks the PO action scope after the read scope (403 readable, 404 unreadable)', async () => {
    const u = await unit();
    const reader = await employee([await role(['PO.VIEW', 'PO.CREATE'], { 'PO.VIEW': ['ORG_UNIT'], 'PO.CREATE': ['CREATOR'] })], [u]);
    const creator = await employee([await role(['PO.VIEW', 'PO.CREATE'], { 'PO.VIEW': ['CREATOR'], 'PO.CREATE': ['CREATOR'] })]);
    const colleague = await po(creator.id, u);
    const hidden = await po(creator.id, null);
    await get(reader.token, `/purchase-orders/${colleague}/candidates?version=1`).expect(403);
    await post(reader.token, `/purchase-orders/${colleague}/cancel`, { version: 1, round: 0, step: 'CREATE', reason: 'x' }).expect(403);
    await post(reader.token, `/purchase-orders/${hidden}/cancel`, { version: 1, round: 0, step: 'CREATE', reason: 'x' }).expect(403);
    // Readable and in PO.CREATE scope, but the approver choice belongs to the creator only (403, not 404).
    const unitBuyer = await employee([await role(['PO.VIEW', 'PO.CREATE'], { 'PO.VIEW': ['ORG_UNIT'], 'PO.CREATE': ['ORG_UNIT'] })], [u]);
    expect((await get(unitBuyer.token, `/purchase-orders/${colleague}/candidates?version=1`).expect(403)).body.code).toBe('NOT_DOCUMENT_CREATOR');
    await get(creator.token, `/purchase-orders/${colleague}/candidates?version=1`).expect(200);
    await post(creator.token, `/purchase-orders/${colleague}/cancel`, { version: 1, round: 0, step: 'CREATE', reason: 'x' }).expect(204);
  });

  it('manages payment terms and delivery locations as Common Master Data', async () => {
    const basic = await employee([await role(['PRODUCT.VIEW'], {})]);
    for (const path of ['/payment-terms', '/delivery-locations']) {
      const { id } = (await post(admin, path, { code: `${path.slice(1, 4).toUpperCase()}-1`, name: 'Net 30', description: 'd' }).expect(201)).body;
      await post(admin, path, { code: `${path.slice(1, 4).toUpperCase()}-1`, name: 'Duplicate' }).expect(409);
      await post(basic.token, path, { code: 'X', name: 'X' }).expect(403);
      expect((await patch(admin, `${path}/${id}`, { code: `${path.slice(1, 4).toUpperCase()}-1`, name: 'Net 45' }).expect(200)).body)
        .toMatchObject({ name: 'Net 45', description: 'd' });
      await patch(admin, `${path}/${id}/status`, { isActive: false }).expect(204);
      expect((await get(basic.token, `${path}?activeOnly=true`).expect(200)).body).not.toContainEqual(expect.objectContaining({ id }));
      expect((await get(basic.token, `${path}?activeOnly=true&includeId=${id}`).expect(200)).body).toContainEqual(expect.objectContaining({ id, isActive: false }));
      await patch(admin, `${path}/999999`, { code: 'NONE', name: 'None' }).expect(404);
    }
  });
});
