import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider, useParams } from 'react-router-dom';
import { wrap } from '../../test/helpers/api';
import { forgetOrgTreeState, OrgUnitsPage } from './OrgUnitsPage';

const nodes = [
  { id: 1, code: 'CTY', name: 'Công ty', parentId: null, isActive: true, version: 1 },
  { id: 2, code: 'KD', name: 'Khối kinh doanh', parentId: 1, isActive: true, version: 1 },
  { id: 3, code: 'KD1', name: 'Phòng kinh doanh 1', parentId: 2, isActive: true, version: 1 },
  { id: 4, code: 'KT', name: 'Phòng kế toán', parentId: 1, isActive: false, version: 2 },
];
const kd = { id: 2, code: 'KD', name: 'Khối kinh doanh', description: 'Bán hàng', isActive: true, version: 3, headUserId: null,
  parent: { id: 1, code: 'CTY', name: 'Công ty' }, deleteBlocker: 'ORG_UNIT_HAS_CHILDREN' };
const me = (permissions: string[]) => ({ id: 1, username: 'admin', permissions, warehouseIds: [] });

type Call = { method: string; url: string; body: unknown };
function serve(permissions = ['ORGANIZATION.VIEW', 'ORGANIZATION.MANAGE']) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input).replace(/^https?:\/\/[^/]+/, '');
    const method = init?.method ?? 'GET';
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const reply = (status: number, payload?: unknown) => new Response(status === 204 ? null : JSON.stringify(payload ?? {}), { status });
    if (url === '/auth/me') return reply(200, me(permissions));
    if (url === '/admin/org-units/tree') return reply(200, nodes);
    if (url === '/admin/org-units/2' && method === 'GET') return reply(200, kd);
    if (url === '/admin/org-units/2/history') return reply(200, { items: [], nextCursor: null });
    if (method === 'POST') return reply(201, { id: 9 });
    if (method === 'PUT' || method === 'DELETE') return reply(204);
    if (url === '/admin/org-units/9') return reply(200, { ...kd, id: 9 });
    if (/^\/admin\/org-units\/\d+\/members/.test(url)) return reply(200, []);
    if (/^\/admin\/org-units\/\d+\/history/.test(url)) return reply(200, { items: [], nextCursor: null });
    const unit = nodes.find(n => url === `/admin/org-units/${n.id}`);
    if (unit && method === 'GET') return reply(200, { ...unit, description: null, headUserId: null, head: null,
      parent: nodes.find(n => n.id === unit.parentId) ?? null });
    throw new Error(`unexpected ${method} ${url}`);
  });
  return calls;
}

afterEach(() => { vi.restoreAllMocks(); forgetOrgTreeState(); });

