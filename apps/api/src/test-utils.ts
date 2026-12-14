// Shared bootstrap for integration tests against a real PostgreSQL (TEST_DATABASE_URL). Requires `pnpm db:up`.
import './database/env';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { currentStep } from './modules/procurement/pr-workflow';
import { currentStep as poStep } from './modules/procurement/po-workflow';
import { currentStep as grrStep } from './modules/inbound/grr-workflow';
import { GrrService } from './modules/inbound/grr.service';
import { currentStep as grStep } from './modules/inbound/gr-workflow';
import { GrService } from './modules/inbound/gr.service';
import { ProcurementService } from './modules/procurement/procurement.service';
import type { CurrentUser } from './modules/identity/auth';
import { cloneTestDatabase } from './test-db';
import { PRICE_DEPENDENCIES } from './modules/identity/authorization';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
// Fixture: suites sign in far more often than a person; rate-limit tests lower these explicitly.
process.env.AUTH_LOGIN_LIMIT_PER_IP ??= '100000';
process.env.AUTH_LOGIN_LIMIT_PER_ACCOUNT ??= '100000';
process.env.AUTH_PASSWORD_CHECK_LIMIT ??= '100000';

/**
 * Gives the suite a fresh clone of the Test template (built once by globalSetup: migrations, seed, Test fixture), boots the app.
 * `salesAssignments: false` starts with every candidate group empty.
 */
export async function bootTestApp({ salesAssignments = true } = {}): Promise<{ app: INestApplication; ds: DataSource }> {
  await cloneTestDatabase();
  // Imported after DATABASE_URL points at the test database.
  const { AppModule } = await import('./app.module');
  process.env.SEED_ROLE_USERS_PASSWORD = 'role-users-test';

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  const ds = app.get(DataSource);
  if (!salesAssignments) await ds.query('DELETE FROM workflow_candidate_members');
  // Test only: a rollback rehearsal that reverts past INV5.1a and runs it again drops the groups; later cases in the suite
  // get the template state back (PROJECT project group holding every unmapped warehouse), as the seed builds it.
  const run = ds.runMigrations.bind(ds);
  ds.runMigrations = async (...args) => {
    const applied = await run(...args);
    if (applied.some(m => m.name === 'WarehouseGroups1736726400000')) {
      await ds.query(`INSERT INTO warehouse_groups (code, name, is_project) VALUES ('PROJECT', 'Nhóm kho dự án', true);
        UPDATE warehouses SET warehouse_group_id = (SELECT id FROM warehouse_groups WHERE is_project) WHERE warehouse_group_id IS NULL`);
    }
    return applied;
  };
  return { app, ds };
}

/** OA7.1 TD-B1: registered migration names strictly before / after `name`, in run order. */
export async function migrationNames(name: string) {
  const { dataSourceOptions } = await import('./database/data-source');
  const names = (dataSourceOptions().migrations as Function[]).map(migration => migration.name);
  const at = names.indexOf(name);
  if (at < 0) throw new Error(`Unknown migration ${name}`);
  return { before: names.slice(0, at), after: names.slice(at + 1) };
}

/** OA7.1 TD-B1: reverts every applied migration newer than `name`, so a new migration never needs a spec change here. */
export async function revertTo(ds: DataSource, name: string) {
  for (;;) {
    const [last] = await ds.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1');
    if (!last) throw new Error(`Migration ${name} is not applied`);
    if (last.name === name) return;
    await ds.undoLastMigration();
  }
}

export async function includeAssignmentCandidate(ds: DataSource, slot: 'SALES' | 'PM', userId: number) {
  await ds.query(`INSERT INTO workflow_candidate_members (group_id, user_id, created_by)
    SELECT id, $2, $2 FROM workflow_candidate_groups WHERE code = $1 ON CONFLICT DO NOTHING`, [`SC_RESPONSIBLE_${slot}`, userId]);
}

export async function pmAssignment(ds: DataSource, id: number, userId: number | null) {
  const [{ version }] = await ds.query('SELECT version FROM sales_contracts WHERE id = $1', [id]);
  return { version: version as number, userId, reason: 'Fixture assignment' };
}

export async function login(app: INestApplication, username: string, password: string): Promise<string> {
  const res = await request(app.getHttpServer()).post('/auth/login').send({ username, password }).expect(200);
  return res.body.accessToken;
}

