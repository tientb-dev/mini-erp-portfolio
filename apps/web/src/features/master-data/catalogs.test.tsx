import { fireEvent, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { me, mockApi, wrap } from '../../test/helpers/api';
import { CustomersPage } from '.';
import { CatalogPage } from './CatalogPage';
import { catalogs } from './catalogs';

it.each(Object.values(catalogs))('opens Create, View and direct Edit in the expected layout for $key', async catalog => {
  const path = '/' + catalog.path;
  const entry = { id: 1, code: 'CAD', partNumber: 'CAD', name: 'Fixture', description: 'Fixture description',
    isActive: true, brandId: 1, unitOfMeasureId: 1, rate: '8', exchangeRate: '17000', decimalPlaces: 2 };
  mockApi({ '/auth/me': me([catalog.create, catalog.update]), [path]: [entry],
    '/brands': [entry], '/units-of-measure': [entry] });
  for (const mode of ['new', 'view', 'edit']) {
    const url = path + (mode === 'new' ? '/new' : '/1' + (mode === 'edit' ? '?mode=edit' : ''));
    const screenView = wrap(<CatalogPage catalog={catalog} initialId={mode === 'new' ? 0 : 1} />, url);
    const description = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Mô tả' });
    expect(description.readOnly).toBe(mode === 'view');
    expect(description.value).toBe(mode === 'new' ? '' : entry.description);
    expect(Boolean(screen.queryByRole('dialog'))).toBe(!('fullPage' in catalog));
    screenView.unmount();
  }
});

it('opens a customer copy in the create popup with inherited repeatable fields and no write', async () => {
  const posts = mockApi({ '/auth/me': me(['CUSTOMER.VIEW', 'CUSTOMER.UPDATE', 'CUSTOMER.CREATE']),
    '/customers': [{ id: 7, code: 'BASE', name: 'Fixture customer', description: 'Inherited description', isActive: false }] });
  wrap(<CustomersPage initialId={0} />, '/customers/new?copy=7&q=BASE&status=false');
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByRole<HTMLInputElement>('textbox', { name: /^Mã/ }).value).toBe('');
  expect(dialog.getByRole<HTMLInputElement>('textbox', { name: /^Tên/ }).value).toBe('Fixture customer');
  expect(dialog.getByRole<HTMLTextAreaElement>('textbox', { name: 'Mô tả' }).value).toBe('Inherited description');
  expect(dialog.getByText('Hoạt động')).toBeTruthy();
  expect(dialog.queryByRole('button', { name: /Xóa/ })).toBeNull();
  fireEvent.click(dialog.getByRole('button', { name: 'Hủy bỏ' }));
  expect(posts).toEqual([]);
});
