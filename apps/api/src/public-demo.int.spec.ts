import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { bootTestApp, login } from './test-utils';
import { hashPassword } from './modules/identity/password';
import { ModulesContainer } from '@nestjs/core';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import { demoAccounts, isDemoDeniedPermission } from './modules/identity/public-demo';

const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');

const PW = 'demo secret passphrase';

/** PROD4 Public Demo Access: one-click role sign-in, fail-closed policy on every request, limits. */
describe('Public Demo PROD4 (PostgreSQL, HTTP)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let admin: string;
  const http = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const me = (t: string) => http().get('/auth/me').set(bearer(t));
  const demoLogin = (username: string) => http().post('/auth/demo-login').send({ username });
  const tokenOf = async (username: string) => (await demoLogin(username).expect(200)).body.accessToken as string;

  let seq = 0;
  async function makeUser(role: string) {
    const username = `demo-${++seq}`;
    const [{ id }] = await ds.query(`INSERT INTO users (employee_code, username, password_hash, full_name) VALUES ($1, $1, $2, $3) RETURNING id`,
      [username, await hashPassword(PW), `Demo ${seq}`]);
    await ds.query('INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = $2', [id, role]);
    return { id: id as number, username };
  }
  const configure = (...usernames: string[]) => {
    process.env.PUBLIC_DEMO_ENABLED = 'true';
    process.env.PUBLIC_DEMO_ACCOUNTS = JSON.stringify(usernames.map(username => ({ username, label: username, description: 'role' })));
  };

  beforeAll(async () => {
    ({ app, ds } = await bootTestApp());
    admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
  }, 120_000);
  afterEach(() => {
    for (const k of ['PUBLIC_DEMO_ENABLED', 'PUBLIC_DEMO_ACCOUNTS', 'PUBLIC_DEMO_LOGIN_LIMIT_PER_IP', 'PUBLIC_DEMO_WRITE_LIMIT_PER_IP',
      'PUBLIC_DEMO_MAX_FILE_BYTES', 'PUBLIC_DEMO_STORAGE_BYTES']) delete process.env[k];
  });
  // Suites sign in far more often than visitors; the rate-limit test lowers these explicitly.
  beforeEach(() => { process.env.PUBLIC_DEMO_LOGIN_LIMIT_PER_IP = process.env.PUBLIC_DEMO_WRITE_LIMIT_PER_IP = '100000'; });
  afterAll(async () => app?.close());

  it('is off by default and lists nothing; config without the switch or invalid JSON stays off', async () => {
    const u = await makeUser('SALES');
    expect((await http().get('/auth/demo-accounts').expect(200)).body).toEqual([]);
    await demoLogin(u.username).expect(403);
    process.env.PUBLIC_DEMO_ACCOUNTS = JSON.stringify([{ username: u.username, label: 'x', description: 'y' }]);
    await demoLogin(u.username).expect(403);
    expect(demoAccounts({ PUBLIC_DEMO_ENABLED: 'true', PUBLIC_DEMO_ACCOUNTS: '{oops' })).toEqual([]);
  });

  it('lists configured roles without credentials and signs in only those accounts', async () => {
    const u = await makeUser('SALES');
    const other = await makeUser('SALES');
    configure(u.username);
    const list = (await http().get('/auth/demo-accounts').expect(200)).body;
    expect(list).toEqual([{ username: u.username, label: u.username, description: 'role' }]);
    const t = await tokenOf(u.username.toUpperCase());
    expect((await me(t).expect(200)).body).toMatchObject({ id: u.id, isDemo: true });
    await demoLogin(other.username).expect(403);
    await demoLogin(process.env.SEED_ADMIN_USERNAME!).expect(403);
    // Normal sign-in is unchanged and not a demo session.
    const normal = await login(app, u.username, PW);
    expect((await me(normal).expect(200)).body.isDemo).toBe(false);
  });

  it('refuses ADMIN and accounts with administrative grants even when configured', async () => {
    configure(process.env.SEED_ADMIN_USERNAME!);
    await demoLogin(process.env.SEED_ADMIN_USERNAME!).expect(403);
    const u = await makeUser('SALES');
    await ds.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = 'ADMIN'`, [u.id]);
    configure(u.username);
    await demoLogin(u.username).expect(403);
  });

  it('refuses inactive and must-change-password accounts', async () => {
    const inactive = await makeUser('SALES');
    const pending = await makeUser('SALES');
    await ds.query('UPDATE users SET is_active = false WHERE id = $1', [inactive.id]);
    await ds.query('UPDATE users SET must_change_password = true WHERE id = $1', [pending.id]);
    configure(inactive.username, pending.username);
    await demoLogin(inactive.username).expect(403);
    await demoLogin(pending.username).expect(403);
  });

  it('ends open demo sessions on escalation, removal from the list or switch-off; a normal session is unaffected', async () => {
    const u = await makeUser('SALES');
    configure(u.username);
    const t = await tokenOf(u.username);
    const normal = await login(app, u.username, PW);
    const [{ id: adminRole }] = await ds.query(`SELECT id FROM roles WHERE code = 'ADMIN'`);
    await ds.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [u.id, adminRole]);
    await me(t).expect(401);
    await me(normal).expect(200);
    await ds.query('DELETE FROM user_roles WHERE user_id = $1 AND role_id = $2', [u.id, adminRole]);
    await me(t).expect(200); // policy is evaluated live; the session itself was never widened
    configure('someone-else');
    await me(t).expect(401);
    configure(u.username);
    await me(t).expect(200);
    delete process.env.PUBLIC_DEMO_ENABLED;
    await me(t).expect(401);
  });

  it('blocks password and profile changes and admin APIs for demo sessions', async () => {
    const u = await makeUser('SALES');
    configure(u.username);
    const t = await tokenOf(u.username);
    expect((await http().post('/auth/change-password').set(bearer(t))
      .send({ currentPassword: PW, newPassword: 'another long passphrase' }).expect(403)).body.code).toBe('DEMO_RESTRICTED');
    await http().patch('/me').set(bearer(t)).send({}).expect(403);
    await http().get('/admin/roles').set(bearer(t)).expect(403);
    await http().post(`/admin/users/${u.id}/reset-password`).set(bearer(t)).send({ temporaryPassword: 'x'.repeat(16), version: 1 }).expect(403);
  });

  it('supports concurrent sessions of one demo account; logout ends only its own', async () => {
    const u = await makeUser('SALES');
    configure(u.username);
    const [a, b] = await Promise.all([tokenOf(u.username), tokenOf(u.username)]);
    await http().post('/auth/logout').set(bearer(a)).expect(204);
    await me(a).expect(401);
    await me(b).expect(200);
    // A disabled account ends every demo session (existing revoke path).
    const [{ version }] = await ds.query('SELECT version FROM users WHERE id = $1', [u.id]);
    await http().patch(`/admin/users/${u.id}/account-status`).set(bearer(admin)).send({ isActive: false, version }).expect(204);
    await me(b).expect(401);
  });

  it('works while the account is locked out by bad passwords (lockout guards the password only)', async () => {
    const u = await makeUser('SALES');
    await ds.query(`UPDATE users SET locked_until = now() + interval '15 minutes' WHERE id = $1`, [u.id]);
    configure(u.username);
    await me(await tokenOf(u.username)).expect(200);
  });

  it('rate-limits demo sign-in and demo writes per client address', async () => {
    const u = await makeUser('SALES');
    configure(u.username);
    process.env.PUBLIC_DEMO_LOGIN_LIMIT_PER_IP = '1000';
    const t = await tokenOf(u.username);
    process.env.PUBLIC_DEMO_WRITE_LIMIT_PER_IP = '1';
    // First write passes the limiter (whatever the handler answers), the next is refused.
    await http().post('/auth/logout').set(bearer(await tokenOf(u.username))); // earlier tests may already fill the window
    expect((await http().post('/auth/logout').set(bearer(t)).expect(429)).body.code).toBe('TOO_MANY_ATTEMPTS');
    await me(t).expect(200); // reads are not limited
    process.env.PUBLIC_DEMO_LOGIN_LIMIT_PER_IP = '1';
    await demoLogin(u.username).expect(429);
  });

  it('D04: every administrative permission in the catalog ends an open demo session; business ones do not', async () => {
    const catalog: { code: string; admin_only: boolean }[] = await ds.query('SELECT code, admin_only FROM permissions ORDER BY code');
    const denied = catalog.map(p => p.code).filter(isDemoDeniedPermission);
    // Admin-only permissions (held only through a system role) are all covered by the rule as well.
    expect(catalog.filter(p => p.admin_only).map(p => p.code).filter(c => !isDemoDeniedPermission(c))).toEqual([]);
    // The sensitive set named by BA, and nothing that a business demo role needs.
    expect(denied).toEqual(expect.arrayContaining(['USER.MANAGE', 'USER.VIEW', 'ROLE.MANAGE', 'ROLE.VIEW', 'ORGANIZATION.MANAGE',
      'DOSSIER_CONFIG.MANAGE', 'DOSSIER_TYPE.MANAGE', 'PR.CONFIGURE', 'PO.CONFIGURE', 'SALES_CONTRACT.CONFIGURE', 'UOM.MANAGE',
      'PROCUREMENT_CATALOG.MANAGE']));
    for (const allowed of ['PR.DOSSIER_MANAGE', 'PO.DOSSIER_MANAGE', 'PO.APPROVE', 'PR.REASSIGN', 'SALES_CONTRACT.CREATE']) {
      expect(isDemoDeniedPermission(allowed)).toBe(false);
    }
    const u = await makeUser('SALES');
    configure(u.username);
    const t = await tokenOf(u.username);
    const [{ id: roleId }] = await ds.query(`INSERT INTO roles (code, name) VALUES ('DEMO_ESCALATION', 'Escalation probe') RETURNING id`);
    await ds.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [u.id, roleId]);
    for (const code of denied.filter(c => !catalog.find(p => p.code === c)!.admin_only)) {
      await ds.query('INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE code = $2', [roleId, code]);
      await me(t).expect(401);
      await demoLogin(u.username).expect(403);
      await ds.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]);
      await me(t).expect(200);
    }
  });

  it('D04: signed-in writes without a route permission are exactly the reviewed set', () => {
    // Any new write route without @RequirePermissions must be reviewed for demo sessions, then added here.
    const open: string[] = [];
    for (const module of app.get(ModulesContainer).values()) {
      for (const { metatype } of module.controllers.values()) {
        if (!metatype) continue;
        const base = String(Reflect.getMetadata(PATH_METADATA, metatype));
        for (const name of Object.getOwnPropertyNames(metatype.prototype)) {
          const handler = metatype.prototype[name];
          const method = Reflect.getMetadata(METHOD_METADATA, handler);
          if (method === undefined || method === RequestMethod.GET) continue;
          const meta = (key: string) => Reflect.getMetadata(key, handler) ?? Reflect.getMetadata(key, metatype);
          if (meta('public') || meta('permissions')?.length) continue;
          const path = `/${base}/${Reflect.getMetadata(PATH_METADATA, handler)}`.replace(/\/+/g, '/').replace(/(.)\/$/, '$1');
          open.push(`${RequestMethod[method]} ${path}${meta('demoDenied') ? ' (demo blocked)' : ''}`);
        }
      }
    }
    expect(open.sort()).toEqual([
      'PATCH /gi-notifications/:id/read', // own notification only
      'PATCH /gir-notifications/:id/read', // own notification only
      'PATCH /gr-notifications/:id/read', // own notification only
      'PATCH /grr-notifications/:id/read', // own notification only
      'PATCH /me (demo blocked)', // own contact details
      'PATCH /po-notifications/:id/read', // own notification only
      'PATCH /pr-notifications/:id/read', // own notification only
      'POST /admin/workflow-groups/:id/preview', // service requires the group's *.CONFIGURE grant: never held by a demo session
      'POST /auth/change-password (demo blocked)',
      'POST /auth/logout', // own session only
      'PUT /admin/workflow-groups/:id', // as preview
      'PUT /sales-contracts/:id/responsible-pm', // service checks SALES_CONTRACT.ASSIGN_PM in Data Scope
    ]);
  });

  it('D04: concurrent demo uploads never store more than the account quota', async () => {
    const u = await makeUser('SALES');
    configure(u.username);
    const t = await tokenOf(u.username);
    const upload = () => http().post(`/sales-contracts/file-staging/${randomUUID()}`).set(bearer(t))
      .attach('file', pdf, { filename: 'a.pdf', contentType: 'application/pdf' });
    const one = (await upload().expect(201)).body.size as number;
    // Room for a few more (multipart overhead counts while in flight), then fire eight at once.
    process.env.PUBLIC_DEMO_STORAGE_BYTES = String(one + 2 * 400);
    const results = await Promise.all(Array.from({ length: 8 }, upload));
    const stored = Number((await ds.query('SELECT sum(size_bytes) AS s FROM document_dossier_files WHERE uploaded_by = $1', [u.id]))[0].s);
    expect(stored).toBeLessThanOrEqual(Number(process.env.PUBLIC_DEMO_STORAGE_BYTES));
    expect(results.filter(r => r.status === 413).every(r => r.body.code === 'DEMO_STORAGE_FULL')).toBe(true);
    expect(results.some(r => r.status === 413)).toBe(true);
  });

  it('caps demo uploads per file and per account storage', async () => {
    const u = await makeUser('SALES');
    configure(u.username);
    const t = await tokenOf(u.username);
    const upload = () => http().post(`/sales-contracts/file-staging/${randomUUID()}`).set(bearer(t))
      .attach('file', Buffer.alloc(4096, 1), { filename: 'a.pdf', contentType: 'application/pdf' });
    process.env.PUBLIC_DEMO_MAX_FILE_BYTES = '1024';
    await upload().expect(413);
    process.env.PUBLIC_DEMO_MAX_FILE_BYTES = String(1024 * 1024);
    process.env.PUBLIC_DEMO_STORAGE_BYTES = '100';
    await ds.query(`INSERT INTO document_dossier_files (storage_key, original_name, media_type, size_bytes, uploaded_by, expires_at, staging_context)
      VALUES ($1, 'x.pdf', 'application/pdf', 100, $2, now() + interval '1 hour', 'test')`, [randomUUID(), u.id]);
    expect((await upload().expect(413)).body.code).toBe('DEMO_STORAGE_FULL');
  });
});