/** UoM PCS ("Cái"): the seed inserts it first into the freshly recreated schema, so its id is always 1. */
export const PCS_UOM_ID = 1;

export async function prContext(ds: DataSource, id: number) {
  const [doc] = await ds.query('SELECT version, approval_round, approval_status FROM purchase_requisitions WHERE id = $1', [id]);
  return { version: doc.version as number, round: doc.approval_round as number, step: currentStep(doc.approval_status) };
}

export async function prPickerPath(ds: DataSource, path: string, reassignment = false) {
  const id = Number(path.split('/').at(-1));
  const { version, round, step } = await prContext(ds, id);
  return reassignment ? `${path}/reassignment-candidates?version=${version}&round=${round}&step=${step}`
    : `${path}/candidates?version=${version}`;
}

export async function setPrCandidateGroup(app: INestApplication, ds: DataSource, token: string, pool: string, userIds: number[]) {
  const code = pool === 'RECEIPT' ? 'PR_RECEIVE' : `PR_APPROVE_${pool}`;
  const [{ id, version }] = await ds.query('SELECT id, version FROM workflow_candidate_groups WHERE code = $1', [code]);
  await request(app.getHttpServer()).put(`/admin/workflow-groups/${id}`).auth(token, { type: 'bearer' })
    .send({ version, roleIds: [], userIds }).expect(200);
}

export async function prSubmission(ds: DataSource, id: number, route = 'SALES') {
  const users = await ds.query(`SELECT username, id FROM users WHERE username IN ('sales-head', 'pm-head', 'purchaser')`);
  return { ...await prContext(ds, id), approverId: users.find((u: { username: string }) => u.username === (route === 'PM' ? 'pm-head' : 'sales-head')).id as number,
    receiverId: users.find((u: { username: string }) => u.username === 'purchaser').id as number };
}

export const prFixtureHeader = { name: 'Purchase requisition fixture' };
export const prFixturePrice = { supplierId: 900001, taxRateId: 900001, unitPrice: '100' };
export function pricedPr<T extends { lines: object[] }>(body: T) {
  return { ...prFixtureHeader, ...body, lines: body.lines.map(line => ({ ...prFixturePrice, ...line })) };
}

/** OA6.2 fixture (Test only): activation needs a contract file; a committed Common file row stands in for an upload. */
export async function attachContractFile(ds: DataSource, salesContractId: number) {
  await ds.query(`WITH f AS (
      INSERT INTO document_dossier_files (storage_key, original_name, media_type, size_bytes, uploaded_by, committed_at)
      SELECT gen_random_uuid()::text, 'contract.pdf', 'application/pdf', 1, created_by, now() FROM sales_contracts WHERE id = $1
      RETURNING id)
    UPDATE sales_contracts SET contract_file_id = (SELECT id FROM f) WHERE id = $1`, [salesContractId]);
}

/** OA6.5a: a valid Create-page HĐ document (draft, no lines); override any field. */
export function scBody(body: Record<string, unknown> = {}) {
  return { intent: 'DRAFT', name: 'HĐ fixture', contractDate: '2026-11-30', lines: [], requestKey: crypto.randomUUID(), ...body };
}

type ScSaved = { version: number; name: string; customerId: number; responsibleSalesUserId: number; contractDate: string; externalNumber: string | null;
  expectedDeliveryDate: string | null; description: string | null; responsiblePmUserId: number | null;
  lines: { id: number; itemCode: string; itemName: string; itemDescription: string | null; note: string | null; unitOfMeasureId: number; quantity: string }[] };

/** OA6.5a: the saved contract as an Edit-page save body (lines keep their ids); `changes` override it. */
export async function scSaveBody(app: INestApplication, token: string, id: number, changes: Record<string, unknown> = {}) {
  const d: ScSaved = (await request(app.getHttpServer()).get(`/sales-contracts/${id}`).set('Authorization', `Bearer ${token}`).expect(200)).body;
  return { intent: 'DRAFT', version: d.version, name: d.name, customerId: d.customerId, responsibleSalesUserId: d.responsibleSalesUserId,
    contractDate: d.contractDate, externalNumber: d.externalNumber, expectedDeliveryDate: d.expectedDeliveryDate, description: d.description,
    lines: d.lines.map(({ id: lineId, itemCode, itemName, itemDescription, note, unitOfMeasureId, quantity }) =>
      ({ id: lineId, itemCode, itemName, itemDescription, note, unitOfMeasureId, quantity: Number(quantity) })), ...changes };
}

