import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useLocation, useNavigate } from 'react-router-dom';
import { me, mockApi, wrap } from '../../test/helpers/api';
import { GoodsReceiptRequestsPage, GoodsReceiptsPage, PurchaseOrdersPage } from '.';

afterEach(() => vi.restoreAllMocks());

/** Shows the current URL and walks history, to check COMMON-ROW-ACTION-001 navigation and the push/replace rule (I-LST-04). */
function Probe() {
  const location = useLocation();
  const navigate = useNavigate();
  return <><output data-testid="where">{location.pathname + location.search}</output><button onClick={() => navigate(-1)}>back</button></>;
}
const where = () => screen.getByTestId('where').textContent;
const fetched = () => vi.mocked(fetch).mock.calls.map(([url]) => String(url));

const grr = (id: number, flags: Record<string, unknown>) => ({
  id, documentNumber: `GRR-2026-00000${id}`, approvalStatus: 'APPROVED', version: 4, approvalRound: 2, step: 'CLOSED', createdBy: 1,
  createdByName: 'Kho', createdAt: '2026-12-01T00:00:00Z', poNumber: 'PO-1', purchaseOrderId: 3, supplierName: 'NCC', purchaseType: 'DOMESTIC',
  warehouseCode: 'HCM', warehouseName: 'Kho HCM', assignedApproverId: null, assignedApproverName: null,
  canRecall: false, canCancel: false, canCreateGr: false, ...flags,
});
const grrList = (items: object[], permissions = ['GRR.VIEW', 'GRR.CREATE', 'PO.VIEW', 'GR.CREATE']) => ({
  '/auth/me': me(permissions), '/goods-receipt-requests': { items, total: items.length, warehouses: [] },
});
const openMenu = async (number: string) => {
  fireEvent.click(await screen.findByRole('button', { name: `Thao tác ${number}` }));
  return screen.findByRole('menu');
};

