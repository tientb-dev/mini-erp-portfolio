import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import i18n from '../../config/i18n';
import { wrap } from '../../test/helpers/api';
import type { CatalogPermission } from './api';
import { ACTION_ORDER, actionOf, displayOrder, groupCatalog, objectOf, OBJECT_ORDER } from './permission-objects';
import { RolesPage } from './RolesPage';

const permission = (code: string, module: string, name: string, supportedScopes: string[] = [], adminOnly = false): CatalogPermission =>
  ({ code, module, name, description: null, adminOnly, supportedScopes });

// Every permission code the migrations put in the catalog, minus the keys a later migration retired (the live catalog has these 52).
const RETIRED = new Set(['SALES_CONTRACT.PROPOSE_PRODUCT', 'SALES_CONTRACT.CONFIRM_PRODUCT', 'GIR.SALES_CONFIRM']); // RetireProductProposals (OA6.3a), RetireAvailableStockIssue (OA6.3b)
const migrations = join(process.cwd(), '../api/src/database/migrations');
const catalogCodes = [...new Set(readdirSync(migrations).flatMap(file =>
  [...readFileSync(join(migrations, file), 'utf8').matchAll(/'([A-Z][A-Z_]*\.[A-Z][A-Z_]*)'/g)].map(m => m[1]!)))].filter(code => !RETIRED.has(code)).sort();

describe('D10 object mapping', () => {
  it('labels every object and orders every action of the current catalog, in both languages', () => {
    expect(catalogCodes.length).toBeGreaterThanOrEqual(52);
    for (const code of catalogCodes) {
      expect(OBJECT_ORDER as readonly string[]).toContain(objectOf(code));
      expect(ACTION_ORDER as readonly string[]).toContain(actionOf(code));
      for (const lng of ['vi', 'en']) expect(i18n.exists(`roles.objects.${objectOf(code)}`, { lng })).toBe(true);
    }
  });

  it('keeps every permission exactly once, falls back to the code for unknown objects and orders module → object → action', () => {
    const catalog = [
      permission('PR.RECEIVE', 'PR', 'Tiếp nhận'), permission('PR.VIEW', 'PR', 'Xem'), permission('PR.APPROVE', 'PR', 'Duyệt'),
      permission('PR.CREATE', 'PR', 'Tạo'), permission('WAREHOUSE.VIEW', 'MASTER_DATA', 'Xem kho'), permission('PRODUCT.UPDATE', 'MASTER_DATA', 'Sửa hàng'),
      permission('PRODUCT.VIEW', 'MASTER_DATA', 'Xem hàng'), permission('NEW_THING.DO', 'MASTER_DATA', 'Mới'), permission('SALES_CONTRACT.VIEW', 'SALES_CONTRACT', 'Xem HĐ'),
    ];
    expect(displayOrder(catalog)).toEqual(['SALES_CONTRACT.VIEW', 'PR.VIEW', 'PR.CREATE', 'PR.APPROVE', 'PR.RECEIVE',
      'PRODUCT.VIEW', 'PRODUCT.UPDATE', 'WAREHOUSE.VIEW', 'NEW_THING.DO']);
    expect(groupCatalog(catalog).find(g => g.module === 'MASTER_DATA')!.objects.map(o => o.object)).toEqual(['PRODUCT', 'WAREHOUSE', 'NEW_THING']);
    expect(i18n.getFixedT('vi')('roles.objects.NEW_THING', { defaultValue: 'NEW_THING' })).toBe('NEW_THING');
  });
});

type Call = { method: string; url: string; body: unknown };
function serve(routes: Record<string, () => [number, unknown?]>) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input).replace(/^https?:\/\/[^/]+/, '');
    const method = init?.method ?? 'GET';
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const key = Object.keys(routes).filter(k => { const [m, p] = k.split(' '); return m === method && url.startsWith(p!); }).sort((a, b) => b.length - a.length)[0];
    if (!key) throw new Error(`unexpected ${method} ${url}`);
    const [status, payload] = routes[key]!();
    return new Response(status === 204 ? null : JSON.stringify(payload ?? {}), { status });
  });
  return calls;
}
afterEach(() => vi.restoreAllMocks());