describe('Organization structure', () => {
  it('shows the tree with inactive units, searches keeping the ancestor path, and expands/collapses all', async () => {
    serve();
    wrap(<OrgUnitsPage />, '/org-units');
    await screen.findByText('CTY · Công ty');
    const tree = screen.getByRole('list', { name: 'Cơ cấu tổ chức' });
    expect(within(tree).getByText('CTY · Công ty')).toBeTruthy();
    expect(within(tree).queryByText('KD · Khối kinh doanh')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Mở rộng toàn bộ' }));
    expect(await within(tree).findByText('KD1 · Phòng kinh doanh 1')).toBeTruthy();
    expect(within(tree).getByText('KT · Phòng kế toán')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn toàn bộ' }));
    await waitFor(() => expect(within(tree).queryByText('KD · Khối kinh doanh')).toBeNull());

    fireEvent.change(screen.getByRole('textbox', { name: 'Tìm kiếm' }), { target: { value: 'kinh doanh 1' } });
    expect(await within(tree).findByText('KD1 · Phòng kinh doanh 1')).toBeTruthy();
    expect(within(tree).getByText('KD · Khối kinh doanh')).toBeTruthy();
    expect(within(tree).getByText('CTY · Công ty')).toBeTruthy();
    expect(within(tree).queryByText('KT · Phòng kế toán')).toBeNull();
  });

  it('AO3.3 F09: quick add of a child unit from its parent row in the tree', async () => {
    serve();
    wrap(<OrgUnitsPage />, '/org-units');
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm đơn vị con vào CTY' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Thêm đơn vị con')).toBeTruthy();
    expect(within(dialog).getByText('CTY')).toBeTruthy();
  });

  it('opens the selected unit on the General tab and adds a child unit under it', async () => {
    const calls = serve();
    wrap(<OrgUnitsPage initialId={2} />, '/org-units/2');
    expect(await screen.findByRole('tab', { name: 'Thông tin chung', selected: true })).toBeTruthy();
    expect(screen.getByDisplayValue('CTY · Công ty')).toBeTruthy();
    expect(screen.getByDisplayValue('Chưa chỉ định')).toBeTruthy();
    expect((screen.getByLabelText('Số đơn vị con trực tiếp') as HTMLInputElement).value).toBe('1');
    // F05: KD still has an active child, so deactivation is blocked up front.
    expect((screen.getByRole('button', { name: 'Ngừng hoạt động' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm đơn vị con' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Thêm đơn vị con')).toBeTruthy();
    expect(within(dialog).queryByText(/Đơn vị cha: /)).toBeNull();
    expect(within(dialog).queryByText('Hoạt động')).toBeNull();
    expect(within(dialog).queryByText(/OA2/)).toBeNull();
    fireEvent.change(within(dialog).getByLabelText(/Mã đơn vị/), { target: { value: 'KD2' } });
    fireEvent.change(within(dialog).getByLabelText(/Tên đơn vị/), { target: { value: 'Phòng kinh doanh 2' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Thêm mới' }));
    await waitFor(() => expect(calls.find(c => c.method === 'POST')?.body)
      .toEqual({ code: 'KD2', name: 'Phòng kinh doanh 2', description: null, parentId: 2 }));
  });

  it('asks for confirmation before changing the parent and offers neither the unit, its subtree nor inactive units', async () => {
    const calls = serve();
    wrap(<OrgUnitsPage initialId={2} />, '/org-units/2');
    fireEvent.click(await screen.findByRole('button', { name: 'Chỉnh sửa' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Chỉnh sửa đơn vị')).toBeTruthy();
    // F17: searchable picker in tree order; the unit itself, its subtree and inactive units are not offered.
    fireEvent.keyDown(within(dialog).getByRole('combobox', { name: 'Đơn vị cha' }), { key: 'ArrowDown' });
    const options = (await screen.findAllByRole('option')).map(o => o.textContent);
    expect(options).toEqual(['— Đơn vị gốc —', 'CTY · Công ty']);
    fireEvent.click(screen.getByRole('option', { name: '— Đơn vị gốc —' }));
    fireEvent.click(within(dialog).getByRole('button', { name: /Lưu/ }));
    const confirm = (await screen.findAllByRole('dialog')).find(d => d.textContent?.includes('Xác nhận chuyển đơn vị cha'))!;
    expect(within(confirm).getByText('Việc di chuyển đơn vị có thể làm thay đổi phạm vi truy cập và xử lý chứng từ của người dùng có phạm vi ‘Đơn vị và cấp dưới’ tại các đơn vị cấp trên cũ hoặc mới.')).toBeTruthy();
    expect(calls.some(c => c.method === 'PUT')).toBe(false);
    fireEvent.click(within(confirm).getByRole('button', { name: 'Chuyển đơn vị' }));
    await waitFor(() => expect(calls.find(c => c.method === 'PUT')?.body)
      .toEqual({ name: 'Khối kinh doanh', description: 'Bán hàng', parentId: null, version: 3 }));
  });

  it('ORG-01: deletes a never-used unit after an irreversible-action confirmation', async () => {
    const calls = serve();
    wrap(<OrgUnitsPage initialId={3} />, '/org-units/3');
    fireEvent.click(await screen.findByRole('button', { name: 'Xóa' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('KD1 · Phòng kinh doanh 1')).toBeTruthy();
    expect(within(dialog).getByText(/không thể hoàn tác/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xóa' }));
    await waitFor(() => expect(calls.find(c => c.method === 'DELETE')).toEqual({ method: 'DELETE', url: '/admin/org-units/3', body: { version: 1 } }));
  });

  it('ORG-UX-01: after a delete the parent unit opens with the success result, shown once (data router, as in the app)', async () => {
    serve();
    // A real network delay: the dialog renders as pending (its navigation guard mounted) before the DELETE resolves.
    const served = vi.mocked(globalThis.fetch).getMockImplementation()!;
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (init?.method === 'DELETE') await new Promise(resolve => setTimeout(resolve, 50));
      return served(input, init);
    });
    // As AppShell: `/:page/:id` keyed by id, inside a data router so the dialog's navigation guard is live.
    const Page = () => { const { id } = useParams(); return <OrgUnitsPage key={id ?? ''} initialId={id ? Number(id) : undefined} />; };
    const router = createMemoryRouter([{ path: '/org-units/:id?', element: <Page /> }], { initialEntries: ['/org-units/3'] });
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /></QueryClientProvider>);
    fireEvent.click(await screen.findByRole('button', { name: 'Xóa' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Xóa' }));
    const result = await screen.findByRole('dialog', { name: /Xóa thành công/ });
    expect(router.state.location.pathname).toBe('/org-units/2');
    expect(within(result).getByText('KD1 · Phòng kinh doanh 1')).toBeTruthy();
    fireEvent.keyDown(result, { key: 'Escape' }); // success closes itself after 3 s, or on Escape/backdrop
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Closing clears the history state: a reload of the parent does not show the result again.
    expect(router.state.location.state).toBeNull();
  });

  it('ORG-01: a used unit shows Xóa disabled with the reason, apart from Ngừng hoạt động', async () => {
    serve();
    wrap(<OrgUnitsPage initialId={2} />, '/org-units/2');
    const remove = await screen.findByRole('button', { name: 'Xóa' }) as HTMLButtonElement;
    expect(remove.disabled).toBe(true);
    fireEvent.mouseOver(remove.parentElement!);
    expect(await screen.findByText(/Xóa các đơn vị con trước/)).toBeTruthy();
  });

  it('hides every write action from a viewer', async () => {
    serve(['ORGANIZATION.VIEW']);
    wrap(<OrgUnitsPage initialId={2} />, '/org-units/2');
    expect(await screen.findByRole('tab', { name: 'Thông tin chung' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Chỉnh sửa' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thêm đơn vị con' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thêm đơn vị' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Xóa' })).toBeNull();
  });
});

describe('OA5.4 organization refinements', () => {
  const tree = () => screen.getByRole('list', { name: 'Cơ cấu tổ chức' });

  it('F29: a deep link opens the ancestors of the selected unit, and the open branches survive selecting another unit', async () => {
    serve();
    const first = wrap(<OrgUnitsPage initialId={3} />, '/org-units/3');
    const node = await within(await screen.findByRole('list', { name: 'Cơ cấu tổ chức' })).findByText('KD1 · Phòng kinh doanh 1');
    expect(node.closest('[data-org-node]')!.className).toContain('Mui-selected');
    first.unmount();
    // AppShell remounts the page per unit: the branch opened above stays open.
    wrap(<OrgUnitsPage initialId={1} />, '/org-units/1');
    expect(await within(await screen.findByRole('list', { name: 'Cơ cấu tổ chức' })).findByText('KD1 · Phòng kinh doanh 1')).toBeTruthy();
  });

  it('F30: hovering a cut name shows its tooltip without errors', async () => {
    serve();
    const errors = vi.spyOn(console, 'error');
    wrap(<OrgUnitsPage />, '/org-units');
    const name = await screen.findByText('CTY · Công ty');
    Object.defineProperty(name, 'scrollWidth', { configurable: true, value: 400 });
    Object.defineProperty(name, 'clientWidth', { configurable: true, value: 100 });
    fireEvent.mouseOver(name);
    expect((await screen.findByRole('tooltip')).textContent).toBe('CTY · Công ty');
    expect(errors).not.toHaveBeenCalled();
    void tree;
  });

  it('F17: the parent picker searches code, name and path, in tree order, without inactive units', async () => {
    serve();
    wrap(<OrgUnitsPage />, '/org-units');
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm đơn vị' }));
    const dialog = await screen.findByRole('dialog');
    const input = within(dialog).getByRole('combobox', { name: 'Đơn vị cha' });
    input.focus();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect((await screen.findAllByRole('option')).map(o => o.textContent))
      .toEqual(['— Đơn vị gốc —', 'CTY · Công ty', 'KD · Khối kinh doanhCTY', 'KD1 · Phòng kinh doanh 1CTY › KD']);
    fireEvent.change(input, { target: { value: 'cty › kd' } });
    await waitFor(() => expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['KD1 · Phòng kinh doanh 1CTY › KD']));
    fireEvent.change(input, { target: { value: 'kế toán' } });
    expect(await screen.findByText('Không có đơn vị phù hợp.')).toBeTruthy();
  });

  it('F18/F34: the move confirmation shows the path before/after and the moving branch; Cancel keeps the form; no head reads "Chưa chỉ định"', async () => {
    const calls = serve();
    wrap(<OrgUnitsPage initialId={2} />, '/org-units/2');
    fireEvent.click(await screen.findByRole('button', { name: 'Chỉnh sửa' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('combobox', { name: 'Trưởng đơn vị' }).textContent).toBe('Chưa chỉ định');
    fireEvent.keyDown(within(dialog).getByRole('combobox', { name: 'Đơn vị cha' }), { key: 'ArrowDown' });
    fireEvent.click(await screen.findByRole('option', { name: '— Đơn vị gốc —' }));
    fireEvent.click(within(dialog).getByRole('button', { name: /Lưu/ }));
    const confirm = (await screen.findAllByRole('dialog')).find(d => d.textContent?.includes('Xác nhận chuyển đơn vị cha'))!;
    expect([...confirm.querySelector('[data-impact-summary]')!.children].map(c => c.textContent)).toEqual(['Chuyển đơn vị cha']);
    expect(confirm.querySelector('[data-move-position]')!.textContent).toContain('Trước: CTY › KD');
    expect(confirm.querySelector('[data-move-position]')!.textContent).toContain('Sau: — Đơn vị gốc — › KD');
    expect(confirm.querySelector('[data-move-branch]')!.textContent).toBe('1 đơn vị con · 0 phân công nhân sự đang hoạt động (theo cây đã tải)');
    expect(confirm.textContent).not.toMatch(/\d+ người/);
    fireEvent.click(within(confirm).getByRole('button', { name: 'Hủy bỏ' }));
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
    expect((within(screen.getByRole('dialog')).getByRole('combobox', { name: 'Đơn vị cha' }) as HTMLInputElement).value).toBe('— Đơn vị gốc —');
    expect(calls.some(c => c.method === 'PUT')).toBe(false);
  });
});

describe('OA5.5 regression', () => {
  it('F29: after a move the selected unit stays visible under its new parent', async () => {
    const original = nodes.map(n => ({ ...n }));
    try {
      serve();
      wrap(<OrgUnitsPage initialId={3} />, '/org-units/3');
      expect(await within(await screen.findByRole('list', { name: 'Cơ cấu tổ chức' })).findByText('KD1 · Phòng kinh doanh 1')).toBeTruthy();
      // The saved move refreshes the tree: KD1 now sits under a new, so far collapsed, parent.
      nodes.push({ id: 5, code: 'MH', name: 'Mua hàng', parentId: 1, isActive: true, version: 1 });
      nodes.find(n => n.id === 3)!.parentId = 5;
      fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }));
      expect(await within(await screen.findByRole('list', { name: 'Cơ cấu tổ chức' })).findByText('KD1 · Phòng kinh doanh 1')).toBeTruthy();
      expect(screen.getByText('MH · Mua hàng')).toBeTruthy();
    } finally {
      nodes.splice(0, nodes.length, ...original);
    }
  });
});
