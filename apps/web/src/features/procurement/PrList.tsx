import { Link, useNavigate } from 'react-router-dom';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox, FormControlLabel, MenuItem, TextField } from '@mui/material';
import Add from '@mui/icons-material/Add';
import { SearchInput } from '../../shared/components/SearchInput';
import { GridColDef } from '@mui/x-data-grid';
import { ApprovalStatusChip, DataTable, FilterToolbar, FilterToolbarGroup, FilterToolbarItem, GridText, StatusFilterSelect, ListPageLayout, rowActionColumn, type RowAction } from '../../shared/components';
import { DocumentDatePicker } from '../../shared/components/DocumentDatePicker';
import { displayDocumentDate } from '../../shared/utils/document-date';
import { useServerList } from '../../shared/utils/server-list';
import { useListParams } from '../../shared/utils/list-params';
import { useMe } from '../identity';
import { DocRow } from './types';
import { useListLeaveAction } from './ListLeaveAction';
import { formatDocumentAmount } from '../../shared/utils/document-money';

const statuses = ['DRAFT','WAITING_FOR_APPROVE','WAITING_FOR_RECEIPT','DONE','REJECTED','CANCELED'];
const categories = ['SALES_GOODS','MATERIAL'];
const SORTS = ['documentNumber', 'name', 'category', 'salesContractNumber', 'customerName', 'requesterName', 'requisitionDate',
  'requiredDate', 'currencyCode', 'approvalStatus', 'assignedApproverName'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** PR list (COMMON-LIST-003): server search/filter/sort/paging, state on the URL through useListParams. */
export function PrList() {
  const { t, i18n } = useTranslation();
  const me = useMe();
  const state = useListParams({ sorts: SORTS });
  const { get, params } = state;
  const from = get('from', ISO_DATE);
  const to = get('to', ISO_DATE);
  const invalid = Boolean(from && to && from > to);
  const query = new URLSearchParams({ page: String(state.page + 1), size: String(state.pageSize) });
  const filters = { category: get('category', categories), status: get('status', statuses), from, to };
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  if (state.applied) query.set('q', state.applied);
  if (get('assignedToMe') === 'true') query.set('assignedToMe', 'true');
  if (state.sort) {
    query.set('sort', state.sort);
    query.set('direction', state.dir);
  }
  const list = useServerList<DocRow>('/purchase-requisitions', query, !invalid && !state.searching && Boolean(me.data));
  const navigate = useNavigate();
  const detailPath = (id: number) => `/purchase-requisitions/${id}${params.size ? '?' + params : ''}`;
  // COMMON-ROW-ACTION-001 (BA-C3-08): Xem chi tiết, then Thu hồi/Hủy from the backend flags of the row.
  const leave = useListLeaveAction({ kind: 'pr', path: 'purchase-requisitions', listKey: '/purchase-requisitions' });
  const actions = (row: DocRow): RowAction[] => [
    { key: 'view', label: t('common.viewDetail'), icon: VisibilityOutlined, group: 'view', onClick: () => navigate(detailPath(row.id)) },
    ...leave.actions(row as Parameters<typeof leave.actions>[0]),
  ];
  const columns: GridColDef<DocRow>[] = [
    { field: 'documentNumber', headerName: t('prPhase.number'), width: 158, renderCell: p =>
      <GridText value={p.value} to={detailPath(Number(p.id))} tabIndex={p.tabIndex} /> },
    { field: 'approvalStatus', headerName: t('common.status'), width: 155, renderCell: p => <ApprovalStatusChip status={p.value} /> },
    { field: 'name', headerName: t('prPhase.name'), width: 170, flex: 2 },
    { field: 'category', headerName: t('pr.category'), width: 100, valueFormatter: v => t(`category.${v}`, { defaultValue: String(v ?? '') }) },
    { field: 'salesContractNumber', headerName: t('gir.salesContract'), width: 155, renderCell: p =>
      <GridText value={p.value} to={`/sales-contracts/${p.row.salesContractId}`} tabIndex={p.tabIndex} /> },
    { field: 'customerName', headerName: t('sc.customer'), width: 150, flex: 1.5 },
    { field: 'requesterName', headerName: t('pr.requester'), width: 140, flex: 1 },
    { field: 'requisitionDate', headerName: t('prPhase.requisitionDate'), width: 120, valueFormatter: value => displayDocumentDate(String(value ?? '')) },
    { field: 'requiredDate', headerName: t('prPhase.requiredDate'), width: 120, valueFormatter: value => displayDocumentDate(String(value ?? '')) },
    ...(me.data?.permissions.includes('PR.VIEW_PRICE') ? [{ field: 'total', headerName: t('prPhase.total'), width: 130, align: 'right' as const, headerAlign: 'right' as const, sortable: false,
      renderCell: p => formatDocumentAmount(p.value, Number(p.row.currencyDecimalPlaces ?? 0), i18n.language) } satisfies GridColDef<DocRow>,
      { field: 'currencyCode', headerName: t('prPhase.currency'), width: 80 }] : []),
    { field: 'assignedApproverName', headerName: t('prPhase.handler'), width: 150, flex: 1 },
    rowActionColumn(t('common.actions'), actions, row => row.documentNumber),
  ];
  const select = (key: 'category', label: string, values: string[], width: number) =>
    <TextField select size="small" label={t(label)} value={filters[key] || 'all'} sx={{ width }}
      onChange={e => state.filter(key, e.target.value === 'all' ? '' : e.target.value)}>
      <MenuItem value="all">{t('common.all')}</MenuItem>
      {values.map(value => <MenuItem key={value} value={value}>{t(`category.${value}`)}</MenuItem>)}
    </TextField>;
  return <ListPageLayout fill title={t('pr.title')} error={invalid ? new Error(t('prPhase.invalidRange')) : list.error}
    actions={me.data?.permissions.includes('PR.CREATE') && <Button component={Link} to={`/purchase-requisitions/new${params.size ? '?' + params : ''}`} variant="contained" startIcon={<Add />}>{t('pr.create')}</Button>}
    toolbar={<FilterToolbar refreshing={list.isFetching} onRefresh={() => state.refresh(list.refetch)}>
      <SearchInput label={t('common.search')} placeholder={t('searchFields.pr')} value={state.search} maxLength={200}
        onChange={state.setSearch} sx={{ flex: '1 1 320px', maxWidth: 400 }} />
      {select('category', 'pr.category', categories, 150)}
      <StatusFilterSelect label={t('common.status')} value={filters.status} values={statuses} width={170}
        renderStatus={status => <ApprovalStatusChip status={status} />} onChange={value => state.filter('status', value)} />
      <FilterToolbarGroup>{(['from', 'to'] as const).map(key => <DocumentDatePicker key={key} label={t(`prPhase.${key}`)} value={filters[key]} error={invalid}
        onChange={value => state.filter(key, value)} sx={{ width: 160 }} />)}</FilterToolbarGroup>
      <FilterToolbarItem><FormControlLabel label={t('prPhase.waiting')} control={<Checkbox size="small" checked={get('assignedToMe') === 'true'}
        onChange={e => state.filter('assignedToMe', e.target.checked ? 'true' : '')} />} /></FilterToolbarItem>
    </FilterToolbar>}>
    <DataTable fill tableId="purchaseRequisitions" rows={invalid || list.error ? [] : list.data?.items ?? []} columns={columns}
      loading={list.isFetching || state.searching} error={list.error}
      rowCount={invalid || list.error ? 0 : list.data?.total ?? 0} emptyHint={t(state.filtered ? 'common.emptyFiltered' : 'pr.empty')}
      paginationMode="server" sortingMode="server" sortingOrder={['asc', 'desc']} paginationModel={state.paginationModel}
      sortModel={state.sortModel} onSortModelChange={model => state.onSort(model[0]?.field, model[0]?.sort ?? '')}
      onPaginationModelChange={state.onPage} />
    {leave.dialogs}
  </ListPageLayout>;
}
