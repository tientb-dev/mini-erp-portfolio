import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { lockGrantsExclusive } from './modules/identity/authorization';
import { holdLock, waitForBlockedBackend } from './oa3-test-locks';
import { activateContract, bootTestApp, includeAssignmentCandidate, login, PCS_UOM_ID, pricedPr, prSubmission, prPickerPath, scBody, scSaveBody, setPrCandidateGroup, attachContractFile, withPriceDependencies } from './test-utils';

const VIEW = 'SALES_CONTRACT.VIEW';
const CREATE = 'SALES_CONTRACT.CREATE';
const ASSIGN = 'SALES_CONTRACT.ASSIGN_PM';
const SC = '/sales-contracts';
const PR = '/purchase-requisitions';
const PW = 'oa42-password';
const races = (['group', 'grant', 'account', 'membership'] as const).flatMap(writer =>
  ([false, true] as const).map(activate => ({ writer, activate, operation: activate ? 'activation' : 'assignment' })));

describe('OA4.2 Sales Contract Eligibility (PostgreSQL)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let admin: string;
  let customerId: number;
  let titleId: number;
  let productId: number;
  let seq = 0;
  const http = () => request(app.getHttpServer());
  const auth = (token = admin) => ({ Authorization: `Bearer ${token}` });
  const get = (path: string, token = admin) => http().get(path).set(auth(token));
  const post = (path: string, body: object = {}, token = admin) => http().post(path).set(auth(token)).send(body);
  const head = (id: number) => get(`${SC}/${id}`).expect(200).then(r => r.body);
  const create = (userId: number, token = admin) => post(SC, scBody({ customerId, responsibleSalesUserId: userId,
    lines: [{ itemCode: 'A', itemName: 'A', unitOfMeasureId: PCS_UOM_ID, quantity: 9 }] }), token);
  /**
   * OA6.5a race operations, body read before any lock is held: assign `salesId` through the Edit save, or Chốt (intent
   * ACTIVATE) with the fixture PM set by SQL beforehand.
   */
  const raceAction = async (id: number, activate: boolean, salesId: number, token: string) => {
    if (activate) await ds.query('UPDATE sales_contracts SET responsible_pm_user_id = $2 WHERE id = $1', [id, pmSeed]);
    const body = await scSaveBody(app, admin, id, activate ? { intent: 'ACTIVATE' } : { responsibleSalesUserId: salesId });
    return () => http().put(`${SC}/${id}`).set(auth(token)).send(body).then(r => r);
  };
  let pmSeed: number;
  let salesSeed: number;
  const putPm = (id: number, version: number, userId: number | null, reason?: string, token = admin) =>
    http().put(`${SC}/${id}/responsible-pm`).set(auth(token)).send({ version, userId, reason });
  const picker = (id: number, slot: 'SALES' | 'PM', version: number, token = admin) =>
    get(`${SC}/${id}/assignment-candidates?slot=${slot}&version=${version}`, token);
  const role = async (scopes: Record<string, string[]>) => (await post('/admin/roles', {
    code: `OA42_${++seq}`, name: `OA4.2 role ${seq}`, permissions: withPriceDependencies(Object.keys(scopes)), scopes, userIds: [],
  }).expect(201)).body.id as number;
  const unit = async (parentId?: number) => (await post('/admin/org-units', { code: `OA42-${++seq}`, name: 'OA4.2 unit', parentId }).expect(201)).body.id as number;
  const employee = async (roleIds: number[], orgUnitId?: number) => {
    const code = `OA42-${++seq}`;
    const username = code.toLowerCase();
    const { body } = await post('/admin/users', { profile: { employeeCode: code, fullName: code }, roleIds,
      account: { username, initialPassword: PW }, memberships: orgUnitId ? [{ orgUnitId, jobTitleId: titleId, isPrimary: true }] : [] }).expect(201);
    await ds.query('UPDATE users SET must_change_password = false WHERE id = $1', [body.id]);
    return { id: body.id as number, token: await login(app, username, PW) };
  };
  const pm = async (scopes = { 'PR.CREATE': ['ORG_UNIT'], 'PR.VIEW': ['ORG_UNIT_TREE'], [VIEW]: ['RESPONSIBLE'] }) =>
    employee([await role(scopes)]);

  beforeAll(async () => {
    ({ app, ds } = await bootTestApp({ salesAssignments: false }));
    admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    [{ id: customerId }] = await ds.query("INSERT INTO customers (code,name) VALUES ('OA42','OA4.2') RETURNING id");
    [{ id: titleId }] = await ds.query("INSERT INTO job_titles (code,name) VALUES ('OA42','OA4.2') RETURNING id");
    [{ id: productId }] = await ds.query("INSERT INTO products (part_number,name,unit_of_measure_id,brand_id) VALUES ('OA42','OA4.2',1,1) RETURNING id");
    [{ id: pmSeed }] = await ds.query("SELECT id FROM users WHERE username = 'pm'");
    [{ id: salesSeed }] = await ds.query("SELECT id FROM users WHERE username = 'sales'");
    await includeAssignmentCandidate(ds, 'PM', pmSeed); // Chốt needs an eligible PM (OA6.5a)
  }, 120_000);
  afterAll(async () => app?.close());

  it('filters context before pagination and validates direct Sales assignment, actor scope and stale selection', async () => {
    const grantRole = await role({ [VIEW]: ['RESPONSIBLE'], [CREATE]: ['RESPONSIBLE'] });
    const source = await role({});
    const sales = await employee([grantRole, source]);
    const outsider = await employee([grantRole]);
    const viewMismatch = await employee([await role({ [VIEW]: ['CREATOR'], [CREATE]: ['RESPONSIBLE'] }), source]);
    const actionMismatch = await employee([await role({ [VIEW]: ['RESPONSIBLE'], [CREATE]: ['CREATOR'] }), source]);
    const scGroup = (await get('/admin/workflow-groups').expect(200)).body.find((g: { code: string }) => g.code === 'SC_RESPONSIBLE_SALES');
    const groupPath = `/admin/workflow-groups/${scGroup.id}`;
    const setGroup = (version: number, roleIds: number[]) =>
      http().put(groupPath).set(auth()).send({ version, roleIds, userIds: [] }).expect(200);
    const { body: group } = await setGroup(scGroup.version, [source]);
    await create(outsider.id).expect(422);
    await create(viewMismatch.id).expect(422);
    await create(actionMismatch.id).expect(422);
    const { body } = await get(`${SC}/assignment-candidates?page=1&pageSize=1`).expect(200);
    expect(body).toMatchObject({ total: 1, items: [{ id: sales.id }] });
    expect((await get(`${SC}/assignment-candidates?page=2&pageSize=1`).expect(200)).body).toEqual({ total: 1, items: [] });
    const draft = (await create(sales.id).expect(201)).body.id;
    await picker(draft, 'SALES', 99).expect(409);
    await picker(draft, 'SALES', 1, outsider.token).expect(404);
    await get(`${SC}/assignment-candidates?unknown=1`).expect(400);
    await setGroup(group.version, []);
    await create(sales.id).expect(422);
    expect((await activateContract(app, ds, admin, draft, { status: 422 })).body.code).toBe('RESPONSIBLE_SALES_INVALID');
    expect((await head(draft)).status).toBe('DRAFT');
    expect((await get(`${SC}/responsible-sales-filter`, sales.token).expect(200)).body).toContainEqual(expect.objectContaining({ id: sales.id }));
    expect((await get(`${SC}/responsible-sales-filter`, outsider.token).expect(200)).body).toEqual([]);
  });

  it('uses actual owner scope and rejects NULL for organization-only candidates', async () => {
    const parent = await unit();
    const child = await unit(parent);
    const actor = await employee([await role({ [VIEW]: ['CREATOR'], [CREATE]: ['CREATOR'] })], child);
    const tree = await employee([await role({ [VIEW]: ['ORG_UNIT_TREE'], [CREATE]: ['ORG_UNIT_TREE'] })], parent);
    const direct = await employee([await role({ [VIEW]: ['ORG_UNIT'], [CREATE]: ['ORG_UNIT'] })], parent);
    for (const candidate of [tree, direct]) await includeAssignmentCandidate(ds, 'SALES', candidate.id);
    const { body } = await get(`${SC}/assignment-candidates?ownerOrgUnitId=${child}`, actor.token).expect(200);
    expect(body.items.map((x: { id: number }) => x.id)).toEqual([tree.id]);
    await get(`${SC}/assignment-candidates?ownerOrgUnitId=${parent}`, actor.token).expect(422);
    await create(tree.id, actor.token).expect(201);
    await create(direct.id, actor.token).expect(422);
    await create(tree.id).expect(422);
  });

  it('enforces PM policy, audit, rollback and version while preserving CT17', async () => {
    const to = await pm();
    const creator = await employee([await role({ [VIEW]: ['CREATOR'], [CREATE]: ['CREATOR'], [ASSIGN]: ['CREATOR'] })]);
    const sales = await employee([await role({ [VIEW]: ['RESPONSIBLE'], [CREATE]: ['RESPONSIBLE'] })]);
    const lackingView = await pm({ 'PR.CREATE': ['ORG_UNIT'], 'PR.VIEW': ['ORG_UNIT_TREE'], [VIEW]: ['CREATOR'] });
    const missingPrScope = await pm({ 'PR.CREATE': ['CREATOR'], 'PR.VIEW': ['CREATOR'], [VIEW]: ['RESPONSIBLE'] });
    await ds.query(`DELETE FROM role_permission_scopes WHERE role_id IN (SELECT role_id FROM user_roles WHERE user_id = $1)
      AND permission_id = (SELECT id FROM permissions WHERE code = 'PR.VIEW')`, [missingPrScope.id]);
    for (const candidate of [lackingView, missingPrScope]) await includeAssignmentCandidate(ds, 'PM', candidate.id);
    await includeAssignmentCandidate(ds, 'SALES', sales.id);
    const id = (await create(sales.id, creator.token).expect(201)).body.id;
    await putPm(id, 1, to.id).expect(403); // ADMIN is not the draft creator/Sales.
    await putPm(id, 1, to.id, undefined, creator.token).expect(422);
    await putPm(id, 1, lackingView.id, undefined, creator.token).expect(422);
    await putPm(id, 1, missingPrScope.id, undefined, creator.token).expect(422);
    await includeAssignmentCandidate(ds, 'PM', to.id);
    expect((await picker(id, 'PM', 1, creator.token).expect(200)).body.items).toContainEqual(expect.objectContaining({ id: to.id }));
    await putPm(id, 1, to.id, undefined, creator.token).expect(204); // PR scopes nonempty despite NULL owner and no PM organization.
    await putPm(id, 2, to.id, undefined, creator.token).expect(204);
    await putPm(id, 1, null, 'Stale', creator.token).expect(409);
    await putPm(id, 2, null, '  ', creator.token).expect(422);
    const audits = () => ds.query(`SELECT reason, metadata FROM approval_histories WHERE document_type = 'SALES_CONTRACT'
      AND document_id = $1 AND action = 'ASSIGN_PM' ORDER BY id`, [id]);
    expect(await audits()).toEqual([{ reason: null, metadata: {
      before: { responsiblePmUserId: null, responsiblePmName: null, version: 1 }, after: { responsiblePmUserId: to.id, responsiblePmName: expect.any(String), version: 2 },
    } }]);
    await ds.query("ALTER TABLE approval_histories ADD CONSTRAINT oa42_fail_audit CHECK (action <> 'ASSIGN_PM') NOT VALID");
    try {
      await putPm(id, 2, null, 'Rollback', creator.token).expect(500);
      expect(await head(id)).toMatchObject({ version: 2, responsiblePmUserId: to.id });
      expect(await audits()).toHaveLength(1);
    } finally {
      await ds.query('ALTER TABLE approval_histories DROP CONSTRAINT oa42_fail_audit');
    }
    await attachContractFile(ds, id);
    await activateContract(app, ds, creator.token, id);
    await http().put(`${SC}/${id}`).set(auth(creator.token)).send(await scSaveBody(app, admin, id, { responsibleSalesUserId: salesSeed })).expect(409);
    // OA6.5a: an ACTIVE contract keeps a PM (required at Chốt): reassign, never remove.
    expect((await putPm(id, 3, null, 'Handover').expect(422)).body.code).toBe('RESPONSIBLE_PM_REQUIRED');
    await putPm(id, 3, pmSeed, 'Handover').expect(204);
    expect(await head(id)).toMatchObject({ version: 4, responsibleSalesUserId: sales.id, responsiblePmUserId: pmSeed });
    expect((await audits())[1]).toMatchObject({ reason: 'Handover', metadata: { before: { responsiblePmUserId: to.id }, after: { responsiblePmUserId: pmSeed } } });
    await post(`${SC}/${id}/cancel`, { version: 4, reason: "Customer withdrew" }).expect(204);
    await putPm(id, 4, to.id).expect(409);
    await http().put(`/pr-workflow/contracts/${id}/responsible-pm`).set(auth()).send({ userId: to.id }).expect(404);
  });

  it('propagates PM RESPONSIBLE read/action scope without rewriting PR and keeps both creator routes after group exit', async () => {
    const sales = await employee([await role({ [VIEW]: ['RESPONSIBLE'], [CREATE]: ['RESPONSIBLE'],
      'PR.CREATE': ['CREATOR'], 'PR.VIEW': ['CREATOR'] })]);
    const pmUser = await employee([await role({ [VIEW]: ['RESPONSIBLE'], 'PR.CREATE': ['CREATOR'],
      'PR.VIEW': ['RESPONSIBLE', 'CREATOR'], 'PR.REASSIGN': ['RESPONSIBLE'] })]);
    await includeAssignmentCandidate(ds, 'SALES', sales.id);
    await includeAssignmentCandidate(ds, 'PM', pmUser.id);
    const id = (await create(sales.id).expect(201)).body.id;
    await attachContractFile(ds, id);
    await activateContract(app, ds, admin, id, { pmUserId: pmUser.id });
    const lineId = (await head(id)).lines[0].id;
    const prBody = pricedPr({ salesContractId: id, lines: [{ salesContractLineId: lineId, productId, quantity: 1 }] });
    await ds.query('DELETE FROM workflow_candidate_members WHERE user_id = ANY($1)', [[sales.id, pmUser.id]]);
    for (const [pool, username] of [['SALES', 'sales-head'], ['PM', 'pm-head'], ['RECEIPT', 'purchaser']]) {
      const [{ id: userId }] = await ds.query('SELECT id FROM users WHERE username = $1', [username]);
      await setPrCandidateGroup(app, ds, admin, pool, [userId]);
    }
    const salesPr = (await post(PR, prBody, sales.token).expect(201)).body.id;
    const pmPr = (await post(PR, prBody, pmUser.token).expect(201)).body.id;
    const fields = (prId: number) => ds.query('SELECT * FROM purchase_requisitions WHERE id = $1', [prId]);
    expect((await fields(salesPr))[0].creator_route).toBe('SALES');
    expect((await fields(pmPr))[0].creator_route).toBe('PM');
    const workflow = async (prId: number) => ({
      header: await fields(prId), nodes: await ds.query('SELECT * FROM pr_workflow_nodes WHERE pr_id = $1 ORDER BY round, step', [prId]),
      audit: await ds.query("SELECT * FROM approval_histories WHERE document_type = 'PR' AND document_id = $1 ORDER BY id", [prId]),
      tasks: await ds.query('SELECT * FROM pr_notifications WHERE pr_id = $1 ORDER BY id', [prId]),
    });
    await post(`${PR}/${salesPr}/submit`, await prSubmission(ds, salesPr), sales.token).expect(204);
    await post(`${PR}/${pmPr}/submit`, await prSubmission(ds, pmPr, 'PM'), pmUser.token).expect(204);
    await get(await prPickerPath(ds, `${PR}/${salesPr}`, true), pmUser.token).expect(200);
    const before = await Promise.all([workflow(salesPr), workflow(pmPr)]);
    await putPm(id, 2, pmSeed, 'Hand over the PM').expect(204);
    await get(`${PR}/${salesPr}`, pmUser.token).expect(404);
    await get(await prPickerPath(ds, `${PR}/${salesPr}`, true), pmUser.token).expect(404);
    expect(await Promise.all([workflow(salesPr), workflow(pmPr)])).toEqual(before);
  });

  it('rejects handing over the PM when the actor would lose its current RESPONSIBLE scope', async () => {
    const actor = await employee([await role({ [VIEW]: ['RESPONSIBLE'], [ASSIGN]: ['RESPONSIBLE'],
      'PR.CREATE': ['CREATOR'], 'PR.VIEW': ['CREATOR'] })]);
    await includeAssignmentCandidate(ds, 'PM', actor.id);
    const salesId = (await ds.query("SELECT id FROM users WHERE username = 'sales'"))[0].id;
    await includeAssignmentCandidate(ds, 'SALES', salesId);
    const id = (await create(salesId).expect(201)).body.id;
    await attachContractFile(ds, id);
    await activateContract(app, ds, admin, id, { pmUserId: actor.id });
    expect((await putPm(id, 2, pmSeed, 'Scope', actor.token).expect(403)).body.code).toBe('SCOPE_WOULD_BE_LOST');
  });

  it.each(races)('rechecks eligibility when $writer commits ahead of $operation', async ({ writer: changed, activate }) => {
    const org = await unit();
    const owner = await employee([await role({ [VIEW]: ['CREATOR'], [CREATE]: ['CREATOR'] })], org);
    const grant = await role({ [VIEW]: ['ORG_UNIT'], [CREATE]: ['ORG_UNIT'] });
    const sales = await employee([grant], org);
    await includeAssignmentCandidate(ds, 'SALES', sales.id);
    await includeAssignmentCandidate(ds, 'SALES', salesSeed);
    const id = (await create(activate ? sales.id : salesSeed, owner.token).expect(201)).body.id;
    await attachContractFile(ds, id);
    const run = await raceAction(id, activate, sales.id, owner.token);
    const runner = ds.createQueryRunner();
    await runner.startTransaction();
    let pending: Promise<request.Response> | undefined;
    try {
      const [{ pid }] = await runner.query('SELECT pg_backend_pid() AS pid');
      await lockGrantsExclusive(runner.manager);
      if (changed === 'group') await runner.query('DELETE FROM workflow_candidate_members WHERE user_id = $1', [sales.id]);
      if (changed === 'grant') await runner.query(`DELETE FROM role_permissions WHERE role_id = $1
        AND permission_id = (SELECT id FROM permissions WHERE code = 'SALES_CONTRACT.CREATE')`, [grant]);
      if (changed === 'account') await runner.query('UPDATE users SET is_active = false WHERE id = $1', [sales.id]);
      if (changed === 'membership') await runner.query("UPDATE org_memberships SET status = 'ENDED', ended_at = now(), is_primary = false WHERE user_id = $1", [sales.id]);
      pending = run();
      const waiter = await waitForBlockedBackend(ds, pid, 'grant-read');
      expect(await ds.query('SELECT query, wait_event_type FROM pg_stat_activity WHERE pid = $1', [waiter]))
        .toMatchObject([{ query: "SELECT pg_advisory_xact_lock_shared(hashtext('grants'))", wait_event_type: 'Lock' }]);
      await runner.commitTransaction();
      expect((await pending).body.code).toBe('RESPONSIBLE_SALES_INVALID');
      expect(await head(id)).toMatchObject({ status: 'DRAFT', version: 1, responsibleSalesUserId: activate ? sales.id : salesSeed });
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
      await pending;
    }
  }, 15_000);

  it.each(races)('queues the real $writer writer behind $operation holding shared grants', async ({ writer: changed, activate }) => {
    const org = await unit();
    const owner = await employee([await role({ [VIEW]: ['CREATOR'], [CREATE]: ['CREATOR'] })], org);
    const salesRole = await role({ [VIEW]: ['ORG_UNIT'], [CREATE]: ['ORG_UNIT'] });
    const sales = await employee([salesRole], org);
    await includeAssignmentCandidate(ds, 'SALES', sales.id);
    await includeAssignmentCandidate(ds, 'SALES', salesSeed);
    const id = (await create(activate ? sales.id : salesSeed, owner.token).expect(201)).body.id;
    const group = (await get('/admin/workflow-groups').expect(200)).body.find((g: { code: string }) => g.code === 'SC_RESPONSIBLE_SALES');
    await attachContractFile(ds, id);
    const [{ id: memberId, version: memberVersion }] = await ds.query('SELECT id, version FROM org_memberships WHERE user_id = $1', [sales.id]);
    const [{ version: userVersion }] = await ds.query('SELECT version FROM users WHERE id = $1', [sales.id]);
    const [{ version: roleVersion }] = await ds.query('SELECT version FROM roles WHERE id = $1', [salesRole]);
    const writers = {
      group: () => http().put(`/admin/workflow-groups/${group.id}`).set(auth()).send({ version: group.version, roleIds: [], userIds: [] }),
      grant: () => http().patch(`/admin/roles/${salesRole}/status`).set(auth()).send({ version: roleVersion, isActive: false }),
      account: () => http().patch(`/admin/users/${sales.id}/account-status`).set(auth()).send({ version: userVersion, isActive: false }),
      membership: () => post(`/admin/memberships/${memberId}/end`, { version: memberVersion }),
    } as const;
    const run = await raceAction(id, activate, sales.id, owner.token);
    const held = await holdLock(ds, 'SELECT id FROM sales_contracts WHERE id = $1 FOR UPDATE', [id]);
    const action = run();
    let write: Promise<request.Response> | undefined;
    try {
      const blocker = await waitForBlockedBackend(ds, held.pid, 'sales_contracts');
      write = writers[changed]().then(r => r);
      expect(await waitForBlockedBackend(ds, blocker, 'grant-write')).not.toBe(blocker);
    } finally {
      await held.release();
      await Promise.all([action, write]);
    }
    expect((await action).status).toBe(204);
    expect((await write)?.status).toBe(changed === 'group' ? 200 : 204);
    expect(await head(id)).toMatchObject({ status: activate ? 'ACTIVE' : 'DRAFT', version: 2, responsibleSalesUserId: sales.id });
  }, 15_000);

  it.each(['PM first', 'PR first'])('serializes the contract lock and a PR note with %s', async order => {
    const salesId = (await ds.query('SELECT id FROM users WHERE username = $1', [process.env.SEED_ADMIN_USERNAME]))[0].id;
    const assigned = await pm({ 'PR.CREATE': ['CREATOR'], 'PR.VIEW': ['RESPONSIBLE'], [VIEW]: ['RESPONSIBLE'] });
    await includeAssignmentCandidate(ds, 'SALES', salesId);
    await includeAssignmentCandidate(ds, 'PM', assigned.id);
    const id = (await create(salesId).expect(201)).body.id;
    await attachContractFile(ds, id);
    await activateContract(app, ds, admin, id, { pmUserId: assigned.id });
    const pr = (await post(PR, pricedPr({ salesContractId: id, lines: [{
      salesContractLineId: (await head(id)).lines[0].id, productId, quantity: 1,
    }] })).expect(201)).body.id;
    const note = () => post(`${PR}/${pr}/notes`, { body: 'OA4.2 concurrent note' }, assigned.token).then(r => r);
    const remove = () => putPm(id, 2, pmSeed, 'Concurrent handover').then(r => r);
    const pmFirst = order === 'PM first';
    const held = pmFirst ? await holdLock(ds, 'LOCK TABLE approval_histories IN SHARE MODE') :
      await holdLock(ds, 'SELECT id FROM purchase_requisitions WHERE id = $1 FOR UPDATE', [pr]);
    const first = pmFirst ? remove() : note();
    let second: Promise<request.Response> | undefined;
    try {
      let writer: number | undefined;
      if (pmFirst) {
        for (let i = 0; i < 250 && writer === undefined; i++) {
          const [row] = await ds.query(`SELECT waiting.pid FROM pg_locks waiting JOIN pg_stat_activity a ON a.pid = waiting.pid
            WHERE NOT waiting.granted AND waiting.locktype = 'relation' AND waiting.relation = 'approval_histories'::regclass
              AND waiting.mode = 'RowExclusiveLock' AND $1 = ANY(pg_blocking_pids(waiting.pid))
              AND a.query LIKE 'INSERT INTO approval_histories%'`, [held.pid]);
          writer = row?.pid;
          if (writer === undefined) await new Promise(resolve => setTimeout(resolve, 20));
        }
        expect(writer).toBeDefined();
      } else {
        writer = await waitForBlockedBackend(ds, held.pid, 'purchase_requisitions');
      }
      second = pmFirst ? note() : remove();
      expect(await waitForBlockedBackend(ds, writer!, 'sales_contracts')).not.toBe(writer);
    } finally {
      await held.release();
      await Promise.all([first, second]);
    }
    expect((await first).status).toBe(204);
    expect((await second)?.status).toBe(pmFirst ? 404 : 204);
    expect(await head(id)).toMatchObject({ version: 3, responsiblePmUserId: pmSeed });
  }, 15_000);
});
