import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, Route, RouterProvider, Routes, useLocation, useParams } from 'react-router-dom';
import { me, mockApi, wrap } from '../../test/helpers/api';
import { choosePerson } from '../../test/helpers/people';
import { SalesContractsPage } from '.';

const SALES = ['SALES_CONTRACT.VIEW', 'SALES_CONTRACT.CREATE', 'SALES_CONTRACT.ASSIGN_PM', 'CUSTOMER.VIEW', 'PR.VIEW', 'PR.CREATE'];
const ALL = ['SALES_CONTRACT.CREATE', 'SALES_CONTRACT.ASSIGN_PM'];
const row = (id: number, status: string) => ({
  id, documentNumber: `SC-2026-00000${id}`, externalNumber: 'HD-01', name: 'Cung cấp thiết bị', status, version: 2, customerId: 8, customerName: 'Customer 1',
  contractDate: '2026-11-30', expectedDeliveryDate: '2027-01-15', createdAt: '2026-11-13T00:00:00Z', actionPermissions: ALL,
  lineCount: 1, responsibleSalesUserId: 2, responsibleSalesName: 'Sales A',
});
const line = { id: 12, itemCode: 'SW', itemName: 'Switch', itemDescription: null, note: null, uomName: 'Cái', unitOfMeasureId: 1, uomCode: 'PCS', quantity: '10.000' };
const detail = (status: string, extra: object = {}) => ({
  ...row(4, status), description: null, customerCode: 'C1', createdBy: 2, createdByName: 'Sales A', updatedAt: null, updatedByName: null,
  ownerOrgUnitId: null, ownerOrgUnitName: null, responsiblePmUserId: null, responsiblePmName: null, contractFile: null, lines: [line],
  canCancel: true, cancelBlockedReason: null, canCreatePr: false, ...extra,
});
const page = <T,>(items: T[]) => ({ items, total: items.length, nextCursor: null });
const common = {
  '/customers': [{ id: 8, code: 'C1', name: 'Customer 1' }], '/units-of-measure': [{ id: 1, code: 'PCS', name: 'Cái' }, { id: 2, code: 'BOX', name: 'Hộp' }],
  '/sales-contracts/responsible-sales-filter': [{ id: 2, fullName: 'Sales A' }],
  '/sales-contracts/assignment-candidates?slot=SALES': { items: [{ id: 2, fullName: 'Sales A', employeeCode: 'S2' }], total: 1 },
  '/sales-contracts/assignment-candidates?slot=PM': { items: [{ id: 5, fullName: 'PM B', employeeCode: 'P5' }], total: 1 },
  '/sales-contracts/4/assignment-candidates?slot=SALES': { items: [{ id: 2, fullName: 'Sales A', employeeCode: 'S2' }], total: 1 },
  '/sales-contracts/4/assignment-candidates?slot=PM': { items: [{ id: 5, fullName: 'PM B', employeeCode: 'P5' }, { id: 6, fullName: 'PM C', employeeCode: 'P6' }], total: 2 },
  '/sales-contracts/4/notes': page([]), '/sales-contracts/4/history': page([]),
};

function Where() { const l = useLocation(); return <span data-testid="where">{l.pathname + l.search}</span>; }
function Detail() { const { id } = useParams(); return <SalesContractsPage initialId={id === 'new' ? 0 : Number(id)} />; }
const renderAt = (url: string) => wrap(
  <><Routes><Route path="/sales-contracts" element={<SalesContractsPage />} /><Route path="/sales-contracts/:id" element={<Detail />} /></Routes><Where /></>, url);
