import { describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { me, mockApi, wrap } from '../../test/helpers/api';
import { GoodsIssueRequestsPage } from '.';
import { CreateGiDialog } from './CreateGiDialog';
import type { GirDetail } from './types';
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

describe('GI lot choice (OA6.3c)', () => {
  const girWith = (id: number): GirDetail => ({ id, documentNumber: `GIR-2026-00000${id}`, category: 'SALES_GOODS', approvalStatus: 'APPROVED', executionStatus: 'NOT_STARTED',
    salesContractNumber: 'SC-1', warehouseGroupCode: 'PROJECT', warehouseGroupName: 'Project', createdByName: 'PM', assignedApproverName: 'A',
    createdAt: '2026-11-14T00:00:00Z', version: 3, warehouseGroupId: 1, approvalRound: 1, draftApproverId: null, draftApproverName: null,
    canEdit: false, isOwner: false, canApprove: false, canReassign: false, canComplete: false, notes: [], notesCursor: null,
    salesContractId: 1, createdBy: 2, assignedApproverId: 3, completionReason: null, purpose: null, canCreateGi: true, issueWarehouses: [{ id: 1, code: 'HCM', name: 'Kho HCM' }], goodsIssues: [], history: [],
    lines: [{ id: 41, prNumber: 'PR-1', salesContractLineId: 1, contractItem: 'Cable', contractQuantity: '10', productId: 5, partNumber: 'CB-1', productName: 'Cable',
      isSerialTracked: false, uom: 'PCS', quantity: '10', issuedQuantity: '0', committedQuantity: '0', firstGoodsReceipt: null, receivedQuantity: 8 }] });
  const lot = (id: number, gr: string, available: string) => ({ inventoryLotId: id, goodsReceiptNumber: gr, receivedAt: '2026-11-20T00:00:00Z', receivedQuantity: available, availableQuantity: available });
  const open = async (lots: unknown[]) => {
    const gir = girWith(4);
    const posts = mockApi({ '/auth/me': me(['GIR.VIEW', 'GI.CREATE']), '/goods-issue-request-lines/41/available-lots': lots, '/goods-issue-requests/4': gir, '/goods-issue-requests': [gir] });
    wrap(<CreateGiDialog gir={gir} onClose={() => undefined} onCreated={() => undefined} />);
    fireEvent.change(await screen.findByLabelText('Số lượng xuất'), { target: { value: '4' } });
    return posts;
  };
  const submit = () => screen.getAllByRole('button', { name: 'Tạo phiếu xuất' }).at(-1)! as HTMLButtonElement;

  it('one valid lot is pre-filled with the whole quantity and posted on confirm', async () => {
    const posts = await open([lot(7, 'GR-2026-000007', '5')]);
    expect(await screen.findByText(/Lô duy nhất hợp lệ \(tự điền\): GR-2026-000007/)).toBeTruthy();
    await waitFor(() => expect(submit().disabled).toBe(false));
    fireEvent.click(submit());
    await waitFor(() => expect(posts).toEqual([{ url: '/goods-issues', body: { goodsIssueRequestId: 4, warehouseId: 1,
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
    await waitFor(() => expect(posts).toEqual([{ url: '/goods-issues', body: { goodsIssueRequestId: 4, warehouseId: 1,
      lines: [{ goodsIssueRequestLineId: 41, quantity: 4, lots: [{ inventoryLotId: 7, quantity: 2 }, { inventoryLotId: 8, quantity: 2 }] }] } }]));
  });

  it('no valid lot: says why and cannot create', async () => {
    await open([]);
    expect(await screen.findByText(/Chưa có lô nào nhập theo dòng PR/)).toBeTruthy();
    expect(submit().disabled).toBe(true);
  });
});
