import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { focusManager } from '@tanstack/react-query';
import { Route, Routes } from 'react-router-dom';
import { wrap } from '../../test/helpers/api';
import { UsersPage } from './UsersPage';
import { OrgUnitsPage } from './OrgUnitsPage';
import { applyMembership } from './UserRelationTabs';

const KD = { id: 2, code: 'KD', name: 'Kinh doanh' };
const KT = { id: 3, code: 'KT', name: 'Kế toán' };
const NV = { id: 4, code: 'NV', name: 'Nhân viên' };
const an = {
  id: 7, employeeCode: 'E07', fullName: 'Nguyễn An', email: 'an@x.vn', phone: null, employmentStatus: 'ACTIVE', username: 'an', accountStatus: 'LOCKED',
  version: 5, primaryOrgUnit: KD, primaryJobTitle: NV, accountActive: true, mustChangePassword: false, lockedUntil: '2026-11-27T05:00:00Z', updatedAt: '2026-11-27T01:00:00Z',
  roles: [{ id: 2, code: 'SALES', name: 'Sales', isActive: true }], warehouses: [],
  memberships: [{ id: 11, orgUnit: KD, jobTitle: NV, isPrimary: true, manager: null, isHead: false, startedAt: '2026-11-01T00:00:00Z', version: 1 }],
};
const me = { id: 1, username: 'admin', permissions: ['USER.VIEW', 'USER.MANAGE', 'ORGANIZATION.VIEW', 'ORGANIZATION.MANAGE', 'ROLE.VIEW', 'WAREHOUSE.VIEW'], warehouseIds: [] };

type Call = { method: string; url: string; body: Record<string, unknown> };
function serve(overrides: Record<string, (url: string) => [number, unknown?]> = {}) {
  const routes: Record<string, (url: string) => [number, unknown?]> = {
    'GET /auth/me': () => [200, me],
    'GET /admin/users?': () => [200, { items: [an], total: 1 }],
    'GET /admin/users/7/history': () => [200, { items: [], nextCursor: null }],
    'GET /admin/users/7': () => [200, an],
    'GET /admin/org-units/tree': () => [200, [{ ...KD, parentId: null, isActive: true, version: 1, memberCount: 1 }, { ...KT, parentId: null, isActive: true, version: 1, memberCount: 0 }]],
    'GET /admin/job-titles?': () => [200, { items: [{ ...NV, isActive: true }], total: 1 }],
    'GET /admin/roles?': () => [200, { items: [{ id: 2, code: 'SALES', name: 'Sales', isActive: true }, { id: 3, code: 'PM', name: 'PM', isActive: true }], total: 2 }],
    'GET /warehouses': () => [200, [{ id: 1, code: 'HN', name: 'Hà Nội', isActive: true }]],
    'POST /admin/users': () => [201, { id: 9 }],
    'PUT /admin/users/7': () => [204],
    'POST /admin/users/7/unlock': () => [204],
    ...overrides,
  };
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input).replace(/^https?:\/\/[^/]+/, '');
    const method = init?.method ?? 'GET';
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : {} });
    const key = Object.keys(routes).filter(k => { const [m, p] = k.split(' '); return m === method && url.startsWith(p!); }).sort((a, b) => b.length - a.length)[0];
    if (!key) throw new Error(`unexpected ${method} ${url}`);
    const [status, payload] = routes[key]!(url);
    return new Response(status === 204 ? null : JSON.stringify(payload ?? {}), { status });
  });
  return calls;
}
const footer = () => screen.getByRole('region', { name: 'Thao tác quyết định' });

afterEach(() => vi.restoreAllMocks());

describe('applyMembership', () => {
  it('keeps one row per unit and moves the primary to the marked unit', () => {
    const list = [an.memberships[0]!];
    const next = applyMembership(list, { orgUnit: KT, jobTitle: NV, manager: null, isPrimary: true });
    expect(next.map(m => [m.orgUnit.code, m.isPrimary])).toEqual([['KD', false], ['KT', true]]);
    expect(applyMembership(next, { orgUnit: KT, jobTitle: NV, manager: null, isPrimary: true }, KT.id)).toHaveLength(2);
  });
});

