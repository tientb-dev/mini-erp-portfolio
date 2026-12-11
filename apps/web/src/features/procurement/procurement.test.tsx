import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useQueryClient } from '@tanstack/react-query';
import { me, mockApi, wrap } from '../../test/helpers/api';
import { choosePerson } from '../../test/helpers/people';
import { GoodsReceiptRequestsPage, PrNotifications, PurchaseOrdersPage, PurchaseRequisitionsPage } from '.';

it('PR18: the assigned receiver can receive, and goods stay visible across tabs', async () => {
  const pr = {
    id: 5, documentNumber: 'PR-2026-000005', approvalStatus: 'WAITING_FOR_RECEIPT', actionPermissions: ['PR.RECEIVE'], canDecide: true, version: 3, approvalRound: 1,
    createdBy: 2, createdByName: 'Sales', assignedApproverId: 1, assignedApproverName: 'Purchaser',
    createdAt: '2026-11-13T00:00:00Z', category: 'SALES_GOODS', salesContractNumber: 'SC-5', customerName: 'Customer',
    children: [], history: [], notesCursor: 2,
    notes: [{ id: 2, body: 'Ghi chú đã lưu', authorName: 'Sales', createdAt: '2026-11-13T00:00:00Z' }],
    lines: [{ id: 8, sourceLineId: 9, partNumber: 'PN-5', productName: 'Switch', uom: 'PCS', quantity: '2' }],
  };
  const posts = mockApi({
    '/auth/me': me(['PR.RECEIVE']), '/purchase-requisitions/5': pr, '/purchase-requisitions': [pr],
    '/purchase-requisitions/5/notes?before=2': {
      items: [{ id: 1, body: 'Ghi chú trước đó', authorName: 'Sales', createdAt: '2026-11-12T00:00:00Z' }], nextCursor: null,
    },
  });
  wrap(<PurchaseRequisitionsPage initialId={5} />);
  expect(await screen.findByText('Chờ tiếp nhận')).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: 'Ghi chú' }));
  expect(screen.getByText('Ghi chú đã lưu')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Tải thêm' }));
  expect(await screen.findByText('Ghi chú trước đó')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Tải thêm' })).toBeNull();
  expect(screen.getByRole('cell', { name: 'PN-5' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Tiếp nhận' }));
  fireEvent.click(screen.getByRole('dialog').querySelector('button[type="submit"]')!);
  await waitFor(() => expect(posts).toEqual([{ url: '/purchase-requisitions/5/receive', body: { version: 3, round: 1, step: 'RECEIPT' } }]));
});

it.each([false, true])('keeps the PR submit context after refresh (hidden source: %s)', async (hiddenSource) => {
  const pr = {
    id: 5, documentNumber: 'PR-2026-000005', approvalStatus: 'DRAFT', canEdit: true, actionPermissions: ['PR.CREATE'], version: 2, approvalRound: 0,
    createdBy: 1, createdByName: 'Sales', assignedApproverId: null, salesContractNumber: hiddenSource ? null : 'SC-5',
    createdAt: '2026-11-13T00:00:00Z', category: hiddenSource ? 'SALES_GOODS' : 'MATERIAL', salesContractId: hiddenSource ? null : 9, children: [], history: [], notes: [],
    draftApproverId: 2, draftReceiverId: 2, name: 'PR fixture',
    lines: [{ id: 8, productId: 4, sourceLineId: null, partNumber: 'PN-5', productName: 'Switch', uom: 'PCS', quantity: '2', brandId: 1, supplierId: 2, unitOfMeasureId: 1, taxRateId: 1, unitPrice: '8' }],
  };
  const candidate = { id: 2, username: 'candidate', fullName: 'Candidate', role: 'Configured workflow role' };
  const posts = mockApi({
    '/auth/me': me(['PR.CREATE']), '/purchase-requisitions/5': pr,
    '/purchase-requisitions/5/candidates': { approvers: [candidate], receivers: [candidate], approverTotal: 1, receiverTotal: 1 },
    '/purchase-requisitions/5/dossier': { rows: [], canManage: false },
  });
  function TestPage() {
    const client = useQueryClient();
    return <>
      <button onClick={() => client.setQueryData(['pr', 5], { ...pr, version: 3 })}>Refresh fixture</button>
      <PurchaseRequisitionsPage initialId={5} />
    </>;
  }
  wrap(<TestPage />);
  const refresh = screen.getByRole('button', { name: 'Refresh fixture' });
  fireEvent.click(await screen.findByRole('tab', { name: 'Hồ sơ' }));
  // AO3.3 F30: a saved draft is still "Đang khởi tạo".
  expect([...document.querySelectorAll('[data-step-state]')].map(step => step.getAttribute('data-step-state'))).toEqual(['creating', 'future', 'future']);
  expect(await within(screen.getByRole('tabpanel')).findAllByText('Chưa có hồ sơ')).toHaveLength(2); // configured + supplemental
  fireEvent.click(await screen.findByRole('tab', { name: 'Người phê duyệt' }));
  await waitFor(() => expect((screen.getByRole('combobox', { name: 'Người duyệt' }) as HTMLInputElement).value).toBe('Candidate'));
  expect(screen.getAllByText('Configured workflow role')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Gửi duyệt' }));
  fireEvent.click(refresh);
  fireEvent.click(screen.getByRole('dialog').querySelector('button[type="submit"]')!);
  await waitFor(() => expect(posts).toEqual([{
    url: '/purchase-requisitions/5/submit-edited',
    body: { version: 2, round: 0, step: 'CREATE', name: 'PR fixture', purpose: '', description: '', requisitionDate: null, requiredDate: null,
      approverId: 2, receiverId: 2, lines: [{ id: 8, productId: 4, ...(hiddenSource ? {} : { salesContractLineId: null }), requirementDescription: '', brandId: 1, supplierId: 2, unitOfMeasureId: 1, taxRateId: 1, unitPrice: '8', quantity: '2' }] },
  }]));
});

it.each([
  ['DRAFT', false], ['DRAFT', true], ['REJECTED', false], ['REJECTED', true],
] as const)('only requires PR workflow candidates on submit (%s, approver selected: %s)', async (approvalStatus, hasApprover) => {
  const candidate = { id: 2, username: 'candidate', fullName: 'Candidate', role: 'Configured workflow role' };
  const pr = {
    id: 5, documentNumber: 'PR-2026-000005', approvalStatus, canEdit: true, actionPermissions: ['PR.CREATE'],
    version: 2, approvalRound: 1, createdBy: 1, salesContractId: 9, salesContractNumber: 'SC-5',
    category: 'MATERIAL', name: 'PR fixture', children: [], history: [],
    ...(hasApprover ? { draftApproverId: candidate.id } : {}),
    lines: [{ id: 8, productId: 4, partNumber: 'PN-5', productName: 'Switch', uom: 'PCS', quantity: '2',
      brandId: 1, supplierId: 2, unitOfMeasureId: 1, taxRateId: 1, unitPrice: '8' }],
  };
  const posts = mockApi({ '/auth/me': me(['PR.CREATE']), '/purchase-requisitions/5': pr,
    '/purchase-requisitions/5/candidates': { approvers: hasApprover ? [candidate] : [], receivers: [] } });
  wrap(<PurchaseRequisitionsPage initialId={5} />);
  fireEvent.click(await screen.findByRole('tab', { name: 'Người phê duyệt' }));
  expect(screen.getAllByText('Bắt buộc khi gửi duyệt.')).toHaveLength(2);
  expect(screen.getByRole('combobox', { name: 'Người duyệt' }).getAttribute('aria-invalid')).toBe('false');
  if (hasApprover) await waitFor(() => expect(screen.getByRole<HTMLInputElement>('combobox', { name: 'Người duyệt' }).value).toBe(candidate.fullName));
  fireEvent.click(screen.getByRole('tab', { name: 'Thông tin chung' }));
  fireEvent.click(screen.getByRole('button', { name: 'Gửi duyệt' }));
  expect(await screen.findByText('Chọn người tiếp nhận.')).toBeTruthy();
  expect(screen.getByRole('tab', { name: /Người phê duyệt/, selected: true })).toBeTruthy();
  expect(screen.getByRole('combobox', { name: 'Người duyệt' }).getAttribute('aria-invalid')).toBe(String(!hasApprover));
  expect(Boolean(screen.queryByText('Chọn người phê duyệt.'))).toBe(!hasApprover);
  await waitFor(() => expect(document.activeElement?.id).toBe(hasApprover ? 'pr-receiver' : 'pr-approver'));
  expect(posts).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Lưu nháp' }));
  await waitFor(() => expect(posts[0]?.url).toBe('/purchase-requisitions/5'));
  expect(posts).toHaveLength(1);
  expect(posts[0].body).not.toHaveProperty('approverId');
  expect(posts[0].body).not.toHaveProperty('receiverId');
});

it('keeps deletion local, allows cancellation, and blocks save and submit after deleting the last row', async () => {
  const pr = {
    id: 5, documentNumber: 'PR-2026-000005', approvalStatus: 'DRAFT', canEdit: true, actionPermissions: ['PR.CREATE'], version: 2, approvalRound: 0,
    createdBy: 1, createdByName: 'Sales', salesContractId: 9, salesContractNumber: 'SC-5', category: 'MATERIAL',
    children: [], history: [], lines: [{ id: 8, productId: 4, partNumber: 'PN-5', productName: 'Switch', uom: 'PCS', quantity: '2' }],
  };
  const posts = mockApi({
    '/auth/me': me(['PR.CREATE']), '/purchase-requisitions/5': pr,
    '/purchase-requisitions/5/candidates': { approvers: [], receivers: [] },
  });
  wrap(<PurchaseRequisitionsPage initialId={5} />);
  fireEvent.change(await screen.findByRole('textbox', { name: 'Mục đích đề nghị' }), { target: { value: 'Retained purpose' } });
  const remove = screen.getByRole('button', { name: 'Xóa dòng 1' });
  fireEvent.click(remove);
  expect(within(screen.getByRole('dialog')).getByText(/1 · PN-5 · Switch/)).toBeTruthy();
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Hủy bỏ' }));
  expect(screen.getByRole('cell', { name: 'PN-5' })).toBeTruthy();
  fireEvent.click(remove);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xóa hàng hóa' }));
  expect(screen.getByText('Chưa có hàng hóa')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Lưu nháp' }));
  fireEvent.click(screen.getByRole('button', { name: 'Gửi duyệt' }));
  expect(screen.getByRole('alert').textContent).toMatch(/ít nhất một dòng/);
  expect((screen.getByRole('textbox', { name: 'Mục đích đề nghị' }) as HTMLTextAreaElement).value).toBe('Retained purpose');
  expect(posts).toEqual([]);
});

it('deletes selected PR line IDs locally, preserves order, and saves only retained rows', async () => {
  const lines = [
    { id: 8, partNumber: 'PN-5', productName: 'First duplicate', quantity: '1' },
    { id: 9, partNumber: 'PN-5', productName: 'Retained duplicate', quantity: '2' },
    { id: 10, partNumber: 'PN-6', productName: 'Removed item', quantity: '3' },
    { id: 11, partNumber: 'PN-7', productName: 'Retained item', quantity: '4' },
  ].map(line => ({ ...line, productId: 4, uom: 'PCS', unitPrice: '100', taxRate: '0' }));
  const pr = {
    id: 5, documentNumber: 'PR-2026-000005', approvalStatus: 'DRAFT', canEdit: true, actionPermissions: ['PR.CREATE'], version: 2, approvalRound: 0,
    createdBy: 1, createdByName: 'Sales', salesContractId: 9, salesContractNumber: 'SC-5', category: 'MATERIAL',
    children: [], history: [], lines,
  };
  const posts = mockApi({
    '/auth/me': me(['PR.CREATE']), '/purchase-requisitions/5': pr,
    '/purchase-requisitions/5/candidates': { approvers: [], receivers: [] },
  });
  wrap(<PurchaseRequisitionsPage initialId={5} />);
  const row = (name: string) => screen.getByRole('cell', { name }).closest('tr')!;
  const choose = (name: string) => fireEvent.click(within(row(name)).getByRole('checkbox'));
  expect((await screen.findByRole<HTMLButtonElement>('button', { name: 'Xóa (0)' })).disabled).toBe(true);
  choose('First duplicate');
  choose('Removed item');
  fireEvent.click(screen.getByRole('button', { name: 'Xóa (2)' }));
  let dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByText('Bạn có chắc chắn muốn xóa 2 dòng hàng hóa đã chọn?')).toBeTruthy();
  fireEvent.click(dialog.getByRole('button', { name: 'Hủy bỏ' }));
  expect((within(row('First duplicate')).getByRole<HTMLInputElement>('checkbox')).checked).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Xóa (2)' }));
  dialog = within(screen.getByRole('dialog'));
  fireEvent.click(dialog.getByRole('button', { name: 'Xóa hàng hóa' }));
  expect(screen.queryByText('First duplicate')).toBeNull();
  expect(screen.queryByText('Removed item')).toBeNull();
  expect(within(row('Retained duplicate')).getByRole('cell', { name: '1' })).toBeTruthy();
  expect(within(row('Retained item')).getByRole('cell', { name: '2' })).toBeTruthy();
  expect(screen.getByText('2 dòng hàng hóa')).toBeTruthy();
  expect(screen.getByText('600 VND')).toBeTruthy();
  expect(screen.queryByTestId('WarningAmberRoundedIcon')).toBeNull();
  expect((screen.getByRole<HTMLButtonElement>('button', { name: 'Xóa (0)' })).disabled).toBe(true);
  expect(posts).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Lưu nháp' }));
  await waitFor(() => expect(posts[0]).toMatchObject({
    url: '/purchase-requisitions/5', body: { lines: [{ id: 9 }, { id: 11 }] },
  }));
});

it('blocks save and submit after deleting all selected rows', async () => {
  const pr = {
    id: 5, documentNumber: 'PR-2026-000005', approvalStatus: 'DRAFT', canEdit: true, actionPermissions: ['PR.CREATE'], version: 2, approvalRound: 0,
    createdBy: 1, createdByName: 'Sales', salesContractId: 9, salesContractNumber: 'SC-5', category: 'MATERIAL',
    children: [], history: [], lines: [{ id: 8, productId: 4, partNumber: 'PN-5', productName: 'Switch', uom: 'PCS', quantity: '2' }],
  };
  const posts = mockApi({
    '/auth/me': me(['PR.CREATE']), '/purchase-requisitions/5': pr,
    '/purchase-requisitions/5/candidates': { approvers: [], receivers: [] },
  });
  wrap(<PurchaseRequisitionsPage initialId={5} />);
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Chọn tất cả dòng đang hiển thị' }));
  fireEvent.click(screen.getByRole('button', { name: 'Xóa (1)' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xóa hàng hóa' }));
  fireEvent.click(screen.getByRole('button', { name: 'Lưu nháp' }));
  fireEvent.click(screen.getByRole('button', { name: 'Gửi duyệt' }));
  expect(screen.getByRole('alert').textContent).toMatch(/ít nhất một dòng/);
  expect(posts).toEqual([]);
});

it('clears only the PR search keyword and resets the page', async () => {
  mockApi({ '/auth/me': me(['PR.VIEW']), '/purchase-requisitions': { items: [], total: 100 } });
  wrap(<PurchaseRequisitionsPage />, '/purchase-requisitions?q=Relay&category=MATERIAL&sort=name&direction=asc&page=2');
  const search = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Tìm kiếm' });
  expect(search.placeholder).toBe('Nhập mã PR, tên PR, mã HĐ hoặc tên khách hàng...');
  expect(search.value).toBe('Relay');
  fireEvent.click(screen.getByRole('button', { name: 'Xóa từ khóa tìm kiếm' }));
  expect(search.value).toBe('');
  await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([request]) => {
    const url = new URL(String(request));
    return url.pathname === '/purchase-requisitions' && !url.searchParams.has('q')
      && url.searchParams.get('category') === 'MATERIAL' && url.searchParams.get('sort') === 'name'
      && url.searchParams.get('direction') === 'asc' && url.searchParams.get('page') === '1';
  })).toBe(true));
});

it('shows Reassign only on the pending card and requires a replacement and a reason', async () => {
  const pr = {
    id: 5, documentNumber: 'PR-2026-000005', approvalStatus: 'WAITING_FOR_APPROVE', actionPermissions: ['PR.CREATE'], version: 2, approvalRound: 1,
    createdBy: 1, createdByName: 'Sales', assignedApproverId: 2, assignedApproverName: 'Original',
    createdAt: '2026-11-13T00:00:00Z', category: 'MATERIAL', children: [], history: [], notes: [], lines: [],
    canReassign: true, nodes: [{ step: 'APPROVAL', round: 1, assigneeName: 'Original' }],
  };
  const posts = mockApi({
    '/auth/me': me(['PR.CREATE']), '/purchase-requisitions/5': pr,
    '/purchase-requisitions/5/reassignment-candidates': { candidates: [{ id: 3, fullName: 'New Assignee', employeeCode: 'new' }], total: 1 },
  });
  wrap(<PurchaseRequisitionsPage initialId={5} />);
  fireEvent.click(await screen.findByRole('tab', { name: 'Người phê duyệt' }));
  const button = screen.getByRole('button', { name: 'Phân công lại' });
  expect(button.closest('section')).toBeNull(); // footer is a section
  fireEvent.click(button);
  const dialog = within(await screen.findByRole('dialog'));
  const current = dialog.getByRole('textbox', { name: 'Người xử lý hiện tại' }) as HTMLInputElement;
  expect([current.value, current.readOnly]).toEqual(['Original', true]);
  const confirm = dialog.getByRole('button', { name: 'Phân công lại' }) as HTMLButtonElement;
  expect(confirm.disabled).toBe(true);
  await choosePerson('Người xử lý mới', 'New Assignee');
  expect(confirm.disabled).toBe(true);
  fireEvent.change(dialog.getByRole('textbox', { name: /Lý do/ }), { target: { value: 'Bàn giao' } });
  await waitFor(() => expect(confirm.disabled).toBe(false));
  fireEvent.click(confirm);
  await waitFor(() => expect(posts).toEqual([{
    url: '/purchase-requisitions/5/reassign', body: { version: 2, round: 1, step: 'APPROVAL', assigneeId: 3, reason: 'Bàn giao' },
  }]));
});

it('AO3.1 F05: Reassign shows with the right and loads candidates on demand; an empty list says so; hidden without the right', async () => {
  const pr = {
    id: 5, documentNumber: 'PR-2026-000005', approvalStatus: 'WAITING_FOR_APPROVE', actionPermissions: ['PR.CREATE'], version: 2, approvalRound: 1,
    createdBy: 1, createdByName: 'Sales', assignedApproverId: 2, assignedApproverName: 'Original',
    createdAt: '2026-11-13T00:00:00Z', category: 'MATERIAL', children: [], history: [], notes: [], lines: [],
    canReassign: true, nodes: [{ step: 'APPROVAL', round: 1, assigneeName: 'Original' }],
  };
  mockApi({ '/auth/me': me(['PR.CREATE']), '/purchase-requisitions/5': pr,
    '/purchase-requisitions/5/reassignment-candidates': { candidates: [], total: 0 } });
  const view = wrap(<PurchaseRequisitionsPage initialId={5} />);
  fireEvent.click(await screen.findByRole('tab', { name: 'Người phê duyệt' }));
  const button = screen.getByRole('button', { name: 'Phân công lại' }) as HTMLButtonElement;
  expect(button.disabled).toBe(false);
  const loaded = () => vi.mocked(globalThis.fetch).mock.calls.some(([u]) => String(u).includes('/reassignment-candidates'));
  expect(loaded()).toBe(false); // candidates load only on demand
  fireEvent.click(button);
  const dialog = within(await screen.findByRole('dialog'));
  fireEvent.click(dialog.getByRole('button', { name: 'Chọn Người xử lý mới' }));
  expect(await screen.findByText('Không có người xử lý thay thế phù hợp')).toBeTruthy();
  view.unmount();
  vi.restoreAllMocks();
  mockApi({ '/auth/me': me(['PR.CREATE']), '/purchase-requisitions/5': { ...pr, canReassign: false } });
  wrap(<PurchaseRequisitionsPage initialId={5} />);
  fireEvent.click(await screen.findByRole('tab', { name: 'Người phê duyệt' }));
  expect(screen.queryByRole('button', { name: 'Phân công lại' })).toBeNull();
});

it('distinguishes an open receipt task from a closed approval task and an approval event', async () => {
  const common = { prId: 5, documentNumber: 'PR-005', createdAt: '2026-11-13T00:00:00Z', readAt: null };
  mockApi({ '/po-notifications': [], '/pr-notifications': [
    { ...common, id: 3, action: 'REQUEST_RECEIPT', taskStep: 'RECEIPT', resolvedAt: null },
    { ...common, id: 2, action: 'APPROVE', taskStep: null, resolvedAt: null },
    { ...common, id: 1, action: 'REQUEST_APPROVAL', taskStep: 'APPROVAL', resolvedAt: common.createdAt },
  ] });
  wrap(<PrNotifications userId={1} openPr={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Thông báo' }));
  expect(await screen.findByText('PR-005 · Yêu cầu bạn tiếp nhận')).toBeTruthy();
  expect(screen.getByText('PR-005 · Đã phê duyệt, đang chờ tiếp nhận')).toBeTruthy();
  expect(screen.getByText(/Công việc đã kết thúc/)).toBeTruthy();
});

describe('PO4 workflow on the shared detail', () => {
  it('shows the confirmation step to the creator and confirms with the current round context', async () => {
    const po = { id: 41, documentNumber: 'PO-2026-000008', approvalStatus: 'WAITING_FOR_CONFIRMATION', version: 5, approvalRound: 2, createdBy: 1,
      createdByName: 'Buyer', assignedApproverId: 1, assignedApproverName: 'Buyer', createdAt: '2026-12-01T00:00:00Z', supplierName: 'Supplier 1',
      children: [], history: [], lines: [], actionPermissions: ['PO.CREATE'], canConfirm: true, canRecall: true,
      nodes: [{ step: 'CONFIRMATION', round: 2, assigneeName: 'Buyer', result: null }, { step: 'APPROVAL', round: 2, assigneeName: 'Approver', actorName: 'Approver', result: 'APPROVED' }] };
    const posts = mockApi({ '/auth/me': me(['PO.VIEW', 'PO.CREATE']), '/purchase-orders/41': po });
    wrap(<PurchaseOrdersPage initialId={41} />);
    expect((await screen.findAllByText('Xác nhận đặt hàng')).length).toBeGreaterThan(0); // stepper step + action
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đặt hàng' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận đặt hàng' }));
    await waitFor(() => expect(posts).toEqual([{ url: '/purchase-orders/41/confirm', body: { version: 5, round: 2, step: 'CONFIRMATION' } }]));
  });
});

describe('Document editing (IM18)', () => {
  const rejectedPo = (createdBy: number) => ({
    id: 40, documentNumber: 'PO-2026-000007', approvalStatus: 'REJECTED', version: 3, createdBy, createdByName: 'Buyer', assignedApproverId: 9,
    assignedApproverName: 'Approver', createdAt: '2026-11-13T00:00:00Z', supplierId: 7, currencyId: 1, supplierName: 'Supplier 1', children: [], history: [],
    actionPermissions: ['PO.CREATE'], canCancel: createdBy === 1, canEdit: createdBy === 1,
    lines: [{ id: 31, sourceLineId: 5, ref: 'PR-2026-000001', partNumber: 'PN-1', productName: 'Switch', uom: 'PCS',
      quantity: '4.000', approvedUnitPrice: '100', unitPrice: '100', availableQuantity: '6', sourceType: 'MAIN' }],
  });

  it('Creator edits a REJECTED PO inline, keeping values across tabs and saving the line IDs and version', async () => {
    const posts = mockApi({
      '/auth/me': me(['PO.VIEW', 'PO.CREATE']), '/suppliers': [{ id: 7, code: 'S1', name: 'Supplier 1' }],
      '/purchase-needs': [{ id: 5, prNumber: 'PR-2026-000001', partNumber: 'PN-1', productName: 'Switch', uom: 'PCS', quantity: '10', remaining: '6', supplierId: 7, currencyId: 1 }],
      '/purchase-orders/40': rejectedPo(1), '/purchase-orders': [rejectedPo(1)],
    });
    wrap(<PurchaseOrdersPage initialId={40} />);
    const qty = await screen.findByLabelText('SL đặt');
    await waitFor(() => expect((qty as HTMLInputElement).value).toBe('4'));
    fireEvent.change(qty, { target: { value: '7' } });
    const save = screen.getByRole('button', { name: 'Lưu' });
    fireEvent.click(save);
    expect(posts).toHaveLength(0);
    expect(qty.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(qty, { target: { value: '6' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Người phê duyệt' }));
    expect((qty as HTMLInputElement).value).toBe('6');
    fireEvent.click(save);
    await waitFor(() => expect(posts).toEqual([{
      url: '/purchase-orders/40', body: expect.objectContaining({ version: 3,
        lines: [{ id: 31, quantity: 6, unitPrice: '100', orderDescription: null }] }),
    }]));
  });

  it('flags an over-limit quantity as typed, an empty one only on leaving the cell, and explains a limit that includes held quantity', async () => {
    const row = rejectedPo(1);
    const held = { ...row, lines: [{ ...row.lines[0], quantity: '2.000', remainingToOrder: '1', availableQuantity: '3' }] };
    const posts = mockApi({ '/auth/me': me(['PO.VIEW', 'PO.CREATE']), '/purchase-needs': [], '/purchase-orders/40': held, '/purchase-orders': [held] });
    wrap(<PurchaseOrdersPage initialId={40} />);
    const qty = await screen.findByLabelText('SL đặt');
    await waitFor(() => expect((qty as HTMLInputElement).value).toBe('2'));
    expect(qty.getAttribute('aria-invalid')).toBe('false');
    qty.focus();
    for (const value of ['abc', '1234567890123456', '1,0001']) {
      fireEvent.change(qty, { target: { value } });
      expect(qty.getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(qty);
    }
    fireEvent.change(qty, { target: { value: '1,' } });
    expect(qty.getAttribute('aria-invalid')).toBe('false');
    fireEvent.blur(qty);
    expect(qty.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(qty, { target: { value: '1,5' } });
    expect(qty.getAttribute('aria-invalid')).toBe('false');
    // Neutral limit hint (B3.1) and submit-only requirement (B4) are shown before any action, without errors.
    fireEvent.mouseOver(qty);
    expect((await screen.findByRole('tooltip')).textContent).toBe('Tối đa có thể đặt: 3 (còn được đặt 1 + số lượng PO này đang giữ).');
    expect(screen.getAllByText('Bắt buộc khi gửi duyệt.').length).toBeGreaterThan(0);
    fireEvent.change(qty, { target: { value: '4' } });
    expect(qty.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('status').textContent).toContain('không được vượt quá 3 (còn được đặt 1');
    fireEvent.change(qty, { target: { value: '3' } });
    expect(qty.getAttribute('aria-invalid')).toBe('false');
    fireEvent.change(qty, { target: { value: '' } });
    expect(qty.getAttribute('aria-invalid')).toBe('false');
    fireEvent.blur(qty);
    expect(qty.getAttribute('aria-invalid')).toBe('true');
    // Typing again ("0" on the way to "0,5") is unfinished input: no error until the cell is left again.
    fireEvent.change(qty, { target: { value: '0' } });
    expect(qty.getAttribute('aria-invalid')).toBe('false');
    expect(posts).toHaveLength(0);
  });

  it('edits a retained PO line by its own ID when the source PR is hidden', async () => {
    const row = rejectedPo(1);
    const hidden = { ...row, lines: [{ ...row.lines[0], sourceLineId: null, ref: null }] };
    const posts = mockApi({
      '/auth/me': me(['PO.VIEW', 'PO.CREATE']), '/suppliers': [{ id: 7, code: 'S1', name: 'Supplier 1' }],
      '/purchase-needs': [], '/purchase-orders/40': hidden, '/purchase-orders': [hidden],
    });
    wrap(<PurchaseOrdersPage initialId={40} />);
    const qty = await screen.findByLabelText('SL đặt');
    fireEvent.change(qty, { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(posts).toEqual([{
      url: '/purchase-orders/40', body: expect.objectContaining({ version: 3,
        lines: [{ id: 31, quantity: 3, unitPrice: '100', orderDescription: null }] }),
    }]));
  });

  it('shows readonly lines to an approver without the backend edit flag', async () => {
    mockApi({ '/auth/me': me(['PO.VIEW', 'PO.CREATE', 'PO.APPROVE']), '/purchase-orders/40': rejectedPo(2), '/purchase-orders': [rejectedPo(2)] });
    wrap(<PurchaseOrdersPage initialId={40} />);
    await screen.findByRole('cell', { name: 'PN-1' });
    expect(screen.queryByRole('textbox', { name: 'SL đặt' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thêm hàng' })).toBeNull();
  });
});

describe('PO receipt status (C68–C68b)', () => {
  it('links the list to detail and shows received quantity per line', async () => {
    const po = {
      id: 41, documentNumber: 'PO-2026-000008', approvalStatus: 'DONE', version: 2, createdBy: 1, createdByName: 'Buyer', assignedApproverId: 9,
      assignedApproverName: 'Approver', createdAt: '2026-11-13T00:00:00Z', supplierId: 7, supplierName: 'Supplier 1', receiptStatus: 'PARTIALLY_RECEIVED',
      children: [], history: [],
      lines: [{ id: 32, sourceLineId: 5, ref: 'PR-2026-000001', partNumber: 'PN-1', productName: 'Switch', uom: 'PCS', quantity: '10.000', receivedQuantity: '4.000' }],
    };
    mockApi({ '/auth/me': me(['PO.VIEW']), '/purchase-orders/41': po, '/purchase-orders/list': { total: 1, items: [po] } });
    const list = wrap(<PurchaseOrdersPage />, '/purchase-orders?q=PO');
    expect((await screen.findByRole('link', { name: po.documentNumber })).getAttribute('href')).toBe('/purchase-orders/41?q=PO');
    list.unmount();
    wrap(<PurchaseOrdersPage initialId={41} />);
    expect(await screen.findByRole('columnheader', { name: 'Đã nhập kho' })).toBeTruthy();
    expect(screen.getByRole('cell', { name: '4' })).toBeTruthy();
  });
});

it('OA6.4: the workflow card shows the stored role snapshot of each assigned step under "Vai trò"', async () => {
  const pr = {
    id: 5, documentNumber: 'PR-2026-000005', approvalStatus: 'WAITING_FOR_APPROVE', actionPermissions: [], version: 2, approvalRound: 1,
    createdBy: 1, createdByName: 'Sales', creatorRole: 'Sales HCM', assignedApproverId: 2, assignedApproverName: 'Approver',
    createdAt: '2026-11-13T00:00:00Z', category: 'MATERIAL', children: [], history: [], notes: [], lines: [],
    nodes: [{ step: 'APPROVAL', round: 1, assigneeName: 'Approver', assigneeRoleLabel: 'Trưởng phòng PM' },
      { step: 'RECEIPT', round: 1, assigneeName: 'Buyer', assigneeRoleLabel: 'Mua hàng' }],
  };
  mockApi({ '/auth/me': { ...me(['PR.VIEW']), id: 9 }, '/purchase-requisitions/5': pr });
  wrap(<PurchaseRequisitionsPage initialId={5} />);
  fireEvent.click(await screen.findByRole('tab', { name: 'Người phê duyệt' }));
  for (const role of ['Sales HCM', 'Trưởng phòng PM']) expect(await screen.findByText(role)).toBeTruthy();
  expect(await screen.findAllByText('Mua hàng')).toHaveLength(2); // the RECEIPT role snapshot and the Purchasing breadcrumb
  expect(screen.queryByText('Bộ phận')).toBeNull();
});


it.each(['PO', 'GRR'])('B23 restores the %s draft approver and guards an approver-only edit across tabs', async type => {
  const po = type === 'PO';
  const path = po ? '/purchase-orders/5' : '/goods-receipt-requests/5';
  mockApi({
    '/auth/me': me([type + '.CREATE', type + '.VIEW']),
    [path]: { id: 5, documentNumber: type + '-5', approvalStatus: 'DRAFT', version: 1,
      createdBy: 1, canEdit: true, purchaseOrderId: 8, warehouseId: 1, supplierId: 3, currencyCode: 'VND',
      draftApproverId: 2, draftApproverName: 'Nguyễn An', children: [], history: [], lines: [] },
    [path + '/dossier']: { rows: [], canManage: false },
    '/purchase-orders/8/lines-available-for-grr': { purchaseOrder: {}, lines: [] },
    '/warehouses': [{ id: 1, code: 'HCM', name: 'HCM' }],
  });
  wrap(po ? <PurchaseOrdersPage initialId={5} /> : <GoodsReceiptRequestsPage initialId={5} />);
  fireEvent.click(await screen.findByRole('tab', { name: 'Người phê duyệt' }));
  const save = screen.getByRole<HTMLButtonElement>('button', { name: /^Lưu/ });
  expect(save.disabled).toBe(true);
  expect(screen.getByRole<HTMLInputElement>('combobox', { name: 'Người duyệt' }).value).toBe('Nguyễn An');
  fireEvent.click(screen.getByLabelText('Xóa lựa chọn Người duyệt'));
  fireEvent.click(screen.getByRole('tab', { name: 'Hồ sơ' }));
  expect(save.disabled).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Hủy bỏ' }));
  expect(await screen.findByRole('dialog')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục sửa' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Người phê duyệt' }));
  expect(screen.getByRole<HTMLInputElement>('combobox', { name: 'Người duyệt' }).value).toBe('');
});
