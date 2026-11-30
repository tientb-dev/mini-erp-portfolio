import { useState } from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi, wrap } from '../../test/helpers/api';
import { accessState, EffectiveAccess, initialAccessView } from './EffectiveAccess';

/** The page owns the view state (FIX02); the harness plays that role. */
function Harness(props: { id: number; pending: boolean; inactiveReason?: string }) {
  const [view, setView] = useState(initialAccessView);
  return <EffectiveAccess {...props} view={view} onViewChange={setView} />;
}

const sales = { roleId: 1, roleCode: 'SALES', roleName: 'Kinh doanh' };
const partial = { roleId: 2, roleCode: 'PARTIAL', roleName: 'Chờ cấu hình' };
const pm = { roleId: 3, roleCode: 'PM', roleName: 'Quản lý dự án' };
// Two roles overlap on PR.VIEW (one without a scope), PR.APPROVE has only scope-less sources, PO.VIEW needs no scope.
const snapshot = {
  grants: { 'PR.VIEW': ['ORG_UNIT_TREE', 'CREATOR'], 'PR.APPROVE': [], 'PO.VIEW': null, 'SALES_CONTRACT.VIEW': ['RESPONSIBLE'],
    'WAREHOUSE.VIEW': null, 'PRODUCT.VIEW': null },
  permissionModules: { 'PR.VIEW': 'PR', 'PR.APPROVE': 'PR', 'PO.VIEW': 'PO', 'SALES_CONTRACT.VIEW': 'SALES_CONTRACT',
    'WAREHOUSE.VIEW': 'MASTER_DATA', 'PRODUCT.VIEW': 'MASTER_DATA' },
  permissionNames: { 'PR.VIEW': 'Xem đề nghị mua hàng', 'PR.APPROVE': 'Phê duyệt đề nghị mua hàng', 'PO.VIEW': 'Xem đơn đặt hàng',
    'SALES_CONTRACT.VIEW': 'Xem hợp đồng bán', 'WAREHOUSE.VIEW': 'Xem kho', 'PRODUCT.VIEW': 'Xem hàng hóa' },
  sources: {
    'PR.VIEW': [{ ...sales, scopes: ['CREATOR', 'ORG_UNIT_TREE'] }, { ...partial, scopes: [] }],
    'PR.APPROVE': [{ ...partial, scopes: [] }, { ...pm, scopes: [] }],
    'PO.VIEW': [{ ...sales, scopes: [] }],
    'SALES_CONTRACT.VIEW': [{ ...sales, scopes: ['RESPONSIBLE'] }, { ...pm, scopes: ['RESPONSIBLE'] }],
    'WAREHOUSE.VIEW': [{ ...sales, scopes: [] }], 'PRODUCT.VIEW': [{ ...pm, scopes: [] }],
  },
  orgUnitIds: [10], orgUnits: [
    { id: 10, code: 'KD', name: 'Khối Kinh doanh', parentId: null },
    { id: 11, code: 'MN', name: 'Miền Nam', parentId: 10 },
  ],
};
const rows = () => [...document.querySelectorAll('[data-access-row]')].map(row => row.getAttribute('data-access-row'));
const stateOf = (code: string) => document.querySelector(`[data-access-row="${code}"]`)!.getAttribute('data-state');
const chip = (name: string) => screen.getByRole('button', { name });

