import { grrContext } from './test-utils';
import { grrInvoiced } from './test-utils';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { activateContract, attachContractFile, bootTestApp, login, PCS_UOM_ID as pcs, poContext, prContext, prFixturePrice, prSubmission,
  poFixtureHeader, readyPo, scBody, withPriceDependencies } from './test-utils';

jest.setTimeout(30_000);
const PW = 'initial passphrase 1';

/** PO4 (po0-ba-specification §8, §9): approval by a PO_APPROVE candidate, confirmation by the creator, rounds, tasks, history. */
describe('PO4 workflow (PostgreSQL)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let admin: string;
  let adminId: number;
  let approver: string;
  let approverId: number;
  let productId: number;
  let customerId: number;
  let hcm: number;
  let seq = 0;
  const http = () => request(app.getHttpServer());
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const get = (t: string, url: string) => http().get(url).set(as(t));
  const post = (t: string, url: string, raw: object = {}, body: object = grrInvoiced(url, raw)) => http().post(url).set(as(t)).send(body);
  /** Workflow action with the current action context (version, round, step). */
  const act = (t: string, id: number, action: string, body: object = {}) => ({
    expect: async (status: number) => post(t, `/purchase-orders/${id}/${action}`, { ...await poContext(ds, id), ...body }).expect(status),
  });
  const detail = async (id: number) => (await get(admin, `/purchase-orders/${id}`).expect(200)).body;
  const remaining = async (line: number) =>
    (await get(admin, '/purchase-needs').expect(200)).body.find((l: { id: number }) => l.id === line)?.remaining ?? '0';

  const role = async (permissions: string[], scopes: Record<string, string[]>) =>
    (await post(admin, '/admin/roles', { code: `PO4_${++seq}`, name: `PO4 role ${seq}`, permissions: withPriceDependencies(permissions), scopes, userIds: [] }).expect(201)).body.id as number;
  const employee = async (roleIds: number[], inGroup = true) => {
    const i = ++seq;
    const res = await post(admin, '/admin/users', { profile: { employeeCode: `PO4-${i}`, fullName: `PO4 employee ${i}` },
      account: { username: `po4-${i}`, initialPassword: PW }, roleIds, memberships: [] });
    expect(res.status).toBe(201);
    await ds.query('UPDATE users SET must_change_password = false WHERE id = $1', [res.body.id]);
    if (inGroup) await joinGroup(res.body.id);
    return { id: res.body.id as number, token: await login(app, `po4-${i}`, PW) };
  };
  const joinGroup = (userId: number) => ds.query(`INSERT INTO workflow_candidate_members (group_id, user_id, created_by)
    SELECT id, $1, $2 FROM workflow_candidate_groups WHERE code = 'PO_APPROVE' ON CONFLICT DO NOTHING`, [userId, adminId]);

  /** A DONE PR line of `qty` (admin is the responsible Sales). */
  async function prLine(qty: number) {
    const sc = (await post(admin, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: adminId,
      lines: [{ itemCode: 'SW', itemName: 'Switch', unitOfMeasureId: pcs, quantity: qty }] })).expect(201)).body.id;
    await attachContractFile(ds, sc);
    await activateContract(app, ds, admin, sc);
    const [line] = (await get(admin, `/sales-contracts/${sc}`).expect(200)).body.lines;
    const pr = (await post(admin, '/purchase-requisitions', { salesContractId: sc, name: 'PO4',
      lines: [{ ...prFixturePrice, salesContractLineId: line.id, productId, quantity: qty }] }).expect(201)).body.id;
    await post(admin, `/purchase-requisitions/${pr}/submit`, await prSubmission(ds, pr)).expect(204);
    await post(await login(app, 'sales-head', 'role-users-test'), `/purchase-requisitions/${pr}/approve`, await prContext(ds, pr)).expect(204);
    await post(await login(app, 'purchaser', 'role-users-test'), `/purchase-requisitions/${pr}/receive`, await prContext(ds, pr)).expect(204);
    return (await get(admin, `/purchase-requisitions/${pr}`)).body.lines[0].id as number;
  }
  async function newPo(qty = 2, ready = true, creator = admin) {
    const line = await prLine(qty + 3);
    const id = (await post(creator, '/purchase-orders', { supplierId: prFixturePrice.supplierId, lines: [{ sourceLineId: line, quantity: qty }] })
      .expect(201)).body.id as number;
    if (ready) await readyPo(ds, id);
    return { id, line };
  }
  const nodes = (id: number) => ds.query(`SELECT round, step, assignee_id, result, invalidated_at IS NOT NULL AS invalidated
    FROM po_workflow_nodes WHERE po_id = $1 ORDER BY round, step`, [id]);
  const openTasks = (id: number) => ds.query('SELECT recipient_id, task_step FROM po_notifications WHERE po_id = $1 AND task_step IS NOT NULL AND resolved_at IS NULL', [id]);

  beforeAll(async () => {
    process.env.SEED_ROLE_USERS_PASSWORD = 'role-users-test';
    ({ app, ds } = await bootTestApp());
    await ds.query(`INSERT INTO user_roles (user_id, role_id) SELECT u.id, r.id FROM users u CROSS JOIN roles r
      WHERE u.username = $1 AND r.code = 'SALES'`, [process.env.SEED_ADMIN_USERNAME]);
    admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    adminId = (await get(admin, '/auth/me')).body.id;
    approver = await login(app, process.env.SEED_APPROVER_USERNAME!, process.env.SEED_APPROVER_PASSWORD!);
    approverId = (await get(approver, '/auth/me')).body.id;
    productId = (await post(admin, '/products', { brandId: 1, partNumber: 'PN-PO4', name: 'Switch', unitOfMeasureId: pcs, isSerialTracked: false }).expect(201)).body.id;
    [{ id: hcm }] = await ds.query("SELECT id FROM warehouses WHERE code = 'HCM'");
    customerId = (await post(admin, '/customers', { code: 'C-PO4', name: 'Customer PO4' }).expect(201)).body.id;
  }, 120_000);
  afterAll(async () => app?.close());

  it('submit → approve → creator confirms → DONE; self-approval blocked; only DONE feeds a GRR; allocation unchanged', async () => {
    const { id, line } = await newPo(2);
    const before = await remaining(line);
    await joinGroup(adminId); // even inside the group, the creator is never a candidate
    const { version } = await poContext(ds, id);
    const pool = (await get(admin, `/purchase-orders/${id}/candidates?version=${version}`).expect(200)).body;
    expect(pool.approvers.map((c: { id: number }) => c.id)).toContain(approverId);
    expect(pool.approvers.map((c: { id: number }) => c.id)).not.toContain(adminId);
    expect((await act(admin, id, 'submit', { approverId: adminId }).expect(422)).body.code).toBe('PO_CANDIDATE_NOT_ELIGIBLE');
    await get(approver, `/purchase-orders/${id}/candidates?version=${version}`).expect(403); // creator only

    await act(admin, id, 'submit', { approverId }).expect(204);
    expect(await detail(id)).toMatchObject({ approvalStatus: 'WAITING_FOR_APPROVE', approvalRound: 1, assignedApproverId: approverId, canSubmit: false });
    const [{ role_label: confirmerRole }] = await ds.query(`SELECT assignee_role_label AS role_label FROM po_workflow_nodes
      WHERE po_id = $1 AND step = 'CONFIRMATION'`, [id]);
    // UAT R03: the Role granting PO.CREATE to the creator, not the creator's full name.
    expect(confirmerRole).toBe((await detail(id)).creatorRole);
    expect((await ds.query('SELECT 1 FROM roles WHERE name = $1', [confirmerRole]))).toHaveLength(1);
    expect((await get(approver, `/purchase-orders/${id}`).expect(200)).body).toMatchObject({ canDecide: true, canConfirm: false });
    await act(admin, id, 'approve').expect(403);
    await act(approver, id, 'approve').expect(204);
    expect(await detail(id)).toMatchObject({ approvalStatus: 'WAITING_FOR_CONFIRMATION', assignedApproverId: adminId, canConfirm: true });
    await act(approver, id, 'confirm').expect(403); // nobody confirms for the creator, ADMIN included
    const poLine = (await detail(id)).lines[0].id;
    expect((await post(admin, '/goods-receipt-requests', { purchaseOrderId: id, warehouseId: hcm, lines: [{ sourceLineId: poLine, quantity: 1 }] })
      .expect(422)).body.code).toBe('PO_SOURCE_NOT_DONE');
    expect((await get(admin, `/purchase-orders/${id}/lines-available-for-grr`).expect(200)).body.lines).toEqual([]);

    await act(admin, id, 'confirm').expect(204);
    const done = await detail(id);
    expect(done).toMatchObject({ approvalStatus: 'DONE', assignedApproverId: null, canCancel: true, canRecall: false });
    expect(done.history.map((h: { action: string }) => h.action)).toEqual(['CONFIRM_ORDER', 'APPROVE', 'SUBMIT']);
    expect(await nodes(id)).toEqual([
      { round: 1, step: 'APPROVAL', assignee_id: approverId, result: 'APPROVED', invalidated: false },
      { round: 1, step: 'CONFIRMATION', assignee_id: adminId, result: 'APPROVED', invalidated: false },
    ]);
    expect(await openTasks(id)).toEqual([]);
    const forApprover = (await get(approver, '/po-notifications').expect(200)).body.filter((n: { poId: number }) => n.poId === id);
    expect(forApprover.map((n: { action: string }) => n.action)).toEqual(['CONFIRM_ORDER', 'REQUEST_APPROVAL']);
    const forCreator = (await get(admin, '/po-notifications').expect(200)).body.filter((n: { poId: number }) => n.poId === id);
    expect(forCreator).toMatchObject([{ action: 'REQUEST_CONFIRMATION', taskStep: 'CONFIRMATION' }]);
    expect((await get(admin, `/purchase-orders/${id}/lines-available-for-grr`).expect(200)).body.lines).toHaveLength(1);
    expect(await remaining(line)).toBe(before);
  });

  it('F02: the confirmer Role stays the submit snapshot after renaming or revoking the Role; a legacy PO without one shows none', async () => {
    const creatorRole = await role(['PO.VIEW', 'PO.CREATE'], { 'PO.VIEW': ['CREATOR', 'ASSIGNED'], 'PO.CREATE': ['CREATOR'] });
    const creator = await employee([creatorRole], false);
    await ds.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [creator.id, await role(['PR.VIEW'], { 'PR.VIEW': ['ALL'] })]);
    const { id } = await newPo(2, true, creator.token);
    await act(creator.token, id, 'submit', { approverId }).expect(204);
    await act(approver, id, 'approve').expect(204);
    await act(creator.token, id, 'confirm').expect(204);
    const confirmer = async () => (await detail(id)).nodes.find((n: { step: string }) => n.step === 'CONFIRMATION').assigneeRoleLabel;
    const [{ name: snapshot }] = await ds.query('SELECT name FROM roles WHERE id = $1', [creatorRole]);
    expect(await confirmer()).toBe(snapshot);
    await ds.query('UPDATE roles SET name = $2 WHERE id = $1', [creatorRole, 'Renamed after DONE']);
    expect(await confirmer()).toBe(snapshot);
    await ds.query(`DELETE FROM role_permissions WHERE role_id = $1
      AND permission_id = (SELECT id FROM permissions WHERE code = 'PO.CREATE')`, [creatorRole]); // grant revoked
    expect(await confirmer()).toBe(snapshot);
    await ds.query('DELETE FROM user_roles WHERE user_id = $1 AND role_id = $2', [creator.id, creatorRole]); // role removed
    expect(await confirmer()).toBe(snapshot);
    // A PO submitted before the snapshot existed: its node holds a person's name, never shown as a Role, nor derived from grants.
    await ds.transaction(async m => { // the activity log is append-only: rewrite it only to fake a pre-change PO
      await m.query('SET LOCAL session_replication_role = replica');
      await m.query(`UPDATE approval_histories SET metadata = NULL WHERE document_type = 'PO' AND document_id = $1 AND action = 'SUBMIT'`, [id]);
    });
    await ds.query(`UPDATE po_workflow_nodes SET assignee_role_label = 'Administrator Person' WHERE po_id = $1 AND step = 'CONFIRMATION'`, [id]);
    expect(await confirmer()).toBeNull();
  });

  it('submit requires delivery date, payment term, delivery location and the PR allocation', async () => {
    const { id, line } = await newPo(2, false);
    const missing = (await act(admin, id, 'submit', { approverId }).expect(422)).body;
    expect(missing.code).toBe('PO_NOT_READY');
    expect(missing.detail).toContain('expectedDeliveryDate, paymentTermId, deliveryLocationId');
    await readyPo(ds, id);
    await ds.query('UPDATE purchase_order_lines SET quantity = 6 WHERE purchase_order_id = $1', [id]); // beyond PR line 5
    expect((await act(admin, id, 'submit', { approverId }).expect(422)).body.code).toBe('QUANTITY_LIMIT_EXCEEDED');
    expect((await detail(id)).approvalStatus).toBe('DRAFT');
    expect(Number(await remaining(line))).toBe(0); // the PR line stays fully held (6 > 5)
  });

  it('requires a positive unit price on every line within the approved PR price at submit', async () => {
    const { id } = await newPo();
    for (const [price, code] of [[null, 'PO_NOT_READY'], ['0', 'PO_NOT_READY'], ['999999999', 'PO_UNIT_PRICE_EXCEEDS_PR']]) {
      await ds.query('UPDATE purchase_order_lines SET unit_price = $2 WHERE purchase_order_id = $1', [id, price]);
      expect((await act(admin, id, 'submit', { approverId }).expect(422)).body.code).toBe(code);
      expect(await nodes(id)).toEqual([]);
    }
  });

  it('B23 persists and clears the planned PO approver without starting workflow', async () => {
    const line = await prLine(4);
    const { id } = (await post(admin, '/purchase-orders', { supplierId: prFixturePrice.supplierId,
      draftApproverId: approverId, lines: [{ sourceLineId: line, quantity: 2 }] }).expect(201)).body;
    const alternate = await employee([await role(['PO.VIEW', 'PO.APPROVE'], { 'PO.VIEW': ['ASSIGNED'], 'PO.APPROVE': ['ASSIGNED'] })]);
    expect((await detail(id)).draftApproverId).toBe(approverId);
    for (const candidate of [alternate.id, null, approverId]) {
      const before = await detail(id);
      await http().patch('/purchase-orders/' + id).set(as(admin)).send({ version: before.version,
        draftApproverId: candidate, lines: [{ id: before.lines[0].id, quantity: 2 }] }).expect(204);
      expect(await detail(id)).toMatchObject({ draftApproverId: candidate, approvalStatus: 'DRAFT', approvalRound: 0 });
    }
    expect(await nodes(id)).toEqual([]);
    expect(await ds.query('SELECT 1 FROM po_notifications WHERE po_id = $1', [id])).toEqual([]);
  });

  it('rolls back line edits when atomic PO submission fails and lists the submitted order within scope', async () => {
    const { id } = await newPo();
    const original = await detail(id);
    const update = (candidate: number) => http().patch(`/purchase-orders/${id}`).set(as(admin)).send({
      version: original.version, supplierContractNumber: 'PO6-REF', submitApproverId: candidate,
      lines: [{ id: original.lines[0].id, quantity: 3, orderDescription: 'Updated inline' }],
    });
    await update(adminId).expect(422);
    expect(await detail(id)).toMatchObject({ approvalStatus: 'DRAFT', version: original.version, supplierContractNumber: null,
      lines: [{ quantity: original.lines[0].quantity }] });
    await update(approverId).expect(204);
    const result = (await get(approver, '/purchase-orders/list?q=PO6-REF&status=WAITING_FOR_APPROVE&page=1&size=25').expect(200)).body;
    expect(result).toMatchObject({ total: 1, items: [{ id, supplierContractNumber: 'PO6-REF',
      approvalStatus: 'WAITING_FOR_APPROVE', receiptStatus: null, handlerName: expect.any(String) }] });
    expect((await get(admin, '/purchase-orders/list?q=PO6-REF&receipt=NOT_RECEIVED').expect(200)).body).toEqual({ total: 0, items: [] });
    await post(approver, `/purchase-orders/${id}/notes`, { body: 'Workflow note' }).expect(204);
    expect((await get(admin, `/purchase-orders/${id}/notes`).expect(200)).body.items).toMatchObject([{ body: 'Workflow note' }]);
  });

  it('commits only the owning session’s supplemental files and retains removed files in the DONE dossier history', async () => {
    const { id, line } = await newPo();
    await act(admin, id, 'submit', { approverId }).expect(204);
    await act(approver, id, 'approve').expect(204);
    await act(admin, id, 'confirm').expect(204);
    const url = `/purchase-orders/${id}/dossier`;
    const outsideScope = await employee([await role(['PO.VIEW'], { 'PO.VIEW': ['CREATOR'] })], false);
    const withoutView = await employee([await role(['PR.VIEW'], { 'PR.VIEW': ['ALL'] })], false);
    const session = '68a03597-19ad-483f-bce2-5bf541e99fe6';
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF');
    const file = (await http().post(`${url}/files/0?session=${session}`).set(as(admin))
      .attach('file', pdf, { filename: 'purchase-order.pdf', contentType: 'application/pdf' }).expect(201)).body;
    await get(approver, `${url}/files/${file.id}?session=${session}`).expect(404);
    const save = (body: object) => http().put(url).set(as(admin)).send({ sessionKey: session, rows: [], ...body });
    await save({ added: [file.id, file.id + 1] }).expect(404);
    expect((await get(admin, url).expect(200)).body.supplements).toEqual([]);
    await save({ added: [file.id] }).expect(200);
    expect((await get(approver, url).expect(200)).body.supplements).toMatchObject([{ id: file.id }]);
    await get(approver, `${url}/files/${file.id}`).expect(200);
    await get(outsideScope.token, `${url}/files/${file.id}`).expect(403);
    await get(withoutView.token, `${url}/files/${file.id}`).expect(403);
    const [{ purchase_requisition_id: prId }] = await ds.query(
      'SELECT purchase_requisition_id FROM purchase_requisition_lines WHERE id = $1', [line]);
    await get(admin, `/purchase-requisitions/${prId}/dossier/files/${file.id}`).expect(404);
    await save({ removed: [file.id] }).expect(200);
    expect((await get(admin, url).expect(200)).body.supplements).toEqual([]);
    await get(approver, `${url}/files/${file.id}`).expect(200);
    const done = await detail(id);
    expect(done).toMatchObject({ approvalStatus: 'DONE', approvalRound: 1 });
    expect(done.history.slice(0, 2)).toMatchObject([{ action: 'DOSSIER_UPDATE' }, { action: 'DOSSIER_UPDATE' }]);
  });

  it('snapshots configured dossier and claims its staged file only if atomic PO creation and submission succeed', async () => {
    const line = await prLine(4);
    const { id: typeId } = (await post(admin, '/dossier-types', { code: 'PO-AGREEMENT', name: 'Supplier agreement' }).expect(201)).body;
    const configUrl = '/dossier-configurations/PO';
    const config = (await get(admin, configUrl).expect(200)).body;
    await http().put(configUrl).set(as(admin)).send({ version: config.version, dossierTypeIds: [typeId] }).expect(204);
    const template = (await get(admin, '/purchase-orders/catalog/dossier').expect(200)).body;
    expect(template).toMatchObject({ canManage: true, rows: [{ dossierTypeId: typeId }] });
    const session = 'ad88587e-03d6-46cc-b38f-abbef9af9a29';
    const stagePath = `/purchase-orders/dossier-staging/${session}`;
    const { id: fileId } = (await http().post(`${stagePath}/${typeId}`).set(as(admin))
      .attach('file', Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n'),
        { filename: 'agreement.pdf', contentType: 'application/pdf' }).expect(201)).body;
    const draft = { supplierId: prFixturePrice.supplierId, ...poFixtureHeader, supplierContractNumber: 'PO6-CREATE',
      lines: [{ sourceLineId: line, quantity: 2 }], dossier: { revision: template.revision, sessionKey: session,
        rows: [{ dossierTypeId: typeId, version: 0, hasPaper: true, fileId }] } };
    await post(admin, '/purchase-orders', { ...draft, submitApproverId: adminId }).expect(422);
    expect(Number(await remaining(line))).toBe(4);
    await get(admin, `${stagePath}/${fileId}`).expect(200);
    const { id } = (await post(admin, '/purchase-orders', { ...draft, submitApproverId: approverId  }).expect(201)).body;
    expect(await detail(id)).toMatchObject({ approvalStatus: 'WAITING_FOR_APPROVE', approvalRound: 1 });
    expect((await get(admin, `/purchase-orders/${id}/dossier`).expect(200)).body.rows)
      .toMatchObject([{ dossierTypeId: typeId, hasPaper: true, file: { id: fileId } }]);
    await get(admin, `${stagePath}/${fileId}`).expect(404);
  });

  it('commits edited lines and a staged dossier together, including rollback when submission fails', async () => {
    const { id, line } = await newPo();
    const url = `/purchase-orders/${id}`;
    const sessionKey = '9871f301-91dd-4cf9-9971-d5c19cf6d879';
    const file = (await http().post(`${url}/dossier/files/0?session=${sessionKey}`).set(as(admin))
      .attach('file', Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF'),
        { filename: 'po-edit.pdf', contentType: 'application/pdf' }).expect(201)).body;
    const before = await detail(id);
    const body = { version: before.version, lines: [{ id: before.lines[0].id, quantity: 3 }],
      dossier: { rows: [], sessionKey, added: [file.id] } };
    const save = (changes: object = {}) => http().patch(url).set(as(admin)).send({ ...body, ...changes });

    await save({ submitApproverId: adminId }).expect(422);
    expect(await detail(id)).toMatchObject({ version: before.version, approvalStatus: 'DRAFT', lines: [{ quantity: '2' }] });
    expect(Number(await remaining(line))).toBe(3);
    expect((await get(admin, `${url}/dossier`).expect(200)).body.supplements).toEqual([]);
    await get(admin, `${url}/dossier/files/${file.id}?session=${sessionKey}`).expect(200);

    await save().expect(204);
    expect(await detail(id)).toMatchObject({ lines: [{ quantity: '3', remainingToOrder: '2', availableQuantity: '5' }] });
    expect((await get(admin, `${url}/dossier`).expect(200)).body.supplements).toMatchObject([{ id: file.id }]);
    await get(admin, `${url}/dossier/files/${file.id}`).expect(200);
  });

  it('applies ASSIGNED across handover, recall, previous decisions and confirmation', async () => {
    const assigned = await role(['PO.VIEW', 'PO.APPROVE'], { 'PO.VIEW': ['ASSIGNED'], 'PO.APPROVE': ['ASSIGNED'] });
    const creatorRole = await role(['PO.VIEW', 'PO.CREATE'], { 'PO.VIEW': ['CREATOR', 'ASSIGNED'], 'PO.CREATE': ['CREATOR'] });
    const a = await employee([assigned]);
    const b = await employee([assigned]);
    const creator = await employee([creatorRole], false);
    // PO creation checks the source PR separately from PO workflow access.
    const sourceRole = await role(['PR.VIEW'], { 'PR.VIEW': ['ALL'] });
    await ds.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [creator.id, sourceRole]);
    const { id } = await newPo(2, true, creator.token);
    const path = '/purchase-orders/' + id;
    const picker = async () => path + '/reassignment-candidates?' + new URLSearchParams(
      Object.entries(await poContext(ds, id)).map(([key, value]) => [key, String(value)]));
    const visible = async (token: string, expected: boolean) => {
      for (const suffix of ['', '/history', '/lines']) await get(token, path + suffix).expect(expected ? 200 : 403);
      const { body } = await get(token, '/purchase-orders').expect(200);
      expect(body.some((row: { id: number }) => row.id === id)).toBe(expected);
    };
    const handover = (token: string, assigneeId: number) => act(token, id, 'reassign', { assigneeId, reason: 'Handover' });

    await visible(a.token, false);
    await act(creator.token, id, 'submit', { approverId: a.id }).expect(204);
    await visible(a.token, true);
    await visible(b.token, false);
    expect((await get(creator.token, path).expect(200)).body.canReassign).toBe(true);
    expect((await get(creator.token, await picker()).expect(200)).body.candidates).toEqual(expect.arrayContaining([expect.objectContaining({ id: b.id })]));
    await handover(a.token, b.id).expect(403);
    await ds.query(`UPDATE role_permission_scopes SET scope_type = 'ORG_UNIT'
      WHERE role_id = $1 AND permission_id = (SELECT id FROM permissions WHERE code = 'PO.CREATE')`, [creatorRole]);
    await get(creator.token, await picker()).expect(403);
    await handover(creator.token, b.id).expect(403);
    const dispatcher = await employee([await role(['PO.VIEW', 'PO.REASSIGN'], { 'PO.VIEW': ['ALL'], 'PO.REASSIGN': ['ALL'] })], false);
    await handover(dispatcher.token, b.id).expect(204);
    await visible(a.token, false);
    await visible(b.token, true);
    await act(a.token, id, 'approve').expect(403);
    await ds.query(`UPDATE role_permission_scopes SET scope_type = 'CREATOR'
      WHERE role_id = $1 AND permission_id = (SELECT id FROM permissions WHERE code = 'PO.CREATE')`, [creatorRole]);

    await act(creator.token, id, 'recall', { reason: 'Fix before approval' }).expect(204);
    await visible(b.token, false);
    await act(creator.token, id, 'submit', { approverId: a.id }).expect(204);
    await act(a.token, id, 'reject', { reason: 'Fix terms' }).expect(204);
    await visible(a.token, true);
    await act(creator.token, id, 'submit', { approverId: a.id }).expect(204);
    await handover(creator.token, b.id).expect(204);
    await visible(a.token, true);
    await act(a.token, id, 'approve').expect(403);
    await act(b.token, id, 'approve').expect(204);
    await get(admin, await picker()).expect(409);
    await handover(admin, a.id).expect(409);
    await act(creator.token, id, 'recall', { reason: 'Fix after approval' }).expect(204);
    await visible(b.token, true);
    await act(creator.token, id, 'submit', { approverId: b.id }).expect(204);
    await act(b.token, id, 'approve').expect(204);
    await act(creator.token, id, 'confirm').expect(204);
    await ds.query(`DELETE FROM role_permission_scopes WHERE role_id = $1 AND scope_type = 'CREATOR'
      AND permission_id = (SELECT id FROM permissions WHERE code = 'PO.VIEW')`, [creatorRole]);
    await visible(creator.token, true);
  });

  it('reject (reason) → edit → resubmit in a new round; recall from both waiting states invalidates the round', async () => {
    const { id } = await newPo(2);
    await act(admin, id, 'submit', { approverId }).expect(204);
    expect((await act(approver, id, 'reject', { reason: '  ' }).expect(422)).body.code).toBe('REASON_REQUIRED');
    await act(approver, id, 'reject', { reason: 'Giá cao' }).expect(204);
    const rejected = await detail(id);
    expect(rejected).toMatchObject({ approvalStatus: 'REJECTED', canEdit: true, rejection: { reason: 'Giá cao' } });
    await http().patch(`/purchase-orders/${id}`).set(as(admin)).send({ version: rejected.version, lines: [{ id: rejected.lines[0].id, quantity: 1 }] }).expect(204);
    const stale = await poContext(ds, id);
    await act(admin, id, 'submit', { approverId }).expect(204);
    expect((await post(approver, `/purchase-orders/${id}/approve`, stale).expect(409)).body.code).toBe('STALE_WORKFLOW_CONTEXT');
    expect((await detail(id)).history.slice(0, 2).map((h: { action: string; round: number }) => [h.action, h.round])).toEqual([['RESUBMIT', 2], ['EDIT', 1]]);
    await act(approver, id, 'approve').expect(204);

    expect((await act(admin, id, 'recall', { reason: ' ' }).expect(422)).body.code).toBe('REASON_REQUIRED');
    await act(admin, id, 'recall', { reason: 'Đổi điều khoản' }).expect(204);
    expect(await detail(id)).toMatchObject({ approvalStatus: 'DRAFT', approvalRound: 2, assignedApproverId: null });
    expect(await nodes(id)).toEqual([
      { round: 1, step: 'APPROVAL', assignee_id: approverId, result: 'REJECTED', invalidated: false },
      { round: 1, step: 'CONFIRMATION', assignee_id: adminId, result: null, invalidated: false },
      { round: 2, step: 'APPROVAL', assignee_id: approverId, result: 'APPROVED', invalidated: true },
      { round: 2, step: 'CONFIRMATION', assignee_id: adminId, result: null, invalidated: true },
    ]);
    expect(await openTasks(id)).toEqual([]);
    expect((await get(approver, '/po-notifications')).body.find((n: { poId: number }) => n.poId === id)).toMatchObject({ action: 'RECALL', reason: 'Đổi điều khoản' });

    await act(admin, id, 'submit', { approverId }).expect(204); // round 3
    await act(admin, id, 'recall', { reason: 'Sai NCC' }).expect(204);
    expect(await detail(id)).toMatchObject({ approvalStatus: 'DRAFT', approvalRound: 3 });
    expect(await openTasks(id)).toEqual([]);
    expect((await act(admin, id, 'recall', { reason: 'x' }).expect(409)).body.code).toBe('INVALID_STATUS');
  });

  it('reassigns only the waiting approval, with PO.REASSIGN, a reason and an eligible candidate', async () => {
    const other = await employee([await role(['PO.VIEW', 'PO.APPROVE'], { 'PO.VIEW': ['ALL'], 'PO.APPROVE': ['ALL'] })]);
    const outOfScope = await employee([await role(['PO.VIEW', 'PO.APPROVE'], { 'PO.VIEW': ['ALL'], 'PO.APPROVE': ['ORG_UNIT'] })]);
    const noPermission = await employee([await role(['PO.VIEW'], { 'PO.VIEW': ['ALL'] })]);
    const { id } = await newPo(1);
    await act(admin, id, 'submit', { approverId }).expect(204);
    const ids = (await get(admin, `/purchase-orders/${id}/reassignment-candidates?${new URLSearchParams(
      Object.entries(await poContext(ds, id)).map(([k, v]) => [k, String(v)]))}`).expect(200)).body.candidates.map((c: { id: number }) => c.id);
    expect(ids).toContain(other.id);
    expect(ids).not.toContain(outOfScope.id); // PO.APPROVE scope does not reach this PO
    expect(ids).not.toContain(noPermission.id);
    expect(ids).not.toContain(approverId); // current assignee
    await act(other.token, id, 'reassign', { assigneeId: other.id, reason: 'x' }).expect(403); // no PO.REASSIGN
    expect((await act(admin, id, 'reassign', { assigneeId: other.id, reason: ' ' }).expect(422)).body.code).toBe('REASON_REQUIRED');
    expect((await act(admin, id, 'reassign', { assigneeId: approverId, reason: 'x' }).expect(422)).body.code).toBe('PO_SAME_ASSIGNEE');
    expect((await act(admin, id, 'reassign', { assigneeId: outOfScope.id, reason: 'x' }).expect(422)).body.code).toBe('PO_CANDIDATE_NOT_ELIGIBLE');
    expect((await act(admin, id, 'reassign', { assigneeId: adminId, reason: 'x' }).expect(422)).body.code).toBe('PO_CANDIDATE_NOT_ELIGIBLE');
    await act(admin, id, 'reassign', { assigneeId: other.id, reason: 'Nghỉ phép' }).expect(204);
    await get(approver, '/purchase-orders/' + id).expect(200); // independent ALL scope
    await act(approver, id, 'approve').expect(403);
    expect(await openTasks(id)).toEqual([{ recipient_id: other.id, task_step: 'APPROVAL' }]);
    await act(other.token, id, 'approve').expect(204);
    // The confirmation step belongs to the creator: never reassigned, even by ADMIN.
    expect((await act(admin, id, 'reassign', { assigneeId: approverId, reason: 'x' }).expect(409)).body.code).toBe('INVALID_STATUS');
    expect((await detail(id)).history.map((h: { action: string }) => h.action)).toEqual(['APPROVE', 'REASSIGN', 'SUBMIT']);
  });

  it('cancels DRAFT/REJECTED/DONE with a reason; a DONE PO with an active GRR is kept; cancel frees the allocation', async () => {
    const { id, line } = await newPo(2);
    expect((await act(admin, id, 'cancel', { reason: ' ' }).expect(422)).body.code).toBe('REASON_REQUIRED');
    await act(admin, id, 'submit', { approverId }).expect(204);
    expect((await act(admin, id, 'cancel', { reason: 'x' }).expect(409)).body.code).toBe('INVALID_STATUS');
    await act(approver, id, 'approve').expect(204);
    await act(admin, id, 'confirm').expect(204);
    const poLine = (await detail(id)).lines[0].id;
    const grr = (await post(admin, '/goods-receipt-requests', { purchaseOrderId: id, warehouseId: hcm, lines: [{ sourceLineId: poLine, quantity: 1 }] })
      .expect(201)).body.id;
    expect((await detail(id)).canCancel).toBe(false);
    expect((await act(admin, id, 'cancel', { reason: 'x' }).expect(409)).body.code).toBe('HAS_ACTIVE_CHILD_DOCUMENTS');
    await post(admin, `/goods-receipt-requests/${grr}/cancel`, { ...await grrContext(ds, grr), reason: 'Nhầm PO' }).expect(204);
    expect(Number(await remaining(line))).toBe(3);
    await act(admin, id, 'cancel', { reason: 'NCC hết hàng' }).expect(204);
    expect(await detail(id)).toMatchObject({ approvalStatus: 'CANCELED', canCancel: false });
    expect(Number(await remaining(line))).toBe(5);
    expect((await get(approver, '/po-notifications')).body.find((n: { poId: number }) => n.poId === id)).toMatchObject({ action: 'CANCEL' });
  });

  it('approve is atomic: a failing task insert leaves status, nodes, history and tasks unchanged', async () => {
    const { id } = await newPo(1);
    await act(admin, id, 'submit', { approverId }).expect(204);
    await ds.query(`CREATE FUNCTION fail_po_task_fixture() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'po task fixture failure'; END $$;
      CREATE TRIGGER fail_po_task_fixture BEFORE INSERT ON po_notifications
      FOR EACH ROW WHEN (NEW.action = 'REQUEST_CONFIRMATION') EXECUTE FUNCTION fail_po_task_fixture()`);
    try {
      const before = [await detail(id), await nodes(id), await openTasks(id)];
      await act(approver, id, 'approve').expect(500);
      expect([await detail(id), await nodes(id), await openTasks(id)]).toEqual(before);
    } finally {
      await ds.query('DROP TRIGGER fail_po_task_fixture ON po_notifications; DROP FUNCTION fail_po_task_fixture()');
    }
    await act(approver, id, 'approve').expect(204);
  });
});