const fetched = () => vi.mocked(globalThis.fetch).mock.calls.map(([u]) => String(u).replace(/^https?:\/\/[^/]+/, ''));
const tab = (name: RegExp) => fireEvent.click(screen.getByRole('tab', { name }));
const fillHeader = async () => {
  fireEvent.change(await screen.findByRole('textbox', { name: /Tên hợp đồng/ }), { target: { value: 'Cung cấp thiết bị' } });
  fireEvent.mouseDown(screen.getByRole('combobox', { name: /Khách hàng/ }));
  fireEvent.click(await screen.findByRole('option', { name: 'C1: Customer 1' }));
  await choosePerson('Sales phụ trách', 'Sales A');
};
const addLine = async (code: string, quantity: string) => {
  tab(/Hàng hóa/);
  fireEvent.click(screen.getByRole('button', { name: 'Thêm dòng' }));
  const n = screen.getAllByRole('textbox', { name: /^Mã hàng theo HĐ \d+$/ }).length;
  fireEvent.change(screen.getByRole('textbox', { name: `Mã hàng theo HĐ ${n}` }), { target: { value: code } });
  fireEvent.change(screen.getByRole('textbox', { name: `Tên hàng theo HĐ ${n}` }), { target: { value: `Item ${code}` } });
  fireEvent.change(screen.getByRole('textbox', { name: `Số lượng ${n}` }), { target: { value: quantity } });
  fireEvent.mouseDown(screen.getByRole('combobox', { name: `ĐVT ${n}` }));
  fireEvent.click(await screen.findByRole('option', { name: 'Cái' }));
};

describe('Sales contract list (W1)', () => {
  it('shows the list columns with the COM3 actions column and opens the contract from its code', async () => {
    mockApi({ '/auth/me': me(SALES), '/sales-contracts?': { items: [row(4, 'DRAFT')], total: 1 }, ...common });
    renderAt('/sales-contracts');
    const link = await screen.findByRole('link', { name: 'SC-2026-000004' });
    expect(link.getAttribute('href')).toBe('/sales-contracts/4');
    for (const header of ['Mã HĐ', 'Số hợp đồng', 'Tên hợp đồng', 'Khách hàng', 'Sales phụ trách']) expect(screen.getByRole('columnheader', { name: header })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Thao tác' })).toBeTruthy();
    expect(fetched()).toContain('/sales-contracts?page=1&pageSize=25');
    fireEvent.change(screen.getByRole('textbox', { name: 'Tìm kiếm' }), { target: { value: 'hd-01' } });
    await waitFor(() => expect(fetched()).toContain('/sales-contracts?page=1&pageSize=25&q=hd-01'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Ngày HĐ từ' }), { target: { value: '01/11/2026' } });
    await waitFor(() => expect(fetched()).toContain('/sales-contracts?page=1&pageSize=25&contractDateFrom=2026-11-01&q=hd-01'));
  });

  it('offers Tạo ĐNXK only for rows the backend finds issuable and re-reads it on Làm mới (BA-C3-09)', async () => {
    mockApi({ '/auth/me': me([...SALES, 'GIR.CREATE', 'GIR.VIEW']), '/sales-contracts?': { items: [row(4, 'ACTIVE'), row(5, 'ACTIVE')], total: 2 },
      '/gir-source-contracts?ids=4,5': [4], ...common });
    renderAt('/sales-contracts');
    const sources = () => fetched().filter(url => url.startsWith('/gir-source-contracts?ids=4,5')).length;
    await waitFor(() => expect(sources()).toBe(1));
    fireEvent.click(await screen.findByRole('button', { name: /SC-2026-000004/ }));
    expect(await screen.findByRole('menuitem', { name: 'Tạo ĐNXK' })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: /SC-2026-000005/ }));
    await screen.findByRole('menuitem', { name: 'Xem chi tiết' });
    expect(screen.queryByRole('menuitem', { name: 'Tạo ĐNXK' })).toBeNull();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }));
    await waitFor(() => expect(sources()).toBe(2));
  });

  it('the empty state suggests creating only with SALES_CONTRACT.CREATE (F12)', async () => {
    mockApi({ '/auth/me': me(SALES), '/sales-contracts?': { items: [], total: 0 }, ...common });
    const view = renderAt('/sales-contracts');
    expect(await screen.findByText(/Bấm "Tạo hợp đồng" để tạo mới/)).toBeTruthy();
    view.unmount();
    vi.restoreAllMocks();
    mockApi({ '/auth/me': me(['SALES_CONTRACT.VIEW']), '/sales-contracts?': { items: [], total: 0 } });
    renderAt('/sales-contracts');
    expect(await screen.findByText('Không tìm thấy hợp đồng bán phù hợp trong phạm vi bạn được xem.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tạo hợp đồng' })).toBeNull();
  });
});

