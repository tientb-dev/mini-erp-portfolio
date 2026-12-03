import { expect, it } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { me, mockApi, wrap } from '../../test/helpers/api';
import { WorkflowConfigurationPage } from '.';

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
  // Rows follow the fixed workflow order: Sales, PM, then receipt.
  expect((await screen.findAllByRole('row')).slice(1).map(row => within(row).getAllByRole('gridcell')[0].textContent))
    .toEqual(['Duyệt PR luồng Sales', 'Duyệt PR luồng PM', 'Tiếp nhận PR']);
  fireEvent.click(await screen.findByRole('button', { name: '1 người' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByRole('heading').textContent).toContain('Ứng viên đủ điều kiện');
  expect(await within(dialog).findByText('Nguyễn Văn An')).toBeTruthy();
  expect(screen.queryByRole('tab')).toBeNull();
});
