import { useTranslation } from 'react-i18next';
import { Button, Checkbox, FormControlLabel, MenuItem, TextField } from '@mui/material';
import AddOutlined from '@mui/icons-material/AddOutlined';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { GridColDef } from '@mui/x-data-grid';
import { ApprovalStatusChip, DataTable, FilterToolbar, GridText, ListPageLayout, PageBreadcrumbs, rowActionColumn } from '../../shared/components';
import { SearchInput } from '../../shared/components/SearchInput';
import { fmtDay } from '../../shared/utils/format';
import { useListParams } from '../../shared/utils/list-params';
import { useServerList } from '../../shared/utils/server-list';
import { useMe } from '../identity';
import { GiCreatePage } from './GiCreatePage';
import { GiDetailView } from './GiDetailView';
import type { GiRow } from './types';

const statuses = ['DRAFT', 'WAITING_FOR_APPROVE', 'APPROVED', 'REJECTED', 'CANCELED'];

export function GoodsIssuesPage({ initialId }: { initialId?: number } = {}) {
  const location = useLocation();
  if (initialId === 0) return <GiCreatePage />;
  if (initialId != null) return <GiDetailView id={initialId} backTo={'/goods-issues' + location.search} />;
  return <GiList />;
}

function GiList() {
  const { t } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();
  const { params, get, page, pageSize, filter, onPage, onSort, paginationModel, reset, search, setSearch, applied, searching } = useListParams();
  const mine = get('assignedToMe') === 'true';
  const query = new URLSearchParams({ page: String(page + 1), size: String(pageSize) });
  for (const key of ['assignedToMe', 'status', 'warehouseId', 'sort', 'dir']) if (get(key)) query.set(key, get(key));
  if (applied) query.set('q', applied);
  const list = useServerList<GiRow>('/goods-issues', query);
  const warehouses = (list.data as { warehouses?: { id: number; code: string; name: string }[] } | undefined)?.warehouses ?? [];
  const detailPath = (id: number) => '/goods-issues/' + id + (params.size ? '?' + params : '');
  const columns: GridColDef<GiRow>[] = [
    { field: 'documentNumber', headerName: t('gi.number'), width: 170,
      renderCell: p => <GridText value={p.value} to={detailPath(p.row.id)} tabIndex={p.tabIndex} /> },
    { field: 'approvalStatus', headerName: t('common.status'), width: 135, renderCell: p => <ApprovalStatusChip status={p.value} /> },
    { field: 'girNumber', headerName: t('gi.gir'), width: 170,
      renderCell: p => <GridText value={p.value} to={'/goods-issue-requests/' + p.row.goodsIssueRequestId} tabIndex={p.tabIndex} /> },
    { field: 'warehouseCode', headerName: t('inventory.warehouse'), width: 105 },
    { field: 'createdByName', headerName: t('gr.createdBy'), flex: 1, minWidth: 125 },
    { field: 'assignedApproverName', headerName: t('gr.approver'), flex: 1, minWidth: 125 },
    { field: 'createdAt', headerName: t('gr.createdAt'), width: 110, valueFormatter: fmtDay },
    rowActionColumn<GiRow>(t('common.actions'), row => [
      { key: 'view', label: t('common.viewDetail'), icon: VisibilityOutlined, group: 'view', onClick: () => navigate(detailPath(row.id)) },
    ], row => row.documentNumber),
  ];
  const canCreate = ['GI.CREATE', 'GIR.VIEW'].every(permission => me.data?.permissions.includes(permission));
  return <ListPageLayout fill title={t('nav.goodsIssues')} error={list.error}
    breadcrumbs={<PageBreadcrumbs items={[{ label: t('nav.warehouseOps') }, { label: t('nav.goodsIssues') }]} />}
    actions={canCreate && <Button component={Link} to="/goods-issue-requests?eligibleFor=GI" startIcon={<AddOutlined />} variant="contained">
      {t('gi.create')}
    </Button>}
    toolbar={<FilterToolbar refreshing={list.isFetching} onRefresh={() => { reset(); if (!mine) void list.refetch(); }}>
      <SearchInput label={t('common.search')} placeholder={t('gi.search')} value={search} onChange={setSearch} sx={{ width: 220 }} />
      <TextField select size="small" label={t('common.status')} value={get('status') || 'all'}
        onChange={event => filter('status', event.target.value === 'all' ? '' : event.target.value)} sx={{ width: 145 }}>
        <MenuItem value="all">{t('common.all')}</MenuItem>
        {statuses.map(status => <MenuItem key={status} value={status}>{t('status.' + status)}</MenuItem>)}
      </TextField>
      <TextField select size="small" label={t('inventory.warehouse')} value={get('warehouseId') || 'all'}
        onChange={event => filter('warehouseId', event.target.value === 'all' ? '' : event.target.value)} sx={{ width: 155 }}>
        <MenuItem value="all">{t('common.all')}</MenuItem>
        {get('warehouseId') && !warehouses.some(warehouse => String(warehouse.id) === get('warehouseId')) &&
          <MenuItem value={get('warehouseId')} disabled>—</MenuItem>}
        {warehouses.map(warehouse => <MenuItem key={warehouse.id} value={String(warehouse.id)}>{warehouse.code} · {warehouse.name}</MenuItem>)}
      </TextField>
      <FormControlLabel control={<Checkbox checked={mine} onChange={event => filter('assignedToMe', event.target.checked ? 'true' : '')} />}
        label={t('doc.waitingForMe')} />
    </FilterToolbar>}>
    <DataTable tableId="goodsIssues" rows={list.data?.items ?? []} columns={columns} loading={list.isFetching || searching} error={list.error}
      paginationMode="server" sortingMode="server" rowCount={list.data?.total ?? 0} paginationModel={paginationModel} onPaginationModelChange={onPage}
      sortModel={get('sort') ? [{ field: get('sort'), sort: get('dir') === 'asc' ? 'asc' : 'desc' }] : []}
      onSortModelChange={model => onSort(model[0]?.field, model[0]?.sort ?? undefined)}
      emptyHint={applied || get('status') || get('warehouseId') || mine ? t('common.noResults') : t('gi.empty')}
      onRowClick={(row, event) => { if (!(event.target as HTMLElement).closest('a,button')) navigate(detailPath(Number(row.id))); }} />
  </ListPageLayout>;
}