describe('Sales contract Create page (W2, W3, W5)', () => {
  it('has only General and Items tabs, defaults the contract date to today and saves the whole draft once, then opens it (U01)', async () => {
    const posts = mockApi({ '/auth/me': me(SALES), '/sales-contracts/99': detail('DRAFT', { id: 99, documentNumber: 'SC-2026-000099' }), ...common });
    renderAt('/sales-contracts/new');
    await screen.findByRole('textbox', { name: /Tên hợp đồng/ });
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Thông tin chung', 'Hàng hóa (0)']);
    const now = new Date();
    expect((screen.getByRole('textbox', { name: /Ngày hợp đồng/ }) as HTMLInputElement).value)
      .toBe([now.getDate(), now.getMonth() + 1].map(v => String(v).padStart(2, '0')).join('/') + '/' + now.getFullYear());
    await fillHeader();
    await addLine('SW-1', '2,5');
    const save = screen.getByRole('button', { name: 'Lưu nháp' });
    fireEvent.click(save);
    fireEvent.click(save); // double click: one request
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/sales-contracts/99'));
    const created = posts.filter(p => p.url === '/sales-contracts');
    expect(created).toHaveLength(1);
    expect(created[0].body).toMatchObject({ intent: 'DRAFT', name: 'Cung cấp thiết bị', customerId: 8, responsibleSalesUserId: 2, externalNumber: null,
      lines: [{ itemCode: 'SW-1', itemName: 'Item SW-1', unitOfMeasureId: 1, quantity: 2.5, itemDescription: null, note: null }] });
    expect((created[0].body as { requestKey: string }).requestKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(created[0].body).not.toHaveProperty('responsiblePmUserId');
    expect(await screen.findByText(/Đã tạo hợp đồng/)).toBeTruthy();
    expect(screen.queryByText('Bỏ thay đổi chưa lưu?')).toBeNull();
  }, 20_000);

  it('AO3.1 F04: the creator is the default responsible Sales only when listed as a candidate; the default is not an edit', async () => {
    const posts = mockApi({ '/auth/me': { ...me(SALES), id: 2 }, '/sales-contracts/99': detail('DRAFT', { id: 99 }), ...common });
    const view = renderAt('/sales-contracts/new');
    const sales = () => screen.getByRole('combobox', { name: /Sales phụ trách/ }) as HTMLInputElement;
    await waitFor(() => expect(sales().value).toBe('Sales A'));
    expect(fetched()).toContain('/sales-contracts/assignment-candidates?slot=SALES&candidateId=2&pageSize=1');
    fireEvent.change(screen.getByRole('textbox', { name: /Tên hợp đồng/ }), { target: { value: 'X' } });
    fireEvent.mouseDown(screen.getByRole('combobox', { name: /Khách hàng/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'C1: Customer 1' }));
    await addLine('SW-1', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    await waitFor(() => expect(posts.filter(p => p.url === '/sales-contracts')).toHaveLength(1));
    expect(posts.find(p => p.url === '/sales-contracts')!.body).toMatchObject({ responsibleSalesUserId: 2 });
    view.unmount();
    vi.restoreAllMocks();
    // Not a candidate (id 1): the field stays empty.
    mockApi({ '/auth/me': me(SALES), ...common });
    renderAt('/sales-contracts/new');
    await screen.findByRole('textbox', { name: /Tên hợp đồng/ });
    await waitFor(() => expect(fetched()).toContain('/sales-contracts/assignment-candidates?slot=SALES&candidateId=1&pageSize=1'));
    expect(sales().value).toBe('');
  }, 20_000);

  it('Chốt checks PM, file and at least one line on the client, opens the failing tab and sends nothing', async () => {
    const posts = mockApi({ '/auth/me': me(SALES), ...common });
    renderAt('/sales-contracts/new');
    expect(await screen.findByText('Bắt buộc khi chốt')).toBeTruthy(); // PM helper before any check
    fireEvent.click(await screen.findByRole('button', { name: 'Chốt hợp đồng' }));
    expect(screen.getByRole('tab', { name: /Thông tin chung \*/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByText('Bắt buộc nhập').length).toBeGreaterThan(0);
    // F04: Sales is a field error (red border/label/helper), not a warning alert; PM tells it is needed only to activate.
    expect(screen.getByRole('combobox', { name: /Sales phụ trách/ }).getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByRole('alert')).toBeNull();
    await fillHeader();
    fireEvent.click(screen.getByRole('button', { name: 'Chốt hợp đồng' }));
    expect(screen.getByText('Chọn PM phụ trách để chốt.')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: /Sales phụ trách/ }).getAttribute('aria-invalid')).toBe('false'); // chosen
    expect(screen.getByRole('combobox', { name: /PM phụ trách/ }).getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Đính kèm file hợp đồng để chốt.')).toBeTruthy();
    expect(posts).toHaveLength(0);
  });

  it('validates lines inline without dialogs and focuses the first failing cell; delete only changes the editor state', async () => {
    const posts = mockApi({ '/auth/me': me(SALES), ...common });
    renderAt('/sales-contracts/new');
    await fillHeader();
    tab(/Hàng hóa/);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm dòng' }));
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('Mã hàng theo HĐ 1'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Mã hàng theo HĐ 1' }), { target: { value: 'A' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('Tên hàng theo HĐ 1'));
    expect(screen.getByText(/3 ô cần sửa/)).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Hàng hóa \(1\) \*/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xóa dòng 1' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Xóa dòng 1' }));
    expect(screen.queryByRole('textbox', { name: 'Mã hàng theo HĐ 1' })).toBeNull();
    // F02: bulk delete of the selected lines only changes the editor state.
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: 'Thêm dòng' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn dòng 1' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn dòng 3' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xóa (2)' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Xóa hàng hóa' }));
    expect(screen.getAllByRole('textbox', { name: /^Mã hàng theo HĐ \d+$/ })).toHaveLength(1);
    expect(posts).toHaveLength(0);
  }, 20_000);

  it('the magnifier opens the single-select picker and fills the line after confirming the overwrite; quantity stays', async () => {
    mockApi({ '/auth/me': me(SALES), ...common, '/product-picker/main': { items: [
      { id: 7, code: 'RT-1', name: 'Router', description: 'AX3000', unitOfMeasureId: 2, uom: 'Hộp', brand: 'B' },
      { id: 8, code: 'RT-2', name: 'Router 2', unitOfMeasureId: 1, uom: 'Cái', brand: 'B' }], total: 2 }, '/brands': [] });
    renderAt('/sales-contracts/new');
    await screen.findByRole('textbox', { name: /Tên hợp đồng/ });
    await addLine('OLD', '3');
    fireEvent.click(screen.getByRole('button', { name: 'Chọn từ danh mục cho dòng 1' }));
    const picker = within(await screen.findByRole('dialog', { name: /Chọn hàng hóa|danh mục/i }));
    expect(picker.queryByRole('checkbox', { name: /Chọn tất cả|trang/i })).toBeNull(); // single: no page checkbox
    fireEvent.click(await picker.findByRole('checkbox', { name: 'RT-1' }));
    fireEvent.click(picker.getByRole('checkbox', { name: 'RT-2' }));
    fireEvent.click(picker.getByRole('button', { name: /Xác nhận \(1\)/ }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: /Ghi đè/ })).getByRole('button', { name: 'Ghi đè' }));
    expect((screen.getByRole('textbox', { name: 'Mã hàng theo HĐ 1' }) as HTMLInputElement).value).toBe('RT-2');
    expect((screen.getByRole('textbox', { name: 'Tên hàng theo HĐ 1' }) as HTMLInputElement).value).toBe('Router 2');
    expect((screen.getByRole('textbox', { name: 'Số lượng 1' }) as HTMLInputElement).value).toBe('3');
  });

  it('a server fieldIssue opens its tab and cell; a duplicate contract number shows at the field; a retry keeps the request key', async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const responses = [
      { status: 422, body: { code: 'SC_LINE_QUANTITY_INVALID', detail: 'x', fieldIssue: { index: 0, field: 'quantity' } } },
      { status: 409, body: { code: 'SC_EXTERNAL_NUMBER_DUPLICATE', detail: 'x', fieldIssue: { field: 'externalNumber' } } },
    ];
    mockApi({ '/auth/me': me(SALES), ...common });
    const base = vi.mocked(globalThis.fetch).getMockImplementation()!;
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      const url = String(input).replace(/^https?:\/\/[^/]+/, '');
      if (init?.method === 'POST' && url === '/sales-contracts') {
        calls.push({ url, body: JSON.parse(String(init.body)) });
        const r = responses.shift()!;
        return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/problem+json' } });
      }
      return base(input, init);
    });
    renderAt('/sales-contracts/new');
    await fillHeader();
    fireEvent.change(screen.getByRole('textbox', { name: 'Số hợp đồng' }), { target: { value: 'HD-01' } });
    await addLine('A', '1');
    tab(/Thông tin chung/);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    await waitFor(() => expect(screen.getByRole('tab', { name: /Hàng hóa \(1\) \*/ }).getAttribute('aria-selected')).toBe('true'));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(await screen.findByText('Số hợp đồng đã được dùng cho hợp đồng khác.')).toBeTruthy();
    expect(calls).toHaveLength(2);
    expect(calls[1].body.requestKey).toBe(calls[0].body.requestKey); // same payload → same key
    expect((screen.getByRole('textbox', { name: 'Số hợp đồng' }) as HTMLInputElement).value).toBe('HD-01'); // input kept
  }, 20_000);
});