describe('Users list', () => {
  it('shows employment and account statuses separately and sends filters, sort and page to the server', async () => {
    const calls = serve();
    wrap(<Routes><Route path='/users' element={<UsersPage />} /><Route path='/users/:id' element={<p>user detail route</p>} /></Routes>, '/users?q=an&accountStatus=LOCKED&orgUnitId=2&sort=fullName&direction=desc');
    expect(await screen.findByRole('link', { name: 'E07' })).toBeTruthy();
    expect(screen.getByText('Đang làm việc')).toBeTruthy();
    expect(screen.getAllByText('Khóa tạm thời').length).toBeGreaterThan(0);
    expect(screen.getAllByText('KD · Kinh doanh').length).toBeGreaterThan(0);
    expect(Object.fromEntries(new URL('http://x' + calls.find(c => c.url.startsWith('/admin/users?'))!.url).searchParams))
      .toMatchObject({ q: 'an', accountStatus: 'LOCKED', orgUnitId: '2', sort: 'fullName', direction: 'desc', page: '0' });
    // Row action: Common Xem chi tiết, opening the Detail route (no ?mode=edit since PROD5.4).
    fireEvent.click(screen.getByRole('button', { name: 'Xem chi tiết E07' }));
    expect(await screen.findByText('user detail route')).toBeTruthy();
  });
});

