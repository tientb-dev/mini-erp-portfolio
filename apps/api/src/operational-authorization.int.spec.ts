import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { bootTestApp, login, PCS_UOM_ID as pcs, pricedPr, pmAssignment, includeAssignmentCandidate, attachContractFile, scBody, activateContract, withPriceDependencies } from './test-utils';

jest.setTimeout(60_000);
const PW = 'initial passphrase 1';
const VIEW = 'PR.VIEW';
const CREATE = 'PR.CREATE';

/** AO2 operational authorization regression: AO2.1 scope change, AO2.2 transfer, AO2.5 responsible Sales + PM on one HĐ. */
describe('AO2 operational authorization (PostgreSQL, HTTP)', () => {
  let app: INestApplication; let ds: DataSource; let admin: string;
  let titleId: number; let customerId: number; let productId: number; let seq = 0;
  const http = () => request(app.getHttpServer());
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const get = (t: string, url: string) => http().get(url).set(as(t));
  const post = (t: string, url: string, body: object = {}) => http().post(url).set(as(t)).send(body);
  const put = (t: string, url: string, body: object) => http().put(url).set(as(t)).send(body);
  const unit = async (parentId?: number) => (await post(admin, '/admin/org-units', { code: `AO2-${++seq}`, name: `AO2 unit ${seq}`, parentId }).expect(201)).body.id as number;
  const role = async (permissions: string[], scopes: Record<string, string[]>) =>
    (await post(admin, '/admin/roles', { code: `AO2_${++seq}`, name: `AO2 role ${seq}`, permissions: withPriceDependencies(permissions), scopes, userIds: [] }).expect(201)).body.id as number;
  const employee = async (roleIds: number[], units: number[] = []) => {
    const i = ++seq;
    const res = await post(admin, '/admin/users', { profile: { employeeCode: `AO2-${i}`, fullName: `AO2 employee ${i}` },
      account: { username: `ao2-${i}`, initialPassword: PW }, roleIds,
      memberships: units.map((orgUnitId, k) => ({ orgUnitId, jobTitleId: titleId, isPrimary: k === 0 })) });
    expect(res.status).toBe(201);
    await ds.query('UPDATE users SET must_change_password = false WHERE id = $1', [res.body.id]);
    return { id: res.body.id as number, token: await login(app, `ao2-${i}`, PW) };
  };
  const contract = async (salesId: number) => {
    await includeAssignmentCandidate(ds, 'SALES', salesId);
    const sc = (await post(admin, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: salesId,
      lines: [{ itemCode: 'A', itemName: 'A', unitOfMeasureId: pcs, quantity: 50 }] })).expect(201)).body.id as number;
    await attachContractFile(ds, sc);
    await activateContract(app, ds, admin, sc);
    return { sc, lineId: (await get(admin, `/sales-contracts/${sc}`).expect(200)).body.lines[0].id as number };
  };
  const prBody = (sc: number, lineId: number, extra: object = {}) =>
    ({ ...pricedPr({ salesContractId: sc, lines: [{ salesContractLineId: lineId, productId, quantity: 1 }] }), ...extra });
  const ids = (rows: { id: number }[]) => rows.map(r => r.id).sort((a, b) => a - b);
  const list = async (t: string, q = '') => ids((await get(t, `/purchase-requisitions?page=1&size=100${q}`).expect(200)).body.items);

  beforeAll(async () => {
    ({ app, ds } = await bootTestApp());
    admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    titleId = (await post(admin, '/admin/job-titles', { code: 'TAO2', name: 'Title AO2' }).expect(201)).body.id;
    customerId = (await post(admin, '/customers', { code: 'CAO2', name: 'AO2 customer' }).expect(201)).body.id;
    productId = (await post(admin, '/products', { brandId: 1, partNumber: 'PN-AO2', name: 'Switch', unitOfMeasureId: pcs, isSerialTracked: false }).expect(201)).body.id;
  }, 120_000);
  afterAll(async () => app?.close());

  it('AO2.5: responsible Sales and PM each create a PR; RESPONSIBLE lets both see both, list = HĐ tab = detail', async () => {
    const r = await role(['SALES_CONTRACT.CREATE', 'SALES_CONTRACT.VIEW', VIEW, CREATE],
      { 'SALES_CONTRACT.CREATE': ['CREATOR', 'RESPONSIBLE'], 'SALES_CONTRACT.VIEW': ['RESPONSIBLE'], [VIEW]: ['RESPONSIBLE'], [CREATE]: ['CREATOR'] });
    const sales = await employee([r]);
    const pm = await employee([r]);
    const outsider = await employee([r]);
    const { sc, lineId } = await contract(sales.id);
    await includeAssignmentCandidate(ds, 'PM', pm.id);
    await put(admin, `/sales-contracts/${sc}/responsible-pm`, await pmAssignment(ds, sc, pm.id)).expect(204);
    const prS = (await post(sales.token, '/purchase-requisitions', prBody(sc, lineId, { route: 'SALES' })).expect(201)).body.id as number;
    const prP = (await post(pm.token, '/purchase-requisitions', prBody(sc, lineId, { route: 'PM' })).expect(201)).body.id as number;
    const both = [prS, prP].sort((a, b) => a - b);
    for (const u of [sales, pm]) {
      expect(await list(u.token)).toEqual(both);
      expect(await list(u.token, `&salesContractId=${sc}`)).toEqual(both); // HĐ tab endpoint
      for (const id of both) await get(u.token, `/purchase-requisitions/${id}`).expect(200);
    }
    expect(await list(outsider.token)).toEqual([]);
    await get(outsider.token, `/purchase-requisitions/${prS}`).expect(404);
  });

  it('AO2.1 + AO2.2: role scope change and employee transfer take effect on the next request; no role is granted by unit', async () => {
    const root = await unit();
    const ua = await unit(root); const ub = await unit();
    const writer = await role(['SALES_CONTRACT.CREATE', 'SALES_CONTRACT.VIEW', VIEW, CREATE],
      { 'SALES_CONTRACT.CREATE': ['CREATOR', 'RESPONSIBLE'], 'SALES_CONTRACT.VIEW': ['RESPONSIBLE'], [VIEW]: ['CREATOR'], [CREATE]: ['CREATOR'] });
    const mk = async (u: { id: number; token: string }) => {
      const { sc, lineId } = await contract(u.id);
      return (await post(u.token, '/purchase-requisitions', prBody(sc, lineId)).expect(201)).body.id as number;
    };
    const prA = await mk(await employee([writer], [ua]));
    const prB = await mk(await employee([writer], [ub]));
    const viewRole = await role([VIEW], { [VIEW]: ['ORG_UNIT'] });
    const v = await employee([viewRole], [ua]);
    const mine = async () => (await list(v.token)).filter(id => [prA, prB].includes(id));
    expect(await mine()).toEqual([prA]);

    // AO2.1: scope ORG_UNIT → ALL → revoke permission, via the Role admin API.
    const edit = async (body: object) => {
      const d = (await get(admin, `/admin/roles/${viewRole}`).expect(200)).body;
      await put(admin, `/admin/roles/${viewRole}`, { name: d.name, description: d.description, permissions: d.permissions, scopes: d.scopes,
        userIds: d.users.map((x: { id: number }) => x.id), version: d.version, ...body }).expect(204);
    };
    await edit({ scopes: { [VIEW]: ['ALL'] } });
    expect(await mine()).toEqual([prA, prB].sort((x, y) => x - y));
    await edit({ permissions: [], scopes: {} });
    await get(v.token, '/purchase-requisitions').expect(403);
    await edit({ permissions: [VIEW], scopes: { [VIEW]: ['ORG_UNIT'] } });
    expect(await mine()).toEqual([prA]);

    // AO2.2: transfer ua → ub through the User save. Roles unchanged; ORG_UNIT follows the new unit.
    const save = async (body: object) => {
      const d = (await get(admin, `/admin/users/${v.id}`).expect(200)).body;
      return put(admin, `/admin/users/${v.id}`, { profile: { fullName: d.fullName, email: d.email, phone: d.phone }, version: d.version, ...body });
    };
    const rolesBefore = (await ds.query('SELECT role_id FROM user_roles WHERE user_id = $1 ORDER BY 1', [v.id]));
    expect((await save({ memberships: [{ orgUnitId: ub, jobTitleId: titleId, isPrimary: true }] })).status).toBeLessThan(300);
    expect(await mine()).toEqual([prB]);
    await get(v.token, `/purchase-requisitions/${prA}`).expect(404);
    expect(await ds.query('SELECT role_id FROM user_roles WHERE user_id = $1 ORDER BY 1', [v.id])).toEqual(rolesBefore);
    // ORG_UNIT_TREE: transfer to the parent unit covers the child (ua) but not ub.
    await edit({ scopes: { [VIEW]: ['ORG_UNIT_TREE'] } });
    expect((await save({ memberships: [{ orgUnitId: root, jobTitleId: titleId, isPrimary: true }] })).status).toBeLessThan(300);
    expect(await mine()).toEqual([prA]);
    // ORG_UNIT (direct only) at the parent sees nothing.
    await edit({ scopes: { [VIEW]: ['ORG_UNIT'] } });
    expect(await mine()).toEqual([]);
    // Document owner is immutable after the creator's transfer (no backfill).
    expect((await ds.query('SELECT owner_org_unit_id o FROM purchase_requisitions WHERE id = $1', [prA]))[0].o).toBe(ua);
  });
});