describe('Effective access (W3)', () => {
  it('classifies the four OA3 states', () => {
    expect(accessState(null, [{ ...sales, scopes: [] }])).toBe('unscoped');
    expect(accessState(['ALL'], [{ ...sales, scopes: ['ALL'] }])).toBe('valid');
    expect(accessState(['CREATOR'], [{ ...sales, scopes: ['CREATOR'] }, { ...pm, scopes: [] }])).toBe('partial');
    expect(accessState([], [{ ...sales, scopes: [] }, { ...pm, scopes: [] }])).toBe('invalid');
  });

  it('summarises without counting permissions that have no valid source and orders modules like the Role editor', async () => {
    mockApi({ '/admin/users/7/effective-access': snapshot });
    wrap(<Harness id={7} pending={false} />);
    expect(await screen.findByText('Xem đề nghị mua hàng')).toBeTruthy();
    const summary = document.querySelector('[data-access-summary]')!;
    expect(summary.textContent).toContain('5 quyền hiệu lực');
    expect(summary.textContent).toContain('3 vai trò đang áp dụng');
    expect(summary.textContent).toContain('PARTIAL, PM, SALES');
    expect(summary.textContent).toContain('2 quyền có nguồn cấp thiếu phạm vi');
    // Module order (sales → purchasing → master data), then object and action order — not the permission code order.
    expect(rows()).toEqual(['SALES_CONTRACT.VIEW', 'PR.VIEW', 'PR.APPROVE', 'PO.VIEW', 'PRODUCT.VIEW', 'WAREHOUSE.VIEW']);
    expect([...document.querySelectorAll('[data-permission-object]')].map(o => o.textContent)).toEqual(['Hàng hóa', 'Kho']);
    expect(document.querySelectorAll('input[type=checkbox], [role=combobox]')).toHaveLength(0);
  });

  it('tells the four states apart and names every source role directly', async () => {
    mockApi({ '/admin/users/7/effective-access': snapshot });
    wrap(<Harness id={7} pending={false} />);
    await screen.findByText('Xem đề nghị mua hàng');
    expect([stateOf('PO.VIEW'), stateOf('SALES_CONTRACT.VIEW'), stateOf('PR.VIEW'), stateOf('PR.APPROVE')]).toEqual(['unscoped', 'valid', 'partial', 'invalid']);
    const row = (code: string) => document.querySelector(`[data-access-row="${code}"]`) as HTMLElement;
    expect(within(row('PO.VIEW')).getByText('Không yêu cầu phạm vi dữ liệu')).toBeTruthy();
    expect(within(row('SALES_CONTRACT.VIEW')).getByText('Do mình phụ trách')).toBeTruthy();
    expect(within(row('PR.VIEW')).getByText(/Vẫn hiệu lực nhờ vai trò khác/)).toBeTruthy();
    expect(within(row('PR.APPROVE')).getByText('Không có nguồn cấp hợp lệ')).toBeTruthy();
    expect(within(row('PR.APPROVE')).getByText(/không có hiệu lực/)).toBeTruthy();
    expect(within(row('SALES_CONTRACT.VIEW')).getAllByText(/^(SALES|PM)$/).map(e => e.textContent)).toEqual(['SALES', 'PM']);
  });

  it('filters by state with counts, searches by name or code and shows the source detail with its scopes', async () => {
    mockApi({ '/admin/users/7/effective-access': snapshot });
    wrap(<Harness id={7} pending />);
    await screen.findByText('Xem đề nghị mua hàng');
    expect(screen.getByText(/Quyền bên dưới theo cấu hình đã lưu/)).toBeTruthy();
    for (const name of ['Tất cả 6', 'Không yêu cầu phạm vi 3', 'Có phạm vi hợp lệ 1', 'Có nguồn thiếu phạm vi 1', 'Không có nguồn hợp lệ 1']) expect(chip(name)).toBeTruthy();
    fireEvent.click(chip('Không có nguồn hợp lệ 1'));
    expect(rows()).toEqual(['PR.APPROVE']);
    fireEvent.click(chip('Tất cả 6'));
    fireEvent.change(screen.getByPlaceholderText('Tên hoặc mã quyền'), { target: { value: 'po.view' } });
    expect(rows()).toEqual(['PO.VIEW']);
    fireEvent.change(screen.getByPlaceholderText('Tên hoặc mã quyền'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Chi tiết quyền PR.VIEW' }));
    const detail = screen.getByRole('region', { name: 'Chi tiết quyền PR.VIEW' });
    expect(within(detail).getByText('SALES · Kinh doanh')).toBeTruthy();
    expect(within(detail).getByText(/không tạo quyền hiệu lực/)).toBeTruthy();
    const root = within(detail).getByText('KD · Khối Kinh doanh').closest('li')!;
    expect(within(root).getByText('MN · Miền Nam')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Chi tiết quyền PO.VIEW' })).toBeNull();
  });

  it('explains why a user without an active account holds nothing', async () => {
    mockApi({ '/admin/users/8/effective-access': { ...snapshot, grants: {}, sources: {}, permissionModules: {}, permissionNames: {} } });
    wrap(<Harness id={8} pending={false} inactiveReason="Người dùng chưa có tài khoản đăng nhập nên không có quyền hiệu lực." />);
    expect(await screen.findByText(/chưa có tài khoản đăng nhập/)).toBeTruthy();
    // FIX03: the explanation only — no summary, search, filters or table.
    expect(document.querySelector('[data-access-summary]')).toBeNull();
    expect(screen.queryByPlaceholderText('Tên hoặc mã quyền')).toBeNull();
    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.queryByText('Chưa có quyền từ vai trò đang hoạt động.')).toBeNull();
  });
});

it('FIX01: the partial filter says a source lacks a scope and explains the permission stays effective', async () => {
  mockApi({ '/admin/users/7/effective-access': snapshot });
  wrap(<Harness id={7} pending={false} />);
  const partialChip = await screen.findByRole('button', { name: 'Có nguồn thiếu phạm vi 1' });
  fireEvent.mouseOver(partialChip);
  expect((await screen.findByRole('tooltip')).textContent).toMatch(/vẫn có hiệu lực nhờ nguồn cấp hợp lệ từ vai trò khác/);
  // Classification and counts are unchanged.
  fireEvent.click(partialChip);
  expect(rows()).toEqual(['PR.VIEW']);
});
