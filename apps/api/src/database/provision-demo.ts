import { randomBytes } from 'node:crypto';
import { DataSource } from 'typeorm';
import { loadGrants } from '../modules/identity/authorization';
import { demoAccounts, demoAllowed, isDemoDeniedPermission } from '../modules/identity/public-demo';
import { UserAdminService } from '../modules/identity/user-admin';
import { CandidateGroupsService } from '../modules/workflow/candidate-groups';
import { loadCandidateAccess } from '../modules/workflow/candidate-eligibility';
import { CANDIDATE_GROUPS, CandidateGroupCode } from '../modules/workflow/candidate-group-registry';

/**
 * PROD4.1 + INV4 (BA Q1): the Public Demo accounts. Each gets one existing role, the workflow candidate groups its step of
 * HĐ → PR → PO → ĐNNK → PNK needs, and the label shown on the sign-in screen. Branch groups are joined at the branch named
 * in the mapping; `warehouseScope` roles (scope W) get the warehouses named in the mapping. ĐNNK is created by
 * `demo.purchaser` (existing account reused, BA Q1).
 */
export const DEMO_ACCOUNTS = [
  { employeeCode: 'DEMO001', fullName: 'Demo Sales', username: 'demo.sales', role: 'SALES', groups: ['SC_RESPONSIBLE_SALES'],
    label: 'Nhân viên Sales', description: 'Lập hợp đồng bán (HĐ), tạo và gửi duyệt đề nghị mua hàng (PR)' },
  { employeeCode: 'DEMO002', fullName: 'Demo Trưởng Sales', username: 'demo.sales-head', role: 'SALES_HEAD', groups: ['PR_APPROVE_SALES'],
    label: 'Trưởng bộ phận Sales', description: 'Duyệt PR do Sales gửi' },
  { employeeCode: 'DEMO003', fullName: 'Demo PM', username: 'demo.pm', role: 'PM', groups: ['SC_RESPONSIBLE_PM'],
    label: 'Quản lý dự án (PM)', description: 'Theo dõi HĐ được phân công, lập PR và đề nghị xuất kho (ĐNXK) cho dự án' },
  { employeeCode: 'DEMO004', fullName: 'Demo Trưởng PM', username: 'demo.pm-head', role: 'PM_HEAD', groups: ['PR_APPROVE_PM'],
    label: 'Trưởng bộ phận PM', description: 'Duyệt PR do PM gửi' },
  { employeeCode: 'DEMO005', fullName: 'Demo Mua hàng', username: 'demo.purchaser', role: 'PURCHASING', groups: ['PR_RECEIVE'],
    label: 'Nhân viên Mua hàng', description: 'Nhận PR đã duyệt, lập và xác nhận đơn đặt hàng (PO), lập đề nghị nhập kho (ĐNNK) từ PO đã hoàn tất' },
  { employeeCode: 'DEMO006', fullName: 'Demo Giám đốc', username: 'demo.director', role: 'DIRECTOR', groups: ['PO_APPROVE'],
    label: 'Giám đốc', description: 'Duyệt đơn đặt hàng (PO)' },
  { employeeCode: 'DEMO007', fullName: 'Demo Thủ kho', username: 'demo.warehouse-manager', role: 'WAREHOUSE_MANAGER',
    groups: ['GRR_APPROVE', 'GR_REVIEW', 'GIR_APPROVE', 'GI_APPROVE'], warehouseScope: true,
    label: 'Thủ kho', description: 'Duyệt ĐNNK, xem xét PNK, duyệt ĐNXK, phiếu xuất kho (PXK) và hoàn thành xuất, tra cứu tồn kho và SN, cập nhật thông tin hàng trong kho' },
  { employeeCode: 'DEMO008', fullName: 'Demo Nhân viên kho', username: 'demo.warehouse-staff', role: 'WAREHOUSE_STAFF',
    groups: [], warehouseScope: true,
    label: 'Nhân viên kho', description: 'Lập phiếu nhập kho (PNK), khai báo SN, lập phiếu xuất kho (PXK), tra cứu tồn kho và SN' },
  { employeeCode: 'DEMO009', fullName: 'Demo Kế toán trưởng', username: 'demo.chief-accountant', role: 'CHIEF_ACCOUNTANT',
    groups: ['GR_APPROVE'],
    label: 'Kế toán trưởng', description: 'Duyệt phiếu nhập kho (PNK)' },
] as const;
type DemoAccount = { username: string; employeeCode: string; fullName: string; role: string;
  groups: readonly CandidateGroupCode[]; warehouseScope?: boolean };

