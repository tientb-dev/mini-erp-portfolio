import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { PRICE_DEFAULTS } from './database/migrations/1735948800000-PriceAuthorization';
import { activateContract, attachContractFile, bootTestApp, completePo, login, migrationNames, PCS_UOM_ID as pcs, poContext, prContext,
  prFixturePrice, prSubmission, readyPo, revertTo, scBody } from './test-utils';

jest.setTimeout(60_000);
const PW = 'initial passphrase 1';
const PRICE_KEYS = ['unitPrice', 'approvedUnitPrice', 'taxRateId', 'taxRate', 'subtotal', 'taxAmount', 'taxTotal', 'total', 'exchangeRate', 'exchangeRateSource',
  'currencyId', 'currencyCode', 'currencyDecimalPlaces']; // BA01: currency is price data
const priceKeys = (row: object) => Object.keys(row).filter(key => PRICE_KEYS.includes(key));

/** INV2.6b Common Price Authorization PR/PO (03 §1g PRICE-AUTH, 04 §Quyền xem giá, ADR-0020, 05 I-PRC-*). */
describe('INV2.6b price authorization (PostgreSQL)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let admin: string;
  let adminId: number;
  let approver: string;
  let approverId: number;
  let productId: number;
  let customerId: number;
  let seq = 0;
  const http = () => request(app.getHttpServer());
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const get = (t: string, url: string) => http().get(url).set(as(t));
  const post = (t: string, url: string, body: object = {}) => http().post(url).set(as(t)).send(body);
  const patch = (t: string, url: string, body: object) => http().patch(url).set(as(t)).send(body);
  const role = (permissions: string[], scopes: Record<string, string[]> = {}) =>
    post(admin, '/admin/roles', { code: `PRC_${++seq}`, name: `PRC role ${seq}`, permissions, scopes, userIds: [] });
  const employee = async (roleIds: number[]) => {
    const i = ++seq;
    const res = await post(admin, '/admin/users', { profile: { employeeCode: `PRC-${i}`, fullName: `PRC employee ${i}` },
      account: { username: `prc-${i}`, initialPassword: PW }, roleIds, memberships: [] });
    expect(res.status).toBe(201);
    await ds.query('UPDATE users SET must_change_password = false WHERE id = $1', [res.body.id]);
    return { id: res.body.id as number, token: await login(app, `prc-${i}`, PW) };
  };
  const reader = async (permissions: string[], scopes: Record<string, string[]>) =>
    employee([(await role(permissions, scopes).expect(201)).body.id]);
  /** Role saved before the dependency check existed (I-PRC-06): written by SQL, as legacy data. */
  const legacyRole = async (grants: [string, string[]][]) => {
    const [{ id }] = await ds.query(`INSERT INTO roles (code, name) VALUES ($1, $1) RETURNING id`, [`PRC_LEGACY_${++seq}`]);
    for (const [permission, scopes] of grants) {
      await ds.query('INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE code = $2', [id, permission]);
      await ds.query(`INSERT INTO role_permission_scopes (role_id, permission_id, scope_type) SELECT $1, p.id, s FROM permissions p,
        unnest($3::text[]) s WHERE p.code = $2`, [id, permission, scopes]);
    }
    return id as number;
  };

  async function donePr(qty = 5) {
    const sc = (await post(admin, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: adminId,
      lines: [{ itemCode: 'SW', itemName: 'Switch', unitOfMeasureId: pcs, quantity: qty }] })).expect(201)).body.id;
    await attachContractFile(ds, sc);
    await activateContract(app, ds, admin, sc);
    const [line] = (await get(admin, `/sales-contracts/${sc}`).expect(200)).body.lines;
    const pr = (await post(admin, '/purchase-requisitions', { salesContractId: sc, name: 'PRC',
      lines: [{ ...prFixturePrice, salesContractLineId: line.id, productId, quantity: qty }] }).expect(201)).body.id as number;
    await post(admin, `/purchase-requisitions/${pr}/submit`, await prSubmission(ds, pr)).expect(204);
    await post(await login(app, 'sales-head', 'role-users-test'), `/purchase-requisitions/${pr}/approve`, await prContext(ds, pr)).expect(204);
    await post(await login(app, 'purchaser', 'role-users-test'), `/purchase-requisitions/${pr}/receive`, await prContext(ds, pr)).expect(204);
    return { pr, line: (await get(admin, `/purchase-requisitions/${pr}`)).body.lines[0].id as number };
  }
  async function newPo(qty = 2) {
    const { pr, line } = await donePr(qty + 3);
    const id = (await post(admin, '/purchase-orders', { supplierId: prFixturePrice.supplierId,
      lines: [{ sourceLineId: line, quantity: qty, unitPrice: '90' }] }).expect(201)).body.id as number;
    await readyPo(ds, id);
    return { id, pr, line };
  }

  beforeAll(async () => {
    process.env.SEED_ROLE_USERS_PASSWORD = 'role-users-test';
    ({ app, ds } = await bootTestApp());
    await ds.query(`INSERT INTO user_roles (user_id, role_id) SELECT u.id, r.id FROM users u CROSS JOIN roles r
      WHERE u.username = $1 AND r.code = 'SALES'`, [process.env.SEED_ADMIN_USERNAME]);
    admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    adminId = (await get(admin, '/auth/me')).body.id;
    // I-PRC-08: a PO approver without PO.VIEW_PRICE.
    ({ id: approverId, token: approver } = await reader(['PO.VIEW', 'PO.APPROVE'], { 'PO.VIEW': ['ASSIGNED'], 'PO.APPROVE': ['ASSIGNED'] }));
    await ds.query(`INSERT INTO workflow_candidate_members (group_id, user_id, created_by)
      SELECT id, $1, $2 FROM workflow_candidate_groups WHERE code = 'PO_APPROVE' ON CONFLICT DO NOTHING`, [approverId, adminId]);
    productId = (await post(admin, '/products', { brandId: 1, partNumber: 'PN-PRC', name: 'Switch', unitOfMeasureId: pcs, isSerialTracked: false }).expect(201)).body.id;
    customerId = (await post(admin, '/customers', { code: 'C-PRC', name: 'Customer PRC' }).expect(201)).body.id;
  }, 120_000);
  afterAll(async () => app?.close());

  const priceGrants = () => ds.query(`SELECT r.code AS role, p.code AS permission FROM role_permissions rp
    JOIN roles r ON r.id = rp.role_id AND NOT r.is_system JOIN permissions p ON p.id = rp.permission_id
    WHERE p.code LIKE '%.VIEW_PRICE' ORDER BY r.code COLLATE "C", p.code COLLATE "C"`);

  it('I-PRC-11, I-IVF-06, J-AU-09: catalog, ADMIN holds every key, the seed matches 04 and no SALES_CONTRACT.VIEW_PRICE exists', async () => {
    const keys = await ds.query(`SELECT p.code, p.supported_scopes AS scopes, p.admin_only AS "adminOnly",
        (SELECT v.code FROM permissions v WHERE v.module = p.module AND v.sort_order < p.sort_order ORDER BY v.sort_order DESC LIMIT 1) AS after
      FROM permissions p WHERE p.code LIKE '%.VIEW_PRICE' ORDER BY p.code COLLATE "C"`);
    expect(keys).toEqual(['GI', 'GR', 'GRR', 'INVENTORY', 'PO', 'PR'].sort().map(t => ({ code: `${t}.VIEW_PRICE`, scopes: [], adminOnly: false, after: `${t}.VIEW` })));
    const [{ missing }] = await ds.query(`SELECT count(*)::int AS missing FROM permissions p WHERE p.code LIKE '%.VIEW_PRICE'
      AND NOT EXISTS (SELECT 1 FROM role_permissions rp JOIN roles r ON r.id = rp.role_id AND r.is_system WHERE rp.permission_id = p.id)`);
    expect(missing).toBe(0);
    const expected = [
      ...Object.entries(PRICE_DEFAULTS).flatMap(([r, list]) => list.map(permission => ({ role: r, permission }))),
      ...['CHIEF_ACCOUNTANT', 'COO', 'PURCHASING', 'WAREHOUSE_MANAGER'].flatMap(role => ['INVENTORY.VIEW_PRICE', 'GI.VIEW_PRICE'].map(permission => ({ role, permission }))),
    ]
      .sort((a, b) => a.role < b.role ? -1 : a.role > b.role ? 1 : a.permission < b.permission ? -1 : 1);
    expect(await priceGrants()).toEqual(expected);
  });

  it('I-PRC-11: migration P2 grants defaults and VIEW_PRICE to every CREATE holder, keeps scopes, is idempotent; down stops on Admin grants', async () => {
    const name = 'PriceAuthorization1735948800000';
    const previous = (await migrationNames(name)).before.at(-1)!;
    await revertTo(ds, name);
    await ds.undoLastMigration();
    expect(await ds.query(`SELECT 1 FROM permissions WHERE code LIKE '%.VIEW_PRICE'`)).toEqual([]);
    expect((await ds.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1'))[0].name).toBe(previous);
    const customPr = await legacyRole([['PR.CREATE', ['CREATOR']], ['PR.VIEW', ['CREATOR']]]);
    const customPo = await legacyRole([['PO.CREATE', ['CREATOR']]]);
    const scopes = () => ds.query(`SELECT role_id, permission_id, scope_type FROM role_permission_scopes
      WHERE permission_id NOT IN (SELECT id FROM permissions WHERE module = 'OUTBOUND'
        OR code IN ('GRR.REASSIGN', 'GRR.DOSSIER_MANAGE', 'GR.REASSIGN', 'GR.DOSSIER_MANAGE')) ORDER BY 1, 2, 3`);
    const before = await scopes();
    const version = async (id: number) => (await ds.query('SELECT version FROM roles WHERE id = $1', [id]))[0].version as number;
    const versions = [await version(customPr), await version(customPo)];

    await ds.runMigrations();
    const after = await priceGrants();
    const codes = await ds.query('SELECT id, code FROM roles WHERE id = ANY($1) ORDER BY id', [[customPr, customPo]]);
    expect(after).toEqual(expect.arrayContaining([{ role: codes[0].code, permission: 'PR.VIEW_PRICE' }, { role: codes[1].code, permission: 'PO.VIEW_PRICE' }]));
    expect(after.filter((g: { role: string }) => g.role.startsWith('PRC_LEGACY'))).toHaveLength(2);
    expect(await scopes()).toEqual(before);
    expect([await version(customPr), await version(customPo)]).toEqual([versions[0] + 1, versions[1] + 1]);

    // Re-run (down accepts dependency grants of a CREATE still held): same grants.
    await revertTo(ds, name);
    await ds.undoLastMigration();
    await ds.runMigrations();
    expect(await priceGrants()).toEqual(after);

    // An Admin grant beyond defaults/dependencies would be lost: down stops, nothing changes.
    await ds.query(`INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p
      WHERE r.code = 'WAREHOUSE_STAFF' AND p.code = 'GR.VIEW_PRICE'`);
    await revertTo(ds, name);
    await expect(ds.undoLastMigration()).rejects.toThrow(/P2 down stopped: administered grant WAREHOUSE_STAFF>GR.VIEW_PRICE/);
    await ds.query(`DELETE FROM role_permissions rp USING roles r, permissions p WHERE rp.role_id = r.id AND rp.permission_id = p.id
      AND r.code = 'WAREHOUSE_STAFF' AND p.code = 'GR.VIEW_PRICE'`);
    await ds.runMigrations(); // later migrations (INV2.6c/d) back for the following cases
  });

  it('I-PRC-05/12: Role Management rejects CREATE without its VIEW_PRICE; GRR/GR.CREATE and a lone VIEW_PRICE need nothing', async () => {
    const reject = async (permissions: string[], scopes: Record<string, string[]>) => {
      const res = await role(permissions, scopes).expect(422);
      expect(res.body.code).toBe('PERMISSION_DEPENDENCY_MISSING');
    };
    const roles = async () => (await ds.query('SELECT count(*)::int AS n FROM roles'))[0].n;
    const count = await roles();
    await reject(['PR.CREATE', 'PR.VIEW'], { 'PR.CREATE': ['CREATOR'], 'PR.VIEW': ['CREATOR'] });
    await reject(['PO.CREATE', 'PO.VIEW', 'PR.VIEW_PRICE'], { 'PO.CREATE': ['CREATOR'], 'PO.VIEW': ['CREATOR'] });
    expect(await roles()).toBe(count);
    await role(['PR.CREATE', 'PR.VIEW_PRICE'], { 'PR.CREATE': ['CREATOR'] }).expect(201);
    await role(['GRR.CREATE', 'GR.CREATE'], { 'GRR.CREATE': ['CREATOR'], 'GR.CREATE': ['CREATOR'] }).expect(201);
    const director = (await role(['PO.VIEW_PRICE']).expect(201)).body.id;
    // Update path: removing VIEW_PRICE from a role holding CREATE is refused too.
    const detail = (await get(admin, `/admin/roles/${director}`).expect(200)).body;
    const res = await http().put(`/admin/roles/${director}`).set(as(admin)).send({ name: detail.name, version: detail.version,
      permissions: ['PO.CREATE'], scopes: { 'PO.CREATE': ['CREATOR'] }, userIds: [] });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('PERMISSION_DEPENDENCY_MISSING');
  });

  it('I-PRC-01/04/08/09: PO and PR reads follow the reader\'s VIEW_PRICE; approver without it approves; history holds no price', async () => {
    const { id, pr } = await newPo();
    const blind = await reader(['PO.VIEW'], { 'PO.VIEW': ['ALL'] });
    const priced = await reader(['PO.VIEW', 'PO.VIEW_PRICE'], { 'PO.VIEW': ['ALL'] }); // no PR.VIEW, no PR.VIEW_PRICE

    const blindDetail = (await get(blind.token, `/purchase-orders/${id}`).expect(200)).body;
    expect(priceKeys(blindDetail)).toEqual([]);
    expect(blindDetail.canViewPrice).toBe(false);
    expect(blindDetail.lines.flatMap(priceKeys)).toEqual([]);
    expect(blindDetail).toMatchObject({ supplierName: expect.any(String) });
    expect(blindDetail.lines[0]).toMatchObject({ quantity: expect.anything(), partNumber: 'PN-PRC' });
    const blindPage = (await get(blind.token, '/purchase-orders/list').expect(200)).body.items.find((row: { id: number }) => row.id === id);
    expect(priceKeys(blindPage)).toEqual([]);

    const pricedDetail = (await get(priced.token, `/purchase-orders/${id}`).expect(200)).body;
    expect(pricedDetail.canViewPrice).toBe(true);
    expect(pricedDetail.lines[0]).toMatchObject({ unitPrice: '90', approvedUnitPrice: '100', total: expect.anything() });
    expect((await get(priced.token, '/purchase-orders/list').expect(200)).body.items.find((row: { id: number }) => row.id === id).total).toBeDefined();
    await get(priced.token, `/purchase-requisitions/${pr}`).expect(403); // PO.VIEW_PRICE never opens the PR

    // I-PRC-08: the seeded approver (Người phê duyệt) has no PO.VIEW_PRICE, reads without price and decides as before.
    await completePo(app, ds, admin, approver, approverId, id);
    const approverView = (await get(approver, `/purchase-orders/${id}`).expect(200)).body;
    expect(approverView.approvalStatus).toBe('DONE');
    expect(priceKeys(approverView)).toEqual([]);

    // I-PRC-09: activity metadata of PR and PO carries no price key.
    const metadata: { metadata: object }[] = await ds.query(`SELECT metadata FROM approval_histories
      WHERE metadata IS NOT NULL AND ((document_type = 'PO' AND document_id = $1) OR (document_type = 'PR' AND document_id = $2))`, [id, pr]);
    expect(JSON.stringify(metadata)).not.toMatch(/price|tax|rate|total|amount|exchange/i);
    const history = (await get(blind.token, `/purchase-orders/${id}/history`).expect(200)).body;
    expect(JSON.stringify(history)).not.toMatch(/"(unitPrice|taxRate|total|exchangeRate)"/);
  });

  it('PR list and detail hide price without PR.VIEW_PRICE; I-PRC-13 VIEW_PRICE alone reads nothing', async () => {
    const { pr } = await donePr();
    const blind = await reader(['PR.VIEW'], { 'PR.VIEW': ['ALL'] });
    const detail = (await get(blind.token, `/purchase-requisitions/${pr}`).expect(200)).body;
    expect(detail.canViewPrice).toBe(false);
    expect(priceKeys(detail)).toEqual([]);
    expect(detail.lines.flatMap(priceKeys)).toEqual([]);
    await get(blind.token, '/purchase-requisitions?page=1&sort=currencyCode').expect(400);
    const page = (await get(blind.token, '/purchase-requisitions?page=1').expect(200)).body.items.find((row: { id: number }) => row.id === pr);
    expect(priceKeys(page)).toEqual([]);
    const plain = (await get(blind.token, '/purchase-requisitions').expect(200)).body.find((row: { id: number }) => row.id === pr);
    expect(priceKeys(plain)).toEqual([]);
    const own = (await get(admin, `/purchase-requisitions/${pr}`).expect(200)).body;
    expect(own).toMatchObject({ canViewPrice: true, total: expect.anything(), exchangeRate: expect.anything(), currencyCode: 'VND' });
    await get(admin, '/purchase-requisitions?page=1&sort=currencyCode').expect(200);

    const chief = await login(app, 'chief-accountant', 'role-users-test'); // holds PR.VIEW_PRICE, not PR.VIEW
    await get(chief, '/purchase-requisitions').expect(403);
    await get(chief, `/purchase-requisitions/${pr}`).expect(403);
  });

  it('I-PRC-02: sort/filter on price fields is rejected for PR and PO lists', async () => {
    const blind = await reader(['PO.VIEW', 'PR.VIEW'], { 'PO.VIEW': ['ALL'], 'PR.VIEW': ['ALL'] });
    await get(blind.token, '/purchase-requisitions?page=1&sort=total').expect(400);
    await get(blind.token, '/purchase-orders/list?sort=total').expect(400);
    await get(blind.token, '/purchase-orders/list?total=1').expect(400);
  });

  it('I-PRC-03: VIEW_PRICE outside PO.VIEW scope keeps 404', async () => {
    const { id } = await newPo();
    const outside = await reader(['PO.VIEW', 'PO.VIEW_PRICE'], { 'PO.VIEW': ['CREATOR'] });
    await get(outside.token, `/purchase-orders/${id}`).expect(403);
  });

  it('I-PRC-06: a legacy role with CREATE but no VIEW_PRICE gets 403 on PR/PO writes and nothing is written', async () => {
    const { line } = await donePr();
    const legacy = await employee([await legacyRole([['PO.CREATE', ['CREATOR']], ['PO.VIEW', ['ALL']], ['PR.CREATE', ['CREATOR']], ['PR.VIEW', ['ALL']]])]);
    const count = async () => (await ds.query('SELECT (SELECT count(*) FROM purchase_orders) + (SELECT count(*) FROM purchase_requisitions) AS n'))[0].n;
    const n = await count();
    await post(legacy.token, '/purchase-orders', { supplierId: prFixturePrice.supplierId, lines: [{ sourceLineId: line, quantity: 1 }] }).expect(403);
    await get(legacy.token, '/purchase-needs').expect(403);
    await post(legacy.token, '/purchase-requisitions', { salesContractId: 1, name: 'x', lines: [] }).expect(403);
    expect(await count()).toBe(n);

    // G2 (BA 10/12/2026): workflow actions, dossier and notes need no VIEW_PRICE. A PO of this creator (legacy data) is
    // submitted and recalled; reading it still hides the price.
    const { id } = await newPo();
    await ds.query('UPDATE purchase_orders SET created_by = $2 WHERE id = $1', [id, legacy.id]);
    await post(legacy.token, `/purchase-orders/${id}/submit`, { ...await poContext(ds, id), approverId }).expect(204);
    await post(legacy.token, `/purchase-orders/${id}/recall`, { ...await poContext(ds, id), reason: 'G2' }).expect(204);
    await post(legacy.token, `/purchase-orders/${id}/notes`, { body: 'G2 note' }).expect(204);
    await get(legacy.token, `/purchase-orders/${id}/dossier`).expect(200);
    expect(priceKeys((await get(legacy.token, `/purchase-orders/${id}`).expect(200)).body)).toEqual([]);
    await patch(legacy.token, `/purchase-orders/${id}`, { version: (await poContext(ds, id)).version, supplierId: prFixturePrice.supplierId, lines: [] }).expect(403);
  });

  it('I-PRC-07: editing quantity without price fields keeps the stored price and recomputes totals', async () => {
    const { id } = await newPo(2);
    const before = (await get(admin, `/purchase-orders/${id}`).expect(200)).body;
    const [line] = before.lines;
    await patch(admin, `/purchase-orders/${id}`, { version: before.version, supplierId: prFixturePrice.supplierId,
      lines: [{ id: line.id, sourceLineId: line.sourceLineId, quantity: 4 }] }).expect(204);
    const after = (await get(admin, `/purchase-orders/${id}`).expect(200)).body;
    expect(after.lines[0]).toMatchObject({ unitPrice: '90', taxRateId: line.taxRateId });
    expect(Number(after.lines[0].subtotal)).toBe(Number(line.subtotal) * 2);
  });
  it('INV5.5 J-AU-09: GI.VIEW_PRICE migration is additive and idempotent; down stops on an Admin grant, then reverts cleanly', async () => {
    const name = 'GoodsIssueViewPrice1737158400000';
    const holders = () => ds.query(`SELECT r.code FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
      WHERE p.code = 'GI.VIEW_PRICE' AND NOT r.is_system ORDER BY r.code COLLATE "C"`).then((rows: { code: string }[]) => rows.map(r => r.code));
    await revertTo(ds, name);
    expect(await holders()).toEqual(['CHIEF_ACCOUNTANT', 'COO', 'PURCHASING', 'WAREHOUSE_MANAGER']);
    const [{ id: role }] = await ds.query(`INSERT INTO roles (code, name) VALUES ('INV55_CUSTOM', 'Custom') RETURNING id`);
    await ds.query(`INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE code = 'GI.VIEW_PRICE'`, [role]);
    await expect(ds.undoLastMigration()).rejects.toThrow(/administered grant for INV55_CUSTOM/);
    expect(await holders()).toContain('INV55_CUSTOM'); // nothing removed
    await ds.query('DELETE FROM role_permissions WHERE role_id = $1', [role]);
    await ds.query('DELETE FROM roles WHERE id = $1', [role]);
    await ds.undoLastMigration();
    expect(await ds.query(`SELECT 1 FROM permissions WHERE code = 'GI.VIEW_PRICE'`)).toEqual([]);
    expect((await ds.runMigrations()).map(m => m.name)[0]).toBe(name); // later migrations (e.g. InboundDescription) rerun after it
    await new (await import('./database/migrations/1737158400000-GoodsIssueViewPrice')).GoodsIssueViewPrice1737158400000().up(ds.createQueryRunner());
    expect(await holders()).toEqual(['CHIEF_ACCOUNTANT', 'COO', 'PURCHASING', 'WAREHOUSE_MANAGER']); // rerun adds nothing
  });
});
