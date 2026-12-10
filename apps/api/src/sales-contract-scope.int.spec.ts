import { scBody, activateContract, withPriceDependencies } from './test-utils';
import { holdLock, waitForBlockedBackend } from './oa3-test-locks';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { bootTestApp, includeAssignmentCandidate, login, PCS_UOM_ID as pcs, attachContractFile, scSaveBody } from './test-utils';

const PW = 'initial passphrase 1';
const VIEW = 'SALES_CONTRACT.VIEW';
const CREATE = 'SALES_CONTRACT.CREATE';

/** OA3.3a: SALES_CONTRACT.VIEW/CREATE scope on HĐ endpoints, owner unit, H-01, prospective scope, PR source picker. */
describe('Sales contract data scope OA3.3a (PostgreSQL)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let admin: string;
  let titleId: number;
  let customerId: number;
  let seq = 0;
  const http = () => request(app.getHttpServer());
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const get = (t: string, url: string) => http().get(url).set(as(t));
  const post = (t: string, url: string, body: object = {}) => http().post(url).set(as(t)).send(body);
  /** OA6.5a: users by token, so a created HĐ defaults to its creator as responsible Sales (required since Phase 5.2.3). */
  const ids = new Map<string, number>();
  /** Edit-page save as `t`; the body is the saved contract (read as admin) with `changes`. */
  /** Not a thenable (an async helper would resolve the supertest request): `.expect(status)` or `.response()`. */
  const save = (t: string, id: number, changes: Record<string, unknown> = {}) => {
    const response = async () => http().put(`/sales-contracts/${id}`).set(as(t)).send(await scSaveBody(app, admin, id, changes));
    return { response, expect: async (status: number) => { const r = await response(); expect(r.status).toBe(status); return r; } };
  };
  const savedLines = async (id: number) => (await scSaveBody(app, admin, id)).lines as Record<string, unknown>[];
  const line = { itemCode: 'X', itemName: 'Item', unitOfMeasureId: pcs, quantity: 1 };

  const unit = async (parentId?: number) => {
    const i = ++seq;
    return (await post(admin, '/admin/org-units', { code: `S33-${i}`, name: `Unit ${i}`, parentId }).expect(201)).body.id as number;
  };
  const role = async (permissions: string[], scopes: Record<string, string[]>) => {
    const i = ++seq;
    return (await post(admin, '/admin/roles', { code: `R33_${i}`, name: `Role ${i}`, permissions: withPriceDependencies(permissions), scopes, userIds: [] }).expect(201)).body.id as number;
  };
  /** Employee with an account; first unit is primary. Returns id and token. */
  const employee = async (roleIds: number[], units: number[] = []) => {
    const i = ++seq;
    const res = await post(admin, '/admin/users', {
      profile: { employeeCode: `E33-${i}`, fullName: `Employee ${i}` }, account: { username: `u33-${i}`, initialPassword: PW }, roleIds,
      memberships: units.map((orgUnitId, k) => ({ orgUnitId, jobTitleId: titleId, isPrimary: k === 0 })) });
    expect(res.status).toBe(201);
    await ds.query('UPDATE users SET must_change_password = false WHERE id = $1', [res.body.id]);
    await includeAssignmentCandidate(ds, 'SALES', res.body.id);
    const token = await login(app, `u33-${i}`, PW);
    ids.set(token, res.body.id);
    return { id: res.body.id as number, token };
  };
  const create = (t: string, body: object = {}) => post(t, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: ids.get(t), lines: [line], ...body }));
  const detail = async (id: number) => (await get(admin, `/sales-contracts/${id}`).expect(200)).body;
  const owner = async (id: number) => (await ds.query('SELECT owner_org_unit_id AS o FROM sales_contracts WHERE id = $1', [id]))[0].o as number | null;

  beforeAll(async () => {
    ({ app, ds } = await bootTestApp());
    admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    ids.set(admin, (await ds.query('SELECT id FROM users WHERE username = $1', [process.env.SEED_ADMIN_USERNAME]))[0].id);
    titleId = (await post(admin, '/admin/job-titles', { code: 'T33', name: 'Title 33' }).expect(201)).body.id;
    customerId = (await post(admin, '/customers', { code: 'C33', name: 'Scope customer' }).expect(201)).body.id;
  }, 120_000);
  afterAll(async () => app?.close());

  it('sets the owner unit at creation from valid memberships, NULL without membership, immutable afterwards', async () => {
    const [a, b, c] = [await unit(), await unit(), await unit()];
    const creatorRole = await role([VIEW, CREATE], { [VIEW]: ['CREATOR'], [CREATE]: ['CREATOR'] });
    const multi = await employee([creatorRole], [a, b]);
    const none = await employee([creatorRole]);

    const primary = (await create(multi.token).expect(201)).body.id;
    expect(await owner(primary)).toBe(a);
    const chosen = (await create(multi.token, { ownerOrgUnitId: b }).expect(201)).body.id;
    expect(await owner(chosen)).toBe(b);
    expect((await get(multi.token, `/sales-contracts/${chosen}`).expect(200)).body.ownerOrgUnitId).toBe(b);
    for (const ownerOrgUnitId of [c, null]) {
      expect((await create(multi.token, { ownerOrgUnitId }).expect(422)).body.code).toBe('OWNER_ORG_UNIT_INVALID');
    }

    const orphan = (await create(none.token).expect(201)).body.id;
    expect(await owner(orphan)).toBeNull();
    expect((await create(none.token, { ownerOrgUnitId: a }).expect(422)).body.code).toBe('OWNER_ORG_UNIT_INVALID');

    // Immutable: the save does not accept the field; membership changes do not move existing contracts (no backfill).
    await (await save(multi.token, primary, { ownerOrgUnitId: b })).expect(400);
    await (await save(multi.token, primary)).expect(204);
    expect(await owner(primary)).toBe(a);
  });

  it('List/COUNT, Detail and Lines agree for every supported scope; NULL owner never matches O/T; no VIEW → 403, outside → 403', async () => {
    const root = await unit();
    const child = await unit(root);
    const other = await unit();
    const writer = await role([VIEW, CREATE], { [VIEW]: ['CREATOR'], [CREATE]: ['CREATOR'] });
    const inChild = await employee([writer], [child]);
    const inOther = await employee([writer], [other]);
    const noUnit = await employee([writer]);
    const respTarget = await employee([await role([VIEW], { [VIEW]: ['RESPONSIBLE'] })]);
    const docs = {
      child: (await create(inChild.token).expect(201)).body.id as number,
      other: (await create(inOther.token).expect(201)).body.id as number,
      orphan: (await create(noUnit.token).expect(201)).body.id as number,
    };
    // Responsible Sales on a contract created by someone else (set by SQL: fixture only).
    await ds.query('UPDATE sales_contracts SET responsible_sales_user_id = $2 WHERE id = $1', [docs.other, respTarget.id]);
    const mine = [docs.child, docs.other, docs.orphan];

    const viewer = async (scopes: string[], units: number[] = []) => employee([await role([VIEW], { [VIEW]: scopes })], units);
    const cases: [string, { token: string }, number[]][] = [
      ['CREATOR', inChild, [docs.child]],
      ['RESPONSIBLE', respTarget, [docs.other]],
      ['ORG_UNIT child', await viewer(['ORG_UNIT'], [child]), [docs.child]],
      ['ORG_UNIT root (no descendants)', await viewer(['ORG_UNIT'], [root]), []],
      ['ORG_UNIT_TREE root', await viewer(['ORG_UNIT_TREE'], [root]), [docs.child]],
      ['ORG_UNIT_TREE without membership', await viewer(['ORG_UNIT_TREE']), []],
      ['union ORG_UNIT other + RESPONSIBLE', await employee([await role([VIEW], { [VIEW]: ['ORG_UNIT'] }), await role([VIEW], { [VIEW]: ['RESPONSIBLE'] })], [other]), [docs.other]],
      ['ALL', await viewer(['ALL']), mine],
    ];
    for (const [name, u, expected] of cases) {
      const paged = (await get(u.token, '/sales-contracts?page=1&pageSize=100').expect(200)).body;
      const ids = paged.items.map((r: { id: number }) => r.id).filter((id: number) => mine.includes(id)).sort((x: number, y: number) => x - y);
      expect([name, ids]).toEqual([name, [...expected].sort((x, y) => x - y)]);
      expect(paged.total).toBe(paged.items.length);
      const plain = (await get(u.token, '/sales-contracts').expect(200)).body.map((r: { id: number }) => r.id).filter((id: number) => mine.includes(id)).sort((x: number, y: number) => x - y);
      expect([name, plain]).toEqual([name, ids]);
      for (const id of mine) {
        const code = expected.includes(id) ? 200 : 403;
        await get(u.token, `/sales-contracts/${id}`).expect(code);
        await get(u.token, `/sales-contracts/${id}/lines`).expect(code);
      }
    }

    // No VIEW → 403 everywhere; grant without scope rows (fail-closed) → empty list, 403.
    const noView = await employee([await role(['PO.VIEW'], { 'PO.VIEW': ['ALL'] })]);
    await get(noView.token, '/sales-contracts').expect(403);
    await get(noView.token, `/sales-contracts/${docs.child}`).expect(403);
    await get(noView.token, `/sales-contracts/${docs.child}/lines`).expect(403);
    const emptyRole = await role(['PO.VIEW'], { 'PO.VIEW': ['ALL'] });
    await ds.query(`INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE code = $2`, [emptyRole, VIEW]);
    const empty = await employee([emptyRole]);
    expect((await get(empty.token, '/sales-contracts?page=1').expect(200)).body).toEqual({ items: [], total: 0 });
    await get(empty.token, `/sales-contracts/${docs.child}`).expect(403);
    await get(empty.token, '/sales-contracts/999999').expect(404);
  });

  it('H-01: DRAFT actions need VIEW + CREATE scope and creator or responsible Sales; ADMIN has no bypass', async () => {
    const u = await unit();
    const elsewhere = await unit();
    const orgWriter = await role([VIEW, CREATE], { [VIEW]: ['ORG_UNIT'], [CREATE]: ['ORG_UNIT'] });
    const creator = await employee([orgWriter], [u]);
    const colleague = await employee([orgWriter], [u]);
    const outsider = await employee([orgWriter], [elsewhere]);
    const viewOnly = await employee([await role([VIEW, CREATE], { [VIEW]: ['ORG_UNIT'], [CREATE]: ['CREATOR'] })], [u]);
    const sc = (await create(creator.token).expect(201)).body.id as number;
    const v = async () => (await detail(sc)).version as number;

    const attempts = async (t: string, status: number, code?: string) => {
      const version = await v();
      const results = [
        await save(t, sc).response(),
        await save(t, sc, { lines: [...await savedLines(sc), { ...line, itemCode: 'Z' }] }).response(),
        await save(t, sc, { lines: [] }).response(),
        await save(t, sc, { intent: 'ACTIVATE' }).response(),
        await post(t, `/sales-contracts/${sc}/cancel`, { version, reason: "x" }),
      ];
      for (const r of results) {
        expect(r.status).toBe(status);
        if (code) expect(r.body.code).toBe(code);
      }
    };
    await attempts(outsider.token, 403); // outside VIEW scope: 403 (COMMON-DOC-REF-001)
    await attempts(viewOnly.token, 403); // VIEW ok, CREATE scope does not match
    await attempts(colleague.token, 403, 'SALES_CONTRACT_NOT_OWNER'); // scope ok, Business Rule fails
    await attempts(admin, 403, 'SALES_CONTRACT_NOT_OWNER'); // ADMIN ALL, no Business Rule bypass
    await http().put('/sales-contracts/999999').set(as(colleague.token)).send(await scSaveBody(app, admin, sc)).expect(404);
    expect((await detail(sc)).lines).toHaveLength(1);

    // The responsible Sales may act once assigned (same unit, so the colleague keeps scope after the change).
    await (await save(creator.token, sc, { responsibleSalesUserId: colleague.id })).expect(204);
    await (await save(colleague.token, sc, { lines: [...await savedLines(sc), { ...line, itemCode: 'Y' }] })).expect(204);
    await attachContractFile(ds, sc);
    await activateContract(app, ds, colleague.token, sc);
    // ACTIVE: cancel needs scope only (H-01 is a DRAFT rule); outside scope still 403.
    await post(outsider.token, `/sales-contracts/${sc}/cancel`, { version: await v(), reason: "Customer withdrew" }).expect(403);
    await post(viewOnly.token, `/sales-contracts/${sc}/cancel`, { version: await v(), reason: "Customer withdrew" }).expect(403);
    // F01: only the creator/responsible condition is waived; status rules stay (PR/GIR in use: procurement.int.spec).
    await (await save(creator.token, sc)).expect(409); // ACTIVE stays locked
    await post(admin, `/sales-contracts/${sc}/cancel`, { version: await v(), reason: "Customer withdrew" }).expect(204); // in scope, not owner
    expect((await post(creator.token, `/sales-contracts/${sc}/cancel`, { version: await v(), reason: "Customer withdrew" }).expect(409)).body.code).toBe('INVALID_STATUS');
  });

  it('checks scope on the projected state: CREATE and responsible changes that would lose access are rejected', async () => {
    const respRole = await role([VIEW, CREATE], { [VIEW]: ['RESPONSIBLE'], [CREATE]: ['RESPONSIBLE'] });
    const resp = await employee([respRole]);
    const peer = await employee([respRole]);
    // CREATE: only a contract the creator will be responsible for matches RESPONSIBLE.
    await create(resp.token, { responsibleSalesUserId: peer.id }).expect(403);
    const sc = (await create(resp.token, { responsibleSalesUserId: resp.id }).expect(201)).body.id as number;
    const before = await detail(sc);
    const res = await (await save(resp.token, sc, { responsibleSalesUserId: peer.id })).expect(403);
    expect(res.body.code).toBe('SCOPE_WOULD_BE_LOST');
    expect(await detail(sc)).toMatchObject({ version: before.version, responsibleSalesUserId: resp.id });

    // CREATOR scope keeps access after handing the contract to someone else.
    const creatorScoped = await employee([await role([VIEW, CREATE], { [VIEW]: ['CREATOR'], [CREATE]: ['CREATOR'] })]);
    const own = (await create(creatorScoped.token, { responsibleSalesUserId: creatorScoped.id }).expect(201)).body.id as number;
    await (await save(creatorScoped.token, own, { responsibleSalesUserId: peer.id })).expect(204);
    expect((await detail(own)).responsibleSalesUserId).toBe(peer.id);
  });

  it('PR source picker keeps the responsible invariant and adds SALES_CONTRACT.VIEW scope', async () => {
    const picker = async (t: string) => (await get(t, '/purchase-requisitions/catalog/contracts?q=').expect(200)).body.map((r: { id: number }) => r.id);
    const creatorView = await role([VIEW, 'PR.CREATE'], { [VIEW]: ['CREATOR', 'RESPONSIBLE'], 'PR.CREATE': ['CREATOR'] });
    const respView = await role([VIEW, 'PR.CREATE'], { [VIEW]: ['RESPONSIBLE'], 'PR.CREATE': ['CREATOR'] });
    const narrow = await employee([creatorView, await role([CREATE], { [CREATE]: ['ALL'] })]);
    const wide = await employee([respView, await role([CREATE], { [CREATE]: ['ALL'] })]);
    const scA = (await create(admin, { responsibleSalesUserId: narrow.id }).expect(201)).body.id as number;
    const scB = (await create(admin, { responsibleSalesUserId: wide.id }).expect(201)).body.id as number;
    for (const id of [scA, scB]) await attachContractFile(ds, id);
    for (const id of [scA, scB]) await activateContract(app, ds, admin, id); // admin is the creator
    await ds.query(`DELETE FROM role_permission_scopes WHERE role_id = $1 AND scope_type = 'RESPONSIBLE'`, [creatorView]);
    // Responsible but VIEW scope CREATOR only: not offered.
    expect(await picker(narrow.token)).not.toContain(scA);
    expect(await picker(wide.token)).toContain(scB);
    expect(await picker(wide.token)).not.toContain(scA);
  });

  describe('F02 concurrency on real HĐ endpoints: scope writers and HĐ actions serialize on the grants gate', () => {
    const roleVersion = async (id: number) => (await ds.query('SELECT version FROM roles WHERE id = $1', [id]))[0].version as number;
    /** Real role writer (role-admin.update: gate exclusive before lockActor). */
    const setScope = async (roleId: number, userId: number, scope: string) => http().put(`/admin/roles/${roleId}`).set(as(admin))
      .send({ name: 'Scoped', permissions: [VIEW, CREATE], scopes: { [VIEW]: [scope], [CREATE]: [scope] }, userIds: [userId], version: await roleVersion(roleId) });
    const membershipOf = async (userId: number, unitId: number) =>
      (await ds.query('SELECT id, version FROM org_memberships WHERE user_id = $1 AND org_unit_id = $2', [userId, unitId]))[0] as { id: number; version: number };
    /** Actor has ORG_UNIT scope only, membership in a second unit `u` that owns a DRAFT it created (no responsible). */
    const setup = async () => {
      const u = await unit();
      const roleId = await role([VIEW, CREATE], { [VIEW]: ['ORG_UNIT'], [CREATE]: ['ORG_UNIT'] });
      const actor = await employee([roleId], [await unit(), u]);
      const sc = (await create(actor.token, { ownerOrgUnitId: u, responsibleSalesUserId: ids.get(admin) }).expect(201)).body.id as number; // actor: creator only
      return { u, roleId, actor, sc };
    };

    it('revocation first: the HĐ action queues behind the role writer and, after its commit, writes nothing (403)', async () => {
      const { roleId, actor, sc } = await setup();
      const before = await detail(sc);
      const body = await scSaveBody(app, admin, sc);
      // An in-flight reader holds the gate shared, so the writer queues (exclusive) and the action queues behind it.
      const held = await holdLock(ds, `SELECT pg_advisory_xact_lock_shared(hashtext('grants'))`);
      const writer = setScope(roleId, actor.id, 'RESPONSIBLE').then(r => r);
      let action: PromiseLike<request.Response>;
      try {
        const writerPid = await waitForBlockedBackend(ds, held.pid, 'grant-write');
        action = http().put(`/sales-contracts/${sc}`).set(as(actor.token)).send(body).then(r => r);
        await waitForBlockedBackend(ds, writerPid, 'grant-read');
      } finally {
        await held.release();
      }
      expect((await writer).status).toBe(204);
      expect((await action).status).toBe(403);
      expect((await detail(sc)).version).toBe(before.version);
    });

    it('action first: the membership writer waits for the action (gate before row lock); access is gone after commit', async () => {
      const { u, actor, sc } = await setup();
      const before = await detail(sc);
      const body = await scSaveBody(app, admin, sc);
      // Hold the HĐ row: the action takes the gate shared, then blocks on FOR UPDATE while holding it.
      const held = await holdLock(ds, 'SELECT 1 FROM sales_contracts WHERE id = $1 FOR UPDATE', [sc]);
      const action = http().put(`/sales-contracts/${sc}`).set(as(actor.token)).send(body).then(r => r);
      let writer: PromiseLike<request.Response>;
      try {
        const actionPid = await waitForBlockedBackend(ds, held.pid, 'sales_contracts');
        const m = await membershipOf(actor.id, u);
        writer = post(admin, `/admin/memberships/${m.id}/end`, { version: m.version }).then(r => r);
        await waitForBlockedBackend(ds, actionPid, 'grant-write');
      } finally {
        await held.release();
      }
      expect((await action).status).toBe(204); // checked under a scope that was still valid
      expect((await writer).status).toBe(204);
      expect((await detail(sc)).version).toBe(before.version + 1);
      await http().put(`/sales-contracts/${sc}`).set(as(actor.token)).send({ ...body, version: before.version + 1 }).expect(403);
      await get(actor.token, `/sales-contracts/${sc}`).expect(403);
    });

    it('parallel rounds of scope toggles and HĐ actions: no deadlock, no write outside the committed scope', async () => {
      const { roleId, actor, sc } = await setup();
      for (let round = 0; round < 3; round++) {
        const scope = round % 2 ? 'ORG_UNIT' : 'RESPONSIBLE';
        const body = await scSaveBody(app, admin, sc);
        const results = await Promise.all([
          setScope(roleId, actor.id, scope),
          http().put(`/sales-contracts/${sc}`).set(as(actor.token)).send({ ...body, lines: [...body.lines, line] }),
          get(actor.token, `/sales-contracts/${sc}`),
        ]);
        expect(results[0].status).toBe(204);
        for (const r of results.slice(1)) expect([200, 204, 403, 404, 409]).toContain(r.status);
      }
      // After the last committed revocation (RESPONSIBLE, actor is not responsible) access is gone.
      expect((await setScope(roleId, actor.id, 'RESPONSIBLE')).status).toBe(204);
      await get(actor.token, `/sales-contracts/${sc}`).expect(403);
    });
  });

  describe('OA6.1 Notes, History and Cancel', () => {
    const history = async (id: number) => (await get(admin, `/sales-contracts/${id}/history`).expect(200)).body.items
      .map((h: { action: string; reason: string | null; previousStatus: string | null; nextStatus: string | null; metadata: unknown }) =>
        ({ action: h.action, reason: h.reason, previousStatus: h.previousStatus, nextStatus: h.nextStatus, metadata: h.metadata })).reverse();
    const cancel = (t: string, id: number, version: number, reason = 'Customer withdrew') => post(t, `/sales-contracts/${id}/cancel`, { version, reason });

    it('Notes: VIEW in scope adds and reads notes in every status (append-only, paged); outside → 403, no VIEW → 403', async () => {
      const u = await unit();
      const creator = await employee([await role([VIEW, CREATE], { [VIEW]: ['ORG_UNIT'], [CREATE]: ['CREATOR'] })], [u]);
      const reader = await employee([await role([VIEW], { [VIEW]: ['ORG_UNIT'] })], [u]);
      const outsider = await employee([await role([VIEW], { [VIEW]: ['ORG_UNIT'] })], [await unit()]);
      const noView = await employee([await role(['PO.VIEW'], { 'PO.VIEW': ['ALL'] })], [u]);
      const sc = (await create(creator.token, { responsibleSalesUserId: creator.id }).expect(201)).body.id as number;
      const url = `/sales-contracts/${sc}/notes`;

      await post(reader.token, url, { body: '  draft note  ' }).expect(204); // VIEW only: no CREATE needed
      await attachContractFile(ds, sc);
      await activateContract(app, ds, creator.token, sc);
      await post(reader.token, url, { body: 'active note' }).expect(204);
      await cancel(creator.token, sc, (await detail(sc)).version).expect(204);
      await post(reader.token, url, { body: 'canceled note' }).expect(204);
      const notes = (await get(reader.token, url).expect(200)).body;
      expect(notes.items.map((n: { body: string }) => n.body)).toEqual(['canceled note', 'active note', 'draft note']);
      expect(notes.nextCursor).toBeNull();

      await post(reader.token, url, { body: '   ' }).expect(422);
      await post(reader.token, url, {}).expect(400);
      await post(outsider.token, url, { body: 'x' }).expect(403);
      await get(outsider.token, url).expect(403);
      await get(outsider.token, `/sales-contracts/${sc}/history`).expect(403);
      await post(noView.token, url, { body: 'x' }).expect(403);
      await get(noView.token, url).expect(403);
      await get(noView.token, `/sales-contracts/${sc}/history`).expect(403);
      await post(reader.token, '/sales-contracts/999999/notes', { body: 'x' }).expect(404);
      await http().patch(url).set(as(reader.token)).send({ body: 'edit' }).expect(404);
      await http().delete(url).set(as(reader.token)).expect(404);

      for (let i = 0; i < 26; i++) await post(reader.token, url, { body: `n${i}` }).expect(204);
      const first = (await get(reader.token, url).expect(200)).body;
      expect(first.items).toHaveLength(25);
      const rest = (await get(reader.token, `${url}?before=${first.nextCursor}`).expect(200)).body;
      expect(rest.items).toHaveLength(4);
      expect(rest.nextCursor).toBeNull();
    });

    it('History: create, header, line add/edit/delete, activate and cancel with before/after; reads follow VIEW scope', async () => {
      const u = await unit();
      const creator = await employee([await role([VIEW, CREATE], { [VIEW]: ['ORG_UNIT'], [CREATE]: ['CREATOR'] })], [u]);
      const reader = await employee([await role([VIEW], { [VIEW]: ['ORG_UNIT'] })], [u]);
      const other = (await post(admin, '/customers', { code: `C33-H${++seq}`, name: 'Second customer' }).expect(201)).body.id as number;
      const sc = (await create(creator.token, { responsibleSalesUserId: creator.id }).expect(201)).body.id as number;
      const [lineId] = (await detail(sc)).lines.map((l: { id: number }) => l.id);
      const v = async () => (await detail(sc)).version as number;

      await (await save(creator.token, sc, { customerId: other })).expect(204);
      await (await save(creator.token, sc)).expect(204); // no change → no entry
      await (await save(creator.token, sc, { lines: [...await savedLines(sc), { ...line, itemCode: 'Y' }] })).expect(204);
      const added = (await detail(sc)).lines[1].id as number;
      await (await save(creator.token, sc, { lines: (await savedLines(sc)).map(l => (l.id === lineId ? { ...l, quantity: 3 } : l)) })).expect(204);
      await (await save(creator.token, sc, { lines: (await savedLines(sc)).filter(l => l.id !== added) })).expect(204);
      await attachContractFile(ds, sc);
      await activateContract(app, ds, creator.token, sc);
      const version = await v();
      await cancel(creator.token, sc, version, '  Customer withdrew  ').expect(204);
      expect(await v()).toBe(version + 1);

      const entries = await history(sc);
      expect(entries.map((e: { action: string }) => e.action)).toEqual(
        ['CREATE', 'UPDATE_HEADER', 'ADD_LINE', 'UPDATE_LINE', 'DELETE_LINE', 'ACTIVATE', 'CANCEL']);
      const [created, header, add, edit, del, activate, canceled] = entries;
      expect(created).toMatchObject({ nextStatus: 'DRAFT', metadata: { after: {
        header: { status: 'DRAFT', customerId, customerName: 'Scope customer' },
        lines: [{ id: lineId, itemCode: 'X', itemName: 'Item', quantity: '1.00', unitOfMeasureId: pcs }] } } });
      expect(header.metadata).toEqual({ before: { customerId, customerName: 'Scope customer' }, after: { customerId: other, customerName: 'Second customer' } });
      expect(add.metadata).toMatchObject({ lineId: added, after: { id: added, itemCode: 'Y' } });
      expect(edit.metadata).toEqual({ lineId, before: { quantity: '1.00' }, after: { quantity: '3.00' } });
      expect(del.metadata).toMatchObject({ lineId: added, before: { id: added, itemCode: 'Y', quantity: '1.00' } });
      expect(activate).toMatchObject({ previousStatus: 'DRAFT', nextStatus: 'ACTIVE' });
      expect(canceled).toEqual({ action: 'CANCEL', reason: 'Customer withdrew', previousStatus: 'ACTIVE', nextStatus: 'CANCELED',
        metadata: { before: { status: 'ACTIVE', version }, after: { status: 'CANCELED', version: version + 1 } } });
      expect((await get(reader.token, `/sales-contracts/${sc}/history`).expect(200)).body.items).toHaveLength(7);
    });

    it('Cancel: reason required, stale version 409, scope/H-01/IN_USE unchanged, no History on failure; DRAFT also needs a reason', async () => {
      const u = await unit();
      const creator = await employee([await role([VIEW, CREATE], { [VIEW]: ['ORG_UNIT'], [CREATE]: ['ORG_UNIT'] })], [u]);
      const colleague = await employee([await role([VIEW, CREATE], { [VIEW]: ['ORG_UNIT'], [CREATE]: ['ORG_UNIT'] })], [u]);
      const sc = (await create(creator.token, { responsibleSalesUserId: creator.id }).expect(201)).body.id as number;
      const v = (await detail(sc)).version as number;
      const actions = async () => (await history(sc)).map((e: { action: string }) => e.action);

      await post(creator.token, `/sales-contracts/${sc}/cancel`, { version: v }).expect(400);
      expect((await cancel(creator.token, sc, v, '   ').expect(422)).body.code).toBe('REASON_REQUIRED');
      expect((await cancel(creator.token, sc, v + 1).expect(409)).body.code).toBe('STALE_VERSION');
      expect((await cancel(colleague.token, sc, v).expect(403)).body.code).toBe('SALES_CONTRACT_NOT_OWNER');
      expect(await actions()).toEqual(['CREATE']);
      expect((await detail(sc))).toMatchObject({ status: 'DRAFT', version: v });
      await cancel(creator.token, sc, v).expect(204);
      expect((await cancel(creator.token, sc, v + 1).expect(409)).body.code).toBe('INVALID_STATUS');
      expect(await actions()).toEqual(['CREATE', 'CANCEL']);
    });

    it('Atomic: a failing History insert rolls back the cancel; concurrent cancels with one version → one 204, one 409', async () => {
      const u = await unit();
      const creator = await employee([await role([VIEW, CREATE], { [VIEW]: ['ORG_UNIT'], [CREATE]: ['ORG_UNIT'] })], [u]);
      const sc = (await create(creator.token, { responsibleSalesUserId: creator.id }).expect(201)).body.id as number;
      await attachContractFile(ds, sc);
      await activateContract(app, ds, creator.token, sc);
      const v = (await detail(sc)).version as number;

      await ds.query(`CREATE FUNCTION oa61_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.document_type = 'SALES_CONTRACT' AND NEW.action = 'CANCEL' THEN RAISE EXCEPTION 'oa61 forced failure'; END IF; RETURN NEW; END $$`);
      await ds.query('CREATE TRIGGER oa61_fail BEFORE INSERT ON approval_histories FOR EACH ROW EXECUTE FUNCTION oa61_fail()');
      try {
        await cancel(creator.token, sc, v).expect(500);
      } finally {
        await ds.query('DROP TRIGGER oa61_fail ON approval_histories; DROP FUNCTION oa61_fail()');
      }
      expect(await detail(sc)).toMatchObject({ status: 'ACTIVE', version: v });
      expect((await history(sc)).map((e: { action: string }) => e.action)).toEqual(['CREATE', 'ACTIVATE']);

      const held = await holdLock(ds, 'SELECT 1 FROM sales_contracts WHERE id = $1 FOR UPDATE', [sc]);
      let results: request.Response[];
      try {
        const both = [cancel(creator.token, sc, v).then(r => r), cancel(creator.token, sc, v).then(r => r)];
        await waitForBlockedBackend(ds, held.pid, 'sales_contracts');
        await held.release();
        results = await Promise.all(both);
      } catch (error) { await held.release().catch(() => undefined); throw error; }
      expect(results.map(r => r.status).sort()).toEqual([204, 409]);
      expect((await history(sc)).filter((e: { action: string }) => e.action === 'CANCEL')).toHaveLength(1);
      expect((await detail(sc))).toMatchObject({ status: 'CANCELED', version: v + 1 });
    });
  });
});
