import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { me, mockApi, wrap } from '../../test/helpers/api';
import { CustomersPage } from '.';
import { CatalogPage } from './CatalogPage';
import { activationBlocker, catalogs } from './catalogs';

it.each(Object.values(catalogs))('opens Create, View and direct Edit in the expected layout for $key', async catalog => {
  const path = '/' + catalog.path;
  const entry = { id: 1, code: 'CAD', partNumber: 'CAD', name: 'Fixture', description: 'Fixture description',
    isActive: true, brandId: 1, unitOfMeasureId: 1, rate: '8', exchangeRate: '17000', decimalPlaces: 2 };
  mockApi({ '/auth/me': me([catalog.create, catalog.update]), [path]: [entry],
    '/brands': [entry], '/units-of-measure': [entry], '/branches': [entry], [path + '/1/history']: { items: [], nextCursor: null } });
  for (const mode of ['new', 'view', 'edit']) {
    const url = path + (mode === 'new' ? '/new' : '/1' + (mode === 'edit' ? '?mode=edit' : ''));
    const screenView = wrap(<CatalogPage catalog={catalog} initialId={mode === 'new' ? 0 : 1} />, url);
    const description = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Mô tả' });
    expect(description.readOnly).toBe(mode === 'view');
    expect(description.value).toBe(mode === 'new' ? '' : entry.description);
    expect(Boolean(screen.queryByRole('dialog'))).toBe(!('fullPage' in catalog));
    screenView.unmount();
  }
});

it('opens a customer copy in the create popup with inherited repeatable fields and no write', async () => {
  const posts = mockApi({ '/auth/me': me(['CUSTOMER.VIEW', 'CUSTOMER.UPDATE', 'CUSTOMER.CREATE']),
    '/customers': [{ id: 7, code: 'BASE', name: 'Fixture customer', description: 'Inherited description', isActive: false }] });
  wrap(<CustomersPage initialId={0} />, '/customers/new?copy=7&q=BASE&status=false');
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByRole<HTMLInputElement>('textbox', { name: /^Mã/ }).value).toBe('');
  expect(dialog.getByRole<HTMLInputElement>('textbox', { name: /^Tên/ }).value).toBe('Fixture customer');
  expect(dialog.getByRole<HTMLTextAreaElement>('textbox', { name: 'Mô tả' }).value).toBe('Inherited description');
  expect(dialog.getByText('Hoạt động')).toBeTruthy();
  expect(dialog.queryByRole('button', { name: /Xóa/ })).toBeNull();
  fireEvent.click(dialog.getByRole('button', { name: 'Hủy bỏ' }));
  expect(posts).toEqual([]);
});

const hcm = { branchId: 5, branchCode: 'HCM', branchName: 'Chi nhánh HCM', branchActive: true };
const da = { warehouseGroupId: 9, warehouseGroupCode: 'PROJECT', warehouseGroupName: 'Nhóm kho dự án', warehouseGroupActive: true };