describe('User detail', () => {
  it('creates an employee with account and roles in one request', async () => {
    const calls = serve();
    wrap(<UsersPage initialId={0} />, '/users/new');
    fireEvent.click(within(await screen.findByRole('region', { name: 'Thao tác quyết định' })).getByRole('button', { name: 'Lưu' }));
    expect((await screen.findByLabelText(/Mã nhân viên/)).getAttribute('aria-invalid')).toBe('true');
    expect(calls.some(c => c.method === 'POST')).toBe(false);
    fireEvent.change(screen.getByLabelText(/Mã nhân viên/), { target: { value: 'E09' } });
    fireEvent.change(screen.getByLabelText(/Họ tên/), { target: { value: 'Trần Bình' } });
    // W3: the sign-in account has its own tab.
    fireEvent.click(screen.getByRole('tab', { name: 'Tài khoản' }));
    fireEvent.click(screen.getByLabelText('Tạo tài khoản đăng nhập cùng nhân sự'));
    fireEvent.change(screen.getByLabelText(/Tên đăng nhập/), { target: { value: 'binh' } });
    fireEvent.change(screen.getByLabelText(/Mật khẩu khởi tạo/), { target: { value: 'mot-cum-tu-dai' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Vai trò' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm vai trò' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: 'PM · PM' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Thêm vào danh sách' }));
    // Switching tabs keeps the typed profile (one draft for every tab).
    fireEvent.click(screen.getByRole('tab', { name: 'Thông tin chung' }));
    expect((screen.getByLabelText(/Họ tên/) as HTMLInputElement).value).toBe('Trần Bình');
    fireEvent.click(within(footer()).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.find(c => c.method === 'POST')?.body).toEqual({
      profile: { employeeCode: 'E09', fullName: 'Trần Bình', email: null, phone: null },
      account: { username: 'binh', initialPassword: 'mot-cum-tu-dai' }, memberships: [], roleIds: [3], warehouseIds: [] }));
  });

  it('UX-01: Detail has no page edit mode; the General tab saves only the profile with its own Hủy bỏ → Lưu', async () => {
    const calls = serve();
    wrap(<UsersPage initialId={7} />, '/users/7');
    const name = await screen.findByLabelText(/Họ tên/) as HTMLInputElement;
    expect(name.readOnly).toBe(false);
    expect(screen.queryByRole('button', { name: 'Chỉnh sửa' })).toBeNull();
    expect(within(footer()).queryByRole('button', { name: 'Lưu' })).toBeNull();
    const panel = screen.getByRole('tabpanel');
    const save = within(panel).getByRole('button', { name: 'Lưu' });
    const cancel = within(panel).getByRole('button', { name: 'Hủy bỏ' });
    expect([save, cancel].map(b => (b as HTMLButtonElement).disabled)).toEqual([true, true]);
    fireEvent.change(name, { target: { value: 'Tạm' } });
    fireEvent.click(cancel);
    expect(name.value).toBe('Nguyễn An');
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(name, { target: { value: 'Nguyễn Văn An' } });
    fireEvent.click(save);
    await waitFor(() => expect(calls.find(c => c.method === 'PUT')?.body).toEqual({ profile: { fullName: 'Nguyễn Văn An', email: 'an@x.vn', phone: null }, version: 5 }));
    expect(await screen.findByText('Đã lưu người dùng')).toBeTruthy();
  });

  it('keeps the profile input on 409 VERSION_CONFLICT and explains it', async () => {
    serve({ 'PUT /admin/users/7': () => [409, { code: 'VERSION_CONFLICT', detail: 'changed' }] });
    wrap(<UsersPage initialId={7} />, '/users/7');
    fireEvent.change(await screen.findByLabelText(/Họ tên/), { target: { value: 'An mới' } });
    fireEvent.click(within(screen.getByRole('tabpanel')).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Lưu người dùng không thành công')).toBeTruthy();
    expect(screen.getByText(/Dữ liệu bạn nhập vẫn được giữ/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Đã hiểu' }));
    expect((screen.getByLabelText(/Họ tên/) as HTMLInputElement).value).toBe('An mới');
  });

  it('unlocks the account with its own confirmation and the employee version', async () => {
    const calls = serve();
    wrap(<UsersPage initialId={7} />, '/users/7');
    fireEvent.click(await screen.findByRole('tab', { name: 'Tài khoản' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mở khóa' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mở khóa' }));
    await waitFor(() => expect(calls.find(c => c.url === '/admin/users/7/unlock')?.body).toEqual({ version: 5 }));
    expect(await screen.findByText('Đã mở khóa tài khoản')).toBeTruthy();
  });

  it('UX-01: a role change is confirmed and saved at once, sending only the roles with the draft version', async () => {
    let reads = 0;
    // F01: the user is reloaded at version 6 after the draft started; the save keeps the draft's version 5.
    const calls = serve({ 'GET /admin/users/7': () => [200, { ...an, version: reads++ ? 6 : 5 }] });
    wrap(<UsersPage initialId={7} />, '/users/7');
    fireEvent.click(await screen.findByRole('tab', { name: 'Vai trò' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Gỡ vai trò SALES' }));
    const confirm = await screen.findByRole('dialog');
    expect([...confirm.querySelector('[data-impact-summary]')!.children].map(c => c.textContent)).toEqual(['Gỡ 1 vai trò']);
    expect(within(confirm).getByText(/Quyền từ các vai trò còn lại không đổi/)).toBeTruthy();
    act(() => { focusManager.setFocused(false); focusManager.setFocused(true); }); // another admin's save is reloaded
    await waitFor(() => expect(reads).toBeGreaterThan(1));
    fireEvent.click(within(confirm).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.find(c => c.method === 'PUT')?.body).toEqual({ roleIds: [], version: 5 }));
    expect(await screen.findByText('Đã lưu người dùng')).toBeTruthy();
  });

  it('hides management for a viewer and shows View read-only', async () => {
    serve({ 'GET /auth/me': () => [200, { ...me, permissions: ['USER.VIEW'] }] });
    wrap(<UsersPage initialId={7} />, '/users/7');
    expect((await screen.findByLabelText('Họ tên') as HTMLInputElement).readOnly).toBe(true);
    expect(screen.queryByRole('region', { name: 'Thao tác quyết định' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mở khóa' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lưu' })).toBeNull();
  });
});

describe('Organization Nhân sự tab', () => {
  it('lists members, shows the member count and ends a membership through the Membership API', async () => {
    const calls = serve({
      'GET /admin/org-units/2/members': () => [200, [{ id: 7, employeeCode: 'E07', fullName: 'Nguyễn An', employmentStatus: 'ACTIVE', isPrimary: true,
        startedAt: '2026-11-01T00:00:00Z', isHead: false, jobTitle: NV, manager: null, membershipId: 11, membershipVersion: 1 }]],
      'GET /admin/org-units/2/history': () => [200, { items: [], nextCursor: null }],
      'GET /admin/org-units/2': () => [200, { ...KD, description: null, isActive: true, version: 1, parent: null, headUserId: null, head: null }],
      'POST /admin/memberships/11/end': () => [204],
    });
    wrap(<OrgUnitsPage initialId={2} />, '/org-units/2');
    expect(await screen.findByText('Cấp 1 · 0 đơn vị con · 1 nhân sự')).toBeTruthy();
    expect((screen.getByRole('button', { name: /Ngừng/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('tab', { name: 'Nhân sự (1)' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Kết thúc phân công E07' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kết thúc phân công' }));
    await waitFor(() => expect(calls.find(c => c.url === '/admin/memberships/11/end')?.body).toEqual({ version: 1 }));
    // F11: id and version come from the members list; the employee record is not fetched.
    expect(calls.some(c => c.url === '/admin/users/7')).toBe(false);
  });
});

describe('OA2.3c closure', () => {
  const roles = Array.from({ length: 130 }, (_, i) => ({ id: i + 1, code: `R${String(i + 1).padStart(3, '0')}`, name: `Vai trò ${i + 1}`, isActive: true }));
  const rolePage = (url: string): [number, unknown] => {
    const p = new URL('http://x' + url).searchParams;
    const q = (p.get('q') ?? '').toLowerCase();
    const all = roles.filter(r => !q || r.code.toLowerCase().includes(q));
    const size = Number(p.get('size')), page = Number(p.get('page'));
    return [200, { items: all.slice(page * size, page * size + size), total: all.length }];
  };

  it('F05: the role picker pages on the server past 100 roles and keeps the selection across pages and search', { timeout: 15_000 }, async () => {
    const calls = serve({ 'GET /admin/roles?': rolePage });
    wrap(<UsersPage initialId={7} />, '/users/7?mode=edit');
    fireEvent.click(await screen.findByRole('tab', { name: 'Vai trò' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm vai trò' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: 'R003 · Vai trò 3' }));
    fireEvent.click(within(dialog).getByRole('button', { name: /next page|trang sau/i }));
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: 'R026 · Vai trò 26' }));
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Tìm kiếm' }), { target: { value: 'R12' } });
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: 'R125 · Vai trò 125' }, { timeout: 4000 }));
    expect(within(dialog).getByText('Đã chọn 3')).toBeTruthy();
    expect(calls.some(c => c.url.includes('/admin/roles?') && c.url.includes('page=1'))).toBe(true);
    expect(calls.every(c => !c.url.includes('size=100'))).toBe(true);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Thêm vào danh sách' }));
    expect(await screen.findByText('R125')).toBeTruthy();
    expect(screen.getByText('R003')).toBeTruthy();
  });

  it('UX-02: Thêm đơn vị searches units by code or name as `Mã · Tên`, only active ones not yet assigned', async () => {
    serve({ 'GET /admin/org-units/tree': () => [200, [{ ...KD, parentId: null, isActive: true, version: 1 }, { ...KT, parentId: null, isActive: true, version: 1 },
      { id: 6, code: 'NS', name: 'Nhân sự', parentId: null, isActive: true, version: 1 }, { id: 5, code: 'OLD', name: 'Kho cũ', parentId: null, isActive: false, version: 2 }]] });
    wrap(<UsersPage initialId={7} />, '/users/7');
    fireEvent.click(await screen.findByRole('tab', { name: 'Tổ chức' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm đơn vị' }));
    const unit = within(await screen.findByRole('dialog')).getByRole('combobox', { name: /Đơn vị/ });
    // KD is already assigned, OLD is inactive: neither is offered.
    act(() => unit.focus());
    fireEvent.mouseDown(unit);
    expect((await screen.findAllByRole('option')).map(o => o.textContent)).toEqual(['KT · Kế toán', 'NS · Nhân sự']);
    fireEvent.change(unit, { target: { value: 'kế' } });
    await waitFor(() => expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['KT · Kế toán']));
    fireEvent.change(unit, { target: { value: 'ns' } });
    await waitFor(() => expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['NS · Nhân sự']));
  });

  it('F04: marking a secondary unit primary names the unit that becomes secondary', async () => {
    const withTwo = { ...an, memberships: [...an.memberships, { id: 12, orgUnit: KT, jobTitle: NV, isPrimary: false, manager: null, isHead: false, startedAt: '2026-11-02T00:00:00Z', version: 1 }] };
    serve({ 'GET /admin/users/7': () => [200, withTwo] });
    wrap(<UsersPage initialId={7} />, '/users/7?mode=edit');
    fireEvent.click(await screen.findByRole('tab', { name: 'Tổ chức' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Chỉnh sửa phân công KT' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Đơn vị chính' }));
    expect(within(dialog).getByText('Đơn vị chính hiện tại KD · Kinh doanh sẽ chuyển thành đơn vị kiêm nhiệm.')).toBeTruthy();
  });

  it('F07: history shows the granted username, times to the second and the automatic lock as the system', async () => {
    serve({ 'GET /admin/users/7/history': () => [200, { nextCursor: null, items: [
      { id: 2, action: 'ACCOUNT_LOCKED', createdAt: '2026-11-27T05:00:07Z', actorName: 'Nguyễn An', metadata: { minutes: 15 } },
      { id: 1, action: 'ACCOUNT_CREATED', createdAt: '2026-11-27T01:02:03Z', actorName: 'Admin', metadata: { username: 'an' } },
    ] }] });
    wrap(<UsersPage initialId={7} />, '/users/7');
    fireEvent.click(await screen.findByRole('tab', { name: 'Lịch sử' }));
    expect(await screen.findByText('Hệ thống (tự động, tài khoản Nguyễn An)')).toBeTruthy();
    expect(screen.getByText(/:07$/)).toBeTruthy();
    const created = screen.getByText('Cấp tài khoản').closest('tr')!;
    expect(within(created).getByText(/an$/).textContent).toContain('an');
    expect(within(created).getByText('Tên đăng nhập:')).toBeTruthy();
    expect(screen.queryByText(/password|hash/i)).toBeNull();
  });

  it('F08: Create keeps the account unchecked, shows the policy first and toggles the password visibility', async () => {
    serve();
    wrap(<UsersPage initialId={0} />, '/users/new');
    fireEvent.click(await screen.findByRole('tab', { name: 'Tài khoản' }));
    const box = await screen.findByLabelText('Tạo tài khoản đăng nhập cùng nhân sự') as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect(screen.getByText(/Tối thiểu 12 ký tự/)).toBeTruthy();
    const password = screen.getByLabelText(/Mật khẩu khởi tạo/) as HTMLInputElement;
    expect(password.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Hiện mật khẩu' }));
    expect(password.type).toBe('text');
    fireEvent.change(password, { target: { value: 'ngan' } });
    fireEvent.click(within(await screen.findByRole('region', { name: 'Thao tác quyết định' })).getByRole('button', { name: 'Lưu' }));
    // The first invalid field (profile) gets focus; the Account tab is marked and keeps its own error.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/Mã nhân viên/)));
    fireEvent.click(screen.getByRole('tab', { name: 'Tài khoản *' }));
    expect(screen.getByText('Mật khẩu mới cần từ 12 đến 256 ký tự.')).toBeTruthy();
  });
});

describe('OA5.3 user detail (W3)', () => {
  const access = { grants: {}, sources: {}, permissionModules: {}, permissionNames: {}, orgUnitIds: [], orgUnits: [] };
  const tabs = () => screen.getAllByRole('tab').map(tab => tab.textContent);

  it('AO3.1 F02: on my own record units and warehouses are editable with a scope note; roles stay locked', async () => {
    serve({ 'GET /auth/me': () => [200, { ...me, id: 7 }] });
    wrap(<UsersPage initialId={7} />, '/users/7?mode=edit');
    fireEvent.click(await screen.findByRole('tab', { name: 'Tổ chức' }));
    expect(await screen.findByRole('button', { name: 'Thêm đơn vị' })).toBeTruthy();
    expect(screen.getByText(/Thay đổi tổ chức hoặc kho của chính bạn có hiệu lực ngay/)).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Kho' }));
    expect(await screen.findByRole('button', { name: 'Cấp kho' })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Vai trò' }));
    expect(await screen.findByText('Bạn không thể tự thay đổi vai trò của mình.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thêm vai trò' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Gỡ vai trò SALES' })).toBeNull();
  });

  it('shows the seven W3 tabs and the employment and account statuses separately in the header', async () => {
    serve({ 'GET /admin/users/7/effective-access': () => [200, access] });
    wrap(<UsersPage initialId={7} />, '/users/7');
    await screen.findByRole('tab', { name: 'Tài khoản' });
    expect(tabs()).toEqual(['Thông tin chung', 'Tài khoản', 'Tổ chức', 'Vai trò', 'Kho', 'Quyền hiệu lực', 'Lịch sử']);
    expect(screen.getByText('Tài khoản: Khóa tạm thời')).toBeTruthy();
    // The profile tab holds no sign-in data; the account tab does.
    expect(screen.queryByText('Mở khóa')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Tài khoản' }));
    expect(await screen.findByRole('button', { name: 'Mở khóa' })).toBeTruthy();
  });

  it('without an account: roles point to the Account tab and effective access explains why it is empty', async () => {
    const none = { ...an, username: null, accountStatus: 'NONE', accountActive: false, lockedUntil: null, roles: [] };
    serve({ 'GET /admin/users/7': () => [200, none], 'GET /admin/users/7/effective-access': () => [200, access] });
    wrap(<UsersPage initialId={7} />, '/users/7?mode=edit');
    expect(await screen.findByText('Tài khoản: Không có')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Vai trò' }));
    expect(screen.getAllByText('Cần có tài khoản đăng nhập trước khi gán vai trò.').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Đến tab Tài khoản' }));
    expect(screen.getByRole('tab', { name: 'Tài khoản' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'Quyền hiệu lực' }));
    expect(await screen.findByText('Người dùng chưa có tài khoản đăng nhập nên không có quyền hiệu lực.')).toBeTruthy();
  });

  it('a deactivated account shows its own reason on the effective access tab', async () => {
    serve({ 'GET /admin/users/7': () => [200, { ...an, accountStatus: 'INACTIVE', accountActive: false, lockedUntil: null }],
      'GET /admin/users/7/effective-access': () => [200, access] });
    wrap(<UsersPage initialId={7} />, '/users/7');
    fireEvent.click(await screen.findByRole('tab', { name: 'Quyền hiệu lực' }));
    expect(await screen.findByText('Tài khoản đang ngừng hoạt động nên người dùng không có quyền hiệu lực.')).toBeTruthy();
    expect(screen.getByText('Tài khoản: Vô hiệu hóa')).toBeTruthy();
  });

  it('F14: an organization change is confirmed with the possible unit-scope effect and saved at once, memberships only', async () => {
    const withTwo = { ...an, memberships: [...an.memberships, { id: 12, orgUnit: KT, jobTitle: NV, isPrimary: false, manager: null, isHead: false, startedAt: '2026-11-02T00:00:00Z', version: 1 }] };
    const calls = serve({ 'GET /admin/users/7': () => [200, withTwo] });
    wrap(<UsersPage initialId={7} />, '/users/7');
    fireEvent.click(await screen.findByRole('tab', { name: 'Tổ chức' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Chỉnh sửa phân công KT' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Đơn vị chính' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Áp dụng' }));
    const confirm = await screen.findByRole('dialog');
    // FIX04: the primary moves from KD to KT — two changed assignments, with before/after of the primary flag.
    expect([...confirm.querySelector('[data-impact-summary]')!.children].map(c => c.textContent)).toEqual(['Chỉnh sửa 2 phân công']);
    expect(within(confirm).getByText(/có thể thay đổi theo phân công mới/)).toBeTruthy();
    expect([...confirm.querySelectorAll('[data-field="isPrimary"]')].map(e => e.textContent)).toEqual(['Đơn vị chính: Chính → Kiêm nhiệm', 'Đơn vị chính: Kiêm nhiệm → Chính']);
    expect(confirm.querySelector('[data-change="memberships-kept"]')).toBeNull();
    expect(confirm.textContent).not.toMatch(/\d+ người|bị ảnh hưởng/);
    fireEvent.click(within(confirm).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.find(c => c.method === 'PUT')?.body).toMatchObject({ memberships: expect.any(Array), version: 5 }));
    expect(Object.keys(calls.find(c => c.method === 'PUT')!.body).sort()).toEqual(['memberships', 'version']);
  });
});

describe('OA5.3 revision', () => {
  const access = { grants: { 'PR.VIEW': ['ALL'] }, sources: { 'PR.VIEW': [{ roleId: 2, roleCode: 'SALES', roleName: 'Sales', scopes: ['ALL'] }] },
    permissionModules: { 'PR.VIEW': 'PR' }, permissionNames: { 'PR.VIEW': 'Xem đề nghị mua hàng' }, orgUnitIds: [], orgUnits: [] };

  it('FIX02: keeps search, filter, closed modules and open details across tab switches', async () => {
    serve({ 'GET /admin/users/7/effective-access': () => [200, access] });
    wrap(<UsersPage initialId={7} />, '/users/7');
    fireEvent.click(await screen.findByRole('tab', { name: 'Quyền hiệu lực' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Chi tiết quyền PR.VIEW' }));
    fireEvent.click(screen.getByRole('button', { name: 'Có phạm vi hợp lệ 1' }));
    fireEvent.change(screen.getByPlaceholderText('Tên hoặc mã quyền'), { target: { value: 'xem' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Vai trò' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Quyền hiệu lực' }));
    expect((await screen.findByPlaceholderText('Tên hoặc mã quyền') as HTMLInputElement).value).toBe('xem');
    expect(screen.getByRole('button', { name: 'Có phạm vi hợp lệ 1' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('region', { name: 'Chi tiết quyền PR.VIEW' })).toBeTruthy();
  });

  it('UX-01: a warehouse grant is saved at once with only warehouseIds; the confirm button is locked while it is sent', async () => {
    let release!: () => void;
    const calls = serve({ 'PUT /admin/users/7': () => [204] });
    const fetchMock = vi.mocked(globalThis.fetch);
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => (init?.method === 'PUT' ? new Promise<Response>(resolve => { release = () => resolve(original(input, init) as unknown as Response); }) : original(input, init)));
    wrap(<UsersPage initialId={7} />, '/users/7');
    fireEvent.click(await screen.findByRole('tab', { name: 'Kho' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cấp kho' }));
    const picker = await screen.findByRole('dialog');
    fireEvent.click(await within(picker).findByRole('checkbox', { name: 'HN · Hà Nội' }));
    fireEvent.click(within(picker).getByRole('button', { name: 'Thêm vào danh sách' }));
    const confirm = await screen.findByRole('dialog');
    expect([...confirm.querySelector('[data-impact-summary]')!.children].map(c => c.textContent)).toEqual(['Cấp 1 kho']);
    const save = within(confirm).getByRole('button', { name: 'Lưu' }) as HTMLButtonElement;
    fireEvent.click(save);
    await waitFor(() => expect(save.disabled).toBe(true));
    fireEvent.click(save);
    release();
    expect(await screen.findByText('Đã lưu người dùng')).toBeTruthy();
    expect(calls.filter(c => c.method === 'PUT').map(c => c.body)).toEqual([{ warehouseIds: [1], version: 5 }]);
  });

  it('UX-01: after a cancelled confirmation the next save sends the reloaded version (no false conflict)', async () => {
    let reads = 0;
    const calls = serve({ 'GET /admin/users/7': () => [200, { ...an, version: reads++ ? 6 : 5 }] });
    wrap(<UsersPage initialId={7} />, '/users/7');
    fireEvent.click(await screen.findByRole('tab', { name: 'Vai trò' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Gỡ vai trò SALES' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Hủy bỏ' }));
    act(() => { focusManager.setFocused(false); focusManager.setFocused(true); }); // another admin's save is reloaded
    await waitFor(() => expect(reads).toBeGreaterThan(1));
    fireEvent.click(await screen.findByRole('button', { name: 'Gỡ vai trò SALES' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.find(c => c.method === 'PUT')?.body).toEqual({ roleIds: [], version: 6 }));
  });

  it('UX-01: cancelling the confirmation sends nothing and shows the saved list again', async () => {
    const withTwo = { ...an, memberships: [...an.memberships, { id: 12, orgUnit: KT, jobTitle: NV, isPrimary: false, manager: null, isHead: false, startedAt: '2026-11-02T00:00:00Z', version: 1 }] };
    const calls = serve({ 'GET /admin/users/7': () => [200, withTwo] });
    wrap(<UsersPage initialId={7} />, '/users/7');
    fireEvent.click(await screen.findByRole('tab', { name: 'Tổ chức' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Kết thúc phân công KT' }));
    const confirm = await screen.findByRole('dialog');
    expect([...confirm.querySelector('[data-impact-summary]')!.children].map(c => c.textContent)).toEqual(['Kết thúc 1 phân công']);
    expect(confirm.querySelector('[data-change="memberships-ended"]')!.textContent).toContain('KT · Kế toán');
    expect(confirm.querySelector('[data-change="memberships-kept"]')!.textContent).toContain('KD · Kinh doanh');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Hủy bỏ' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls.some(c => c.method === 'PUT')).toBe(false);
    expect(screen.getByText('KT · Kế toán')).toBeTruthy();
  });

  it('UX-01: a failed relation save explains it and shows the saved list, not the unsaved one', async () => {
    serve({ 'PUT /admin/users/7': () => [409, { code: 'VERSION_CONFLICT', detail: 'changed' }] });
    wrap(<UsersPage initialId={7} />, '/users/7');
    fireEvent.click(await screen.findByRole('tab', { name: 'Vai trò' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Gỡ vai trò SALES' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Lưu người dùng không thành công')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Đã hiểu' }));
    expect(screen.getByText('SALES')).toBeTruthy();
  });

  it('FIX03: a user without an account sees only the explanation on Effective access', async () => {
    serve({ 'GET /admin/users/7': () => [200, { ...an, username: null, accountStatus: 'NONE', accountActive: false, lockedUntil: null, roles: [] }],
      'GET /admin/users/7/effective-access': () => [200, access] });
    wrap(<UsersPage initialId={7} />, '/users/7');
    fireEvent.click(await screen.findByRole('tab', { name: 'Quyền hiệu lực' }));
    expect(await screen.findByText('Người dùng chưa có tài khoản đăng nhập nên không có quyền hiệu lực.')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Tên hoặc mã quyền')).toBeNull();
    expect(screen.queryByText('Xem đề nghị mua hàng')).toBeNull();
  });
});