/**
 * OA6.5a: Chốt through the real save API (PUT with intent ACTIVATE). Fixture (Test only): a contract without a PM gets
 * `pmUserId` (default: the seeded `pm`, member of SC_RESPONSIBLE_PM) by SQL, so actors without ASSIGN_PM can activate;
 * PM assignment through the save API is covered in sales-contract-document.int.spec. The file must already be attached.
 */
export async function activateContract(app: INestApplication, ds: DataSource, token: string, id: number, { status = 204, pmUserId }: { status?: number; pmUserId?: number } = {}) {
  await ds.query(`UPDATE sales_contracts SET responsible_pm_user_id = COALESCE($2, (SELECT id FROM users WHERE username = 'pm'))
    WHERE id = $1 AND responsible_pm_user_id IS NULL`, [id, pmUserId ?? null]);
  const body = await scSaveBody(app, token, id, { intent: 'ACTIVATE' });
  return request(app.getHttpServer()).put(`/sales-contracts/${id}`).set('Authorization', `Bearer ${token}`).send(body).expect(status);
}

/** PO4 fixture: commercial header required to submit (payment term and delivery location rows from the Test template). */
export const poFixtureHeader = { expectedDeliveryDate: '2026-12-31', paymentTermId: 900001, deliveryLocationId: 900001 };

export async function poContext(ds: DataSource, id: number) {
  const [doc] = await ds.query('SELECT version, approval_round, approval_status FROM purchase_orders WHERE id = $1', [id]);
  return { version: doc.version as number, round: doc.approval_round as number, step: poStep(doc.approval_status) };
}

/** Fills the required header by SQL (fixture only), so callers keep creating POs with lines only. */
export async function readyPo(ds: DataSource, id: number) {
  await ds.query(`UPDATE purchase_orders SET expected_delivery_date = $2, payment_term_id = $3, payment_term_name = 'PO fixture payment term',
    delivery_location_id = $4, delivery_location_name = 'PO fixture delivery location' WHERE id = $1 AND expected_delivery_date IS NULL`,
  [id, poFixtureHeader.expectedDeliveryDate, poFixtureHeader.paymentTermId, poFixtureHeader.deliveryLocationId]);
}

/** DRAFT PO → DONE over HTTP: creator submits to `approverId` (a PO_APPROVE candidate), approver approves, creator confirms. */
export async function completePo(app: INestApplication, ds: DataSource, creator: string, approver: string, approverId: number, id: number) {
  const post = async (token: string, action: string, body: object) =>
    request(app.getHttpServer()).post(`/purchase-orders/${id}/${action}`).set('Authorization', `Bearer ${token}`)
      .send({ ...await poContext(ds, id), ...body }).expect(204);
  await readyPo(ds, id);
  await post(creator, 'submit', { approverId });
  await post(approver, 'approve', {});
  await post(creator, 'confirm', {});
}

/** Same as `completePo`, through the service (suites that drive Procurement directly). */
export async function completePoAs(app: INestApplication, ds: DataSource, id: number, creator: CurrentUser, approver: CurrentUser) {
  const proc = app.get(ProcurementService);
  await readyPo(ds, id);
  await proc.submitPo(id, creator, { ...await poContext(ds, id), approverId: approver.id });
  await proc.actOnPo(id, approver, 'approve', await poContext(ds, id));
  await proc.actOnPo(id, creator, 'confirm', await poContext(ds, id));
}

/** INV2.1: the seeded HCM branch (Dev/Test seed maps the HCM warehouse to it); fixture warehouses join it too. */
export async function hcmBranch(ds: DataSource): Promise<number> {
  return (await ds.query(`SELECT id FROM branches WHERE code = 'HCM'`))[0].id;
}

/** INV2.6b fixture (PRICE-AUTH-09): a role holding PR/PO.CREATE also holds its VIEW_PRICE, as Role Management requires. */
export function withPriceDependencies(permissions: string[]) {
  return [...new Set([...permissions, ...permissions.flatMap(p => PRICE_DEPENDENCIES[p] ?? [])])];
}

