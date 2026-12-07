import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { dataSourceOptions } from './database/data-source';
import { ROLES, seed } from './database/seed';
import { bootTestApp } from './test-utils';

// PROD2: a clean production database gets only system data (no PCS/HCM, no fixture users) and a forced first password change.
describe('Production bootstrap (integration)', () => {
  const schema = 'prod_bootstrap';
  let app: INestApplication;
  let ds: DataSource;
  let clean: DataSource;

  beforeAll(async () => {
    ({ app, ds } = await bootTestApp());
  });

  afterAll(async () => {
    if (clean?.isInitialized) await clean.destroy();
    await ds?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await app?.close();
  });

  it('serves a public health check', async () => {
    await request(app.getHttpServer()).get('/health').expect(200, { status: 'ok' });
  });

  it('seeds a clean database with system data only, idempotently', async () => {
    await ds.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE; CREATE SCHEMA ${schema}`);
    clean = new DataSource({ ...dataSourceOptions(), extra: { options: `-c search_path=${schema}` } } as never);
    await clean.initialize();
    await clean.runMigrations();
    await seed(clean, false, true);
    await seed(clean, false, true);

    const count = async (table: string) => (await clean.query(`SELECT count(*)::int AS n FROM ${table}`))[0].n;
    expect(await count('units_of_measure')).toBe(0);
    expect(await count('warehouses')).toBe(0);
    expect(await count('user_warehouses')).toBe(0);
    expect(await clean.query('SELECT username, must_change_password FROM users')).toEqual([
      { username: process.env.SEED_ADMIN_USERNAME, must_change_password: true },
    ]);
    expect(await clean.query(`SELECT r.code FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id`))
      .toEqual([{ code: 'ADMIN' }]);
    const roles = (await clean.query('SELECT code FROM roles ORDER BY code')).map((r: { code: string }) => r.code);
    expect(roles).toEqual(['ADMIN', ...Object.keys(ROLES)].sort());
    expect(await count('workflow_candidate_groups')).toBeGreaterThan(0);
    expect(await count('workflow_candidate_members')).toBe(0);
  });

  it('refuses fixture users in production mode', async () => {
    await expect(seed(ds, true, true)).rejects.toThrow('Fixture users are not allowed in production');
  });
});
