import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import '../../config/i18n';
import { FilterToolbar } from '../components/FilterToolbar';
import { useListParams } from './list-params';

// COMMON-LIST-003 (COM2.3): the shared list state on the URL.
function setup(url: string, options?: Parameters<typeof useListParams>[0]) {
  let location = '';
  function Where() { location = useLocation().search; return null; }
  const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[url]}>{children}<Where /></MemoryRouter>;
  const hook = renderHook(() => useListParams(options), { wrapper });
  return { ...hook, location: () => location };
}

describe('useListParams', () => {
  it('reads values outside the allowed set as empty and an unknown sort as none', () => {
    const { result } = setup('/l?status=OPEN&warehouseId=x&from=2026-01-02&sort=hack&dir=up&page=abc&size=7', { sorts: ['name'] });
    expect(result.current.get('status', ['DRAFT'])).toBe('');
    expect(result.current.get('warehouseId', /^\d+$/)).toBe('');
    expect(result.current.get('from', /^\d{4}-\d{2}-\d{2}$/)).toBe('2026-01-02');
    expect(result.current.sort).toBe('');
    expect(result.current.sortModel).toEqual([]);
    expect(result.current.paginationModel).toEqual({ page: 0, pageSize: 25 });
  });

  it('keeps sortModel and paginationModel stable across renders and shows the default sort', () => {
    const { result, rerender } = setup('/l?page=2', { sorts: ['createdAt', 'name'], defaultSort: { field: 'createdAt', dir: 'desc' } });
    const { sortModel, paginationModel } = result.current;
    rerender();
    expect(result.current.sortModel).toBe(sortModel);
    expect(result.current.paginationModel).toBe(paginationModel);
    expect(sortModel).toEqual([{ field: 'createdAt', sort: 'desc' }]);
  });

  it('writes sort and filters back to page 1 and keeps the default sort off the URL', () => {
    const { result, location } = setup('/l?page=3&size=50', { sorts: ['createdAt', 'name'], defaultSort: { field: 'createdAt', dir: 'desc' } });
    act(() => result.current.onSort('name', 'asc'));
    expect(location()).toBe('?size=50&sort=name&dir=asc');
    act(() => result.current.onSort('createdAt', 'desc'));
    expect(location()).toBe('?size=50');
    act(() => result.current.onPage({ page: 1, pageSize: 50 }));
    expect(location()).toBe('?size=50&page=2');
    act(() => result.current.filter('status', 'DRAFT'));
    expect(location()).toBe('?size=50&status=DRAFT');
  });

  it('counts filters but not paging or drill-down context', () => {
    expect(setup('/l?page=2&size=50&productId=4', { context: ['productId'] }).result.current.filtered).toBe(false);
    expect(setup('/l?eligibleFor=GR').result.current.filtered).toBe(true);
  });

  it('Làm mới loads once: refetch at the defaults, otherwise a new URL keeping the page size and the context', () => {
    const refetch = vi.fn();
    const atDefault = setup('/l?size=50');
    act(() => atDefault.result.current.refresh(refetch));
    expect(refetch).toHaveBeenCalledTimes(1);

    const filtered = setup('/l?size=50&status=DRAFT&q=x&productId=4');
    act(() => filtered.result.current.refresh(refetch, { productId: '4' }));
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(filtered.location()).toBe('?productId=4&size=50');
  });
});

describe('FilterToolbar', () => {
  it('Làm mới clears text typed but not applied by remounting the controls (F2-09)', () => {
    const onRefresh = vi.fn();
    render(<FilterToolbar onRefresh={onRefresh}><input aria-label="Từ ngày" defaultValue="" /></FilterToolbar>);
    fireEvent.change(screen.getByRole('textbox', { name: 'Từ ngày' }), { target: { value: '12/1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Từ ngày' }).value).toBe('');
  });
});