/** INV2.6c: workflow context of a GRR (version, round, step), as the detail page sends it. */
export async function grrContext(ds: DataSource, id: number) {
  const [doc] = await ds.query('SELECT version, approval_round, approval_status FROM goods_receipt_requests WHERE id = $1', [id]);
  return { version: doc.version as number, round: doc.approval_round as number, step: grrStep(doc.approval_status) };
}

/** Test fixture: `userId` becomes a GRR_APPROVE candidate at the branch of GRR `id`'s warehouse (GRR-WF-02). */
export async function grrApproverAt(ds: DataSource, id: number, userId: number) {
  await ds.query(`INSERT INTO workflow_candidate_members (group_id, user_id, branch_id, created_by)
    SELECT g.id, $2, w.branch_id, $2 FROM workflow_candidate_groups g CROSS JOIN goods_receipt_requests d JOIN warehouses w ON w.id = d.warehouse_id
    WHERE g.code = 'GRR_APPROVE' AND d.id = $1 ON CONFLICT DO NOTHING`, [id, userId]);
}

/** DRAFT GRR → APPROVED through the service: `approver` joins GRR_APPROVE at the warehouse branch, creator submits, approver approves. */
export async function approveGrrAs(app: INestApplication, ds: DataSource, id: number, creator: CurrentUser, approver: CurrentUser) {
  const grr = app.get(GrrService);
  await grrApproverAt(ds, id, approver.id);
  await grr.submit(id, creator, { ...await grrContext(ds, id), approverId: approver.id });
  await grr.act(id, approver, 'approve', await grrContext(ds, id));
}

/** INV2.7: workflow context of a GR (step by status, as the UI sends it). */
export async function grContext(ds: DataSource, id: number) {
  const [doc] = await ds.query('SELECT version, approval_round, approval_status FROM goods_receipts WHERE id = $1', [id]);
  return { version: doc.version as number, round: doc.approval_round as number, step: grStep(doc.approval_status) };
}

/** Test fixture: `userId` becomes a GR_REVIEW and GR_APPROVE candidate at the branch of GR `id`'s warehouse (GR-WF-02). */
export async function grAssigneeAt(ds: DataSource, id: number, userId: number, groups = ['GR_REVIEW', 'GR_APPROVE']) {
  await ds.query(`INSERT INTO workflow_candidate_members (group_id, user_id, branch_id, created_by)
    SELECT g.id, $2, w.branch_id, $2 FROM workflow_candidate_groups g CROSS JOIN goods_receipts d JOIN warehouses w ON w.id = d.warehouse_id
    WHERE g.code = ANY($3) AND d.id = $1 ON CONFLICT DO NOTHING`, [id, userId, groups]);
}

/**
 * DRAFT GR → APPROVED through the service: `assignee` joins both groups at the warehouse branch, the creator submits with
 * them as reviewer and approver (INV-Q04), they review (details as saved) and approve. `until` stops earlier.
 */
export async function approveGrAs(app: INestApplication, ds: DataSource, id: number, creator: CurrentUser, assignee: CurrentUser,
  until: 'WAITING_FOR_REVIEW' | 'WAITING_FOR_APPROVE' | 'APPROVED' = 'APPROVED') {
  const gr = app.get(GrService);
  await grAssigneeAt(ds, id, assignee.id);
  await gr.submit(id, creator, { ...await grContext(ds, id), reviewerId: assignee.id, approverId: assignee.id });
  if (until === 'WAITING_FOR_REVIEW') return;
  await gr.review(id, assignee, await grContext(ds, id), []);
  if (until === 'WAITING_FOR_APPROVE') return;
  await gr.approve(id, assignee, await grContext(ds, id));
}

/** INV2.6d test fixture: a new DOMESTIC GRR carries its VAT invoice (GRR-DOCINFO-01: required on submit) unless the body sets one. */
export const GRR_TEST_INVOICE = { invoiceNumber: '0000123', invoiceSeries: '1C26TAA', invoiceDate: '2026-12-01' };
export function grrInvoiced(url: string, body: object): object {
  return url === '/goods-receipt-requests' && 'purchaseOrderId' in body && !('invoiceNumber' in body) ? { ...GRR_TEST_INVOICE, ...body } : body;
}

/** INV5.1a: the template's project warehouse group (seeded PROJECT), required on every new warehouse. */
export async function projectGroup(ds: DataSource): Promise<number> {
  return (await ds.query('SELECT id FROM warehouse_groups WHERE is_project'))[0].id;
}
