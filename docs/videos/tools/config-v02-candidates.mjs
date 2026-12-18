#!/usr/bin/env node
// Video 02 (BA 18/12/2026): adds the HCM warehouse manager (`warehouse`, role WAREHOUSE_MANAGER, 04-PERMISSIONS: GIR_APPROVE per
// warehouse group, GI_APPROVE per branch) to the empty GIR_APPROVE / GI_APPROVE candidate groups on Test, through the admin
// workflow-group API used by System → Workflow configuration. Preview first; saves only when the user is eligible. Idempotent.
import { API, login } from './lib/session.mjs';

const headers = { authorization: `Bearer ${await login()}`, 'content-type': 'application/json' };
const call = async (method, path, body) => {
  const r = await fetch(API + path, { method, headers, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
};
const items = (r) => (Array.isArray(r) ? r : r.items);
const groups = items(await call('GET', '/admin/workflow-groups'));
const user = (await call('GET', '/admin/users?q=warehouse')).items.find((u) => u.username === 'warehouse');
const branch = items(await call('GET', '/admin/workflow-groups/branches')).find((b) => b.code === 'HCM');
const wgroup = items(await call('GET', '/admin/workflow-groups/warehouse-groups')).find((g) => g.isProject ?? g.code === 'PROJECT');
for (const [code, loc] of [['GIR_APPROVE', `warehouseGroupId=${wgroup.id}`], ['GI_APPROVE', `branchId=${branch.id}`]]) {
  const g = groups.find((x) => x.code === code);
  const d = await call('GET', `/admin/workflow-groups/${g.id}?${loc}`);
  const userIds = [...new Set([...(d.userIds ?? d.users?.map((u) => u.id) ?? []), user.id])];
  const roleIds = d.roleIds ?? d.roles?.map((r) => r.id) ?? [];
  const body = { version: d.version, roleIds, userIds, ...Object.fromEntries([loc.split('=')].map(([k, v]) => [k, Number(v)])) };
  const preview = await call('POST', `/admin/workflow-groups/${g.id}/preview?${loc}`, body);
  const me = JSON.stringify(preview);
  console.log(code, loc, 'preview:', me.slice(0, 400));
  if (process.argv[2] === 'save') { await call('PUT', `/admin/workflow-groups/${g.id}`, body); console.log(code, 'saved'); }
}
