import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { me, mockApi, wrap } from '../../test/helpers/api';
import { GoodsIssueRequestsPage } from '.';
import { GiCreatePage } from './GiCreatePage';
import { GirEditor } from './GirEditor';
import { GirSourcePicker } from './GirSourcePicker';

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
    wrap(<GiCreatePage />, '/goods-issues/new?requestId=4');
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

  it('validates an empty source on Save without a mutation', async () => {
    const posts = mockApi({ '/goods-issues/sources': [] });
    wrap(<GiCreatePage />, '/goods-issues/new?requestId=4');
    expect(await screen.findByText('Chưa có đề nghị đủ điều kiện lập phiếu xuất kho.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText(/Phiếu cần ít nhất một dòng/)).toBeTruthy();
    expect(posts).toEqual([]);
  });

  it('retains the entered quantity and selected lot after stock availability changes', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const lot = { inventoryLotId: 7, goodsReceiptNumber: 'GR-2026-000007', receivedAt: '2026-11-20T00:00:00Z',
      receivedQuantity: '5', availableQuantity: '5' };
    mockApi({ '/goods-issues/sources': [source], '/goods-issue-request-lines/41/available-lots': [lot] });
    render(<QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/goods-issues/new?requestId=4']}><GiCreatePage /></MemoryRouter>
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
    wrap(<GiCreatePage />, '/goods-issues/new?requestId=4');
    const [valid, invalid] = await screen.findAllByLabelText('Số lượng xuất');
    fireEvent.change(invalid, { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Dòng 2 · CB-2: Còn được xuất 4 PCS')).toBeTruthy();
    expect(screen.queryByText(/Phiếu cần ít nhất một dòng/)).toBeNull();
    expect(valid).toHaveProperty('value', '4');
    expect(posts).toEqual([]);
  });
});