describe('Sales contract Edit and View (W2, W4, W5)', () => {
  it('a DRAFT opens in Edit; changing the saved PM asks for a reason; the save sends version, line ids and the reason', async () => {
    const posts = mockApi({ '/auth/me': me(SALES), '/sales-contracts/4': detail('DRAFT', { responsiblePmUserId: 5, responsiblePmName: 'PM B' }), ...common });
    renderAt('/sales-contracts/4');
    expect((await screen.findByRole('textbox', { name: /Tên hợp đồng/ }) as HTMLInputElement).value).toBe('Cung cấp thiết bị');
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Thông tin chung', 'Hàng hóa (1)', 'Đề nghị mua hàng (PR)', 'Ghi chú', 'Lịch sử']);
    expect(screen.queryByText(/Người tạo/)).toBeNull(); // P7: metadata lives in History
    await choosePerson('PM phụ trách', 'PM C');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(await screen.findByText('Bắt buộc nhập')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: /Lý do đổi PM/ }), { target: { value: 'Workload' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    await waitFor(() => expect(posts.find(p => p.url === '/sales-contracts/4')).toBeTruthy());
    expect(posts.find(p => p.url === '/sales-contracts/4')!.body).toMatchObject({ intent: 'DRAFT', version: 2, responsiblePmUserId: 6, pmReason: 'Workload',
      lines: [{ id: 12, itemCode: 'SW', quantity: 10 }] });
  });

  it('without ASSIGN_PM the PM is read-only and is not sent', async () => {
    const posts = mockApi({ '/auth/me': me(['SALES_CONTRACT.VIEW', 'SALES_CONTRACT.CREATE', 'CUSTOMER.VIEW']),
      '/sales-contracts/4': detail('DRAFT', { actionPermissions: ['SALES_CONTRACT.CREATE'], responsiblePmUserId: 5, responsiblePmName: 'PM B' }), ...common });
    renderAt('/sales-contracts/4');
    await screen.findByText('Bạn không có quyền phân công PM; PM hiện tại được giữ nguyên.');
    expect(screen.queryByRole('button', { name: 'Chọn PM phụ trách' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    await waitFor(() => expect(posts.find(p => p.url === '/sales-contracts/4')).toBeTruthy());
    expect(posts.find(p => p.url === '/sales-contracts/4')!.body).not.toHaveProperty('responsiblePmUserId');
  });

  it('an ACTIVE contract is read-only: no save, PM picked in its field (no clear), Hủy locked with the server reason (U02)', async () => {
    mockApi({ '/auth/me': me(SALES), ...common, '/sales-contracts/4': detail('ACTIVE', { responsiblePmUserId: 5, responsiblePmName: 'PM B',
      contractFile: { id: 3, name: 'hd.pdf', mediaType: 'application/pdf', size: 2048 }, canCancel: false, cancelBlockedReason: 'SALES_CONTRACT_IN_USE' }) });
    renderAt('/sales-contracts/4');
    await screen.findByRole('button', { name: 'Chọn PM phụ trách' });
    expect(screen.queryByRole('button', { name: 'Xóa lựa chọn PM phụ trách' })).toBeNull(); // an ACTIVE contract keeps a PM
    expect(screen.queryByRole('button', { name: 'Lưu nháp' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Chốt hợp đồng' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thêm dòng' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Hủy hợp đồng' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Không thể hủy hợp đồng do đang được sử dụng trong chứng từ khác.')).toBeTruthy();
    expect(screen.getByText('hd.pdf')).toBeTruthy();
    tab(/Hàng hóa/);
    expect(screen.queryByRole('textbox', { name: 'Mã hàng theo HĐ 1' })).toBeNull();
    expect(screen.getByText('SW')).toBeTruthy();
  });

  it('ACTIVE: choosing another PM asks old → new with a required reason and saves it through the PM assignment API', async () => {
    const posts = mockApi({ '/auth/me': me(SALES), ...common, '/sales-contracts/4': detail('ACTIVE', { responsiblePmUserId: 5, responsiblePmName: 'PM B' }) });
    renderAt('/sales-contracts/4');
    await screen.findByRole('button', { name: 'Chọn PM phụ trách' });
    await choosePerson('PM phụ trách', 'PM C');
    const dialog = within(await screen.findByRole('dialog', { name: /Xác nhận phân công lại PM/ }));
    expect(dialog.getByText(/PM B → PM C/)).toBeTruthy();
    const confirm = dialog.getByRole('button', { name: 'Xác nhận' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(dialog.getByRole('textbox', { name: /Lý do đổi PM/ }), { target: { value: 'Workload' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(posts).toContainEqual({ url: '/sales-contracts/4/responsible-pm', body: { version: 2, userId: 6, reason: 'Workload' } }));
  });

  it('Hủy needs a reason in the confirm dialog and sends it with the version', async () => {
    const posts = mockApi({ '/auth/me': me(SALES), ...common, '/sales-contracts/4': detail('ACTIVE', { responsiblePmUserId: 5, responsiblePmName: 'PM B' }) });
    renderAt('/sales-contracts/4');
    fireEvent.click(await screen.findByRole('button', { name: 'Hủy hợp đồng' }));
    const dialog = within(await screen.findByRole('dialog', { name: /Xác nhận hủy hợp đồng/ }));
    expect(dialog.getByText('SC-2026-000004 · Cung cấp thiết bị')).toBeTruthy();
    const submit = dialog.getByRole('button', { name: 'Hủy hợp đồng' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(dialog.getByRole('textbox', { name: /Lý do hủy/ }), { target: { value: 'Customer withdrew' } });
    fireEvent.click(submit);
    await waitFor(() => expect(posts).toContainEqual({ url: '/sales-contracts/4/cancel', body: { version: 2, reason: 'Customer withdrew' } }));
  });

  it('PR tab pages on the server and offers Tạo PR by canCreatePr, which opens the PR create page for this contract', async () => {
    mockApi({ '/auth/me': me(SALES), ...common, '/sales-contracts/4': detail('ACTIVE', { canCreatePr: true }),
      '/purchase-requisitions?': { items: [{ id: 30, documentNumber: 'PR-2026-000030', name: 'Mua switch', category: 'SALES_GOODS', requesterName: 'Sales A',
        requisitionDate: '2026-11-30', requiredDate: null, total: '1000000', currencyCode: 'VND', currencyDecimalPlaces: 0, approvalStatus: 'DRAFT', assignedApproverName: null }], total: 1 },
      '/sales-contracts/4/history': page([{ id: 1, action: 'UPDATE_HEADER', reason: null, nextStatus: null, createdAt: '2026-11-30T01:00:00Z', actorName: 'Sales A',
        metadata: { before: { name: 'Old', contractDate: '2026-11-01' }, after: { name: 'New', contractDate: '2026-11-30' } } }]) });
    renderAt('/sales-contracts/4');
    fireEvent.click(await screen.findByRole('tab', { name: 'Đề nghị mua hàng (PR)' }));
    expect((await screen.findByRole('link', { name: 'PR-2026-000030' })).getAttribute('href')).toBe('/purchase-requisitions/30');
    expect(fetched()).toContain('/purchase-requisitions?salesContractId=4&page=1&size=25');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo PR' }));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/purchase-requisitions/new?salesContractId=4&salesContractNumber=SC-2026-000004'));
  });

  it('Notes and History tabs', async () => {
    const posts = mockApi({ '/auth/me': me(['SALES_CONTRACT.VIEW']), ...common, '/sales-contracts/4': detail('ACTIVE', { actionPermissions: [] }),
      '/sales-contracts/4/history': page([{ id: 1, action: 'UPDATE_HEADER', reason: null, nextStatus: null, createdAt: '2026-11-30T01:00:00Z', actorName: 'Sales A',
        metadata: { before: { name: 'Old', contractDate: '2026-11-01' }, after: { name: 'New', contractDate: '2026-11-30' } } },
        { id: 2, action: 'CANCEL', reason: 'Withdrawn', nextStatus: 'CANCELED', createdAt: '2026-11-30T02:00:00Z', actorName: 'Sales A', metadata: {} }]) });
    renderAt('/sales-contracts/4?tab=notes');
    fireEvent.change(await screen.findByRole('textbox', { name: 'Nội dung ghi chú' }), { target: { value: 'Gọi khách' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi ghi chú' }));
    await waitFor(() => expect(posts).toContainEqual({ url: '/sales-contracts/4/notes', body: { body: 'Gọi khách' } }));
    tab(/Lịch sử/);
    expect(await screen.findByText('Chỉnh sửa thông tin chung')).toBeTruthy();
    expect(screen.getByText(/Old → New/)).toBeTruthy();
    expect(screen.getByText(/01\/11\/2026 → 30\/11\/2026/)).toBeTruthy();
    expect(screen.getByText(/Withdrawn/)).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: 'Vòng' })).toBeNull();
    expect(screen.getByText(/Tạo lúc .* bởi Sales A/)).toBeTruthy();
  });
});

/** OA7.2 TD-B3: a data router (useBlocker needs one; MemoryRouter is not), as the app runs. */
describe('Sales contract Dirty Guard (data router)', () => {
  const renderWithDataRouter = (url: string) => {
    const router = createMemoryRouter([
      { path: '/sales-contracts/:id', element: <><Detail /><Where /></> },
      { path: '/sales-contracts', element: <><SalesContractsPage /><Where /></> },
    ], { initialEntries: [url] });
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /></QueryClientProvider>);
    return router;
  };

  it('switching tabs with unsaved changes is not blocked; leaving the page asks, and Tiếp tục sửa keeps the edits', async () => {
    mockApi({ '/auth/me': me(SALES), '/sales-contracts/4': detail('DRAFT'), ...common });
    const router = renderWithDataRouter('/sales-contracts/4');
    fireEvent.change(await screen.findByRole('textbox', { name: /Tên hợp đồng/ }), { target: { value: 'Đổi tên' } });
    tab(/Hàng hóa/);
    expect(screen.getByRole('tab', { name: /Hàng hóa/ }).getAttribute('aria-selected')).toBe('true');
    tab(/Thông tin chung/);
    expect(screen.queryByText('Bỏ thay đổi chưa lưu?')).toBeNull();
    expect((screen.getByRole('textbox', { name: /Tên hợp đồng/ }) as HTMLInputElement).value).toBe('Đổi tên');

    await act(() => router.navigate('/sales-contracts'));
    const ask = (await screen.findByText('Bỏ thay đổi chưa lưu?')).closest('[role="dialog"]') as HTMLElement;
    expect(screen.getByTestId('where').textContent).toBe('/sales-contracts/4');
    fireEvent.click(within(ask).getByRole('button', { name: 'Tiếp tục sửa' }));
    await waitFor(() => expect(screen.queryByText('Bỏ thay đổi chưa lưu?')).toBeNull());
    expect(screen.getByTestId('where').textContent).toBe('/sales-contracts/4');
    expect((screen.getByRole('textbox', { name: /Tên hợp đồng/ }) as HTMLInputElement).value).toBe('Đổi tên');
  });

  it('without changes, leaving the page is not asked', async () => {
    mockApi({ '/auth/me': me(SALES), '/sales-contracts/4': detail('DRAFT'), '/sales-contracts?': { items: [], total: 0 }, ...common });
    const router = renderWithDataRouter('/sales-contracts/4');
    await screen.findByRole('textbox', { name: /Tên hợp đồng/ });
    await act(() => router.navigate('/sales-contracts'));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/sales-contracts'));
    expect(screen.queryByText('Bỏ thay đổi chưa lưu?')).toBeNull();
  });
});
