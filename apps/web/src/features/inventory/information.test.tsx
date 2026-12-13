import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { mockApi, wrap } from '../../test/helpers/api';
import { InventoryInformation } from './InventoryInformationDialog';

afterEach(() => vi.restoreAllMocks());
const info = (canUpdate: boolean) => ({ '/inventories/serials/7/information/locations': [{ id: 3, code: 'A-01', name: 'Kệ A1' }],
  '/inventories/serials/7/information': { canUpdate, storageLocationId: null, storageLocation: null, storageLocationCode: null,
    warrantyStartDate: null, warrantyEndDate: null } });
const button = (name: string) => screen.queryByRole('button', { name: new RegExp(`^${name}$`) }) as HTMLButtonElement | null;

it('UAT-09: an updater sees the editable group; no change keeps both buttons off with a reason; a revert returns there', async () => {
  mockApi(info(true));
  wrap(<InventoryInformation target={{ kind: 'serials', id: 7 }} reference="SN-7" />);
  expect(await screen.findByText('Thông tin có thể cập nhật')).toBeTruthy();
  expect(screen.getByText('Chưa có thay đổi')).toBeTruthy();
  expect(button('Hủy bỏ')!.disabled).toBe(true);
  expect(button('Cập nhật')!.disabled).toBe(true);
  const start = screen.getByRole('textbox', { name: 'Bảo hành từ ngày' });
  const end = screen.getByRole('textbox', { name: 'Bảo hành đến ngày' });
  fireEvent.change(start, { target: { value: '01/12/2026' } });
  fireEvent.change(end, { target: { value: '30/11/2027' } });
  expect(screen.queryByText('Chưa có thay đổi')).toBeNull();
  expect(button('Hủy bỏ')!.disabled).toBe(false);
  expect(button('Cập nhật')!.disabled).toBe(false);
  fireEvent.change(start, { target: { value: '' } });
  fireEvent.change(end, { target: { value: '' } });
  expect(screen.getByText('Chưa có thay đổi')).toBeTruthy();
  expect(button('Cập nhật')!.disabled).toBe(true);
});

it('UAT-08: a saved update shows the Common result popup naming the item, not a toast', async () => {
  const posts = mockApi(info(true));
  wrap(<InventoryInformation target={{ kind: 'serials', id: 7 }} reference="SN-7" />);
  fireEvent.change(await screen.findByRole('textbox', { name: 'Bảo hành từ ngày' }), { target: { value: '01/12/2026' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Bảo hành đến ngày' }), { target: { value: '30/11/2027' } });
  fireEvent.click(button('Cập nhật')!);
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText('Cập nhật thông tin thành công')).toBeTruthy();
  expect(within(dialog).getByText('Đã cập nhật thông tin hàng hóa SN-7.')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  await waitFor(() => expect(posts).toEqual([{ url: '/inventories/serials/7/information',
    body: { warrantyStartDate: '2026-12-01', warrantyEndDate: '2027-11-30' } }]));
});

it('UAT-09: without the update right the values are read only and neither button is shown', async () => {
  mockApi(info(false));
  wrap(<InventoryInformation target={{ kind: 'serials', id: 7 }} reference="SN-7" />);
  expect(await screen.findByText('Vị trí lưu')).toBeTruthy();
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(button('Hủy bỏ')).toBeNull();
  expect(button('Cập nhật')).toBeNull();
});

it('UAT-09 (lot dialog): the FormDialog footer says "Chưa có thay đổi" until a change, and again after a revert', async () => {
  mockApi({ '/inventories/lots/4/information/locations': [], '/inventories/lots/4/information': { canUpdate: true, storageLocationId: null,
    storageLocation: null, storageLocationCode: null, warrantyStartDate: null, warrantyEndDate: null } });
  wrap(<InventoryInformation target={{ kind: 'lots', id: 4 }} dialog={{ reference: 'PN · GR-1', onClose: () => undefined }} />);
  expect(await screen.findByText('Chưa có thay đổi')).toBeTruthy();
  const dialog = screen.getByRole('dialog');
  const start = within(dialog).getByRole('textbox', { name: 'Bảo hành từ ngày' });
  fireEvent.change(start, { target: { value: '01/12/2026' } });
  expect(within(dialog).queryByText('Chưa có thay đổi')).toBeNull();
  fireEvent.change(start, { target: { value: '' } });
  expect(within(dialog).getByText('Chưa có thay đổi')).toBeTruthy();
});
