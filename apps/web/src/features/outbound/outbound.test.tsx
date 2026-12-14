import { describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { me, mockApi, wrap } from '../../test/helpers/api';
import { GoodsIssueRequestsPage } from '.';

describe('GIR A/C form (PR code #5)', () => {
  it('allows two actual products from the same PR line and warns against their shared quota', async () => {
    const posts = mockApi({
      '/auth/me': me(['GIR.VIEW', 'GIR.CREATE']),
      '/sales-contracts/3/gir-pr-lines': [
        { id: 51, productId: 11, purchaseRequisitionId: 9, prNumber: 'PR-2026-000009', category: 'SALES_GOODS', partNumber: 'PN-1', productName: 'Switch', uom: 'PCS', quantity: '5', receivedQuantity: '2', remainingQuantity: 4 },
        { id: 51, productId: 12, purchaseRequisitionId: 9, prNumber: 'PR-2026-000009', category: 'SALES_GOODS', partNumber: 'PN-2', productName: 'Router', uom: 'PCS', quantity: '5', receivedQuantity: '1', remainingQuantity: 4 },
        { id: 52, productId: 13, purchaseRequisitionId: 10, prNumber: 'PR-2026-000010', category: 'MATERIAL', partNumber: 'CB-1', productName: 'Cable', uom: 'PCS', quantity: '8', receivedQuantity: '0', remainingQuantity: 8 },
      ],
      '/sales-contracts': [{ id: 3, documentNumber: 'SC-2026-000003', status: 'ACTIVE', customerName: 'Customer' }],
      '/warehouses': [{ id: 1, code: 'HCM', name: 'Kho HCM' }],
      '/goods-issue-requests': [],
    });
    wrap(<GoodsIssueRequestsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo đề nghị xuất' }));
    fireEvent.mouseDown(await screen.findByRole('combobox', { name: /Hợp đồng bán/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'SC-2026-000003: Customer' }));
    fireEvent.mouseDown(await screen.findByRole('combobox', { name: /Kho/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'HCM: Kho HCM' }));
    expect(await screen.findByText('PR-2026-000009 · PN-1: Switch')).toBeTruthy();
    expect(screen.getByText(/còn được đề nghị 4, đã nhập kho 2/)).toBeTruthy();
    expect(screen.queryByText('PR-2026-000010 · CB-1: Cable')).toBeNull(); // materials are a separate request
    const [a, b] = screen.getAllByLabelText('Số lượng');
    fireEvent.change(a, { target: { value: '3' } });
    fireEvent.change(b, { target: { value: '2' } });
    expect(screen.getAllByText(/Vượt số còn được đề nghị/)).toHaveLength(2);
    fireEvent.change(b, { target: { value: '1' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Tạo đề nghị xuất' }).at(-1)!);
    await waitFor(() => expect(posts).toEqual([{
      url: '/goods-issue-requests',
      body: { salesContractId: 3, warehouseId: 1, lines: [
        { purchaseRequisitionLineId: 51, productId: 11, quantity: 3 },
        { purchaseRequisitionLineId: 51, productId: 12, quantity: 1 },
      ] },
    }]));
  });
});

describe('GIR A/C detail: first GR and received (PR code #6)', () => {
  it('shows the first GR with its warehouse and the received quantity, or "not received"', async () => {
    const base = { documentNumber: 'GIR-2026-000004', category: 'SALES_GOODS', approvalStatus: 'APPROVED',
      executionStatus: 'NOT_STARTED', salesContractNumber: 'SC-1', warehouseCode: 'HCM', createdByName: 'PM', assignedApproverName: 'A', createdAt: '2026-11-14T00:00:00Z',
      version: 3, warehouseId: 1, salesContractId: 1, createdBy: 2, assignedApproverId: 3, completionReason: null, goodsIssues: [], history: [] };
    const line = { prNumber: 'PR-2026-000001', salesContractLineId: 1, contractItem: 'Switch', contractQuantity: '10', productId: 5, partNumber: 'PN-1',
      productName: 'Switch', isSerialTracked: false, uom: 'PCS', quantity: '10', issuedQuantity: '0', committedQuantity: '0' };
    const gir = { ...base, id: 4, lines: [
      { ...line, id: 41, firstGoodsReceipt: { goodsReceiptId: 9, documentNumber: 'GR-2026-000009', warehouseCode: 'HCM' }, receivedQuantity: 7 },
      { ...line, id: 42, partNumber: 'PN-2', firstGoodsReceipt: null, receivedQuantity: 0 },
    ] };
    mockApi({ '/auth/me': me(['GIR.VIEW']), '/goods-issue-requests/4': gir, '/goods-issue-requests': [gir] });
    wrap(<GoodsIssueRequestsPage />);
    fireEvent.click(await screen.findByText('GIR-2026-000004'));
    expect(await screen.findByText('GR-2026-000009 · HCM')).toBeTruthy();
    expect(screen.getByText('Chưa nhập kho')).toBeTruthy();
    expect(screen.getByRole('gridcell', { name: '7' })).toBeTruthy();
  });
});

describe('UAT Round 1 fixes (PR #14)', () => {
  it('UAT-1: an A/C quantity above what is still requestable shows a warning with the max, and the draft can still be created', async () => {
    const posts = mockApi({
      '/auth/me': me(['GIR.VIEW', 'GIR.CREATE']),
      '/sales-contracts/3/gir-pr-lines': [
        { id: 51, purchaseRequisitionId: 9, prNumber: 'PR-2026-000009', category: 'SALES_GOODS', partNumber: 'PN-1', productName: 'Switch', uom: 'PCS', quantity: '5', receivedQuantity: '0', remainingQuantity: 4 },
      ],
      '/sales-contracts': [{ id: 3, documentNumber: 'SC-2026-000003', status: 'ACTIVE', customerName: 'Customer' }],
      '/warehouses': [{ id: 1, code: 'HCM', name: 'Kho HCM' }],
      '/goods-issue-requests': [],
    });
    wrap(<GoodsIssueRequestsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo đề nghị xuất' }));
    fireEvent.mouseDown(await screen.findByRole('combobox', { name: /Hợp đồng bán/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'SC-2026-000003: Customer' }));
    fireEvent.mouseDown(await screen.findByRole('combobox', { name: /^Kho/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'HCM: Kho HCM' }));
    const qty = await screen.findByLabelText('Số lượng');
    fireEvent.change(qty, { target: { value: '6' } });
    expect(await screen.findByText(/Vượt số còn được đề nghị \(tối đa 4\)/)).toBeTruthy();
    const submit = screen.getAllByRole('button', { name: 'Tạo đề nghị xuất' }).at(-1)! as HTMLButtonElement;
    expect(submit.disabled).toBe(false); // CT2: a DRAFT above the quota is allowed
    fireEvent.change(qty, { target: { value: '4' } });
    expect(screen.queryByText(/Vượt số còn được đề nghị/)).toBeNull();
    fireEvent.change(qty, { target: { value: '6' } });
    fireEvent.click(submit);
    await waitFor(() => expect(posts).toEqual([{
      url: '/goods-issue-requests', body: { salesContractId: 3, warehouseId: 1, lines: [{ purchaseRequisitionLineId: 51, quantity: 6 }] },
    }]));
  });
});

describe('GIR without the retired available-stock flow (OA6.3b)', () => {
  it('the form has no issue type or stock source; the list shows the PR category; the approver button is "Duyệt"', async () => {
    const gir = { id: 7, documentNumber: 'GIR-2026-000007', category: 'MATERIAL', approvalStatus: 'WAITING_FOR_APPROVE', executionStatus: 'NOT_STARTED',
      salesContractNumber: 'SC-3', warehouseCode: 'HCM', createdByName: 'PM', assignedApproverName: 'Me', createdAt: '2026-11-14T00:00:00Z', version: 2,
      warehouseId: 1, salesContractId: 3, createdBy: 2, assignedApproverId: 1, completionReason: null, purpose: null, lines: [], goodsIssues: [], history: [] };
    mockApi({ '/auth/me': me(['GIR.VIEW', 'GIR.CREATE', 'GIR.APPROVE']), '/goods-issue-requests/7': gir, '/goods-issue-requests': [gir],
      '/sales-contracts': [], '/warehouses': [] });
    wrap(<GoodsIssueRequestsPage />);
    expect(await screen.findByText('Vật tư')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tạo đề nghị xuất' }));
    await screen.findByRole('dialog');
    expect(screen.queryByRole('combobox', { name: /Loại xuất/ })).toBeNull();
    expect(screen.queryByText(/Nguồn hàng|hàng có sẵn/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Hủy bỏ' }));
    fireEvent.click(await screen.findByText('GIR-2026-000007'));
    expect(await screen.findByRole('button', { name: 'Duyệt' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Xác nhận' })).toBeNull();
  });
});

describe('GI lot choice (OA6.3c)', () => {
  const girWith = (id: number) => ({ id, documentNumber: `GIR-2026-00000${id}`, category: 'SALES_GOODS', approvalStatus: 'APPROVED', executionStatus: 'NOT_STARTED',
    salesContractNumber: 'SC-1', warehouseCode: 'HCM', createdByName: 'PM', assignedApproverName: 'A', createdAt: '2026-11-14T00:00:00Z', version: 3, warehouseId: 1,
    salesContractId: 1, createdBy: 2, assignedApproverId: 3, completionReason: null, purpose: null, canCreateGi: true, goodsIssues: [], history: [],
    lines: [{ id: 41, prNumber: 'PR-1', salesContractLineId: 1, contractItem: 'Cable', contractQuantity: '10', productId: 5, partNumber: 'CB-1', productName: 'Cable',
      isSerialTracked: false, uom: 'PCS', quantity: '10', issuedQuantity: '0', committedQuantity: '0', firstGoodsReceipt: null, receivedQuantity: 8 }] });
  const lot = (id: number, gr: string, available: string) => ({ inventoryLotId: id, goodsReceiptNumber: gr, receivedAt: '2026-11-20T00:00:00Z', receivedQuantity: available, availableQuantity: available });
  const open = async (lots: unknown[]) => {
    const gir = girWith(4);
    const posts = mockApi({ '/auth/me': me(['GIR.VIEW', 'GI.CREATE']), '/goods-issue-request-lines/41/available-lots': lots, '/goods-issue-requests/4': gir, '/goods-issue-requests': [gir] });
    wrap(<GoodsIssueRequestsPage />);
    fireEvent.click(await screen.findByText('GIR-2026-000004'));
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo phiếu xuất' }));
    fireEvent.change(await screen.findByLabelText('Số lượng xuất'), { target: { value: '4' } });
    return posts;
  };
  const submit = () => screen.getAllByRole('button', { name: 'Tạo phiếu xuất' }).at(-1)! as HTMLButtonElement;

  it('one valid lot is pre-filled with the whole quantity and posted on confirm', async () => {
    const posts = await open([lot(7, 'GR-2026-000007', '5')]);
    expect(await screen.findByText(/Lô duy nhất hợp lệ \(tự điền\): GR-2026-000007/)).toBeTruthy();
    await waitFor(() => expect(submit().disabled).toBe(false));
    fireEvent.click(submit());
    await waitFor(() => expect(posts).toEqual([{ url: '/goods-issues', body: { goodsIssueRequestId: 4,
      lines: [{ goodsIssueRequestLineId: 41, quantity: 4, lots: [{ inventoryLotId: 7, quantity: 4 }] }] } }]));
  });

  it('several lots: the user splits the quantity; a split that does not add up blocks creation', async () => {
    const posts = await open([lot(7, 'GR-2026-000007', '3'), lot(8, 'GR-2026-000008', '5')]);
    fireEvent.change(await screen.findByLabelText('Xuất từ lô GR-2026-000008'), { target: { value: '2' } });
    expect((await screen.findByRole('alert')).textContent).toContain('phải bằng 4');
    expect(submit().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Xuất từ lô GR-2026-000007'), { target: { value: '2' } });
    await waitFor(() => expect(submit().disabled).toBe(false));
    fireEvent.click(submit());
    await waitFor(() => expect(posts).toEqual([{ url: '/goods-issues', body: { goodsIssueRequestId: 4,
      lines: [{ goodsIssueRequestLineId: 41, quantity: 4, lots: [{ inventoryLotId: 7, quantity: 2 }, { inventoryLotId: 8, quantity: 2 }] }] } }]));
  });

  it('no valid lot: says why and cannot create', async () => {
    await open([]);
    expect(await screen.findByText(/Chưa có lô nào nhập theo dòng PR/)).toBeTruthy();
    expect(submit().disabled).toBe(true);
  });
});
