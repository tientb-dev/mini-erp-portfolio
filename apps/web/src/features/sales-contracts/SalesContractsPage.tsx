import { MouseEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link as RouterLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, Stack, Tooltip, Typography, useMediaQuery } from '@mui/material';
import { GridColDef, GridSortModel } from '@mui/x-data-grid';
import { api } from '../../services/api-client';
import { DataTable, GridText, ListPageLayout, PageBreadcrumbs, rowActionColumn } from '../../shared/components';
import AddOutlined from '@mui/icons-material/AddOutlined';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import { GirSourcePicker } from '../outbound/GirSourcePicker';
import { ActionButton } from '../../shared/components/ActionButton';
import { pagePath } from '../../shared/navigation';
import { displayDocumentDate } from '../../shared/utils/document-date';
import { fmtDate, fmtDay } from '../../shared/utils/format';
import { useMe } from '../identity';
import { ScEditor } from './ScEditor';
import { ScListFilters } from './ScListFilters';
import { ScStatusChip } from './ScStatusChip';
import { rememberListSearch, ScRow } from './types';

/** `/sales-contracts` lists, `/sales-contracts/new` creates (`initialId` 0), `/sales-contracts/:id` opens one contract. */
export function SalesContractsPage({ initialId }: { initialId?: number } = {}) {
  return initialId === undefined ? <ScListView /> : <ScEditor id={initialId} />;
}

const PAGE_SIZE = 25;
const SORTS = ['documentNumber', 'contractDate', 'createdAt'];
const toDetail = (id: number) => pagePath('salesContracts', id);

/**
 * COMMON-LIST-001/002: search, filters, date range, sort and page run on the server and live in the URL, so they survive
 * opening a contract and coming back. The row menu includes the outbound source action for eligible users.
 */