it('COMMON-ROW-ACTION-001: Xem chi tiết first, then Tạo PNK, then Thu hồi/Hủy; only available actions; no stray divider', async () => {
  mockApi(grrList([grr(1, { canCreateGr: true, canRecall: true, canCancel: true }), grr(2, {})]));
  wrap(<><GoodsReceiptRequestsPage /><Probe /></>, '/goods-receipt-requests?status=APPROVED');
  const full = await openMenu('GRR-2026-000001');
  expect(within(full).getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Xem chi tiết', 'Tạo PNK', 'Thu hồi', 'Hủy chứng từ']);
  expect(full.querySelectorAll('hr')).toHaveLength(2);
  expect(getComputedStyle(within(full).getByRole('menuitem', { name: 'Hủy chứng từ' })).color).not.toBe(getComputedStyle(within(full).getByRole('menuitem', { name: 'Thu hồi' })).color);
  fireEvent.keyDown(full, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  const viewOnly = await openMenu('GRR-2026-000002');
  expect(within(viewOnly).getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Xem chi tiết']);
  expect(viewOnly.querySelectorAll('hr')).toHaveLength(0);
  fireEvent.click(within(viewOnly).getByRole('menuitem', { name: 'Xem chi tiết' }));
  // Same URL as the document link: the list parameters ride along for the way back.
  await waitFor(() => expect(where()).toBe('/goods-receipt-requests/2?status=APPROVED'));
});

it('GR-CREATE-01: Tạo PNK only opens the Create form; nothing is written', async () => {
  const posts = mockApi(grrList([grr(1, { canCreateGr: true })]));
  wrap(<><GoodsReceiptRequestsPage /><Probe /></>, '/goods-receipt-requests?eligibleFor=GR');
  fireEvent.click(within(await openMenu('GRR-2026-000001')).getByRole('menuitem', { name: 'Tạo PNK' }));
  await waitFor(() => expect(where()).toBe('/goods-receipts/new?grrId=1'));
  expect(posts).toEqual([]);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('Hủy chứng từ from the list: the detail dialog, reason required, ActionContext of the row', async () => {
  const posts = mockApi(grrList([grr(1, { canCancel: true })]));
  wrap(<GoodsReceiptRequestsPage />, '/goods-receipt-requests');
  fireEvent.click(within(await openMenu('GRR-2026-000001')).getByRole('menuitem', { name: 'Hủy chứng từ' }));
  const dialog = await screen.findByRole('dialog', { name: 'Xác nhận Hủy chứng từ' });
  const labelId = dialog.getAttribute('aria-labelledby');
  const labels = Array.from(document.querySelectorAll('[id]')).filter(element => element.id === labelId);
  expect(labels.map(element => element.textContent)).toEqual(['Xác nhận Hủy chứng từ']);
  const submit = within(dialog).getByRole('button', { name: 'Hủy chứng từ' });
  expect(submit.hasAttribute('disabled')).toBe(true);
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Sai kho' } });
  fireEvent.click(submit);
  await waitFor(() => expect(posts).toEqual([{ url: '/goods-receipt-requests/1/cancel', body: { version: 4, round: 2, step: 'CLOSED', reason: 'Sai kho' } }]));
});

it('COMMON-LIST-SOURCE-001: eligibleFor is a visible filter, cleared by the user; filters are history entries (Back restores)', async () => {
  mockApi(grrList([grr(1, { canCreateGr: true })]));
  wrap(<><GoodsReceiptRequestsPage /><Probe /></>, '/goods-receipt-requests?eligibleFor=GR');
  const eligible = await screen.findByRole('checkbox', { name: 'Đủ điều kiện tạo PNK' }) as HTMLInputElement;
  expect(eligible.checked).toBe(true);
  await waitFor(() => expect(fetched().some(url => url.includes('/goods-receipt-requests?') && url.includes('eligibleFor=GR'))).toBe(true));
  fireEvent.click(eligible);
  await waitFor(() => expect(where()).toBe('/goods-receipt-requests'));
  fireEvent.click(screen.getByText('back'));
  await waitFor(() => expect(where()).toBe('/goods-receipt-requests?eligibleFor=GR'));
  expect((screen.getByRole('checkbox', { name: 'Đủ điều kiện tạo PNK' }) as HTMLInputElement).checked).toBe(true);
});

it('search: one history entry once the keyword settles, not one per keystroke', async () => {
  mockApi(grrList([]));
  wrap(<><GoodsReceiptRequestsPage /><Probe /></>, '/goods-receipt-requests?status=DRAFT');
  const box = await screen.findByRole('textbox', { name: 'Tìm kiếm' });
  for (const value of ['P', 'PO', 'PO-1']) fireEvent.change(box, { target: { value } });
  await waitFor(() => expect(where()).toBe('/goods-receipt-requests?status=DRAFT&q=PO-1'));
  fireEvent.click(screen.getByText('back'));
  await waitFor(() => expect(where()).toBe('/goods-receipt-requests?status=DRAFT'));
  await waitFor(() => expect((screen.getByRole('textbox', { name: 'Tìm kiếm' }) as HTMLInputElement).value).toBe(''));
});

it('Tạo ĐNNK / Tạo PNK on the target lists open the source list filtered; hidden without the right to read the source', async () => {
  mockApi(grrList([]));
  const first = wrap(<GoodsReceiptRequestsPage />, '/goods-receipt-requests');
  expect((await screen.findByRole('link', { name: 'Tạo ĐNNK' })).getAttribute('href')).toBe('/purchase-orders?eligibleFor=GRR');
  first.unmount();
  vi.restoreAllMocks();
  mockApi(grrList([], ['GRR.VIEW', 'GRR.CREATE']));
  const second = wrap(<GoodsReceiptRequestsPage />, '/goods-receipt-requests');
  await screen.findByRole('checkbox', { name: 'Đủ điều kiện tạo PNK' });
  expect(screen.queryByRole('link', { name: 'Tạo ĐNNK' })).toBeNull();
  second.unmount();
  vi.restoreAllMocks();
  mockApi({ '/auth/me': me(['GR.VIEW', 'GR.CREATE', 'GRR.VIEW']), '/goods-receipts': { items: [], total: 0, warehouses: [] } });
  const third = wrap(<GoodsReceiptsPage />, '/goods-receipts');
  expect((await screen.findByRole('link', { name: 'Tạo PNK' })).getAttribute('href')).toBe('/goods-receipt-requests?eligibleFor=GR');
  third.unmount();
  vi.restoreAllMocks();
  mockApi({ '/auth/me': me(['GR.VIEW', 'GR.CREATE']), '/goods-receipts': { items: [], total: 0, warehouses: [] } });
  wrap(<GoodsReceiptsPage />, '/goods-receipts');
  await screen.findByRole('checkbox');
  expect(screen.queryByRole('link', { name: 'Tạo PNK' })).toBeNull();
});

it('List PO: Tạo ĐNNK opens the Create page of that PO; Thu hồi posts the row context', async () => {
  const po = { id: 3, documentNumber: 'PO-2026-000003', approvalStatus: 'WAITING_FOR_APPROVE', version: 7, approvalRound: 1, step: 'APPROVAL',
    createdBy: 1, createdByName: 'Mua', createdAt: '2026-12-01T00:00:00Z', supplierName: 'NCC', canCreateGrr: true, canRecall: true, canCancel: false };
  const posts = mockApi({ '/auth/me': me(['PO.VIEW', 'PO.CREATE', 'GRR.CREATE']), '/purchase-orders/list': { items: [po], total: 1 },
    '/purchase-orders/filter-options': { suppliers: [], buyers: [] } });
  wrap(<><PurchaseOrdersPage /><Probe /></>, '/purchase-orders?eligibleFor=GRR');
  expect(((await screen.findByRole('checkbox', { name: 'Đủ điều kiện tạo ĐNNK' })) as HTMLInputElement).checked).toBe(true);
  const menu = await openMenu('PO-2026-000003');
  expect(within(menu).getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Xem chi tiết', 'Tạo ĐNNK', 'Thu hồi']);
  fireEvent.click(within(menu).getByRole('menuitem', { name: 'Thu hồi' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Đổi NCC' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Thu hồi' }));
  await waitFor(() => expect(posts).toEqual([{ url: '/purchase-orders/3/recall', body: { version: 7, round: 1, step: 'APPROVAL', reason: 'Đổi NCC' } }]));
  expect(where()).toBe('/purchase-orders?eligibleFor=GRR'); // the list keeps its URL
  fireEvent.keyDown(await screen.findByText(/Đã thu hồi đơn đặt hàng PO-2026-000003/), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(within(await openMenu('PO-2026-000003')).getByRole('menuitem', { name: 'Tạo ĐNNK' }));
  await waitFor(() => expect(where()).toBe('/goods-receipt-requests/new?poId=3'));
});

// COM3 BA-C3-08: List PR offers Thu hồi/Hủy from the backend flags, after Xem chi tiết; Hủy always asks for a reason (BA-C3-07).
it('List PR: Xem chi tiết, then Thu hồi/Hủy chứng từ only where the backend allows; Hủy needs a reason', async () => {
  const pr = (id: number, flags: Record<string, unknown>) => ({ id, documentNumber: `PR-2026-00000${id}`, approvalStatus: 'DRAFT', version: 1,
    approvalRound: 0, step: 'CREATE', name: 'PR', category: 'SALES_GOODS', createdAt: '2026-12-01T00:00:00Z', canRecall: false, canCancel: false, ...flags });
  mockApi({ '/auth/me': me(['PR.VIEW', 'PR.CREATE']), '/purchase-requisitions': { items: [pr(1, { canCancel: true }),
    pr(2, { approvalStatus: 'WAITING_FOR_APPROVE', step: 'APPROVAL', canRecall: true }), pr(3, {})], total: 3 } });
  const { PurchaseRequisitionsPage } = await import('.');
  wrap(<PurchaseRequisitionsPage />, '/purchase-requisitions');
  const cancelable = await openMenu('PR-2026-000001');
  expect(within(cancelable).getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Xem chi tiết', 'Hủy chứng từ']);
  fireEvent.click(within(cancelable).getByRole('menuitem', { name: 'Hủy chứng từ' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByRole('button', { name: 'Hủy chứng từ' }).hasAttribute('disabled')).toBe(true);
  fireEvent.change(within(dialog).getByRole('textbox', { name: /Lý do/ }), { target: { value: '   ' } });
  expect(within(dialog).getByRole('button', { name: 'Hủy chứng từ' }).hasAttribute('disabled')).toBe(true);
  fireEvent.change(within(dialog).getByRole('textbox', { name: /Lý do/ }), { target: { value: '' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy bỏ' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  const recallable = await openMenu('PR-2026-000002');
  expect(within(recallable).getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Xem chi tiết', 'Thu hồi']);
  fireEvent.keyDown(recallable, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  const viewOnly = await openMenu('PR-2026-000003');
  expect(within(viewOnly).getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Xem chi tiết']);
});
