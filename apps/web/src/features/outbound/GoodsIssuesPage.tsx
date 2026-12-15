import { useTranslation } from 'react-i18next';
import { Button, Checkbox, FormControlLabel, MenuItem, TextField } from '@mui/material';
import AddOutlined from '@mui/icons-material/AddOutlined';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { GridColDef } from '@mui/x-data-grid';
import { ApprovalStatusChip, DataTable, FilterToolbar, FilterToolbarItem, GridText, StatusFilterSelect, ListPageLayout, rowActionColumn } from '../../shared/components';
import { SearchInput } from '../../shared/components/SearchInput';
import { fmtDay } from '../../shared/utils/format';
import { useListParams } from '../../shared/utils/list-params';
import { useServerList } from '../../shared/utils/server-list';
import { useMe } from '../identity';
import { GiCreatePage } from './GiCreatePage';
import { GiDetailView } from './GiDetailView';
import type { GiRow } from './types';
import { useListLeaveAction } from '../procurement';

const statuses = ['DRAFT', 'WAITING_FOR_APPROVE', 'APPROVED', 'REJECTED', 'CANCELED'];
const SORTS = ['documentNumber', 'approvalStatus', 'girNumber', 'warehouseCode', 'createdByName', 'assignedApproverName', 'createdAt'];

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
  const { params, get, page, pageSize, filter, onPage, onSort, paginationModel, sortModel, sort, dir, refresh, search, setSearch, applied, searching, filtered } =
    useListParams({ sorts: SORTS });
  const mine = get('assignedToMe') === 'true';
  // URL filters (COMMON-LIST-003) and their valid values; anything else reads as no filter.
  const filters = { assignedToMe: get('assignedToMe', ['true']), status: get('status', statuses), warehouseId: get('warehouseId', /^\d+$/) };
  const query = new URLSearchParams({ page: String(page + 1), size: String(pageSize) });
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  if (sort) {
    query.set('sort', sort);
    query.set('dir', dir);
  }
  if (applied) query.set('q', applied);
  const list = useServerList<GiRow>('/goods-issues', query);
  const warehouses = (list.data as { warehouses?: { id: number; code: string; name: string }[] } | undefined)?.warehouses ?? [];
  const detailPath = (id: number) => '/goods-issues/' + id + (params.size ? '?' + params : '');
  const leave = useListLeaveAction({ kind: 'gi', path: 'goods-issues', listKey: '/goods-issues' });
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
      ...leave.actions(row as Parameters<typeof leave.actions>[0]),
    ], row => row.documentNumber),
  ];
  const canCreate = ['GI.CREATE', 'GIR.VIEW'].every(permission => me.data?.permissions.includes(permission));
  return <ListPageLayout fill title={t('nav.goodsIssues')} error={list.error}
    actions={canCreate && <Button component={Link} to="/goods-issue-requests?eligibleFor=GI" startIcon={<AddOutlined />} variant="contained">
      {t('gi.create')}
    </Button>}
    toolbar={<FilterToolbar refreshing={list.isFetching} onRefresh={() => refresh(list.refetch)}>
      <SearchInput label={t('common.search')} placeholder={t('gi.search')} value={search} onChange={setSearch} maxLength={150}
        sx={{ flex: '1 1 240px', maxWidth: 360 }} />
      <StatusFilterSelect label={t('common.status')} value={filters.status} values={statuses} width={170}
        renderStatus={status => <ApprovalStatusChip status={status} />} onChange={value => filter('status', value)} />
      <TextField select size="small" label={t('inventory.warehouse')} value={filters.warehouseId || 'all'}
        onChange={event => filter('warehouseId', event.target.value === 'all' ? '' : event.target.value)} sx={{ width: 200 }}>
        <MenuItem value="all">{t('common.all')}</MenuItem>
        {filters.warehouseId && !warehouses.some(warehouse => String(warehouse.id) === filters.warehouseId) &&
          <MenuItem value={filters.warehouseId} disabled>—</MenuItem>}
        {warehouses.map(warehouse => <MenuItem key={warehouse.id} value={String(warehouse.id)}>{warehouse.code} · {warehouse.name}</MenuItem>)}
      </TextField>
      <FilterToolbarItem><FormControlLabel control={<Checkbox size="small" checked={mine}
        onChange={event => filter('assignedToMe', event.target.checked ? 'true' : '')} />} label={t('doc.waitingForMe')} /></FilterToolbarItem>
    </FilterToolbar>}>
    <DataTable fill tableId="goodsIssues" rows={list.error ? [] : list.data?.items ?? []} columns={columns} loading={list.isFetching || searching} error={list.error}
      paginationMode="server" sortingMode="server" rowCount={list.error ? 0 : list.data?.total ?? 0} paginationModel={paginationModel} onPaginationModelChange={onPage}
      sortModel={sortModel} onSortModelChange={model => onSort(model[0]?.field, model[0]?.sort ?? '')}
      emptyHint={t(filtered ? 'common.emptyFiltered' : 'gi.empty')}
      onRowClick={(row, event) => { if (!(event.target as HTMLElement).closest('a,button')) navigate(detailPath(Number(row.id))); }} />
    {leave.dialogs}
  </ListPageLayout>;
}
