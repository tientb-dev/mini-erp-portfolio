import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { me, mockApi, wrap } from '../../test/helpers/api';
import { PurchaseNeedsPage, PurchaseOrdersPage } from '.';
import type { CreatePoState } from './CreatePoPage';
import type { PurchaseNeed } from './purchase-needs';
import { poLineFromNeed, poLineIssue } from './PoLineGrid';

const need = (id: number, supplierId: number | null, currencyCode = 'VND', extra: Partial<PurchaseNeed> = {}): PurchaseNeed => ({
  id, prId: 10 + id, prNumber: `PR-${id}`, itemType: 'MAIN', partNumber: `PN-${id}`, productName: `Item ${id}`, requirementDescription: null,
  brandId: 1, brandName: 'Brand', uom: 'PCS', quantity: '10.000', allocated: '4.000', remaining: '6.000', unitPrice: '100',
  currencyId: currencyCode === 'VND' ? 1 : 2, currencyCode, decimalPlaces: currencyCode === 'VND' ? 0 : 2, requiredDate: '2026-12-31',
  supplierId, supplierName: supplierId ? `Supplier ${supplierId}` : null, ...extra,
});
const needs = [need(1, null), need(2, 7), need(3, 7, 'EUR'), need(4, 8)];

function Where() {
  const location = useLocation();
  const state = location.state as CreatePoState | null;
  return <div data-testid="where">{location.pathname} {state ? `${state.supplierId}:${state.lines.map(line => line.id).join(',')}` : ''}</div>;
}
const renderAt = (path: string, url: string | { pathname: string; state: unknown }, element: React.ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[url]}>
      <Routes><Route path={path} element={element} /><Route path="*" element={<Where />} /></Routes>
    </MemoryRouter>
  </QueryClientProvider>,
);