const catalog = [
  permission('PR.VIEW', 'PR', 'Xem đề nghị mua hàng', ['ALL', 'CREATOR', 'ASSIGNED']),
  permission('PR.CREATE', 'PR', 'Tạo đề nghị mua hàng', ['CREATOR', 'RESPONSIBLE']),
  permission('PR.APPROVE', 'PR', 'Phê duyệt đề nghị mua hàng', ['ALL', 'ASSIGNED']),
  permission('PO.VIEW', 'PO', 'Xem đơn mua hàng'), permission('PO.CREATE', 'PO', 'Tạo đơn mua hàng'),
  permission('PRODUCT.VIEW', 'MASTER_DATA', 'Xem hàng hóa'), permission('WAREHOUSE.VIEW', 'MASTER_DATA', 'Xem kho'),
  permission('ROLE.MANAGE', 'ADMINISTRATION', 'Quản trị vai trò', [], true),
];
// PR.VIEW has ALL, PR.APPROVE is missing its scope, PRODUCT.VIEW needs no scope.
const role = { id: 5, code: 'SALES', name: 'Sales', description: null, isActive: true, isSystem: false, version: 3,
  permissions: ['PR.VIEW', 'PR.APPROVE', 'PRODUCT.VIEW'], scopes: { 'PR.VIEW': ['ALL'] },
  users: [{ id: 7, employeeCode: 'NV001', username: 'an', fullName: 'Nguyễn An', isActive: true }], history: [], historyCursor: null };
const routes = { 'GET /auth/me': () => [200, { id: 1, username: 'me', permissions: ['ROLE.VIEW', 'ROLE.MANAGE'], warehouseIds: [] }] as [number, unknown],
  'GET /admin/permissions': () => [200, catalog] as [number, unknown], 'GET /admin/roles/5': () => [200, role] as [number, unknown] };
const chip = (name: string) => screen.getByRole('button', { name });
const rows = () => [...document.querySelectorAll('[data-permission-row]')].map(row => row.getAttribute('data-permission-row'));
async function openEditor(mode = '?mode=edit', extra: Record<string, () => [number, unknown?]> = {}) {
  const calls = serve({ ...routes, ...extra });
  wrap(<RolesPage initialId={5} />, '/roles/5' + mode);
  fireEvent.click(await screen.findByRole('tab', { name: 'Phân quyền' }));
  return calls;
}