function ScListView() {
  const { t } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const latest = useRef(params);
  latest.current = params;
  const [text, setText] = useState(params.get('q') ?? '');
  const narrow = useMediaQuery('(max-width:599.95px)');
  const can = (p: string) => Boolean(me.data?.permissions.includes(p));
  const manage = can('SALES_CONTRACT.CREATE');
  const canIssue = can('GIR.CREATE') && can('GIR.VIEW') && can('PR.VIEW');
  const [issueSource, setIssueSource] = useState<ScRow | null>(null);

  const page = Number(params.get('page') ?? 1);
  const pageSize = Number(params.get('pageSize') ?? PAGE_SIZE);
  const sort = SORTS.includes(params.get('sort') ?? '') ? params.get('sort')! : 'createdAt';
  const order = params.get('order') === 'asc' ? 'asc' : 'desc';
  // Page, sort and filter changes are history entries (Back/Forward walk them); typing in the search box replaces.
  const update = (next: Record<string, string | number | null>, replace = false) => {
    // Built from the latest URL, not this render's params: the search debounce fires later and must not restore cleared filters.
    const p = new URLSearchParams(latest.current);
    Object.entries(next).forEach(([k, v]) => (v === null || v === '' ? p.delete(k) : p.set(k, String(v))));
    if (!('page' in next)) p.delete('page'); // a new filter starts from page 1
    latest.current = p;
    setParams(p, { replace });
  };
  useEffect(() => { rememberListSearch(location.search); }, [location.search]);
  useEffect(() => {
    const h = setTimeout(() => { if (text.trim() !== (params.get('q') ?? '')) update({ q: text.trim() }, true); }, 300);
    return () => clearTimeout(h);
  }, [text]); // debounced on typing only
  const appliedQ = params.get('q') ?? '';
  // Back/Forward (or "Làm mới") change the URL: the search box follows it.
  useEffect(() => { if (appliedQ !== text.trim()) setText(appliedQ); }, [appliedQ]);

  const from = params.get('contractDateFrom');
  const to = params.get('contractDateTo');
  const invalidRange = Boolean(from && to && from > to);
  const query = new URLSearchParams(params);
  query.set('page', String(page));
  query.set('pageSize', String(pageSize));
  const list = useQuery({
    queryKey: ['scs', query.toString()],
    queryFn: () => api<{ items: ScRow[]; total: number }>(`/sales-contracts?${query}`),
    placeholderData: keepPreviousData, enabled: !invalidRange,
  });
  // Filter options: candidates need SALES_CONTRACT.VIEW and customers CUSTOMER.VIEW; a filter without options is hidden.
  const salesUsers = useQuery({ queryKey: ['sc-responsible-sales-filter'], queryFn: () => api<{ id: number; fullName: string }[]>('/sales-contracts/responsible-sales-filter') });
  const customers = useQuery({ queryKey: ['customers'], queryFn: () => api<{ id: number; code: string; name: string }[]>('/customers'), enabled: can('CUSTOMER.VIEW') });

  const stop = (e: MouseEvent) => e.stopPropagation();
  const day = (v: string | null) => (v ? displayDocumentDate(v) : '');
  const columns: GridColDef<ScRow>[] = [
    {
      // On a phone the name moves under the code, so code, name, status fit without scrolling.
      field: 'documentNumber', headerName: t('scDoc.code'), width: 160, ...(narrow ? { flex: 1, minWidth: 140 } : {}),
      renderCell: (p) => (
        <Stack sx={{ justifyContent: 'center', height: '100%', minWidth: 0 }}>
          <Link component={RouterLink} to={toDetail(p.row.id)} onClick={stop} sx={{ fontWeight: 600, lineHeight: 1.4 }}>{p.value}</Link>
          {narrow && <Typography variant="body2" color="text.secondary" noWrap>{p.row.name}</Typography>}
        </Stack>
      ),
    },
    { field: 'externalNumber', headerName: t('scDoc.externalNumber'), width: 180, sortable: false, renderCell: (p) => <GridText value={p.value ?? ''} /> },
    { field: 'name', headerName: t('scDoc.name'), width: 280, flex: 2, sortable: false, renderCell: (p) => <GridText value={p.value} /> },
    { field: 'customerName', headerName: t('sc.customer'), width: 220, flex: 1.5, sortable: false, renderCell: (p) => <GridText value={p.value} /> },
    { field: 'responsibleSalesName', headerName: t('sc.responsibleSales'), width: 160, sortable: false, renderCell: (p) => <GridText value={p.value ?? ''} /> },
    { field: 'contractDate', headerName: t('scDoc.contractDate'), width: 130, valueFormatter: day },
    { field: 'expectedDeliveryDate', headerName: t('scDoc.expectedDeliveryDate'), width: 150, sortable: false, valueFormatter: day },
    { field: 'lineCount', headerName: t('sc.lineCount'), type: 'number', width: 80, sortable: false },
    { field: 'createdAt', headerName: t('scDoc.createdAt'), width: 120, renderCell: (p) => <Tooltip title={fmtDate(p.value)}><span>{fmtDay(p.value)}</span></Tooltip> },
    // Status stays in view on the right (common-grid-actions) and is therefore the last column.
    { field: 'status', headerName: t('common.status'), width: narrow ? 104 : 110, sortable: false, cellClassName: 'common-grid-actions', headerClassName: 'common-grid-actions', renderCell: (p) => <ScStatusChip status={p.value} /> },
    ...(canIssue ? [rowActionColumn<ScRow>(t('common.actions'), row => [
      { key: 'view', label: t('common.viewDetail'), icon: VisibilityOutlined, group: 'view', onClick: () => navigate(toDetail(row.id)) },
      ...(row.status === 'ACTIVE' ? [{ key: 'issue', label: t('gir.issueForContract'), icon: AddOutlined,
        group: 'create' as const, onClick: () => setIssueSource(row) }] : []),
    ], row => row.documentNumber)] : []),
  ];
  // Stable references: DataGrid treats a new sortModel object as a sort change and jumps back to page 1 (server mode).
  const sortModel = useMemo<GridSortModel>(() => [{ field: sort, sort: order }], [sort, order]);
  const paginationModel = useMemo(() => ({ page: page - 1, pageSize }), [page, pageSize]);
  const open = (id: number, target: EventTarget) => {
    if ((target as HTMLElement).closest('a')) return; // the code link handles itself
    navigate(toDetail(id));
  };

  const toolbar = (
    <ScListFilters text={text} onText={setText} params={params} update={update} onRefresh={() => void list.refetch()} refreshing={list.isFetching}
      salesOptions={salesUsers.data?.map((u) => ({ value: String(u.id), label: u.fullName }))}
      customerOptions={customers.data?.map((c) => ({ value: String(c.id), label: `${c.code}: ${c.name}` }))} />
  );
  const error = invalidRange ? new Error(t('scDoc.invalidRange')) : list.error;

  return (<>
    <ListPageLayout fill title={t('nav.salesContracts')} toolbar={toolbar} error={error}
      breadcrumbs={<PageBreadcrumbs items={[{ label: t('nav.sales') }, { label: t('nav.salesContracts') }]} />}
      actions={manage && <ActionButton action="add" onClick={() => navigate(`${pagePath('salesContracts')}/new`)}>{t('sc.create')}</ActionButton>}>
      <DataTable tableId="salesContracts"
        fill rows={error ? [] : list.data?.items ?? []} rowCount={error ? 0 : list.data?.total ?? 0} columns={columns} loading={list.isFetching || list.isPlaceholderData} error={list.error}
        emptyHint={t(manage ? 'scDoc.emptyCreate' : 'sc.empty')}
        paginationMode="server" sortingMode="server" disableColumnFilter
        // All 10 columns stay rendered, so the sticky status column (right) is always present.
        columnBufferPx={2400}
        paginationModel={paginationModel}
        onPaginationModelChange={(m) => update({ page: m.page + 1, pageSize: m.pageSize === PAGE_SIZE ? null : m.pageSize, ...(m.pageSize !== pageSize && { page: null }) })}
        sortModel={sortModel} sortingOrder={['desc', 'asc']}
        onSortModelChange={(m) => update({ sort: SORTS.includes(m[0]?.field ?? '') && m[0]?.field !== 'createdAt' ? m[0].field : null, order: m[0]?.sort === 'asc' ? 'asc' : null })}
        onCellClick={(p, e) => open(Number(p.id), e.target)}
        onCellKeyDown={(p, e) => { if (e.key === 'Enter') open(Number(p.id), e.target); }}
        columnVisibilityModel={narrow ? { externalNumber: false, name: false, customerName: false, responsibleSalesName: false, contractDate: false,
          expectedDeliveryDate: false, lineCount: false, createdAt: false } : undefined}
        rowHeight={narrow ? 60 : undefined}
        sx={{ '& .MuiDataGrid-row': { cursor: 'pointer' } }}
      />
    </ListPageLayout>
      {issueSource && <GirSourcePicker contract={issueSource} onClose={() => setIssueSource(null)} />}
    </>
  );
}
