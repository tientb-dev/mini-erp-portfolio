import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { me, mockApi, wrap } from '../../test/helpers/api';
import { choosePerson } from '../../test/helpers/people';
import { GoodsReceiptsPage } from '.';

// jsdom has no layout: give the virtualized details grid a viewport and 44px rows (UAT-06).
const rect = (height: number) => ({ x: 0, y: 0, top: 0, left: 0, right: 1300, bottom: height, width: 1300, height, toJSON: () => ({}) });
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) { return rect(this.tagName === 'TR' ? 44 : 800); });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.tagName === 'TR' ? 44 : 800; });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1300);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1300);
});
afterEach(() => vi.restoreAllMocks());

const gr = (overrides: Record<string, unknown> = {}) => ({
  id: 5, documentNumber: 'GR-2026-000005', approvalStatus: 'DRAFT', version: 3, approvalRound: 0, purchaseType: 'DOMESTIC', finance: null,
  createdBy: 1, createdByName: 'Kho', createdAt: '2026-12-01T00:00:00Z', warehouseId: 1, warehouseCode: 'HCM', warehouseName: 'Kho HCM',
  source: { id: 7, documentNumber: 'GRR-2026-000007', approvalStatus: 'APPROVED' }, poNumber: 'PO-1', purchaseOrderId: 3, supplierName: 'NCC',
  history: [], notes: [], nodes: [], actionPermissions: [],
  canDeclareDetails: true, canSubmit: true, canCancel: true, canReview: false, canReject: false, canDecide: false, canRecall: false,
  lines: [{ id: 11, partNumber: 'PN-SN', productName: 'Router', isSerialTracked: true, uom: 'PCS', quantity: '1' },
    { id: 12, partNumber: 'PN-BULK', productName: 'Cable', isSerialTracked: false, uom: 'PCS', quantity: '3' }],
  details: [
    { id: 21, lineId: 11, quantity: '1', serialNumber: null, storageLocationId: null, storageLocationCode: null, storageLocationName: null,
      storageLocationActive: null, warrantyStartDate: null, warrantyEndDate: null },
    { id: 22, lineId: 12, quantity: '3', serialNumber: null, storageLocationId: 8, storageLocationCode: 'Z-OLD', storageLocationName: 'Kệ cũ',
      storageLocationActive: false, warrantyStartDate: '2026-12-01', warrantyEndDate: '2027-11-30' },
  ],
  ...overrides,
});
const routes = (doc: object) => ({
  '/auth/me': me(['GR.VIEW', 'GR.DECLARE_DETAILS']), '/goods-receipts/5/dossier': { rows: [], canManage: false }, '/goods-receipts/5': doc,
  '/storage-locations': [{ id: 7, code: 'A-01', name: 'Kệ A1' }],
  '/goods-receipts/5/candidates': { reviewers: [{ id: 2, fullName: 'Reviewer' }], approvers: [{ id: 3, fullName: 'Approver' }], reviewerTotal: 1, approverTotal: 1 },
});
/** Opens the details tab: a local loading state paints first, then the grid builds (INV4 follow-up). */
const detailsTab = async () => {
  fireEvent.click(await screen.findByRole('tab', { name: /Chi tiết hàng nhập kho/ }));
  await screen.findByRole('region', { name: 'Chi tiết hàng nhập kho' });
};

it('BA07–BA10: declares SN, an active location of the warehouse and warranty dates; a stored inactive location stays shown', async () => {
  const posts = mockApi(routes(gr()));
  wrap(<GoodsReceiptsPage initialId={5} />);
  await detailsTab();
  fireEvent.change(screen.getByRole('textbox', { name: 'SN #1' }), { target: { value: 'SN-001' } });
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Vị trí lưu #1' }));
  fireEvent.click(await screen.findByRole('option', { name: 'A-01 · Kệ A1' }));
  expect(screen.getByRole('combobox', { name: 'Vị trí lưu #2' }).textContent).toContain('Z-OLD · Kệ cũ (Ngừng hoạt động)');
  fireEvent.change(screen.getByRole('textbox', { name: 'Bảo hành từ ngày #2' }), { target: { value: '' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Bảo hành đến ngày #2' }), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(posts).toEqual([{ url: '/goods-receipts/5/details', body: { version: 3, details: [
    { id: 21, serialNumber: 'SN-001', storageLocationId: 7 },
    { id: 22, warrantyStartDate: null, warrantyEndDate: null },
  ] } }]));
});