/**
 * Operator-supplied mapping by code (never guessed): who acts, and each account's unit, job title and optional manager;
 * `branch` for accounts in branch groups and `warehouses` for scope-W roles (required there, refused elsewhere).
 */
export interface ProvisionConfig {
  actor: string;
  organization: Record<string, { orgUnit: string; jobTitle: string; manager?: string | null; branch?: string; warehouses?: string[] }>;
}

export const publicDemoAccountsValue = () =>
  JSON.stringify(DEMO_ACCOUNTS.map(({ username, label, description }) => ({ username, label, description })));

/**
 * Creates the missing demo accounts and adds them to their candidate groups, all in one transaction: any error rolls
 * everything back; `apply = false` (dry run) runs every check and write, then rolls back. An existing account is never
 * changed (no password reset): it must already match, otherwise the run stops. Passwords are random, hashed by the
 * user service and never shown: demo accounts sign in only through Public Demo.
 */
export async function provisionDemo(ds: DataSource, config: ProvisionConfig, apply: boolean): Promise<string[]> {
  const report: string[] = [];
  const dryRun = new Error('dry run');
  try {
    await ds.transaction(async m => {
      // The services open their own transactions; bound to this manager they become savepoints of this one.
      const tx = Object.assign(Object.create(ds), { manager: m, query: m.query.bind(m), transaction: m.transaction.bind(m) }) as DataSource;
      const users = new UserAdminService(tx);
      const groups = new CandidateGroupsService(tx);
      const one = async (sql: string, params: unknown[]) => (await m.query(sql, params))[0];
      const fail = (message: string): never => { throw new Error(message); };

      const actor = await one('SELECT id FROM users WHERE lower(username) = lower($1)', [config.actor ?? ''])
        ?? fail(`Actor ${config.actor} not found`);
      const missing = DEMO_ACCOUNTS.filter(a => !config.organization?.[a.username]).map(a => a.username);
      if (missing.length) fail(`Organization mapping missing for: ${missing.join(', ')}`);
      const unknown = Object.keys(config.organization).filter(u => !DEMO_ACCOUNTS.some(a => a.username === u));
      if (unknown.length) fail(`Not a demo account: ${unknown.join(', ')}`);
      // Processed in the order of the mapping, so a manager listed first already exists for the accounts it manages.
      const ordered = Object.keys(config.organization).map(u => DEMO_ACCOUNTS.find(a => a.username === u)! as DemoAccount);

      for (const a of ordered) {
        const org = config.organization[a.username];
        const branchScoped = a.groups.some(g => CANDIDATE_GROUPS[g].branchScoped);
        if (branchScoped !== !!org.branch) fail(`Branch ${branchScoped ? 'missing' : 'not applicable'} (${a.username})`);
        if (!!a.warehouseScope !== !!org.warehouses?.length) fail(`Warehouses ${a.warehouseScope ? 'missing' : 'not applicable'} (${a.username})`);
        const branch = org.branch ? await one('SELECT id, is_active FROM branches WHERE lower(code) = lower($1)', [org.branch])
          ?? fail(`Branch ${org.branch} not found (${a.username})`) : null;
        if (branch && !branch.is_active) fail(`Branch ${org.branch} is inactive (${a.username})`);
        const warehouses: { id: number; code: string }[] = org.warehouses?.length ? await m.query(
          'SELECT id, code FROM warehouses WHERE lower(code) = ANY($1) AND is_active ORDER BY code', [org.warehouses.map(w => w.toLowerCase())]) : [];
        const absent = (org.warehouses ?? []).filter(w => !warehouses.some(r => r.code.toLowerCase() === w.toLowerCase()));
        if (absent.length) fail(`Active warehouse not found: ${absent.join(', ')} (${a.username})`);
        const role = await one('SELECT id, is_active FROM roles WHERE code = $1', [a.role]) ?? fail(`Role ${a.role} not found`);
        if (!role.is_active) fail(`Role ${a.role} is inactive`);
        const denied = (await m.query(`SELECT p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
          WHERE rp.role_id = $1`, [role.id])).map((r: { code: string }) => r.code).filter(isDemoDeniedPermission);
        if (denied.length) fail(`Role ${a.role} holds administrative permissions: ${denied.join(', ')}`);

        const byName = await one('SELECT id, employee_code FROM users WHERE lower(username) = lower($1)', [a.username]);
        const byCode = await one('SELECT id, username FROM users WHERE lower(employee_code) = lower($1)', [a.employeeCode]);
        let id: number;
        if (!byName && !byCode) {
          const unit = await one(`SELECT id FROM org_units WHERE lower(code) = lower($1)`, [org.orgUnit]) ?? fail(`Org unit ${org.orgUnit} not found (${a.username})`);
          const title = await one(`SELECT id FROM job_titles WHERE lower(code) = lower($1)`, [org.jobTitle]) ?? fail(`Job title ${org.jobTitle} not found (${a.username})`);
          const manager = org.manager ? (await one('SELECT id FROM users WHERE lower(username) = lower($1)', [org.manager])
            ?? fail(`Manager ${org.manager} not found (${a.username}); list a manager before the accounts it manages`)).id : null;
          ({ id } = await users.create({ id: actor.id }, {
            profile: { employeeCode: a.employeeCode, fullName: a.fullName },
            account: { username: a.username, initialPassword: randomBytes(32).toString('base64url') },
            roleIds: [role.id], warehouseIds: warehouses.map(w => w.id), memberships: [{ orgUnitId: unit.id, jobTitleId: title.id, managerUserId: manager, isPrimary: true }],
          }));
          // Nobody holds the random password, so the first-sign-in change cannot happen; Public Demo needs it cleared.
          await m.query('UPDATE users SET must_change_password = false WHERE id = $1', [id]);
          report.push(`CREATED ${a.username} (${a.employeeCode}, ${a.role}, ${org.orgUnit}/${org.jobTitle})`);
        } else if (byName && byCode && byName.id === byCode.id) {
          id = byName.id;
          // Never changed: an existing account must already hold the mapped warehouses.
          const held: number[] = (await m.query('SELECT warehouse_id FROM user_warehouses WHERE user_id = $1', [id]))
            .map((r: { warehouse_id: number }) => r.warehouse_id);
          const lacking = warehouses.filter(w => !held.includes(w.id)).map(w => w.code);
          if (lacking.length) fail(`${a.username} exists without warehouses ${lacking.join(', ')}; an existing account is not changed`);
          report.push(`EXISTS  ${a.username} (unchanged)`);
        } else {
          fail(`Conflict for ${a.username}/${a.employeeCode}: username and employee code belong to different or partial users`);
        }

        const grants = await loadGrants(m, id!);
        const employee = await one('SELECT employment_status FROM users WHERE id = $1', [id!]);
        if (!grants || employee.employment_status !== 'ACTIVE') fail(`${a.username} is not an active employee with an active account`);
        if (!grants!.roleCodes.includes(a.role)) fail(`${a.username} does not hold role ${a.role}`);
        // The live Public Demo policy, evaluated for this list only (this process; the API keeps its own setting).
        const saved = { PUBLIC_DEMO_ENABLED: process.env.PUBLIC_DEMO_ENABLED, PUBLIC_DEMO_ACCOUNTS: process.env.PUBLIC_DEMO_ACCOUNTS };
        Object.assign(process.env, { PUBLIC_DEMO_ENABLED: 'true', PUBLIC_DEMO_ACCOUNTS: publicDemoAccountsValue() });
        try {
          if (!demoAllowed(grants!)) fail(`${a.username} is not eligible for Public Demo (password change pending or administrative grant)`);
        } finally {
          for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
        }

        for (const code of a.groups) {
          // INV5.6: GIR_APPROVE is configured per warehouse group (ADR-0021 §6); the demo uses the project group, never guessed.
          const byGroup = code === 'GIR_APPROVE';
          const at: number | null = CANDIDATE_GROUPS[code].branchScoped ? branch!.id
            : byGroup ? (await one('SELECT id FROM warehouse_groups WHERE is_project AND is_active', []) ?? fail('Project warehouse group not configured')).id : null;
          if ((await loadCandidateAccess(m, code, id!, false, at)).candidate?.eligible) continue;
          const group = await one('SELECT id, version FROM workflow_candidate_groups WHERE code = $1', [code]) ?? fail(`Workflow group ${code} not found`);
          const members: { role_id: number | null; user_id: number | null }[] = await m.query(
            `SELECT role_id, user_id FROM workflow_candidate_members WHERE group_id = $1 AND ${byGroup ? 'warehouse_group_id' : 'branch_id'} IS NOT DISTINCT FROM $2`, [group.id, at]);
          await groups.update({ id: actor.id }, group.id, { version: group.version, ...(at === null ? {} : byGroup ? { warehouseGroupId: at } : { branchId: at }),
            roleIds: members.flatMap(r => r.role_id ?? []), userIds: [...members.flatMap(r => r.user_id ?? []), id!] });
          if (!(await loadCandidateAccess(m, code, id!, false, at)).candidate?.eligible) fail(`${a.username} is not eligible in ${code}`);
          report.push(`GROUP   ${a.username} → ${code}${at === null ? '' : ` @ ${byGroup ? 'PROJECT_GROUP' : org.branch}`}`);
        }
      }
      if (demoAccounts({ PUBLIC_DEMO_ENABLED: 'true', PUBLIC_DEMO_ACCOUNTS: publicDemoAccountsValue() }).length !== DEMO_ACCOUNTS.length) {
        fail('PUBLIC_DEMO_ACCOUNTS value does not parse');
      }
      if (!apply) throw dryRun;
    });
  } catch (e) {
    if (e !== dryRun) throw e;
    report.push('DRY RUN: every check passed; nothing was written (rolled back). Re-run with --apply.');
  }
  return report;
}

/** Usage: node dist/database/provision-demo.js [--apply] < config.json  (dry run without --apply). */
if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.some(a => a !== '--apply')) throw new Error('Usage: provision-demo [--apply] < config.json');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { default: dataSource } = require('./data-source') as { default: DataSource };
  (async () => {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    const config = JSON.parse(Buffer.concat(chunks).toString('utf8')) as ProvisionConfig;
    await dataSource.initialize();
    try {
      for (const line of await provisionDemo(dataSource, config, args[0] === '--apply')) console.log(line);
      console.log(`PUBLIC_DEMO_ACCOUNTS='${publicDemoAccountsValue()}'`);
      console.log('PUBLIC_DEMO_ENABLED is unchanged; enable it only after acceptance (docs/runbooks/prod4-public-demo.md §3).');
    } finally { await dataSource.destroy(); }
  })().catch(e => { console.error(`FAILED (nothing written): ${e instanceof Error ? e.message : e}`); process.exitCode = 1; });
}
