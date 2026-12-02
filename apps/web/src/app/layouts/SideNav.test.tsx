import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PageKey } from '../routes';
import { readMini, SideNav, writeMini } from './SideNav';

const show = (active: PageKey | null, allowed: PageKey[]) => render(
  <MemoryRouter><SideNav active={active} allowed={(k) => allowed.includes(k)} onNavigate={() => undefined} /></MemoryRouter>,
);
const group = (name: string) => screen.getByRole('button', { name });

describe('SideNav', () => {
  it('shows only allowed children, hides parents without any, and starts with every parent expanded', () => {
    localStorage.clear();
    show(null, ['salesContracts', 'purchaseRequisitions']);
    expect(group('Bán hàng').getAttribute('aria-expanded')).toBe('true');
    expect(group('Mua hàng').getAttribute('aria-expanded')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Kho vận' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Hợp đồng bán' }).getAttribute('href')).toBe('/sales-contracts');
    expect(screen.queryByRole('link', { name: 'Đơn đặt hàng (PO)' })).toBeNull();
  });

  it('collapses each parent independently and remembers it across reloads', () => {
    localStorage.clear();
    const { unmount } = show(null, ['salesContracts', 'purchaseRequisitions']);
    fireEvent.click(group('Mua hàng'));
    expect(group('Mua hàng').getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('link', { name: 'Đề nghị mua hàng (PR)' })).toBeNull();
    expect(group('Bán hàng').getAttribute('aria-expanded')).toBe('true');
    unmount();
    show(null, ['salesContracts', 'purchaseRequisitions']);
    expect(group('Mua hàng').getAttribute('aria-expanded')).toBe('false');
  });

  it('re-opens a collapsed parent when its child is the current page, and marks it', () => {
    localStorage.setItem('mini-erp.nav.collapsed', JSON.stringify(['nav.purchasing']));
    show('purchaseRequisitions', ['salesContracts', 'purchaseRequisitions']);
    expect(group('Mua hàng').getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('link', { name: 'Đề nghị mua hàng (PR)' }).getAttribute('aria-current')).toBe('page');
  });

  it('collapsed (mini) shows every allowed page as an icon link named for screen readers, groups without headers, and a toggle', () => {
    localStorage.setItem('mini-erp.nav.collapsed', JSON.stringify(['nav.purchasing']));
    let toggled = false;
    render(<MemoryRouter><SideNav active="purchaseOrders" allowed={(k) => ['salesContracts', 'purchaseRequisitions', 'purchaseOrders'].includes(k)}
      onNavigate={() => undefined} mini onToggleMini={() => { toggled = true; }} /></MemoryRouter>);
    expect(screen.queryByRole('button', { name: 'Mua hàng' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Đề nghị mua hàng (PR)' }).getAttribute('href')).toBe('/purchase-requisitions');
    expect(screen.getByRole('link', { name: 'Đơn đặt hàng (PO)' }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(screen.getByRole('button', { name: 'Mở rộng menu' }));
    expect(toggled).toBe(true);
  });

  it('remembers the collapsed sidebar; an unknown stored value means expanded', () => {
    writeMini(true);
    expect(readMini()).toBe(true);
    localStorage.setItem('mini-erp.nav.mini', 'x');
    expect(readMini()).toBe(false);
  });
});
