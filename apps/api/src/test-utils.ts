// Shared bootstrap for integration tests against a real PostgreSQL (TEST_DATABASE_URL). Requires `pnpm db:up`.
import './database/env';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { currentStep } from './modules/procurement/pr-workflow';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
// Fixture: suites sign in far more often than a person; rate-limit tests lower these explicitly.
process.env.AUTH_LOGIN_LIMIT_PER_IP ??= '100000';
process.env.AUTH_LOGIN_LIMIT_PER_ACCOUNT ??= '100000';
process.env.AUTH_PASSWORD_CHECK_LIMIT ??= '100000';

/** Recreates the schema, runs migrations + seed, boots the app. */
export async function bootTestApp({ salesAssignments = true } = {}): Promise<{ app: INestApplication; ds: DataSource }> {
  // Imported after DATABASE_URL points at the test database.
  const { AppModule } = await import('./app.module');
  process.env.SEED_ROLE_USERS_PASSWORD = 'role-users-test';
  const { seed } = await import('./database/seed');
  const { dataSourceOptions } = await import('./database/data-source');

  const setup = new DataSource(dataSourceOptions());
  await setup.initialize();
  const [{ database }] = await setup.query('SELECT current_database() AS database');
  if (database !== 'mini_erp_test') {
    await setup.destroy();
    throw new Error('Integration fixtures require the dedicated mini_erp_test database');
  }
  await setup.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await setup.runMigrations();
  await seed(setup, true);
  await setup.query(`INSERT INTO brands (code, name) VALUES ('TEST', 'Test brand')`);
  await setup.query(`INSERT INTO suppliers (id, code, name) VALUES (900001, 'PR-TEST', 'PR fixture supplier');
    INSERT INTO tax_rates (id, code, name, rate) VALUES (900001, 'PR-TEST', 'Zero tax fixture', 0);
    INSERT INTO brand_suppliers (brand_id, supplier_id) SELECT id, 900001 FROM brands WHERE code = 'TEST'`);
  // Fixture only (BA-N-15): automated tests sign in seeded accounts directly; runtime has no bypass.
  await setup.query('UPDATE users SET must_change_password = false');
  if (salesAssignments) await setup.query(`INSERT INTO workflow_candidate_members (group_id, user_id, created_by)
    SELECT g.id, u.id, u.id FROM (VALUES ('PR_APPROVE_SALES','sales-head'), ('PR_APPROVE_PM','pm-head'), ('PR_RECEIVE','purchaser')) fixture(code, username)
    JOIN users u ON u.username = fixture.username JOIN workflow_candidate_groups g ON g.code = fixture.code`);
  if (salesAssignments) await setup.query(`INSERT INTO workflow_candidate_members (group_id, role_id, created_by)
    SELECT g.id, r.id, $1 FROM (VALUES ('SC_RESPONSIBLE_SALES','SALES'), ('SC_RESPONSIBLE_SALES','ADMIN'),
      ('SC_RESPONSIBLE_PM','PM'), ('SC_RESPONSIBLE_PM','ADMIN')) fixture(group_code, role_code)
      JOIN workflow_candidate_groups g ON g.code = fixture.group_code JOIN roles r ON r.code = fixture.role_code`,
  [(await setup.query('SELECT id FROM users WHERE username = $1', [process.env.SEED_ADMIN_USERNAME]))[0].id]);
  await setup.destroy();

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  return { app, ds: app.get(DataSource) };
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
