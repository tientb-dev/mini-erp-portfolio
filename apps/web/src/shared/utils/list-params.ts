import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

const SIZES = [25, 50, 100];

/**
 * Server-paged list state on the URL (FRONTEND "Danh sách phân trang phía server", 05 I-LST-04): a filter, page or applied
 * search (the keyword settled for 300 ms) is a history entry (`push`), so Back/Forward restore the list; keystrokes are not.
 * `reset` (Làm mới) normalizes the URL with `replace`, keeping the page size. The search box follows Back/Forward.
 */
export function useListParams() {
  const [params, setParams] = useSearchParams();
  // Built from the latest URL, not this render's params: the search debounce fires later and must not restore cleared filters.
  const latest = useRef(params);
  latest.current = params;
  const get = (key: string) => params.get(key) ?? '';
  const pageNumber = Number(get('page'));
  const page = Number.isInteger(pageNumber) && pageNumber > 0 && pageNumber <= 1000000 ? pageNumber - 1 : 0;
  const pageSize = SIZES.includes(Number(get('size'))) ? Number(get('size')) : 25;
  const paginationModel = useMemo(() => ({ page, pageSize }), [page, pageSize]);
  const update = (next: Record<string, string>, replace = false) => {
    const p = new URLSearchParams(latest.current);
    for (const [key, value] of Object.entries(next)) if (value) p.set(key, value); else p.delete(key);
    latest.current = p;
    setParams(p, { replace });
  };
  /** A new filter value starts from page 1. */
  const filter = (key: string, value: string) => update({ [key]: value, page: '' });
  const onSort = (field = '', direction = '') => update({ sort: field, dir: direction, page: '' });
  const onPage = (model: { page: number; pageSize: number }) => {
    if (model.page === page && model.pageSize === pageSize) return;
    update({ page: String(model.page + 1), size: String(model.pageSize) });
  };
  const reset = (context: Record<string, string> = {}) => {
    latest.current = new URLSearchParams({ ...context, ...(pageSize === 25 ? {} : { size: String(pageSize) }) });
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

  return { params, get, page, pageSize, paginationModel, filter, onPage, onSort, reset, search, setSearch, applied, searching };
}
