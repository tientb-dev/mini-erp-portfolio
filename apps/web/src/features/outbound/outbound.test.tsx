import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { me, mockApi, wrap } from '../../test/helpers/api';
import { choosePerson } from '../../test/helpers/people';
import { expectFieldError, expectFocused } from '../../test/helpers/validation';
import { GoodsIssueRequestsPage } from '.';
import { GiCreatePage } from './GiCreatePage';
import { GirEditor } from './GirEditor';
import { GirSourcePicker } from './GirSourcePicker';
import { GiDetailView } from './GiDetailView';
import { GiWarehouseDialog } from './GiWarehouseDialog';

const sourceLine = { id: 51, productId: 11, purchaseRequisitionId: 9, prNumber: 'PR-2026-000009',
  category: 'SALES_GOODS', contractItemCode: 'HD-SWITCH', partNumber: 'PN-1', productName: 'Switch', uom: 'PCS',
  quantity: '5', receivedQuantity: '0', remainingQuantity: 4, isSerialTracked: false };
const sourceContract = { id: 3, documentNumber: 'SC-2026-000003' };

it('starts with eligible source lines and switches category without writing a GIR', async () => {
  const posts = mockApi({ '/sales-contracts/3/gir-pr-lines': [
    sourceLine, { ...sourceLine, id: 52, partNumber: 'CB-2', productName: 'Cable', category: 'MATERIAL' },
  ] });
  wrap(<GirSourcePicker contract={sourceContract} onClose={() => undefined} />);
  expect(await screen.findByText('PN-1')).toBeTruthy();
  expect(screen.queryByText('CB-2')).toBeNull();
  const search = screen.getByRole('textbox');
  fireEvent.change(search, { target: { value: 'HD-SWITCH' } });
  expect(screen.getByText('PN-1')).toBeTruthy();
  fireEvent.change(search, { target: { value: 'PN-1' } });
  expect(screen.getByText('HD-SWITCH')).toBeTruthy();
  expect(posts).toEqual([]);
});

it('defaults the requested quantity and saves a draft above the remaining quota without a physical warehouse', async () => {
  const posts = mockApi({
    '/auth/me': me(['GIR.VIEW', 'GIR.CREATE']),
    '/goods-issue-requests/project-group/approvers': { approvers: [] },
    '/goods-issue-requests/project-group': { id: 1, code: 'DA', name: 'Project' },
  });
  wrap(<GirEditor source={{ contract: sourceContract, selected: [sourceLine] }} onClose={() => undefined} />);
  expect(await screen.findByDisplayValue('DA · Project')).toBeTruthy();
  const quantity = await screen.findByDisplayValue('4');
  expect(screen.queryByRole('combobox', { name: /Kho/ })).toBeNull();
  expect(posts).toEqual([]);
  fireEvent.change(quantity, { target: { value: '6' } });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(posts).toEqual([{ url: '/goods-issue-requests', body: {
    salesContractId: 3, purpose: '', draftApproverId: null,
    lines: [{ purchaseRequisitionLineId: 51, productId: 11, quantity: 6 }],
  } }]));
});

describe('GIR A/C detail: first GR and received (PR code #6)', () => {
  it('shows the first GR with its warehouse and the received quantity, or "not received"', async () => {
    const base = { documentNumber: 'GIR-2026-000004', category: 'SALES_GOODS', approvalStatus: 'APPROVED',
      executionStatus: 'NOT_STARTED', salesContractNumber: 'SC-1', warehouseCode: 'HCM', createdByName: 'PM', assignedApproverName: 'A', createdAt: '2026-11-14T00:00:00Z',
      version: 3, warehouseId: 1, salesContractId: 1, createdBy: 2, assignedApproverId: 3, completionReason: null,
      goodsIssues: [{ id: 17, documentNumber: 'GI-2026-000017', approvalStatus: 'APPROVED' }], history: [] };
    const line = { prNumber: 'PR-2026-000001', salesContractLineId: 1, contractItem: 'Switch', contractQuantity: '10', productId: 5, partNumber: 'PN-1',
      productName: 'Switch', isSerialTracked: false, uom: 'PCS', quantity: '10', issuedQuantity: '0', committedQuantity: '0' };
    const gir = { ...base, id: 4, lines: [
      { ...line, id: 41, purchaseRequisitionId: 1, firstGoodsReceipt: { goodsReceiptId: 9, documentNumber: 'GR-2026-000009', warehouseCode: 'HCM' }, receivedQuantity: 7,
        warehouseProgress: [{ warehouseId: 1, warehouseCode: 'HCM', receivedQuantity: 7, committedQuantity: 1, issuedQuantity: 0 }] },
      { ...line, id: 42, purchaseRequisitionId: 2, prNumber: 'PR-2026-000002', firstGoodsReceipt: null, receivedQuantity: 0,
        warehouseProgress: [{ warehouseId: 1, warehouseCode: 'HCM', receivedQuantity: 0, committedQuantity: 2, issuedQuantity: 0 }] },
    ] };
    mockApi({ '/auth/me': me(['GIR.VIEW']), '/goods-issue-requests/4': gir, '/goods-issue-requests': [gir] });
    wrap(<GoodsIssueRequestsPage initialId={4} />);
    expect((await screen.findByRole('link', { name: /GR-2026-000009/ })).getAttribute('href')).toBe('/goods-receipts/9');
    expect(screen.getByText('Chưa nhập kho')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Tạo phiếu xuất/ })).toBeNull();
    fireEvent.click(screen.getAllByRole('tab')[5]);
    expect((await screen.findByRole('link', { name: 'GI-2026-000017' })).getAttribute('href')).toBe('/goods-issues/17');
    fireEvent.click(screen.getAllByRole('tab')[6]);
    const progress = screen.getByRole('tabpanel');
    expect(within(progress).getByRole('gridcell', { name: '7' })).toBeTruthy();
    expect(within(progress).getAllByRole('gridcell', { name: 'PN-1' })).toHaveLength(2);
    expect(within(progress).getByRole('link', { name: 'PR-2026-000001' }).getAttribute('href')).toBe('/purchase-requisitions/1');
    expect(within(progress).getByRole('link', { name: 'PR-2026-000002' }).getAttribute('href')).toBe('/purchase-requisitions/2');
  });
});

