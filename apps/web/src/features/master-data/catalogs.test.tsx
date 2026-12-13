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

it('INV2.1: a warehouse used on documents shows its branch read-only with the reason and keeps it on save (BRANCH-002)', async () => {
  const posts = mockApi({ '/auth/me': me(['WAREHOUSE.VIEW', 'WAREHOUSE.UPDATE']),
    '/warehouses': [{ id: 1, code: 'W1', name: 'Kho 1', isActive: true, ...hcm, branchLocked: true }],
    '/branches': [{ id: 5, code: 'HCM', name: 'Chi nhánh HCM', isActive: true }, { id: 6, code: 'HN', name: 'Chi nhánh HN', isActive: true }] });
  wrap(<CatalogPage catalog={catalogs.warehouses} initialId={1} />, '/warehouses/1?mode=edit');
  const dialog = within(await screen.findByRole('dialog'));
  const branch = await dialog.findByRole<HTMLInputElement>('textbox', { name: 'Chi nhánh' });
  expect(branch.readOnly).toBe(true);
  expect(branch.value).toBe('HCM · Chi nhánh HCM');
  expect(dialog.getByText(/kho đã được dùng trên chứng từ kho/)).toBeTruthy();
  fireEvent.change(dialog.getByRole('textbox', { name: /^Tên/ }), { target: { value: 'Kho 1 mới' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Lưu thay đổi' }));
  await waitFor(() => expect(posts).toEqual([{ url: '/warehouses/1', body: expect.objectContaining({ name: 'Kho 1 mới', branchId: 5 }) }]));
});

it('INV2.1: creating a warehouse requires a branch chosen from the active selection (I-BR-02)', async () => {
  const posts = mockApi({ '/auth/me': me(['WAREHOUSE.VIEW', 'WAREHOUSE.CREATE']), '/warehouses': [],
    '/branches': [{ id: 5, code: 'HCM', name: 'Chi nhánh HCM', isActive: true }] });
  wrap(<CatalogPage catalog={catalogs.warehouses} initialId={0} />, '/warehouses/new');
  const dialog = within(await screen.findByRole('dialog'));
  fireEvent.change(dialog.getByRole('textbox', { name: /^Mã/ }), { target: { value: 'W2' } });
  fireEvent.change(dialog.getByRole('textbox', { name: /^Tên/ }), { target: { value: 'Kho 2' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Lưu' }));
  expect(await dialog.findByText('Vui lòng nhập trường này.')).toBeTruthy();
  expect(posts).toEqual([]);
  fireEvent.mouseDown(dialog.getByRole('combobox', { name: /Chi nhánh/ }));
  fireEvent.click(await screen.findByRole('option', { name: 'HCM · Chi nhánh HCM' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(posts).toEqual([{ url: '/warehouses', body: expect.objectContaining({ code: 'W2', branchId: 5 }) }]));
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