it('INV2.1/INV5.1a: a used warehouse shows its branch and warehouse group read-only with the reason and keeps them on save (BRANCH-002, WH-GROUP-003)', async () => {
  const posts = mockApi({ '/auth/me': me(['WAREHOUSE.VIEW', 'WAREHOUSE.UPDATE']),
    '/warehouses': [{ id: 1, code: 'W1', name: 'Kho 1', isActive: true, ...hcm, ...da, branchLocked: true }],
    '/warehouse-groups': [{ id: 9, code: 'PROJECT', name: 'Nhóm kho dự án', isActive: true }],
    '/branches': [{ id: 5, code: 'HCM', name: 'Chi nhánh HCM', isActive: true }, { id: 6, code: 'HN', name: 'Chi nhánh HN', isActive: true }] });
  wrap(<CatalogPage catalog={catalogs.warehouses} initialId={1} />, '/warehouses/1?mode=edit');
  const dialog = within(await screen.findByRole('dialog'));
  const branch = await dialog.findByRole<HTMLInputElement>('textbox', { name: 'Chi nhánh' });
  expect(branch.readOnly).toBe(true);
  expect(branch.value).toBe('HCM · Chi nhánh HCM');
  expect(dialog.getByText('Không thể thay đổi chi nhánh vì kho đã phát sinh chứng từ nhập/xuất.')).toBeTruthy();
  const group = dialog.getByRole<HTMLInputElement>('textbox', { name: 'Nhóm kho' });
  expect(group.readOnly).toBe(true);
  expect(group.value).toBe('PROJECT · Nhóm kho dự án');
  expect(dialog.getByText('Không thể thay đổi nhóm kho vì kho đã phát sinh chứng từ nhập/xuất.')).toBeTruthy();
  expect(dialog.getAllByText('Điều kiện này áp dụng cả với chứng từ đã hủy hoặc đã kết thúc.')).toHaveLength(1);
  fireEvent.change(dialog.getByRole('textbox', { name: /^Tên/ }), { target: { value: 'Kho 1 mới' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Lưu thay đổi' }));
  await waitFor(() => expect(posts).toEqual([{ url: '/warehouses/1', body: expect.objectContaining({ name: 'Kho 1 mới', branchId: 5, warehouseGroupId: 9 }) }]));
});

it('INV2.1/INV5.1a: creating a warehouse requires a branch and a warehouse group from the active selection (I-BR-02, WH-GROUP-001)', async () => {
  const posts = mockApi({ '/auth/me': me(['WAREHOUSE.VIEW', 'WAREHOUSE.CREATE']), '/warehouses': [],
    '/branches': [{ id: 5, code: 'HCM', name: 'Chi nhánh HCM', isActive: true }],
    '/warehouse-groups': [{ id: 9, code: 'PROJECT', name: 'Nhóm kho dự án', isActive: true }] });
  wrap(<CatalogPage catalog={catalogs.warehouses} initialId={0} />, '/warehouses/new');
  const dialog = within(await screen.findByRole('dialog'));
  fireEvent.change(dialog.getByRole('textbox', { name: /^Mã/ }), { target: { value: 'W2' } });
  fireEvent.change(dialog.getByRole('textbox', { name: /^Tên/ }), { target: { value: 'Kho 2' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Lưu' }));
  expect(await dialog.findAllByText('Vui lòng nhập trường này.')).toHaveLength(2); // branch and warehouse group
  expect(posts).toEqual([]);
  fireEvent.mouseDown(dialog.getByRole('combobox', { name: /Chi nhánh/ }));
  fireEvent.click(await screen.findByRole('option', { name: 'HCM · Chi nhánh HCM' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Lưu' }));
  expect(await dialog.findAllByText('Vui lòng nhập trường này.')).toHaveLength(1); // the group is still missing
  expect(posts).toEqual([]);
  fireEvent.mouseDown(dialog.getByRole('combobox', { name: /Nhóm kho/ }));
  fireEvent.click(await screen.findByRole('option', { name: 'PROJECT · Nhóm kho dự án' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(posts).toEqual([{ url: '/warehouses', body: expect.objectContaining({ code: 'W2', branchId: 5, warehouseGroupId: 9 }) }]));
});

it('INV2.1: the warehouse list shows and filters by branch, marking an inactive one (I-BR-03)', async () => {
  mockApi({ '/auth/me': me(['WAREHOUSE.VIEW']), '/warehouses': [
    { id: 1, code: 'W1', name: 'Kho 1', isActive: true, ...hcm },
    { id: 2, code: 'W2', name: 'Kho 2', isActive: false, branchId: 6, branchCode: 'DN', branchName: 'Chi nhánh ĐN', branchActive: false }] });
  wrap(<CatalogPage catalog={catalogs.warehouses} />, '/warehouses?branch=6');
  expect(await screen.findByText('W2')).toBeTruthy();
  expect(screen.getAllByText('DN · Chi nhánh ĐN (Ngừng hoạt động)').length).toBe(2); // grid cell and the selected filter
  expect(screen.queryByText('W1')).toBeNull();
});

it('INV2.1: deactivating a branch with active warehouses explains why and cannot be confirmed (I-BR-06)', async () => {
  const posts = mockApi({ '/auth/me': me(['BRANCH.VIEW', 'BRANCH.UPDATE']),
    '/branches': [{ id: 5, code: 'HCM', name: 'Chi nhánh HCM', isActive: true, activeWarehouses: ['W1', 'W2'] }] });
  wrap(<CatalogPage catalog={catalogs.branches} />, '/branches');
  fireEvent.click(await screen.findByRole('switch', { name: 'Trạng thái HCM' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByText(/còn kho đang hoạt động \(W1, W2\)/)).toBeTruthy();
  expect(dialog.getByRole<HTMLButtonElement>('button', { name: 'Ngừng hoạt động' }).disabled).toBe(true);
  expect(posts).toEqual([]);
});

it.each([
  [{ branchLocked: true }, /Kho đã được dùng trên chứng từ kho nên không đổi được chi nhánh/, /chọn chi nhánh đang hoạt động/],
  [{ branchLocked: false }, /hoặc chỉnh sửa kho để chọn chi nhánh đang hoạt động/, /không đổi được/],
])('R05: reactivating a warehouse under an inactive branch explains why before any request (%o)', async (flags, shown, hidden) => {
  const posts = mockApi({ '/auth/me': me(['WAREHOUSE.VIEW', 'WAREHOUSE.UPDATE']), '/warehouses': [
    { id: 2, code: 'W2', name: 'Kho 2', isActive: false, branchId: 6, branchCode: 'DN', branchName: 'Chi nhánh ĐN', branchActive: false, ...flags }] });
  wrap(<CatalogPage catalog={catalogs.warehouses} />, '/warehouses');
  fireEvent.click(await screen.findByRole('switch', { name: 'Trạng thái W2' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByText(shown)).toBeTruthy();
  expect(dialog.queryByText(hidden)).toBeNull();
  expect(dialog.getByText(/DN · Chi nhánh ĐN/)).toBeTruthy();
  expect(dialog.getByRole<HTMLButtonElement>('button', { name: 'Kích hoạt' }).disabled).toBe(true);
  expect(posts).toEqual([]);
});

it('R04: the warehouse view shows its Activity History with old and new branch', async () => {
  mockApi({ '/auth/me': me(['WAREHOUSE.VIEW']), '/warehouses': [{ id: 1, code: 'W1', name: 'Kho 1', isActive: true, ...hcm }],
    '/warehouses/1/history': { nextCursor: null, items: [{ id: 9, action: 'WAREHOUSE_UPDATED', createdAt: '2026-12-08T08:00:00Z', actorName: 'Admin',
      metadata: { before: { branchId: { code: 'HN', name: 'Chi nhánh HN' } }, after: { branchId: { code: 'HCM', name: 'Chi nhánh HCM' } } } }] } });
  wrap(<CatalogPage catalog={catalogs.warehouses} initialId={1} />, '/warehouses/1');
  const dialog = within(await screen.findByRole('dialog'));
  expect(await dialog.findByText('Cập nhật thông tin')).toBeTruthy();
  expect(dialog.getByText(/HN \(Chi nhánh HN\)/)).toBeTruthy();
  expect(dialog.getByText(/HCM \(Chi nhánh HCM\)/)).toBeTruthy();
});

it('STORAGE-LOC-001: a location used on a GR keeps its warehouse read-only; a new one picks an active warehouse', async () => {
  const location = { id: 3, code: 'A-01', name: 'Kệ A1', isActive: true, warehouseId: 1, warehouseCode: 'HCM', warehouseName: 'Kho HCM', warehouseActive: true };
  const posts = mockApi({ '/auth/me': me(['WAREHOUSE.VIEW', 'WAREHOUSE.UPDATE']),
    '/storage-locations': [{ ...location, warehouseLocked: true }], '/warehouses': [{ id: 1, code: 'HCM', name: 'Kho HCM', isActive: true }] });
  const view = wrap(<CatalogPage catalog={catalogs.storageLocations} initialId={3} />, '/storage-locations/3?mode=edit');
  const dialog = within(await screen.findByRole('dialog'));
  const warehouse = await dialog.findByRole<HTMLInputElement>('textbox', { name: 'Kho' });
  expect(warehouse.readOnly).toBe(true);
  expect(warehouse.value).toBe('HCM · Kho HCM');
  expect(dialog.getByText(/vị trí lưu đã được sử dụng/)).toBeTruthy();
  fireEvent.change(dialog.getByRole('textbox', { name: /^Tên/ }), { target: { value: 'Kệ A1 mới' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Lưu thay đổi' }));
  await waitFor(() => expect(posts).toEqual([{ url: '/storage-locations/3', body: expect.objectContaining({ name: 'Kệ A1 mới', warehouseId: 1 }) }]));
  view.unmount();
});

it('I-BR-14: activating a warehouse of an Inactive branch is blocked with its cause; a locked branch is not offered to change', async () => {
  const { default: i18n } = await import('../../config/i18n');
  const t = i18n.getFixedT('vi');
  const row = { id: 1, code: 'KHO', name: 'Kho', isActive: false, branchId: 2, branchCode: 'HN', branchName: 'Chi nhánh HN', branchActive: false };
  expect(activationBlocker(t, { ...row, branchActive: true })).toBeUndefined();
  expect(activationBlocker(t, { ...row, branchLocked: true })).toBe('Chưa thể kích hoạt: chi nhánh HN · Chi nhánh HN đang ngừng hoạt động. '
    + 'Hãy kích hoạt lại chi nhánh trước. Kho đã được dùng trên chứng từ kho nên không đổi được chi nhánh.');
  expect(activationBlocker(t, { ...row, branchLocked: false })).toContain('hoặc chỉnh sửa kho để chọn chi nhánh đang hoạt động');
});

it('INV5.1a: the project warehouse group is shown apart; set when missing, locked with the reason once documents exist (WH-GROUP-002/003)', async () => {
  const groups = [{ id: 9, code: 'PROJECT', name: 'Nhóm kho dự án', isActive: true, isProject: false, activeWarehouses: [] },
    { id: 10, code: 'DN', name: 'Kho doanh nghiệp', isActive: false, activeWarehouses: [] }];
  const posts = mockApi({ '/auth/me': me(['WAREHOUSE_GROUP.VIEW', 'WAREHOUSE_GROUP.UPDATE']), '/warehouse-groups': groups, '/warehouse-groups/project': null });
  const view = wrap(<CatalogPage catalog={catalogs.warehouseGroups} />, '/warehouse-groups');
  expect(await screen.findByText('Chưa cấu hình')).toBeTruthy();
  expect(screen.getByText(/Chưa lập được Đề nghị nhập kho/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Thiết lập' }));
  const dialog = within(await screen.findByRole('dialog'));
  fireEvent.mouseDown(dialog.getByRole('combobox', { name: /Nhóm kho dự án/ }));
  expect(screen.queryByRole('option', { name: 'DN · Kho doanh nghiệp' })).toBeNull(); // inactive groups are not offered
  fireEvent.click(await screen.findByRole('option', { name: 'PROJECT · Nhóm kho dự án' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Lưu thay đổi' }));
  await waitFor(() => expect(posts).toEqual([{ url: '/warehouse-groups/project', body: { warehouseGroupId: 9 } }]));
  view.unmount();

  mockApi({ '/auth/me': me(['WAREHOUSE_GROUP.VIEW', 'WAREHOUSE_GROUP.UPDATE']), '/warehouse-groups': groups,
    '/warehouse-groups/project': { id: 9, code: 'PROJECT', name: 'Nhóm kho dự án', locked: true } });
  wrap(<CatalogPage catalog={catalogs.warehouseGroups} />, '/warehouse-groups');
  expect(await screen.findByText('Không thể chọn nhóm kho dự án khác vì đã phát sinh chứng từ nhập/xuất liên quan, kể cả chứng từ đã hủy.')).toBeTruthy();
  expect(screen.getByText('Bạn vẫn có thể chỉnh sửa tên và mô tả của nhóm kho.')).toBeTruthy();
  expect(screen.getByText('Đã khóa cấu hình')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Đổi Nhóm kho dự án' })).toBeNull();
});

it('INV5.1a UI02/UI03: a locked project group explains without advising a change; warehouses filter by group or unmapped', async () => {
  const groups = [{ id: 9, code: 'PROJECT', name: 'Nhóm kho dự án', isActive: true, isProject: true, activeWarehouses: [] }];
  mockApi({ '/auth/me': me(['WAREHOUSE_GROUP.VIEW', 'WAREHOUSE_GROUP.UPDATE']), '/warehouse-groups': groups,
    '/warehouse-groups/project': { id: 9, code: 'PROJECT', name: 'Nhóm kho dự án', locked: true } });
  const view = wrap(<CatalogPage catalog={catalogs.warehouseGroups} />, '/warehouse-groups');
  await screen.findByText('Đã khóa cấu hình');
  fireEvent.click(await screen.findByRole('switch', { name: 'Trạng thái PROJECT' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByText('Không thể ngừng hoạt động vì đây là Nhóm kho dự án và đã phát sinh chứng từ nhập/xuất liên quan.')).toBeTruthy();
  expect(dialog.queryByRole('button', { name: 'Ngừng hoạt động' })).toBeNull();
  expect(dialog.getAllByRole('button', { name: 'Đóng' })).toHaveLength(2); // title icon + footer Close
  expect(dialog.queryByText(/cấu hình Nhóm kho dự án khác/)).toBeNull();
  view.unmount();

  mockApi({ '/auth/me': me(['WAREHOUSE.VIEW']), '/warehouses': [
    { id: 1, code: 'W1', name: 'Kho 1', isActive: true, ...hcm, ...da },
    { id: 2, code: 'W2', name: 'Kho 2', isActive: true, ...hcm, warehouseGroupId: null }] });
  const list = wrap(<CatalogPage catalog={catalogs.warehouses} />, '/warehouses?group=none');
  expect(await screen.findByText('W2')).toBeTruthy();
  expect(screen.queryByText('W1')).toBeNull();
  list.unmount();
  wrap(<CatalogPage catalog={catalogs.warehouses} />, '/warehouses?group=9');
  expect(await screen.findByText('W1')).toBeTruthy();
  expect(screen.queryByText('W2')).toBeNull();
});

it('INV5.1a J-WG-13: a used warehouse group shows its code read-only with the reason; name and description still save', async () => {
  const posts = mockApi({ '/auth/me': me(['WAREHOUSE_GROUP.VIEW', 'WAREHOUSE_GROUP.UPDATE']),
    '/warehouse-groups': [{ id: 9, code: 'PROJECT', name: 'Nhóm kho dự án', isActive: true, isProject: true, codeLocked: true, activeWarehouses: [] }],
    '/warehouse-groups/project': { id: 9, code: 'PROJECT', name: 'Nhóm kho dự án', locked: true } });
  wrap(<CatalogPage catalog={catalogs.warehouseGroups} initialId={9} />, '/warehouse-groups/9?mode=edit');
  const dialog = within(await screen.findByRole('dialog'));
  expect((await dialog.findByRole<HTMLInputElement>('textbox', { name: 'Mã' })).readOnly).toBe(true);
  expect(dialog.getByText('Không thể thay đổi mã vì nhóm kho đã phát sinh chứng từ nhập/xuất, kể cả chứng từ đã hủy.')).toBeTruthy();
  fireEvent.change(dialog.getByRole('textbox', { name: /^Tên/ }), { target: { value: 'Nhóm kho dự án mới' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Lưu thay đổi' }));
  await waitFor(() => expect(posts).toEqual([{ url: '/warehouse-groups/9', body: expect.objectContaining({ code: 'PROJECT', name: 'Nhóm kho dự án mới' }) }]));
});
