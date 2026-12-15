import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { GridSortModel } from '@mui/x-data-grid';

const SIZES = [25, 50, 100];
type Dir = 'asc' | 'desc';

/**
 * Server-paged list state on the URL (FRONTEND COMMON-LIST-003): `q`, `page` (from 1), `size`, `sort`, `dir` and the list's
 * filters. A filter, sort, page or applied search (the keyword settled for 300 ms) is a history entry (`push`), so
 * Back/Forward restore the list; keystrokes are not. Làm mới normalizes the URL with `replace`, keeping the page size.
 * `sorts` are the sortable fields (an unknown `sort` reads as none); `defaultSort` is the server's order, shown on the grid
 * and kept off the URL. `context` keys (drill-down) do not count as filters.
 */
export function useListParams({ sorts, defaultSort, context = [] }: {
  sorts?: readonly string[]; defaultSort?: { field: string; dir: Dir }; context?: readonly string[];
} = {}) {
  const [params, setParams] = useSearchParams();
  // Built from the latest URL, not this render's params: the search debounce fires later and must not restore cleared filters.
  const latest = useRef(params);
  latest.current = params;
  /** A value outside `allowed` (a list or a pattern) reads as empty: the control shows "Tất cả" and the API never gets it. */
  const get = (key: string, allowed?: readonly string[] | RegExp) => {
    const value = params.get(key) ?? '';
    if (!value || !allowed) return value;
    return (Array.isArray(allowed) ? allowed.includes(value) : (allowed as RegExp).test(value)) ? value : '';
  };
  const pageNumber = Number(get('page'));
  const page = Number.isInteger(pageNumber) && pageNumber > 0 && pageNumber <= 1000000 ? pageNumber - 1 : 0;
  const pageSize = SIZES.includes(Number(get('size'))) ? Number(get('size')) : 25;
  const paginationModel = useMemo(() => ({ page, pageSize }), [page, pageSize]);
  const sort = sorts ? get('sort', sorts) : get('sort');
  const dir: Dir = get('dir') === 'asc' ? 'asc' : 'desc';
  const sortField = sort || defaultSort?.field || '';
  const sortDir = sort ? dir : defaultSort?.dir ?? 'desc';
  // Stable reference: a new object each render reads to DataGrid as a sort change and sends it back to page 1.
  const sortModel = useMemo<GridSortModel>(() => sortField ? [{ field: sortField, sort: sortDir }] : [], [sortField, sortDir]);
  const update = (next: Record<string, string>, replace = false) => {
    const p = new URLSearchParams(latest.current);
    for (const [key, value] of Object.entries(next)) if (value) p.set(key, value); else p.delete(key);
    latest.current = p;
    setParams(p, { replace });
  };
  /** A new filter value starts from page 1. */
  const filter = (key: string, value: string) => update({ [key]: value, page: '' });
  const onSort = (field = '', direction = '') => {
    const isDefault = !field || (field === defaultSort?.field && (direction || 'desc') === defaultSort.dir);
    update({ sort: isDefault ? '' : field, dir: isDefault ? '' : direction, page: '' });
  };
  const onPage = (model: { page: number; pageSize: number }) => {
    if (model.page === page && model.pageSize === pageSize) return;
    const size = model.pageSize === 25 ? '' : String(model.pageSize);
    update(model.pageSize === pageSize ? { page: model.page ? String(model.page + 1) : '', size } : { page: '', size });
  };
  const reset = (keep: Record<string, string> = {}) => {
    latest.current = new URLSearchParams({ ...keep, ...(pageSize === 25 ? {} : { size: String(pageSize) }) });
    setParams(latest.current, { replace: true });
  };

  const applied = get('q');
  const [search, setSearch] = useState(applied);
  useEffect(() => {
    const timer = setTimeout(() => { if (search.trim() !== (latest.current.get('q') ?? '')) filter('q', search.trim()); }, 300);
    return () => clearTimeout(timer);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps -- debounced on typing only
  useEffect(() => { if (applied !== search.trim()) setSearch(applied); }, [applied]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The keyword sent to the API; the table shows loading while the box differs from it. */
  const searching = search.trim() !== applied;
  /** A search or filter narrows the list (empty state "Không có chứng từ phù hợp…"); paging and drill-down context do not. */
  const filtered = [...params.keys()].some(key => !['page', 'size', ...context].includes(key));
  /**
   * Làm mới (COMMON-LIST-002): back to the defaults (keeping the page size and `keep`) and load once. An URL already at its
   * defaults does not change the query key, so `refetch` loads it; otherwise the new URL does.
   */
  const refresh = (refetch: () => unknown, keep: Record<string, string> = {}) => {
    const target = new URLSearchParams({ ...keep, ...(pageSize === 25 ? {} : { size: String(pageSize) }) });
    setSearch('');
    if (target.toString() === new URLSearchParams(latest.current).toString()) void refetch();
    else reset(keep);
  };

  return { params, get, page, pageSize, paginationModel, sort, dir, sortModel, filter, onPage, onSort, reset, refresh,
    search, setSearch, applied, searching, filtered };
}
