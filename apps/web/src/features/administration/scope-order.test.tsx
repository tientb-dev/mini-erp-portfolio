import { expect, it } from 'vitest';
import { render } from '@testing-library/react';
import i18n from '../../config/i18n';
import { MODULE_ORDER, SCOPE_ORDER, sortModules, sortScopes } from './scope-order';
import { ScopeChips } from './scope-labels';

it('orders scopes for display (D02) without touching the supportedScopes it was given', () => {
  const supported = ['ALL', 'ORG_UNIT_TREE', 'ASSIGNED', 'ORG_UNIT', 'CREATOR', 'WAREHOUSE', 'RESPONSIBLE'];
  const copy = [...supported];
  expect(sortScopes(supported)).toEqual([...SCOPE_ORDER]);
  expect(supported).toEqual(copy);
  // Only the scopes a permission supports are listed; nothing is added.
  expect(sortScopes(['ORG_UNIT_TREE', 'ALL', 'ASSIGNED'])).toEqual(['ASSIGNED', 'ORG_UNIT_TREE', 'ALL']);
  expect(sortScopes(['ZZ_NEW', 'ALL', 'CREATOR'])).toEqual(['CREATOR', 'ALL', 'ZZ_NEW']);
});

it('orders modules by business flow, independent of codes or the order the API returns (F31)', () => {
  expect(sortModules(['OUTBOUND', 'INVENTORY', 'PO', 'PR', 'MASTER_DATA', 'ADMINISTRATION', 'SALES_CONTRACT', 'DOSSIER', 'INBOUND'])).toEqual([...MODULE_ORDER]);
  expect(sortModules(['NEW_MODULE', 'PR', 'SALES_CONTRACT'])).toEqual(['SALES_CONTRACT', 'PR', 'NEW_MODULE']);
  // Every module the catalog labels has a place in the order.
  expect(Object.keys(i18n.getResource('vi', 'translation', 'roles.modules')).sort()).toEqual([...MODULE_ORDER].sort());
});

it('shows chips in display order and keeps the canonical ALL alone', () => {
  const { unmount } = render(<ScopeChips scopes={['ORG_UNIT_TREE', 'RESPONSIBLE', 'CREATOR']} />);
  expect([...document.querySelectorAll('.MuiChip-label')].map(chip => chip.textContent)).toEqual(['Do mình tạo', 'Do mình phụ trách', 'Đơn vị và cấp dưới']);
  unmount();
  render(<ScopeChips scopes={['CREATOR', 'ALL']} />);
  expect([...document.querySelectorAll('.MuiChip-label')].map(chip => chip.textContent)).toEqual(['Toàn bộ dữ liệu']);
});

// Translated texts only: keys such as `missingGrant` are code, not UI.
const values = (node: unknown): string[] => typeof node === 'string' ? [node] : Object.values(node as object).flatMap(values);

it('uses the approved admin terminology in both languages (D01)', () => {
  const texts = (lng: string) => ['scope', 'roles', 'users', 'orgUnits', 'jobTitles']
    .flatMap(ns => values(i18n.getResource(lng, 'translation', ns)));
  for (const text of texts('vi')) expect(text).not.toMatch(/Grant|Data Scope|\(OR\)|Không phân phạm vi/);
  expect(i18n.getFixedT('vi')('scope.unscoped')).toBe('Không yêu cầu phạm vi dữ liệu');
  expect(i18n.getFixedT('vi')('scope.types.ALL')).toBe('Toàn bộ dữ liệu');
  expect(i18n.getFixedT('vi')('scope.missing')).toBe('Thiếu phạm vi dữ liệu');
  expect(i18n.getFixedT('en')('scope.unscoped')).toBe('No data scope required');
  for (const text of texts('en')) expect(text).not.toMatch(/\(OR\)|Unscoped/);
  // Each scope type has a label and a hint in both languages.
  for (const lng of ['vi', 'en']) for (const scope of SCOPE_ORDER) {
    expect(i18n.exists(`scope.types.${scope}`, { lng })).toBe(true);
    expect(i18n.exists(`scope.hints.${scope}`, { lng })).toBe(true);
  }
});