describe('W1 permission table', () => {
  it('lists modules, objects and actions in business order with one accordion level', async () => {
    await openEditor();
    expect(rows()).toEqual(['PR.VIEW', 'PR.CREATE', 'PR.APPROVE', 'PO.VIEW', 'PO.CREATE', 'PRODUCT.VIEW', 'WAREHOUSE.VIEW', 'ROLE.MANAGE']);
    expect([...document.querySelectorAll('.MuiAccordionSummary-content')].map(s => s.querySelector('p')?.textContent))
      .toEqual(['Đề nghị mua hàng', 'Đơn đặt hàng', 'Danh mục', 'Quản trị hệ thống']);
    expect(document.querySelectorAll('.MuiAccordion-root .MuiAccordion-root')).toHaveLength(0);
    // Object group rows only where a module holds several objects.
    expect([...document.querySelectorAll('[data-permission-object]')].map(o => o.textContent)).toEqual(['Hàng hóa', 'Kho']);
  });

  it('counts by status (granted includes missing scope), filters and searches by name or code', async () => {
    await openEditor();
    for (const name of ['Tất cả 8', 'Đã cấp 3', 'Thiếu phạm vi dữ liệu 1', 'Chưa cấp 5']) expect(chip(name)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thiếu phạm vi dữ liệu 1' })).toBeTruthy();
    fireEvent.click(chip('Đã cấp 3'));
    expect(rows()).toEqual(['PR.VIEW', 'PR.APPROVE', 'PRODUCT.VIEW']);
    fireEvent.click(chip('Thiếu phạm vi dữ liệu 1'));
    expect(rows()).toEqual(['PR.APPROVE']);
    expect(document.querySelector('[data-permission-row="PR.APPROVE"]')!.getAttribute('data-missing')).toBe('true');
    fireEvent.click(chip('Chưa cấp 5'));
    expect(rows()).toEqual(['PR.CREATE', 'PO.VIEW', 'PO.CREATE', 'WAREHOUSE.VIEW', 'ROLE.MANAGE']);
    fireEvent.click(chip('Tất cả 8'));
    fireEvent.change(screen.getByPlaceholderText('Tên hoặc mã quyền'), { target: { value: 'po.c' } });
    expect(rows()).toEqual(['PO.CREATE']);
    fireEvent.change(screen.getByPlaceholderText('Tên hoặc mã quyền'), { target: { value: 'kho' } });
    expect(rows()).toEqual(['WAREHOUSE.VIEW']);
  });

  it('tells "no data scope required", "all data" and "not granted" apart', async () => {
    await openEditor('');
    const cell = (code: string) => document.querySelector(`[data-permission-row="${code}"]`)!.lastElementChild!.textContent;
    expect(cell('PRODUCT.VIEW')).toBe('Không yêu cầu phạm vi dữ liệu');
    expect(cell('PR.VIEW')).toBe('Toàn bộ dữ liệu');
    expect(cell('PR.APPROVE')).toBe('Thiếu phạm vi dữ liệu');
    expect(cell('PO.VIEW')).toBe('');
    expect(cell('ROLE.MANAGE')).toBe('Chỉ dành cho vai trò hệ thống ADMIN');
  });

  it('goes to a missing scope through a closed module, a hiding search and a hiding filter', async () => {
    await openEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn tất cả module' }));
    fireEvent.click(chip('Chưa cấp 5'));
    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn tất cả module' }));
    fireEvent.change(screen.getByPlaceholderText('Tên hoặc mã quyền'), { target: { value: 'đơn mua' } });
    expect(rows()).not.toContain('PR.APPROVE');
    fireEvent.click(screen.getByRole('button', { name: 'Đến quyền thiếu phạm vi' }));
    const target = await screen.findByRole('combobox', { name: /Phạm vi dữ liệu.*PR.APPROVE/ });
    await waitFor(() => expect(document.activeElement).toBe(target));
    expect(chip('Thiếu phạm vi dữ liệu 1').getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByPlaceholderText('Tên hoặc mã quyền') as HTMLInputElement).value).toBe('');
    expect(target.closest('.MuiAccordion-root')!.className).toContain('Mui-expanded');
  });

  it('warns about a missing VIEW and grants it only on request, without a scope (D03)', async () => {
    const calls = await openEditor('?mode=edit', { 'PUT /admin/roles/5': () => [204] });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tạo đơn mua hàng (PO.CREATE)' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tạo đề nghị mua hàng (PR.CREATE)' }));
    // PR.VIEW is granted, so only PO.CREATE warns; nothing is granted automatically.
    // The business name leads; the code follows as secondary text.
    expect(screen.getAllByText(/Vai trò chưa có quyền/).map(e => e.textContent)).toEqual(['Vai trò chưa có quyền “Xem đơn mua hàng”.']);
    expect(screen.getAllByText(/Vai trò chưa có quyền/)[0]!.nextElementSibling!.textContent).toBe('PO.VIEW');
    expect((screen.getByRole('checkbox', { name: 'Xem đơn mua hàng (PO.VIEW)' }) as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Cấp quyền xem PO.VIEW' }));
    expect((screen.getByRole('checkbox', { name: 'Xem đơn mua hàng (PO.VIEW)' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByText(/Vai trò chưa có quyền/)).toBeNull();
    // Saving is not blocked by VIEW; it stops only for the missing scopes (PR.APPROVE, PR.CREATE).
    fireEvent.click(within(screen.getByRole('region', { name: 'Thao tác quyết định' })).getByRole('button', { name: 'Lưu vai trò' }));
    expect(screen.getByRole('button', { name: 'Thiếu phạm vi dữ liệu 2' })).toBeTruthy();
    expect(calls.some(call => call.method === 'PUT')).toBe(false);
  });

  it('warns before saving when PO.CREATE lacks PO.VIEW_PRICE and grants it on request (ADR-0020)', async () => {
    const priced = [...catalog, permission('PO.VIEW_PRICE', 'PO', 'Xem giá đơn mua hàng')];
    await openEditor('?mode=edit', { 'GET /admin/permissions': () => [200, priced] });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Xem đơn mua hàng (PO.VIEW)' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tạo đơn mua hàng (PO.CREATE)' }));
    expect(screen.getAllByText(/Vai trò chưa có quyền/).map(e => e.textContent)).toEqual(['Vai trò chưa có quyền “Xem giá đơn mua hàng”.']);
    fireEvent.click(screen.getByRole('button', { name: 'Cấp quyền xem PO.VIEW_PRICE' }));
    expect(screen.queryByText(/Vai trò chưa có quyền/)).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Xem giá đơn mua hàng (PO.VIEW_PRICE)' }));
    expect(screen.getByText('Vai trò chưa có quyền “Xem giá đơn mua hàng”.')).toBeTruthy();
  });

  it('keeps the draft, filter and search across tabs and after a failed save; the payload shape is unchanged', async () => {
    const calls = await openEditor('?mode=edit', { 'PUT /admin/roles/5': () => [500, { detail: 'boom' }] });
    fireEvent.mouseDown(screen.getByRole('combobox', { name: /Phạm vi dữ liệu.*PR.APPROVE/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'Được giao xử lý' }));
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    fireEvent.click(chip('Đã cấp 3'));
    fireEvent.change(screen.getByPlaceholderText('Tên hoặc mã quyền'), { target: { value: 'PR.' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Người dùng' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Phân quyền' }));
    expect(chip('Đã cấp 3').getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByPlaceholderText('Tên hoặc mã quyền') as HTMLInputElement).value).toBe('PR.');
    fireEvent.click(within(screen.getByRole('region', { name: 'Thao tác quyết định' })).getByRole('button', { name: 'Lưu vai trò' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Lưu vai trò' }));
    await waitFor(() => expect(calls.some(call => call.method === 'PUT')).toBe(true));
    expect(calls.find(call => call.method === 'PUT')!.body).toEqual({ name: 'Sales', description: null,
      permissions: ['PR.VIEW', 'PR.APPROVE', 'PRODUCT.VIEW'], scopes: { 'PR.VIEW': ['ALL'], 'PR.APPROVE': ['ASSIGNED'] }, userIds: [7], version: 3 });
    fireEvent.click(await screen.findByRole('button', { name: 'Đã hiểu' }));
    expect(within(screen.getByRole('combobox', { name: /Phạm vi dữ liệu.*PR.APPROVE/ })).getByText('Được giao xử lý')).toBeTruthy();
  });
});

describe('W1 toolbar', () => {
  it('names the module expand/collapse icons and explains them in a tooltip', async () => {
    await openEditor();
    const collapse = screen.getByRole('button', { name: 'Thu gọn tất cả module' });
    fireEvent.click(collapse);
    expect(document.querySelectorAll('.MuiAccordion-root.Mui-expanded')).toHaveLength(0);
    fireEvent.mouseOver(collapse);
    expect((await screen.findByRole('tooltip')).textContent).toBe('Thu gọn tất cả module');
    fireEvent.click(screen.getByRole('button', { name: 'Mở tất cả module' }));
    expect(document.querySelectorAll('.MuiAccordion-root.Mui-expanded')).toHaveLength(4);
    expect(screen.getByPlaceholderText('Tên hoặc mã quyền')).toBeTruthy();
  });
});