describe('PO3 purchase needs', () => {
  it('distinguishes invalid quantities, excess decimal places and the editable PO limit', () => {
    const line = { ...poLineFromNeed(need(2, 7)), remainingToOrder: '1', availableQuantity: '2' };
    for (const quantity of ['', '0', '.', '1.']) {
      expect(poLineIssue({ ...line, quantity }, false).quantity).toBe('po.invalidQuantity');
    }
    for (const quantity of ['-1', 'abc', '1..2']) {
      expect(poLineIssue({ ...line, quantity }, false).quantity).toBe('po.quantityFormat');
    }
    expect(poLineIssue({ ...line, quantity: '1000000000' }, false).quantity).toBe('po.quantityIntegerLimit');
    expect(poLineIssue({ ...line, quantity: '1.001' }, false).quantity).toBe('po.quantityPrecision');
    // The limit includes what the PO already holds (left 1 + held 1): the message says so.
    expect(poLineIssue({ ...line, quantity: '2.01' }, false).quantity).toBe('po.quantityLimitHeld');
    expect(poLineIssue({ ...line, remainingToOrder: '2', quantity: '2.01' }, false).quantity).toBe('po.quantityLimit');
    expect(poLineIssue({ ...line, quantity: '2' }, false).quantity).toBeUndefined();
    // QTY-001: a pending serial-tracked target takes whole quantities only.
    const serial = { fromProductId: null, productId: 9, reason: 'r', code: 'SN', name: 'SN', isSerialTracked: true };
    expect(poLineIssue({ ...line, quantity: '1.5', pendingProduct: serial }, false).quantity).toBe('qty.serialWhole');
    expect(poLineIssue({ ...line, quantity: '2', pendingProduct: serial }, false).quantity).toBeUndefined();
    expect(poLineIssue({ ...line, quantity: '1.5', pendingProduct: { ...serial, isSerialTracked: false } }, false).quantity).toBeUndefined();
  });

  it('PO list "Tạo đơn đặt hàng" opens the needs page, not a popup', async () => {
    mockApi({ '/auth/me': me(['PO.VIEW', 'PO.CREATE']), '/purchase-orders': [] });
    renderAt("/purchase-orders", "/purchase-orders", <PurchaseOrdersPage />);
    fireEvent.click(await screen.findByRole('link', { name: 'Tạo đơn đặt hàng' }));
    expect((await screen.findByTestId('where')).textContent).toContain('/purchase-needs');
  });

  it('groups by supplier with the no-supplier group first and no Tạo PO there; PR link only when readable', async () => {
    mockApi({ '/purchase-needs': [...needs, need(5, 8, 'VND', { prId: null })] });
    wrap(<PurchaseNeedsPage />);
    const groups = await screen.findAllByRole('region');
    expect(groups.map(group => group.getAttribute('aria-label'))).toEqual(['Chưa xác định NCC', 'Supplier 7', 'Supplier 8']);
    expect(within(groups[0]).queryByRole('button', { name: /Tạo PO/ })).toBeNull();
    expect(within(groups[1]).getByRole('button', { name: 'Tạo PO (0)' })).toBeTruthy();
    expect(within(groups[2]).getByRole('link', { name: 'PR-4' })).toBeTruthy();
    expect(within(groups[2]).queryByRole('link', { name: 'PR-5' })).toBeNull();
    expect(within(groups[2]).getByText('PR-5')).toBeTruthy();
  });

  it('refuses a mixed-currency PO, drops hidden selections on filter, then opens Create PO with the visible picks', async () => {
    mockApi({ '/purchase-needs': needs });
    renderAt("/purchase-needs", "/purchase-needs", <PurchaseNeedsPage />);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Chọn tất cả dòng của Supplier 7' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tạo PO (2)' }));
    expect(await screen.findByText(/khác tiền tệ/)).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Tiền tệ' }));
    fireEvent.click(await screen.findByRole('option', { name: 'VND' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo PO (1)' }));
    expect((await screen.findByTestId('where')).textContent).toBe('/purchase-orders/new 7:2');
  });

  it('assigns one supplier to rows selected across groups through the Common picker and confirm dialog', async () => {
    const posts = mockApi({ '/purchase-needs': needs, '/suppliers': [{ id: 9, code: 'S9', name: 'Supplier 9', isActive: true }] });
    wrap(<PurchaseNeedsPage />);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'PR-1 PN-1' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'PR-4 PN-4' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chỉ định NCC (2)' }));
    const picker = await screen.findByRole('dialog');
    fireEvent.click(await within(picker).findByRole('radio', { name: 'S9' }));
    expect(within(picker).queryByRole('checkbox')).toBeNull(); // single selection: no select-all, no count
    fireEvent.click(within(picker).getByRole('button', { name: 'Xác nhận' }));
    expect(await screen.findByText('2 dòng được chọn')).toBeTruthy();
    expect(screen.getAllByRole('dialog')).toHaveLength(1); // the picker closed: popups never stack
    fireEvent.click(screen.getByRole('button', { name: 'Chỉ định' }));
    await waitFor(() => expect(posts).toEqual([{ url: '/purchase-needs/supplier', body: { lineIds: [1, 4], supplierId: 9 } }]));
    expect(await screen.findByText('Đã chỉ định NCC Supplier 9 cho 2 dòng.')).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: 'PR-1 PN-1', hidden: true }) as HTMLInputElement).checked).toBe(false);
  });

  it('a failed assignment shows the cause and keeps the selection', async () => {
    mockApi({ '/purchase-needs': needs, '/suppliers': [{ id: 9, code: 'S9', name: 'Supplier 9', isActive: true }] });
    const get = vi.mocked(globalThis.fetch).getMockImplementation()!;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => init?.method === 'POST'
      ? Promise.resolve(new Response(JSON.stringify({ code: 'SUPPLIER_NOT_FOUND', message: 'x' }), { status: 422, headers: { 'Content-Type': 'application/json' } }))
      : get(input, init)) as typeof fetch;
    wrap(<PurchaseNeedsPage />);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'PR-1 PN-1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chỉ định NCC (1)' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'S9' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Chỉ định' }));
    expect(await screen.findByText('Không thể chỉ định NCC Supplier 9.')).toBeTruthy();
    expect(screen.getByText('Nhà cung cấp không tồn tại hoặc đã ngừng hoạt động.')).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: 'PR-1 PN-1', hidden: true }) as HTMLInputElement).checked).toBe(true);
  });

  it('Create PO defaults to the remaining quantity, caps it, adds same-supplier/currency items and saves once', async () => {
    const posts = mockApi({ '/auth/me': me(['PO.CREATE']), '/purchase-needs': [...needs, need(6, 7), need(7, 7, 'EUR')] });
    renderAt("/purchase-orders/new", { pathname: '/purchase-orders/new', state: { supplierId: 7, supplierName: 'Supplier 7', lines: [need(2, 7)] } }, <PurchaseOrdersPage initialId={0} />);
    const qty = await screen.findByRole('textbox', { name: 'SL đặt' });
    expect((qty as HTMLInputElement).value).toBe('6');
    const save = screen.getByRole('button', { name: 'Lưu PO' }) as HTMLButtonElement;
    fireEvent.change(qty, { target: { value: '7' } });
    fireEvent.click(save);
    expect(posts).toHaveLength(0);
    expect(qty.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(qty, { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm hàng' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('PN-6')).toBeTruthy();
    expect(within(dialog).queryByText('PN-2')).toBeNull(); // already on the PO
    expect(within(dialog).queryByText('PN-7')).toBeNull(); // other currency
    expect(within(dialog).queryByText('PN-4')).toBeNull(); // other supplier
    // B7: the supplier and currency scoping the list are shown read-only; an empty search names that scope.
    expect(within(dialog).getByText('Supplier 7').tagName).toBe('STRONG');
    expect(within(dialog).getByText('VND').tagName).toBe('STRONG');
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'PR-6 PN-6' }));
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'zzz' } });
    expect(await within(dialog).findByText('Không có hàng hóa khớp từ khóa trong phạm vi NCC và tiền tệ của PO.')).toBeTruthy();
    expect(within(dialog).getByText('Đã chọn 1 dòng (1 dòng ngoài kết quả tìm kiếm)')).toBeTruthy();
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: '' } });
    expect((await within(dialog).findByRole<HTMLInputElement>('checkbox', { name: 'PR-6 PN-6' })).checked).toBe(true);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Thêm (1)' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(save);
    await waitFor(() => expect(posts).toEqual([{ url: '/purchase-orders', body: expect.objectContaining({
      supplierId: 7, lines: [
        { sourceLineId: 2, quantity: 5, unitPrice: '100', orderDescription: null },
        { sourceLineId: 6, quantity: 6, unitPrice: '100', orderDescription: null },
      ],
    }) }]));
  });

  it('keeps picker failure separate from empty results, then retries with missing supplier name', async () => {
    mockApi({ '/auth/me': me(['PO.CREATE']) });
    const fetchMock = vi.mocked(fetch);
    const respond = fetchMock.getMockImplementation()!;
    let calls = 0;
    fetchMock.mockImplementation((input, init) => String(input).endsWith('/purchase-needs')
      ? Promise.resolve(++calls === 1 ? new Response('{}', { status: 503 }) : Response.json([]))
      : respond(input, init));
    renderAt('/purchase-orders/new', { pathname: '/purchase-orders/new', state: { supplierId: 7, supplierName: ' ', lines: [need(2, 7)] } }, <PurchaseOrdersPage initialId={0} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm hàng' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('(chưa có tên)')).toBeTruthy();
    expect(await dialog.findByText('Không tải được dữ liệu. Thử lại sau.')).toBeTruthy();
    expect(dialog.queryByText('Không có dòng hàng nào có thể thêm vào PO này.')).toBeNull();
    expect(dialog.getByRole<HTMLButtonElement>('button', { name: 'Thêm (0)' }).disabled).toBe(true);
    fireEvent.click(dialog.getByRole('button', { name: 'Làm mới' }));
    expect(await dialog.findByText('Không có dòng hàng nào có thể thêm vào PO này.')).toBeTruthy();
    expect(dialog.queryByText('Không tải được dữ liệu. Thử lại sau.')).toBeNull();
  });
});
