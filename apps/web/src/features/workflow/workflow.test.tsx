import { expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { me, mockApi, wrap } from '../../test/helpers/api';
import { DocActionDialog, WorkflowConfigurationPage } from '.';

it.each(['GR_LINKED_TO_GOODS_ISSUE', 'STALE_VERSION', 'STALE_WORKFLOW_CONTEXT', 'VERSION_CONFLICT'])(
  'shows the appropriate inline response for workflow conflict %s',
  async code => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ code, detail: 'Conflict' }), { status: 409 }));
    const reload = vi.fn(async () => true);
    wrap(<DocActionDialog basePath="/goods-receipts/1" action="recall" onClose={vi.fn()} onDone={vi.fn()} onReload={reload} />);
    const dialog = within(screen.getByRole('dialog'));
    const reason = dialog.getByRole('textbox', { name: /Lý do/ });
    fireEvent.change(reason, { target: { value: 'Kiểm UAT' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Thu hồi' }));
    if (code === 'GR_LINKED_TO_GOODS_ISSUE') {
      expect(await dialog.findByText(/đã có phiếu xuất kho chưa hủy/)).toBeTruthy();
      expect(dialog.queryByRole('button', { name: 'Tải lại dữ liệu' })).toBeNull();
    } else {
      fireEvent.click(await dialog.findByRole('button', { name: 'Tải lại dữ liệu' }));
      await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    }
    expect((reason as HTMLTextAreaElement).value).toBe('Kiểm UAT');
  },
);

const group = (id: number, code: string, name: string) =>
  ({ id, code, name, documentType: 'PR', processPermission: code === 'PR_RECEIVE' ? 'PR.RECEIVE' : 'PR.APPROVE', version: 1 });

it('AO3.3 F20: steps table names the configured roles; eligible candidates open in a popup, not a tab', async () => {
  mockApi({
    '/auth/me': me(['ADMIN.WORKFLOW_CONFIG']),
    '/admin/workflow-groups': [group(3, 'PR_RECEIVE', 'Tiếp nhận PR'), group(1, 'PR_APPROVE_SALES', 'Duyệt PR luồng Sales'), group(2, 'PR_APPROVE_PM', 'Duyệt PR luồng PM')],
    '/admin/workflow-groups/1': { ...group(1, 'PR_APPROVE_SALES', 'Duyệt PR luồng Sales'), members: [{ kind: 'ROLE', id: 7, code: 'SALES_MGR', name: 'Trưởng phòng Sales' }] },
    '/admin/workflow-groups/2': { ...group(2, 'PR_APPROVE_PM', 'Duyệt PR luồng PM'), members: [] },
    '/admin/workflow-groups/3': { ...group(3, 'PR_RECEIVE', 'Tiếp nhận PR'), members: [] },
    '/admin/workflow-groups/1/candidates': { items: [{ id: 4, employeeCode: 'NV003', fullName: 'Nguyễn Văn An', eligible: true, reasonCodes: [], sources: [{ kind: 'ROLE', id: 7, name: 'Trưởng phòng Sales', active: true }] }],
      total: 1, eligibleTotal: 1, ineligibleTotal: 0 },
  });
  wrap(<WorkflowConfigurationPage />, '/workflow-configuration?type=PR');
  expect(await screen.findByRole('img', { name: 'Sơ đồ luồng xử lý' })).toBeTruthy();
  expect((await screen.findAllByText('Vai trò · SALES_MGR · Trưởng phòng Sales')).length).toBeGreaterThan(0);
  expect(screen.queryByRole('columnheader', { name: 'Hình thức' })).toBeNull();
  // B06 for global groups too: the conditions behind the counts, without any branch wording.
  expect(screen.getByText('Điều kiện ứng viên')).toBeTruthy();
  expect(screen.getByText(/^Thành viên nhóm \(trực tiếp/)).toBeTruthy();
  // Rows follow the fixed workflow order: Sales, PM, then receipt.
  expect((await screen.findAllByRole('row')).slice(1).map(row => within(row).getAllByRole('gridcell')[0].textContent))
    .toEqual(['Duyệt PR luồng Sales', 'Duyệt PR luồng PM', 'Tiếp nhận PR']);
  fireEvent.click(await screen.findByRole('button', { name: '1 người' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByRole('heading').textContent).toContain('Ứng viên đủ điều kiện');
  expect(await within(dialog).findByText('Nguyễn Văn An')).toBeTruthy();
  expect(screen.queryByRole('tab')).toBeNull();
});

it('INV2.2: branch-scoped groups are read per selected branch and show the candidate conditions (B06)', async () => {
  const gr = (id: number, code: string, name: string) =>
    ({ id, code, name, documentType: 'GR', processPermission: code === 'GR_REVIEW' ? 'GR.REVIEW' : 'GR.APPROVE', branchScoped: true, version: 1 });
  const hcm = { id: 1, code: 'HCM', name: 'Chi nhánh HCM', active: true };
  const hn = { id: 2, code: 'HN', name: 'Chi nhánh HN', active: false };
  mockApi({
    '/auth/me': me(['ADMIN.WORKFLOW_CONFIG']),
    '/admin/workflow-groups/branches': [hcm, hn],
    '/admin/workflow-groups/11?branchId=2': { ...gr(11, 'GR_REVIEW', 'Xem xét phiếu nhập kho'), branch: hn,
      members: [{ kind: 'USER', id: 5, code: 'NV005', name: 'Trần Thủ Kho' }] },
    '/admin/workflow-groups/11': { ...gr(11, 'GR_REVIEW', 'Xem xét phiếu nhập kho'), branch: hcm, members: [] },
    '/admin/workflow-groups/12': { ...gr(12, 'GR_APPROVE', 'Duyệt phiếu nhập kho'), branch: hcm, members: [] },
    '/admin/workflow-groups': [gr(11, 'GR_REVIEW', 'Xem xét phiếu nhập kho'), gr(12, 'GR_APPROVE', 'Duyệt phiếu nhập kho')],
  });
  const fetchSpy = vi.mocked(globalThis.fetch);
  wrap(<WorkflowConfigurationPage />, '/workflow-configuration?type=GR&branch=2');
  // Inactive branch with members stays selectable and is labeled; its members show.
  expect((await screen.findAllByText('Trần Thủ Kho', { exact: false })).length).toBeGreaterThan(1); // table and diagram
  expect(screen.getByRole('combobox', { name: 'Chi nhánh' }).textContent).toBe('HN · Chi nhánh HN (ngừng hoạt động)');
  expect(screen.getByText('Điều kiện ứng viên')).toBeTruthy();
  // Diagram: creator → review → final approval, members of the selected branch (configured, not a hardcoded title).
  const diagram = screen.getByRole('img', { name: 'Sơ đồ luồng xử lý' });
  expect(within(diagram).getAllByText(/Khởi tạo|Xem xét phiếu nhập kho|Duyệt phiếu nhập kho/).map(node => node.textContent))
    .toEqual(['Khởi tạo', 'Xem xét phiếu nhập kho', 'Duyệt phiếu nhập kho']);
  expect(within(diagram).getAllByText('Trần Thủ Kho').length).toBeGreaterThan(0);
  const requests = fetchSpy.mock.calls.map(call => String(call[0]));
  expect(requests.some(url => url.endsWith('/admin/workflow-groups/11?branchId=2'))).toBe(true);
  expect(requests.some(url => url.includes('/admin/workflow-groups/12') && !url.includes('branchId='))).toBe(false);
});

it('INV2.2: no branch yet → empty state instead of the steps table', async () => {
  mockApi({
    '/auth/me': me(['ADMIN.WORKFLOW_CONFIG']),
    '/admin/workflow-groups/branches': [],
    '/admin/workflow-groups': [{ id: 10, code: 'GRR_APPROVE', name: 'Duyệt đề nghị nhập kho', documentType: 'GRR', processPermission: 'GRR.APPROVE', branchScoped: true, version: 1 }],
  });
  wrap(<WorkflowConfigurationPage />, '/workflow-configuration?type=GRR');
  expect(await screen.findByText(/Chưa có Chi nhánh/)).toBeTruthy();
  expect(screen.queryByRole('grid')).toBeNull();
  // WF-VIZ: the fixed flow stays; the missing branch only affects the members, which are not fetched.
  const diagram = screen.getByRole('img', { name: 'Sơ đồ luồng xử lý' });
  expect(within(diagram).getByText('Cấu hình theo Chi nhánh/Nhóm kho')).toBeTruthy();
  expect(vi.mocked(globalThis.fetch).mock.calls.some(call => String(call[0]).includes('/admin/workflow-groups/10'))).toBe(false);
});

it.each([['GIR', 'GIR_APPROVE', 'Duyệt đề nghị xuất kho'], ['GI', 'GI_APPROVE', 'Duyệt phiếu xuất kho']])(
  'WF-VIZ: %s draws creator → approval', async (type, code, name) => {
    mockApi({
      '/auth/me': me(['ADMIN.WORKFLOW_CONFIG']),
      '/admin/workflow-groups/branches': [], '/admin/workflow-groups/warehouse-groups': [],
      '/admin/workflow-groups': [{ id: 20, code, name, documentType: type, processPermission: `${type}.APPROVE`, branchScoped: type === 'GI', version: 1 }],
    });
    wrap(<WorkflowConfigurationPage />, `/workflow-configuration?type=${type}`);
    const diagram = await screen.findByRole('img', { name: 'Sơ đồ luồng xử lý' });
    expect(within(diagram).getAllByText(/Khởi tạo|Duyệt/).map(node => node.textContent)).toEqual(['Khởi tạo', name]);
  });