describe('GI draft source and lot selection', () => {
  const source = {
    requestId: 4, requestNumber: 'GIR-2026-000004', warehouseId: 1, warehouseCode: 'HCM', warehouseName: 'Kho HCM',
    lineId: 41, requestLineNumber: 1, partNumber: 'CB-1', productName: 'Cable', uom: 'PCS', isSerialTracked: false,
    availableQuantity: '5', remainingQuantity: '4', defaultQuantity: '4',
  };

  it('prefills quantity without choosing the only lot and saves an incomplete draft', async () => {
    const posts = mockApi({
      '/auth/me': me(['GIR.VIEW', 'GI.VIEW', 'GI.CREATE']),
      '/goods-issues/sources': [source],
      '/goods-issue-request-lines/41/available-lots': [{ inventoryLotId: 7, goodsReceiptNumber: 'GR-2026-000007',
        receivedAt: '2026-11-20T00:00:00Z', receivedQuantity: '5', availableQuantity: '5' }],
    });
    wrap(<GiCreatePage />, '/goods-issues/new?requestId=4&warehouseId=1');
    expect(await screen.findByDisplayValue('4')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Chi tiết hàng xuất kho' }));
    const lot = await screen.findByLabelText('Xuất từ lô GR-2026-000007') as HTMLInputElement;
    expect(lot.value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(posts).toEqual([{ url: '/goods-issues', body: {
      goodsIssueRequestId: 4, warehouseId: 1,
      lines: [{ goodsIssueRequestLineId: 41, quantity: 4, lots: [], goodsReceiptDetailIds: [] }],
    } }]));
  });

  it('UAT-F03: a source with nothing to issue offers no Save and sends nothing', async () => {
    const posts = mockApi({ '/goods-issues/sources': [] });
    wrap(<GiCreatePage />, '/goods-issues/new?requestId=4&warehouseId=1');
    expect(await screen.findByText('Chưa có đề nghị đủ điều kiện lập phiếu xuất kho.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lưu' })).toBeNull();
    expect(posts).toEqual([]);
  });

  it('retains the entered quantity and selected lot after stock availability changes', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const lot = { inventoryLotId: 7, goodsReceiptNumber: 'GR-2026-000007', receivedAt: '2026-11-20T00:00:00Z',
      receivedQuantity: '5', availableQuantity: '5' };
    mockApi({ '/goods-issues/sources': [source], '/goods-issue-request-lines/41/available-lots': [lot] });
    render(<QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/goods-issues/new?requestId=4&warehouseId=1']}><GiCreatePage /></MemoryRouter>
    </QueryClientProvider>);
    fireEvent.change(await screen.findByDisplayValue('4'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Chi tiết hàng xuất kho' }));
    fireEvent.change(await screen.findByLabelText('Xuất từ lô GR-2026-000007'), { target: { value: '2' } });
    act(() => {
      client.setQueryData(['gi-sources', 4], []);
      client.setQueryData(['gi-lots', 41, 1], []);
    });
    expect((await screen.findByLabelText('Xuất từ lô GR-2026-000007') as HTMLInputElement).value).toBe('2');
    fireEvent.click(screen.getByRole('tab', { name: 'Thông tin chung' }));
    expect((await screen.findByLabelText('Số lượng xuất') as HTMLInputElement).value).toBe('3');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Dòng 1 · CB-1: Còn được xuất 0 PCS')).toBeTruthy();
  });

  it('reports the exceeded limit when another line has a valid quantity', async () => {
    const posts = mockApi({ '/goods-issues/sources': [source, {
      ...source, lineId: 42, requestLineNumber: 2, partNumber: 'CB-2',
    }] });
    wrap(<GiCreatePage />, '/goods-issues/new?requestId=4&warehouseId=1');
    const [valid, invalid] = await screen.findAllByLabelText('Số lượng xuất');
    fireEvent.change(invalid, { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Dòng 2 · CB-2: Còn được xuất 4 PCS')).toBeTruthy();
    expect(screen.queryByText(/Phiếu cần ít nhất một dòng/)).toBeNull();
    expect(valid).toHaveProperty('value', '4');
    expect(posts).toEqual([]);
  });
});

describe('INV5.5 GI value (COMMON-PRICE-001, J-AU-05)', () => {
  const line = { id: 1, goodsIssueRequestLineId: 41, requestLineNumber: 1, partNumber: 'CB-1', productName: 'Cable', isSerialTracked: false,
    uom: 'PCS', quantity: '3', serials: [], lots: [], prId: null, prNumber: null, prLineId: null };
  const detail = (over: object) => ({ id: 7, documentNumber: 'GI-2026-000007', approvalStatus: 'APPROVED', version: 3, goodsIssueRequestId: 4,
    girNumber: 'GIR-2026-000004', warehouseId: 1, warehouseCode: 'HCM', warehouseName: 'Kho HCM', createdBy: 1, createdByName: 'PM',
    createdAt: '2026-12-15T00:00:00Z', approvalRound: 1, step: 'CLOSED', canEdit: false, canCancel: false, canRecall: false, canApprove: false,
    canReassign: false, notes: [], notesCursor: null, history: [], historyCursor: null, lines: [line], ...over });

  it('shows the actual value in the finance panel and the line column to a GI.VIEW_PRICE reader', async () => {
    mockApi({ '/auth/me': me(['GI.VIEW', 'GI.VIEW_PRICE']), '/goods-issues/7': detail({ canViewPrice: true, issueValue: '475669',
      issueValueKind: 'ACTUAL', issueValueComplete: true, lines: [{ ...line, issueValue: '475669' }] }) });
    wrap(<GiDetailView id={7} />);
    const panel = await screen.findByRole('region', { name: 'Tài chính' });
    expect(within(panel).getByText('Giá trị xuất (VND)')).toBeTruthy();
    expect(within(panel).getByText('Theo lô thực xuất')).toBeTruthy();
    expect(within(panel).getByText('475.669')).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Giá trị xuất (VND)' })).toBeTruthy();
  });

  it('marks an estimate that does not cover the quantity as incomplete, never as 0', async () => {
    mockApi({ '/auth/me': me(['GI.VIEW', 'GI.VIEW_PRICE']), '/goods-issues/7': detail({ approvalStatus: 'DRAFT', step: 'CREATE', canViewPrice: true,
      issueValue: null, issueValueKind: 'ESTIMATED', issueValueComplete: false, lines: [{ ...line, issueValue: null }] }) });
    wrap(<GiDetailView id={7} />);
    const panel = await screen.findByRole('region', { name: 'Tài chính' });
    expect(within(panel).getByText('Giá trị dự kiến (VND)')).toBeTruthy();
    expect(within(panel).getByText('Chưa phân bổ đủ')).toBeTruthy();
    expect(within(panel).getByText('Chưa đầy đủ')).toBeTruthy();
    expect(within(panel).queryByText('0')).toBeNull();
  });

  it('renders no finance panel or value column without a value from the API', async () => {
    mockApi({ '/auth/me': me(['GI.VIEW']), '/goods-issues/7': detail({ canViewPrice: false }) });
    wrap(<GiDetailView id={7} />);
    expect(await screen.findByText('GIR-2026-000004')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Tài chính' })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Giá trị xuất (VND)' })).toBeNull();
  });
});

describe('INV5.5 F01/F02: estimated value while creating a GI', () => {
  const source = {
    requestId: 4, requestNumber: 'GIR-2026-000004', warehouseId: 1, warehouseCode: 'HCM', warehouseName: 'Kho HCM',
    lineId: 41, requestLineNumber: 1, partNumber: 'CB-1', productName: 'Cable', uom: 'PCS', isSerialTracked: false,
    availableQuantity: '5', remainingQuantity: '4', defaultQuantity: '4',
  };
  const lots = [
    { inventoryLotId: 7, goodsReceiptNumber: 'GR-2026-000007', receivedAt: '2026-11-20T00:00:00Z', receivedQuantity: '2', availableQuantity: '2', unitCost: '100000.5' },
    { inventoryLotId: 8, goodsReceiptNumber: 'GR-2026-000008', receivedAt: '2026-11-21T00:00:00Z', receivedQuantity: '3', availableQuantity: '3',
      unitCost: '187834.0833333333333333333333333333333333333333' },
  ];
  const panelValue = () => within(screen.getByRole('region', { name: 'Tài chính' }));

  it('updates line and document values as lots are allocated, with no API call, and never totals a partial allocation', async () => {
    const posts = mockApi({ '/auth/me': me(['GI.VIEW', 'GI.CREATE', 'GI.VIEW_PRICE']), '/goods-issues/sources': [source],
      '/goods-issue-request-lines/41/available-lots': lots });
    wrap(<GiCreatePage />, '/goods-issues/new?requestId=4&warehouseId=1');
    fireEvent.change(await screen.findByDisplayValue('4'), { target: { value: '3' } });
    expect(panelValue().getByText('Chưa phân bổ đủ')).toBeTruthy();
    expect(panelValue().getByText('Chưa đầy đủ')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Chi tiết hàng xuất kho' }));
    expect(await screen.findByRole('columnheader', { name: 'Đơn giá (VND)' })).toBeTruthy();
    expect(await screen.findByText('187.834')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Xuất từ lô GR-2026-000007'), { target: { value: '1' } });
    expect(screen.getAllByText('100.001')).toHaveLength(2); // unit cost and the 1-unit lot value, 100000.5 → 100.001
    fireEvent.change(screen.getByLabelText('Xuất từ lô GR-2026-000008'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Thông tin chung' }));
    // 100000.5 + 2 × 187834.0833… = 475668.666… → 475.669, unrounded until the total (same as the API).
    expect(panelValue().getByText('475.669')).toBeTruthy();
    expect(panelValue().getByText('Đầy đủ')).toBeTruthy();
    expect(screen.getAllByText('475.669')).toHaveLength(2); // panel and the line column
    // Over-allocation (lots exceed the quantity) is not a value.
    fireEvent.change(screen.getByLabelText('Số lượng xuất'), { target: { value: '2' } });
    expect(panelValue().getByText('Chưa phân bổ đủ')).toBeTruthy();
    expect(posts).toEqual([]);
  });

  it('values a serial line by the lot cost of each chosen SN', async () => {
    mockApi({ '/auth/me': me(['GI.VIEW', 'GI.CREATE', 'GI.VIEW_PRICE']),
      '/goods-issues/sources': [{ ...source, isSerialTracked: true, partNumber: 'RT-1', productName: 'Router', defaultQuantity: '2' }],
      '/goods-issue-request-lines/41/available-serials': [
        { goodsReceiptDetailId: 1, serialNumber: 'SN-1', inventoryLotId: 7, goodsReceiptId: 7, goodsReceiptNumber: 'GR-2026-000007', unitCost: '400.4' },
        { goodsReceiptDetailId: 2, serialNumber: 'SN-2', inventoryLotId: 8, goodsReceiptId: 8, goodsReceiptNumber: 'GR-2026-000008', unitCost: '500.2' },
      ] });
    wrap(<GiCreatePage />, '/goods-issues/new?requestId=4&warehouseId=1');
    await screen.findByDisplayValue('2');
    fireEvent.click(screen.getByRole('tab', { name: 'Chi tiết hàng xuất kho' }));
    fireEvent.click(await screen.findByLabelText('Chọn SN SN-1'));
    fireEvent.click(screen.getByRole('tab', { name: 'Thông tin chung' }));
    expect(panelValue().getByText('Chưa phân bổ đủ')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Chi tiết hàng xuất kho' }));
    fireEvent.click(await screen.findByLabelText('Chọn SN SN-2'));
    fireEvent.click(screen.getByRole('tab', { name: 'Thông tin chung' }));
    expect(panelValue().getByText('901')).toBeTruthy(); // 400.4 + 500.2 = 900.6 → 901
    fireEvent.click(screen.getByRole('tab', { name: 'Chi tiết hàng xuất kho' }));
    fireEvent.click(await screen.findByLabelText('Chọn SN SN-1'));
    fireEvent.click(screen.getByRole('tab', { name: 'Thông tin chung' }));
    expect(panelValue().getByText('Chưa phân bổ đủ')).toBeTruthy();
  });

  it('F03: flags a saved SN taken by another GI, never counts it as complete and points Save at the line', async () => {
    const serial = (id: number, unavailable: boolean) => ({ goodsReceiptDetailId: id, serialNumber: 'SN-' + id, goodsReceiptId: 7,
      goodsReceiptNumber: 'GR-2026-000007', unitCost: '400.4', unavailable });
    const posts = mockApi({ '/auth/me': me(['GI.VIEW', 'GI.CREATE', 'GI.VIEW_PRICE']),
      '/goods-issues/sources': [{ ...source, isSerialTracked: true, partNumber: 'RT-1', productName: 'Router', defaultQuantity: '2' }],
      '/goods-issue-request-lines/41/available-serials': [serial(2, false), serial(3, false)].map(({ unavailable: _, ...rest }) => rest) });
    wrap(<GiCreatePage detail={{ id: 7, documentNumber: 'GI-2026-000007', approvalStatus: 'DRAFT', version: 1, goodsIssueRequestId: 4,
      warehouseId: 1, canViewPrice: true, canEdit: true, lines: [{ id: 1, goodsIssueRequestLineId: 41, requestLineNumber: 1, partNumber: 'RT-1',
        productName: 'Router', isSerialTracked: true, uom: 'PCS', quantity: '2', lots: [], serials: [serial(1, true), serial(2, false)] }] } as never} />,
      '/goods-issues/7');
    await screen.findByDisplayValue('2');
    expect(panelValue().getByText('Chưa phân bổ đủ')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Dòng 1 · RT-1: SN SN-1 không còn khả dụng ở kho này. Bỏ chọn và chọn SN khác.')).toBeTruthy();
    expect(await screen.findByLabelText('Không còn khả dụng')).toBeTruthy();
    expect(screen.getByText('1/2 PCS')).toBeTruthy(); // only the usable SN counts
    expect(screen.getByPlaceholderText('SN (1/2)')).toBeTruthy(); // F06: the picker counter agrees with progress
    expect(screen.getByLabelText('Chọn SN SN-3')).toHaveProperty('disabled', false); // a replacement can be picked first
    fireEvent.click(screen.getByLabelText('Chọn SN SN-1'));
    fireEvent.click(screen.getByLabelText('Chọn SN SN-3'));
    fireEvent.click(screen.getByRole('tab', { name: 'Thông tin chung' }));
    expect(panelValue().getByText('801')).toBeTruthy(); // 2 × 400.4 = 800.8 → 801
    expect(posts).toEqual([]);
  });

  it('F07: keeps a saved lot that no longer covers its pick, counts it as invalid and names it on Submit', async () => {
    const posts = mockApi({ '/auth/me': me(['GI.VIEW', 'GI.CREATE', 'GI.VIEW_PRICE']), '/goods-issues/sources': [{ ...source, defaultQuantity: '3' }],
      '/goods-issue-request-lines/41/available-lots': [{ ...lots[0], availableQuantity: '1' }, lots[1]] });
    wrap(<GiCreatePage detail={{ id: 7, documentNumber: 'GI-2026-000007', approvalStatus: 'DRAFT', version: 1, goodsIssueRequestId: 4,
      warehouseId: 1, canViewPrice: true, canEdit: true, draftApproverId: 5, draftApproverName: 'Thủ kho', lines: [{ id: 1, goodsIssueRequestLineId: 41,
        requestLineNumber: 1, partNumber: 'CB-1', productName: 'Cable', isSerialTracked: false, uom: 'PCS', quantity: '3', serials: [], lots: [
          { ...lots[0], quantity: '2', availableQuantity: '1', unavailable: true }, { ...lots[1], quantity: '1', availableQuantity: '3', unavailable: false }] }] } as never} />,
      '/goods-issues/7');
    await screen.findByDisplayValue('3');
    expect(panelValue().getByText('Chưa phân bổ đủ')).toBeTruthy(); // known before the lot picker ever opens
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' })); // D1: Save is blocked too, nothing sent
    expect(await screen.findByText(/lô GR-2026-000007 không còn đủ số lượng khả dụng/)).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Thông tin chung' }));
    fireEvent.click(screen.getByRole('button', { name: 'Gửi duyệt' }));
    expect(await screen.findByText('Dòng 1 · CB-1: lô GR-2026-000007 không còn đủ số lượng khả dụng ở kho này. Điều chỉnh số lượng hoặc chọn lô khác.')).toBeTruthy();
    expect(screen.getByText('1/3 PCS')).toBeTruthy(); // only the lot that still covers its pick counts
    expect(await screen.findByLabelText('Không còn khả dụng')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Xuất từ lô GR-2026-000007'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Xuất từ lô GR-2026-000008'), { target: { value: '3' } });
    expect(screen.getByText('3/3 PCS')).toBeTruthy();
    expect(screen.queryByLabelText('Không còn khả dụng')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Thông tin chung' }));
    expect(panelValue().queryByText('Chưa phân bổ đủ')).toBeNull();
    expect(posts).toEqual([]);
  });

  it('UAT-F01/F02: a lot message clears once the pick is fixed, short-but-valid saves, and the GIR quota caps a saved quantity', async () => {
    const posts = mockApi({ '/auth/me': me(['GI.VIEW', 'GI.CREATE']), '/goods-issues/sources': [{ ...source, remainingQuantity: '5', defaultQuantity: '4' }],
      '/goods-issue-request-lines/41/available-lots': [{ ...lots[0], availableQuantity: '4' }] });
    const draft = (quantity: string) => ({ id: 7, documentNumber: 'GI-2026-000007', approvalStatus: 'DRAFT', version: 1,
      goodsIssueRequestId: 4, warehouseId: 1, canEdit: true, draftApproverId: 5, draftApproverName: 'Thủ kho', lines: [{ id: 1,
        goodsIssueRequestLineId: 41, requestLineNumber: 1, partNumber: 'CB-1', productName: 'Cable', isSerialTracked: false, uom: 'PCS', quantity,
        serials: [], lots: [{ ...lots[0], quantity: '5', availableQuantity: '4', unavailable: true }] }] });
    const view = wrap(<GiCreatePage detail={draft('5') as never} />, '/goods-issues/7');
    await screen.findByDisplayValue('5');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    const lotMessage = /lô GR-2026-000007 không còn đủ số lượng khả dụng/;
    expect(await screen.findByText(lotMessage)).toBeTruthy();
    fireEvent.change(await screen.findByLabelText('Xuất từ lô GR-2026-000007'), { target: { value: '4' } });
    expect(screen.queryByText(lotMessage)).toBeNull(); // the cause is gone, so is its message
    fireEvent.click(screen.getByRole('tab', { name: 'Thông tin chung' }));
    fireEvent.click(screen.getByRole('button', { name: 'Gửi duyệt' })); // 4/5 is short: Submit still blocked
    expect(await screen.findByText('Dòng 1 · CB-1: cần phân bổ đủ 5 PCS từ lô hoặc SN khả dụng.')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Thông tin chung' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' })); // short but valid: Save goes through
    await waitFor(() => expect(posts.find(call => call.url.endsWith('/goods-issues/7'))?.body)
      .toMatchObject({ lines: [{ quantity: 5, lots: [{ inventoryLotId: lots[0].inventoryLotId, quantity: 4 }] }] }));
    view.unmount();
    mockApi({ '/auth/me': me(['GI.VIEW', 'GI.CREATE']), '/goods-issues/sources': [{ ...source, remainingQuantity: '4', defaultQuantity: '4' }],
      '/goods-issue-request-lines/41/available-lots': [{ ...lots[0], availableQuantity: '4' }] });
    wrap(<GiCreatePage detail={draft('5') as never} />, '/goods-issues/7');
    await screen.findByDisplayValue('5');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' })); // the saved 5 no longer fits the 4 left on the GIR line
    expect(await screen.findByText(/Dòng 1 · CB-1: .*4/)).toBeTruthy();
  });

  it('F05: saved SNs open first and checking or unchecking never reorders the rows', async () => {
    const serial = (id: number) => ({ goodsReceiptDetailId: id, serialNumber: 'SN-' + id, goodsReceiptId: 7, goodsReceiptNumber: 'GR-2026-000007' });
    mockApi({ '/auth/me': me(['GI.VIEW', 'GI.CREATE']),
      '/goods-issues/sources': [{ ...source, isSerialTracked: true, partNumber: 'RT-1', productName: 'Router', defaultQuantity: '3' }],
      '/goods-issue-request-lines/41/available-serials': [serial(1), serial(2), serial(3), serial(4)] });
    wrap(<GiCreatePage detail={{ id: 7, documentNumber: 'GI-2026-000007', approvalStatus: 'DRAFT', version: 1, goodsIssueRequestId: 4,
      warehouseId: 1, canEdit: true, lines: [{ id: 1, goodsIssueRequestLineId: 41, requestLineNumber: 1, partNumber: 'RT-1',
        productName: 'Router', isSerialTracked: true, uom: 'PCS', quantity: '3', lots: [], serials: [serial(3)] }] } as never} />, '/goods-issues/7');
    fireEvent.click(await screen.findByRole('tab', { name: 'Chi tiết hàng xuất kho' }));
    await screen.findByLabelText('Chọn SN SN-4');
    const order = () => screen.getAllByLabelText(/^Chọn SN SN-/).map(box => box.getAttribute('aria-label'));
    const opened = ['Chọn SN SN-3', 'Chọn SN SN-1', 'Chọn SN SN-2', 'Chọn SN SN-4'];
    expect(order()).toEqual(opened); // the saved SN leads when the document opens
    fireEvent.click(screen.getByLabelText('Chọn SN SN-4'));
    expect(order()).toEqual(opened);
    fireEvent.click(screen.getByLabelText('Chọn SN SN-3'));
    expect(order()).toEqual(opened);
    expect(screen.getByText('1/3 PCS')).toBeTruthy(); // the count still follows each click
  });

  it('shows no estimate, unit cost or value column without GI.VIEW_PRICE', async () => {
    mockApi({ '/auth/me': me(['GI.VIEW', 'GI.CREATE', 'INVENTORY.VIEW_PRICE']), '/goods-issues/sources': [source],
      '/goods-issue-request-lines/41/available-lots': lots.map(({ unitCost: _, ...lot }) => lot) });
    wrap(<GiCreatePage />, '/goods-issues/new?requestId=4&warehouseId=1');
    await screen.findByDisplayValue('4');
    expect(screen.queryByRole('region', { name: 'Tài chính' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Chi tiết hàng xuất kho' }));
    await screen.findByLabelText('Xuất từ lô GR-2026-000007');
    expect(screen.queryByRole('columnheader', { name: 'Đơn giá (VND)' })).toBeNull();
  });
});

describe('UAT-F03: choose the warehouse before creating a GI', () => {
  const line = (warehouseId: number, code: string, lineId: number, availableQuantity: string, extra = {}) => ({
    requestId: 4, requestNumber: 'GIR-2026-000004', warehouseGroupName: 'PROJECT', warehouseId, warehouseCode: code, warehouseName: 'Kho ' + code,
    branchName: 'Chi nhánh ' + code, lineId, requestLineNumber: lineId - 40, partNumber: 'CB-1', productName: 'Cable', uom: 'PCS', isSerialTracked: false,
    availableQuantity, remainingQuantity: '4', defaultQuantity: availableQuantity, prNumber: lineId === 41 ? 'PR-2026-000001' : 'PR-2026-000002', ...extra });
  const Where = () => { const location = useLocation(); return <span data-testid="where">{location.pathname + location.search}</span>; };
  const open = (onClose = () => undefined) => wrap(<><GiWarehouseDialog requestId={4} onClose={onClose} /><Where /></>, '/goods-issue-requests');

  it('lists every warehouse in scope, keeps unstocked ones unselectable, never merges same-PN lines and continues only when chosen', async () => {
    const posts = mockApi({ '/goods-issues/sources': [line(1, 'HCM', 41, '3'), line(1, 'HCM', 42, '0'), line(2, 'HN', 41, '0'), line(2, 'HN', 42, '2'),
      line(3, 'DN', 41, '0'), line(3, 'DN', 42, '0')] });
    open();
    expect(await screen.findByText('ĐNXK: GIR-2026-000004 · Nhóm kho: PROJECT')).toBeTruthy();
    expect(screen.getByText('Chọn kho lập phiếu xuất; mở rộng từng kho để xem hàng hóa khả dụng.')).toBeTruthy();
    expect(screen.getAllByText('1/2 dòng có hàng')).toHaveLength(2);
    expect(screen.getByText('Chưa có tồn khả dụng')).toBeTruthy();
    const radio = (name: string) => screen.getByRole('radio', { name: new RegExp('^' + name) }) as HTMLInputElement;
    expect(radio('DN · Kho DN').disabled).toBe(true);
    expect([radio('HCM · Kho HCM').checked, radio('HN · Kho HN').checked]).toEqual([false, false]); // no default choice
    const next = screen.getByRole('button', { name: 'Tiếp tục' }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.click(radio('HN · Kho HN'));
    fireEvent.click(screen.getByRole('button', { name: 'Xem hàng hóa tại HCM · Kho HCM' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xem hàng hóa tại DN · Kho DN' })); // several open at once, unstocked included
    expect(radio('HN · Kho HN').checked).toBe(true); // expanding never changes the choice
    const hcm = within(screen.getByRole('table', { name: 'Hàng hóa tại kho HCM · Kho HCM' }));
    expect(hcm.getAllByRole('row').slice(1).map(row => row.textContent)).toEqual(['1CB-1Cable · PR-2026-000001PCS43', '2CB-1Cable · PR-2026-000002PCS40']);
    fireEvent.click(next);
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/goods-issues/new?requestId=4&warehouseId=2'));
    expect(posts).toEqual([]);
  });

  it('opens Create directly when one warehouse is eligible, even if unstocked ones are listed', async () => {
    mockApi({ '/goods-issues/sources': [line(1, 'HCM', 41, '3'), line(2, 'HN', 41, '0')] });
    open();
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/goods-issues/new?requestId=4&warehouseId=1'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('explains why nothing can be issued and does not open Create', async () => {
    mockApi({ '/goods-issues/sources': [line(2, 'HN', 41, '0')] });
    let closed = false;
    open(() => { closed = true; });
    expect(await screen.findByText(/Chưa thể lập phiếu xuất: chưa kho nào/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Tiếp tục' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Hủy bỏ' }));
    expect(closed).toBe(true);
    expect(screen.getByTestId('where').textContent).toBe('/goods-issue-requests');
  });

  it('Create: the warehouse is read-only; a link without one asks for it, a wrong one is explained', async () => {
    mockApi({ '/auth/me': me(['GI.VIEW', 'GI.CREATE']), '/goods-issues/sources': [line(1, 'HCM', 41, '3'), line(2, 'HN', 41, '2')] });
    const first = wrap(<GiCreatePage />, '/goods-issues/new?requestId=4&warehouseId=2');
    expect(await screen.findByDisplayValue('HN · Kho HN')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Kho' })).toBeNull();
    first.unmount();
    const second = wrap(<GiCreatePage />, '/goods-issues/new?requestId=4');
    expect(await screen.findByRole('dialog', { name: 'Chọn kho xuất' })).toBeTruthy();
    second.unmount();
    wrap(<GiCreatePage />, '/goods-issues/new?requestId=4&warehouseId=9');
    expect(await screen.findByText(/Kho trên đường dẫn không lập được phiếu xuất/)).toBeTruthy();
  });
});

describe('COM1.3 validation contract (FE-VALIDATION-001): GIR', () => {
  const routes = () => ({
    '/auth/me': me(['GIR.VIEW', 'GIR.CREATE']),
    '/goods-issue-requests/project-group/approvers': { approvers: [{ id: 7, fullName: 'Lan Duyệt', employeeCode: 'E7' }], approverTotal: 1 },
    '/goods-issue-requests/project-group': { id: 1, code: 'DA', name: 'Project' },
  });
  const open = async () => {
    wrap(<GirEditor source={{ contract: sourceContract, selected: [sourceLine] }} onClose={() => undefined} />);
    await screen.findByDisplayValue('DA · Project');
  };
  const approver = () => screen.getByRole('combobox', { name: /Người duyệt/ });

  it('Submit without an approver stays pressable, marks the field and tab, focuses it and sends nothing; Save drafts without one', async () => {
    const posts = mockApi(routes());
    await open();
    expect(screen.queryByText('Bắt buộc khi gửi duyệt.')).toBeNull(); // the helper sits in the Người phê duyệt tab
    const submit = screen.getByRole('button', { name: 'Gửi duyệt' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await expectFocused(await screen.findByRole('combobox', { name: /Người duyệt/ }));
    expectFieldError(approver(), 'Người phê duyệt', 'Chọn người phê duyệt.');
    fireEvent.click(screen.getByRole('tab', { name: /^Thông tin chung/ }));
    fireEvent.click(screen.getByRole('tab', { name: /^Người phê duyệt/ }));
    expectFieldError(approver(), 'Người phê duyệt', 'Chọn người phê duyệt.');
    expect(posts).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].body).toMatchObject({ draftApproverId: null });
  });

  it('reveals the first of several errors, marks every tab holding one, clears only the fixed error and then continues', async () => {
    const posts = mockApi(routes());
    await open();
    const quantity = await screen.findByDisplayValue('4');
    fireEvent.change(quantity, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi duyệt' }));
    await expectFocused(quantity);
    expect(quantity.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('tab', { name: /^Người phê duyệt/ }).getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(quantity, { target: { value: '3' } });
    expect(quantity.getAttribute('aria-invalid')).toBe('false');
    expect(screen.getByRole('tab', { name: /^Người phê duyệt/ }).getAttribute('aria-invalid')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Gửi duyệt' }));
    await expectFocused(await screen.findByRole('combobox', { name: /Người duyệt/ }));
    await choosePerson('Người duyệt', 'Lan Duyệt');
    expect(approver().getAttribute('aria-invalid')).toBe('false');
    expect(screen.getByRole('tab', { name: /^Người phê duyệt/ }).getAttribute('aria-invalid')).toBeNull();
    expect(posts).toEqual([]);
    await waitFor(() => expect((screen.getByRole('button', { name: 'Gửi duyệt' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Gửi duyệt' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Gửi duyệt' }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].body).toMatchObject({ submitApproverId: 7, lines: [{ quantity: 3 }] });
  });
});

describe('COM1.3 validation contract (FE-VALIDATION-001): GI', () => {
  const source = {
    requestId: 4, requestNumber: 'GIR-2026-000004', warehouseId: 1, warehouseCode: 'HCM', warehouseName: 'Kho HCM',
    lineId: 41, requestLineNumber: 1, partNumber: 'CB-1', productName: 'Cable', uom: 'PCS', isSerialTracked: false,
    availableQuantity: '5', remainingQuantity: '4', defaultQuantity: '4',
  };
  const lot = { inventoryLotId: 7, goodsReceiptNumber: 'GR-2026-000007', receivedAt: '2026-11-20T00:00:00Z', receivedQuantity: '5', availableQuantity: '5' };

  it('COMMON-VAL-01: Submit without an approver marks the field and tab at the field (no banner), keeps it across tabs; Save drafts', async () => {
    const posts = mockApi({
      '/auth/me': me(['GIR.VIEW', 'GI.VIEW', 'GI.CREATE']),
      '/goods-issues/sources': [source],
      '/goods-issue-request-lines/41/available-lots': [lot],
    });
    wrap(<GiCreatePage />, '/goods-issues/new?requestId=4&warehouseId=1');
    await screen.findByDisplayValue('4');
    fireEvent.click(screen.getByRole('tab', { name: 'Chi tiết hàng xuất kho' }));
    fireEvent.change(await screen.findByLabelText('Xuất từ lô GR-2026-000007'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi duyệt' }));
    const field = await screen.findByRole('combobox', { name: /Người duyệt/ });
    await expectFocused(field);
    expectFieldError(field, 'Người phê duyệt', 'Chọn người phê duyệt.');
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /^Hồ sơ/ }));
    fireEvent.click(screen.getByRole('tab', { name: /^Người phê duyệt/ }));
    expectFieldError(screen.getByRole('combobox', { name: /Người duyệt/ }), 'Người phê duyệt', 'Chọn người phê duyệt.');
    expect(posts).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].body).not.toHaveProperty('submitApproverId');
  });
});

describe('GIR list (COM2.3, F2-01)', () => {
  it('asks the server for one page with the URL filters, sort and eligibility, and follows the row flag', async () => {
    const row = { id: 7, documentNumber: 'GIR-2026-000007', category: 'SALES_GOODS', approvalStatus: 'APPROVED', executionStatus: 'NOT_STARTED',
      version: 1, approvalRound: 1, step: 'APPROVAL', canRecall: false, canCancel: false, canCreateGi: true, salesContractNumber: null,
      warehouseGroupCode: 'W', warehouseGroupName: 'Kho dự án', createdByName: 'PM', assignedApproverName: null, createdAt: '2026-12-01T00:00:00Z' };
    mockApi({ '/auth/me': me(['GIR.VIEW', 'GI.VIEW', 'GI.CREATE']), '/goods-issue-requests?': { items: [row], total: 60 } });
    wrap(<GoodsIssueRequestsPage />, '/goods-issue-requests?eligibleFor=GI&status=APPROVED&execution=BOGUS&sort=createdAt&dir=asc&page=2');
    expect(await screen.findByRole('link', { name: 'GIR-2026-000007' })).toBeTruthy();
    const listed = vi.mocked(fetch).mock.calls.map(([input]) => new URL(String(input), 'http://x')).filter(url => url.pathname === '/goods-issue-requests');
    expect(Object.fromEntries(listed.at(-1)!.searchParams)).toEqual({ page: '2', size: '25', status: 'APPROVED', eligibleFor: 'GI', sort: 'createdAt', dir: 'asc' });
    expect(document.querySelector('.MuiTablePagination-displayedRows')?.textContent).toMatch(/60/); // server total, not the rows received
    fireEvent.click(screen.getByRole('button', { name: 'Thao tác GIR-2026-000007' }));
    expect(await screen.findByRole('menuitem', { name: 'Tạo phiếu xuất' })).toBeTruthy();
  });
});
