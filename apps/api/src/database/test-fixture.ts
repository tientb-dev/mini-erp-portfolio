// Test-only fixture (OA7.1 TD-A5): readies mini_erp_test for automated tests and UAT right after migrate + seed --fixture-users.
// BA-N-15 holds at runtime and in the seed: only this fixture clears the first sign-in password change, and only on Test.
import { DataSource } from 'typeorm';
import { dataSourceOptions } from './data-source';
import { env } from './env';

export const TEST_DATABASE = 'mini_erp_test';

export async function assertTestDatabase(ds: Pick<DataSource, 'query'>) {
  const [{ database }] = await ds.query('SELECT current_database() AS database');
  if (database !== TEST_DATABASE) throw new Error(`Test fixtures require the dedicated ${TEST_DATABASE} database (got ${database})`);
}

/** Idempotent: clears the password change flag and fills the six candidate groups (PO_APPROVE: the approver fixture user; INV2.6c GRR_APPROVE at the HCM branch: the approver and the warehouse manager; INV2.7 GR_REVIEW: the approver and the warehouse manager, GR_APPROVE: the approver, the chief accountant and the COO) (OA6.6 §7 step 5). */
export async function applyTestFixture(ds: DataSource): Promise<void> {
  await ds.transaction(async m => {
    await assertTestDatabase(m);
    await m.query('UPDATE users SET must_change_password = false WHERE must_change_password');
    const [{ id: adminId }] = await m.query('SELECT id FROM users WHERE username = $1', [env('SEED_ADMIN_USERNAME')]);
    await m.query(`INSERT INTO workflow_candidate_members (group_id, user_id, created_by)
      SELECT g.id, u.id, $1 FROM (VALUES ('PR_APPROVE_SALES','sales-head'), ('PR_APPROVE_PM','pm-head'), ('PR_RECEIVE','purchaser')) f(code, username)
      JOIN users u ON u.username = f.username JOIN workflow_candidate_groups g ON g.code = f.code ON CONFLICT DO NOTHING`, [adminId]);
    await m.query(`INSERT INTO workflow_candidate_members (group_id, user_id, created_by)
      SELECT g.id, u.id, $1 FROM users u JOIN workflow_candidate_groups g ON g.code = 'PO_APPROVE'
      WHERE u.username = $2 ON CONFLICT DO NOTHING`, [adminId, env('SEED_APPROVER_USERNAME')]);
    await m.query(`INSERT INTO workflow_candidate_members (group_id, user_id, branch_id, created_by)
      SELECT g.id, u.id, b.id, $1 FROM users u JOIN workflow_candidate_groups g ON g.code = 'GRR_APPROVE' JOIN branches b ON b.code = 'HCM'
      WHERE u.username IN ($2, 'warehouse') ON CONFLICT DO NOTHING`, [adminId, env('SEED_APPROVER_USERNAME')]);
    await m.query(`INSERT INTO workflow_candidate_members (group_id, user_id, branch_id, created_by)
      SELECT g.id, u.id, b.id, $1 FROM (VALUES ('GR_REVIEW', $2), ('GR_REVIEW', 'warehouse'), ('GR_APPROVE', $2),
        ('GR_APPROVE', 'chief-accountant'), ('GR_APPROVE', 'coo')) f(code, username)
      JOIN users u ON u.username = f.username JOIN workflow_candidate_groups g ON g.code = f.code JOIN branches b ON b.code = 'HCM'
      ON CONFLICT DO NOTHING`, [adminId, env('SEED_APPROVER_USERNAME')]);
    await m.query(`INSERT INTO workflow_candidate_members (group_id, role_id, created_by)
      SELECT g.id, r.id, $1 FROM (VALUES ('SC_RESPONSIBLE_SALES','SALES'), ('SC_RESPONSIBLE_SALES','ADMIN'),
        ('SC_RESPONSIBLE_PM','PM'), ('SC_RESPONSIBLE_PM','ADMIN')) f(code, role)
      JOIN workflow_candidate_groups g ON g.code = f.code JOIN roles r ON r.code = f.role ON CONFLICT DO NOTHING`, [adminId]);
  });
}

// `pnpm seed:test-fixture`: always targets TEST_DATABASE_URL, never DATABASE_URL (Dev).
if (require.main === module) {
  const ds = new DataSource(dataSourceOptions(env('TEST_DATABASE_URL')));
  ds.initialize()
    .then(() => applyTestFixture(ds))
    .then(() => console.log('Test fixture applied'))
    .finally(() => ds.destroy());
}