it('BA11: Gửi xem xét asks for reviewer and approver in the Approvers tab, then only confirms', async () => {
  const posts = mockApi(routes(gr()));
  wrap(<GoodsReceiptsPage initialId={5} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Gửi xem xét' }));
  expect((await screen.findByRole('tab', { name: /Người phê duyệt/ })).getAttribute('aria-selected')).toBe('true');
  expect(screen.getByText('Chọn người xem xét.')).toBeTruthy();
  expect(posts).toEqual([]);
  await choosePerson('Người xem xét', 'Reviewer');
  await choosePerson('Người duyệt', 'Approver');
  fireEvent.click(screen.getByRole('button', { name: 'Gửi xem xét' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).queryByRole('combobox')).toBeNull(); // no picking again in the dialog
  expect(within(dialog).getByText(/Còn 1 dòng/)).toBeTruthy();
  fireEvent.click(dialog.querySelector('button[type="submit"]')!);
  await waitFor(() => expect(posts).toEqual([{ url: '/goods-receipts/5/submit', body: { version: 3, round: 0, step: 'CREATE', reviewerId: 2, approverId: 3 } }]));
});

it('GR10: Gửi xem xét with unsaved details sends them with the submit (one request); Hủy bỏ asks before leaving', async () => {
  const posts = mockApi(routes(gr()));
  wrap(<GoodsReceiptsPage initialId={5} />);
  await detailsTab();
  fireEvent.change(screen.getByRole('textbox', { name: 'SN #1' }), { target: { value: 'SN-777' } });
  fireEvent.click(screen.getByRole('button', { name: 'Hủy bỏ' }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Tiếp tục sửa' }));
  fireEvent.click(screen.getByRole('tab', { name: /Người phê duyệt/ }));
  await choosePerson('Người xem xét', 'Reviewer');
  await choosePerson('Người duyệt', 'Approver');
  fireEvent.click(screen.getByRole('button', { name: 'Gửi xem xét' }));
  fireEvent.click((await screen.findByRole('dialog')).querySelector('button[type="submit"]')!);
  await waitFor(() => expect(posts).toEqual([{ url: '/goods-receipts/5/submit', body: { version: 3, round: 0, step: 'CREATE', reviewerId: 2, approverId: 3,
    details: [{ id: 21, serialNumber: 'SN-777' }] } }]));
});

it('GR14: changing only a planned assignee enables Lưu and saves it with the Draft', async () => {
  const posts = mockApi(routes(gr()));
  wrap(<GoodsReceiptsPage initialId={5} />);
  fireEvent.click(await screen.findByRole('tab', { name: /Người phê duyệt/ }));
  expect(screen.getByRole('button', { name: 'Lưu' })).toHaveProperty('disabled', true);
  await choosePerson('Người duyệt', 'Approver');
  fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(posts).toEqual([{ url: '/goods-receipts/5/details', body: { version: 3, details: [], reviewerId: null, approverId: 3 } }]));
});

it('GR14: a saved pair is restored; clearing one is a change that Lưu sends as null and that guards leaving', async () => {
  const posts = mockApi(routes(gr({ draftReviewerId: 2, draftReviewerName: 'Reviewer', draftApproverId: 3, draftApproverName: 'Approver' })));
  wrap(<GoodsReceiptsPage initialId={5} />);
  fireEvent.click(await screen.findByRole('tab', { name: /Người phê duyệt/ }));
  const reviewer = await screen.findByRole('combobox', { name: 'Người xem xét' });
  await waitFor(() => expect((reviewer as HTMLInputElement).value).toContain('Reviewer'));
  fireEvent.click(within(reviewer.closest('.MuiAutocomplete-root') as HTMLElement).getByTitle(/Clear|Xóa/));
  fireEvent.click(screen.getByRole('button', { name: 'Hủy bỏ' }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Tiếp tục sửa' }));
  fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(posts).toEqual([{ url: '/goods-receipts/5/details', body: { version: 3, details: [], reviewerId: null, approverId: 3 } }]));
});

it('BA05: a rejected detail save opens the details tab and marks and focuses the cell the API names', async () => {
  mockApi(routes(gr()));
  const fetch = vi.mocked(globalThis.fetch);
  const ok = fetch.getMockImplementation()!;
  fetch.mockImplementation(async (input, init) => init?.method === 'PATCH'
    ? new Response(JSON.stringify({ code: 'SN_ALREADY_RECEIVED', detail: 'Serial(s) already received: SN-001', fieldIssue: { index: 21, field: 'serialNumber' } }), { status: 409 })
    : ok(input, init));
  wrap(<GoodsReceiptsPage initialId={5} />);
  await detailsTab();
  fireEvent.change(screen.getByRole('textbox', { name: 'SN #1' }), { target: { value: 'SN-001' } });
  fireEvent.click(screen.getByRole('tab', { name: 'Thông tin chung' }));
  fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  const cell = await screen.findByRole('textbox', { name: 'SN #1' });
  await waitFor(() => expect(document.activeElement).toBe(cell));
  expect(cell.getAttribute('aria-invalid')).toBe('true');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('R03: read-only details without missing rows hide the "missing only" filter and show labels', async () => {
  const doc = gr({ approvalStatus: 'APPROVED', canDeclareDetails: false, canSubmit: false, canCancel: false,
    details: gr().details.map(row => ({ ...row, serialNumber: row.lineId === 11 ? 'SN-9' : null })) });
  mockApi({ ...routes(doc), '/auth/me': me(['GR.VIEW']) });
  wrap(<GoodsReceiptsPage initialId={5} />);
  await detailsTab();
  expect(screen.queryByRole('checkbox', { name: /Chỉ hiện dòng còn thiếu/ })).toBeNull();
  expect(screen.getByText('Z-OLD · Kệ cũ (Ngừng hoạt động)')).toBeTruthy();
  expect(screen.getByText('01/12/2026')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Lưu' })).toBeNull();
});

it('UAT-06/07: 3,000 details mount only the rows in view; edits survive scrolling away and back; the filter and Lưu cover every row', async () => {
  const many = Array.from({ length: 3000 }, (_, i) => ({ id: 1000 + i, lineId: 11, quantity: '1', serialNumber: null, storageLocationId: null,
    storageLocationCode: null, storageLocationName: null, storageLocationActive: null, warrantyStartDate: null, warrantyEndDate: null }));
  const posts = mockApi(routes(gr({ lines: [{ id: 11, partNumber: 'PN-SN', productName: 'Router', isSerialTracked: true, uom: 'PCS', quantity: '3000' }], details: many })));
  wrap(<GoodsReceiptsPage initialId={5} />);
  await detailsTab();
  const region = screen.getByRole('region', { name: 'Chi tiết hàng nhập kho' });
  const mounted = () => region.querySelectorAll('tbody tr:not([aria-hidden])').length;
  expect(mounted()).toBeGreaterThan(0);
  expect(mounted()).toBeLessThan(60);
  fireEvent.change(screen.getByRole('textbox', { name: 'SN #1' }), { target: { value: 'FIRST' } });
  const scrollTo = async (top: number) => { region.scrollTop = top; fireEvent.scroll(region); };
  await scrollTo(3000 * 44);
  fireEvent.change(await screen.findByRole('textbox', { name: 'SN #3000' }), { target: { value: 'LAST' } });
  expect(screen.queryByRole('textbox', { name: 'SN #1' })).toBeNull(); // row 1 is unmounted
  expect(mounted()).toBeLessThan(60);
  await scrollTo(0);
  expect((await screen.findByRole('textbox', { name: 'SN #1' }) as HTMLInputElement).value).toBe('FIRST');
  expect(screen.getByText(/Chỉ hiện dòng còn thiếu/).textContent).toContain('2998');
  fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(posts).toEqual([{ url: '/goods-receipts/5/details', body: { version: 3, details: [
    { id: 1000, serialNumber: 'FIRST' }, { id: 3999, serialNumber: 'LAST' },
  ] } }]));
});

it('INV4 follow-up: the details tab answers the click with a local loading state, then keeps its state across tab switches', async () => {
  mockApi(routes(gr()));
  wrap(<GoodsReceiptsPage initialId={5} />);
  fireEvent.click(await screen.findByRole('tab', { name: /Chi tiết hàng nhập kho/ }));
  expect(screen.getByRole('status').textContent).toContain('Đang tải 2 dòng chi tiết');
  await screen.findByRole('region', { name: 'Chi tiết hàng nhập kho' });
  fireEvent.click(screen.getByRole('checkbox', { name: /Chỉ hiện dòng còn thiếu/ }));
  fireEvent.click(screen.getByRole('tab', { name: /Thông tin chung/ }));
  fireEvent.click(screen.getByRole('tab', { name: /Chi tiết hàng nhập kho/ }));
  expect(screen.queryByRole('status')).toBeNull(); // already built: no second loading
  expect((screen.getByRole('checkbox', { name: /Chỉ hiện dòng còn thiếu/ }) as HTMLInputElement).checked).toBe(true);
});

it('INV4 final: a compact SN toolbar replaces the heading and banners; it hides when no line is serial tracked', async () => {
  mockApi(routes(gr()));
  const { unmount } = wrap(<GoodsReceiptsPage initialId={5} />);
  await detailsTab();
  expect(screen.getByText('Còn 1 dòng thiếu SN')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByText('Chi tiết hàng nhập kho', { selector: 'h6, .MuiTypography-subtitle2' })).toBeNull();
  fireEvent.change(screen.getByRole('textbox', { name: 'SN #1' }), { target: { value: 'SN-1' } });
  expect(screen.getByText('Đã khai báo đủ SN')).toBeTruthy();
  unmount();
  vi.restoreAllMocks();
  mockApi(routes(gr({ lines: [{ id: 12, partNumber: 'PN-BULK', productName: 'Cable', isSerialTracked: false, uom: 'PCS', quantity: '3' }],
    details: [gr().details[1]] })));
  wrap(<GoodsReceiptsPage initialId={5} />);
  await detailsTab();
  expect(screen.queryByText(/thiếu SN|Đã khai báo đủ SN/)).toBeNull();
  expect(screen.queryByRole('checkbox', { name: /Chỉ hiện dòng còn thiếu/ })).toBeNull();
});
