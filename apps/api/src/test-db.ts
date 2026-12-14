// OA7.1 TD-A1: the Test schema is built once per Jest run into a template database; every suite starts from a fresh clone.
// Only mini_erp_test and its template are ever dropped or created (guarded by name).
import { DataSource } from 'typeorm';
import { env } from './database/env';
import { TEST_DATABASE } from './database/test-fixture';

const TEMPLATE = `${TEST_DATABASE}_template`;

function testUrl() {
  const url = new URL(env('TEST_DATABASE_URL'));
  if (url.pathname !== `/${TEST_DATABASE}`) throw new Error(`TEST_DATABASE_URL must point at ${TEST_DATABASE}`);
  // OA7.3: DROP DATABASE … WITH (FORCE) only on a local server (developer Docker or the CI service), never a shared one.
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('Test database bootstrap runs only against a local PostgreSQL');
  const port = url.port || '5432';
  if (process.env.TEST_DATABASE_RESET_PORT !== port) throw new Error('Set TEST_DATABASE_RESET_PORT to the verified isolated PostgreSQL port');
  const runtime = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : undefined;
  if (runtime && (runtime.port || '5432') === port && runtime.pathname !== url.pathname) {
    throw new Error('Test database bootstrap must use a different port from the runtime database');
  }
  return url;
}

/** Runs `sql` on the server's maintenance database (CREATE/DROP DATABASE cannot run inside the target). */
async function onServer(...sql: string[]) {
  const url = testUrl();
  url.pathname = '/postgres';
  const admin = new DataSource({ type: 'postgres', url: url.toString() });
  await admin.initialize();
  try { for (const q of sql) await admin.query(q); } finally { await admin.destroy(); }
}

/** Jest globalSetup: migrate + seed + fixtures into mini_erp_test once, then freeze it as the template. */
export async function buildTemplate() {
  process.env.DATABASE_URL = testUrl().toString();
  process.env.SEED_ROLE_USERS_PASSWORD = 'role-users-test';
  const { dataSourceOptions } = await import('./database/data-source');
  const { seed } = await import('./database/seed');
  const { applyTestFixture, assertTestDatabase } = await import('./database/test-fixture');
  await onServer(`DROP DATABASE IF EXISTS ${TEMPLATE} WITH (FORCE)`, `DROP DATABASE IF EXISTS ${TEST_DATABASE} WITH (FORCE)`,
    `CREATE DATABASE ${TEST_DATABASE}`);
  const ds = new DataSource(dataSourceOptions());
  await ds.initialize();
  try {
    await assertTestDatabase(ds);
    await ds.runMigrations();
    await seed(ds, true);
    await applyTestFixture(ds);
    await ds.query(`INSERT INTO brands (code, name) VALUES ('TEST', 'Test brand');
      INSERT INTO suppliers (id, code, name) VALUES (900001, 'PR-TEST', 'PR fixture supplier');
      INSERT INTO tax_rates (id, code, name, rate) VALUES (900001, 'PR-TEST', 'Zero tax fixture', 0);
      INSERT INTO payment_terms (id, code, name) VALUES (900001, 'PO-TEST', 'PO fixture payment term');
      INSERT INTO delivery_locations (id, code, name) VALUES (900001, 'PO-TEST', 'PO fixture delivery location')`);
  } finally { await ds.destroy(); }
  await onServer(`CREATE DATABASE ${TEMPLATE} TEMPLATE ${TEST_DATABASE}`);
}

/** Per suite: replaces mini_erp_test with a clone of the template, so no suite sees another suite's data or schema changes. */
export async function cloneTestDatabase() {
  await onServer(`DROP DATABASE IF EXISTS ${TEST_DATABASE} WITH (FORCE)`, `CREATE DATABASE ${TEST_DATABASE} TEMPLATE ${TEMPLATE}`);
}
