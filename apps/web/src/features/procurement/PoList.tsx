import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Autocomplete, Button, Checkbox, createFilterOptions, FormControlLabel, TextField } from '@mui/material';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import Add from '@mui/icons-material/Add';
import type { GridColDef } from '@mui/x-data-grid';
import { ApprovalStatusChip, DataTable, FilterToolbar, FilterToolbarGroup, FilterToolbarItem, GridText, StatusFilterSelect, ListPageLayout, rowActionColumn, type RowAction } from '../../shared/components';
import { DocumentDatePicker } from '../../shared/components/DocumentDatePicker';
import { SearchInput } from '../../shared/components/SearchInput';
import { displayDocumentDate } from '../../shared/utils/document-date';
import { formatDocumentAmount } from '../../shared/utils/document-money';
import { useServerList } from '../../shared/utils/server-list';
import { useListParams } from '../../shared/utils/list-params';
import { useListLeaveAction } from './ListLeaveAction';
import { useMe } from '../identity';
import { api } from '../../services/api-client';
import { ReceiptStatusChip } from './ReceiptStatusChip';
import type { DocRow } from './types';

const statuses = ['DRAFT', 'WAITING_FOR_APPROVE', 'WAITING_FOR_CONFIRMATION', 'DONE', 'REJECTED', 'CANCELED'];
const receiptStatuses = ['NOT_RECEIVED', 'PARTIALLY_RECEIVED', 'RECEIVED'];
type FilterOption = { id: number; name: string; code: string };
const filterPath = '/purchase-orders/filter-options';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^\d+$/;
// URL filters (COMMON-LIST-003) and their valid values; anything else reads as no filter.
const FILTERS: Record<string, readonly string[] | RegExp> = { status: statuses, receipt: receiptStatuses, from: ISO_DATE, to: ISO_DATE,
  supplierId: ID, buyerId: ID, eligibleFor: ['GRR'] };
const filterOptionLabel = (option: FilterOption) => `${option.name} · ${option.code}`;
const searchOptions = createFilterOptions<FilterOption>({ stringify: filterOptionLabel });

export function PoList() {
  const { t, i18n } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();
  const { get, page, pageSize, paginationModel, filter, onPage, refresh, search, setSearch, applied, searching: debouncing, filtered, params } = useListParams();
  const options = useQuery({
    queryKey: [filterPath], enabled: Boolean(me.data),
    queryFn: ({ signal }) => api<{ suppliers: FilterOption[]; buyers: FilterOption[] }>(filterPath, { signal }),
  });
  const from = get('from', ISO_DATE);
  const to = get('to', ISO_DATE);
  const invalid = Boolean(from && to && from > to);
  const query = new URLSearchParams({ page: String(page + 1), size: String(pageSize) });
  for (const [key, allowed] of Object.entries(FILTERS)) if (get(key, allowed)) query.set(key, get(key, allowed));
  if (applied) query.set('q', applied);
  const list = useServerList<DocRow>('/purchase-orders/list', query, !invalid && !debouncing && Boolean(me.data));
  const detailPath = (id: number) => `/purchase-orders/${id}${params.size ? '?' + params : ''}`;
  const leave = useListLeaveAction({ kind: 'po', path: 'purchase-orders', listKey: '/purchase-orders/list' });
  // COMMON-ROW-ACTION-001: Xem chi tiết · Tạo ĐNNK (GRR-SRC-01 flag, whatever the filters) · Thu hồi, Hủy chứng từ.
  const actions = (row: DocRow): RowAction[] => [
    { key: 'view', label: t('common.viewDetail'), icon: VisibilityOutlined, group: 'view', onClick: () => navigate(detailPath(row.id)) },
    ...(row.canCreateGrr ? [{ key: 'createGrr', label: t('grr.createShort'), icon: Add, group: 'create' as const,
      onClick: () => navigate(`/goods-receipt-requests/new?poId=${row.id}`) }] : []),
    ...leave.actions(row as Parameters<typeof leave.actions>[0]),
  ];
  const text = (field: string, label: string, width: number): GridColDef<DocRow> => ({
    field, headerName: t(label), width, valueFormatter: value => value || '—',
    renderCell: p => <GridText value={String(p.formattedValue)} tabIndex={p.tabIndex} />,
  });
  const date = (field: string, label: string): GridColDef<DocRow> => ({
    ...text(field, label, 150), valueFormatter: value => value ? displayDocumentDate(String(value)) : '—',
  });
  const columns: GridColDef<DocRow>[] = [
    { ...text('documentNumber', 'po.number', 154), renderCell: p =>
      <GridText value={p.value} to={detailPath(p.row.id)} tabIndex={p.tabIndex} /> },
    { ...text('approvalStatus', 'common.status', 148), renderCell: p => <ApprovalStatusChip status={p.value} /> },
    { ...text('receiptStatus', 'po.receiptStatus', 155), renderCell: p => p.value ? <ReceiptStatusChip status={p.value} /> : '—' },
    { ...text('supplierName', 'po.supplier', 165), flex: 2 },
    { ...text('supplierContractNumber', 'po.supplierContractNumber', 120), flex: 1 },
    { ...text('createdByName', 'po.buyer', 170), flex: 1 },
    date('orderDate', 'po.orderDate'),
    date('expectedDeliveryDate', 'needs.expectedDate'),
    ...(me.data?.permissions.includes('PO.VIEW_PRICE') ? [{ ...text('total', 'prPhase.total', 140), align: 'right' as const, headerAlign: 'right' as const, renderCell: p =>
      formatDocumentAmount(p.value, Number(p.row.currencyDecimalPlaces ?? 0), i18n.language) } satisfies GridColDef<DocRow>,
      text('currencyCode', 'needs.currency', 88)] : []),
    { ...text('handlerName', 'prPhase.handler', 180), flex: 1 },
    rowActionColumn(t('common.actions'), actions, row => row.documentNumber),
  ];
  const nameFilter = (key: 'supplierId' | 'buyerId', names: FilterOption[] = [], label: string) => {
    const value = names.find(option => String(option.id) === get(key)) ?? null;
    return <Autocomplete size="small" options={names} loading={options.isFetching}
      value={value} filterOptions={searchOptions} getOptionKey={option => option.id} getOptionLabel={option => option.name}
      renderOption={(props, option) => {
        const { key: optionKey, ...attributes } = props;
        return <li key={optionKey} {...attributes}>{filterOptionLabel(option)}</li>;
      }}
      onChange={(_event, value) => filter(key, value ? String(value.id) : '')}
      loadingText={t('common.loading')} noOptionsText={t('common.empty')}
      clearText={t('common.clearSearch')} openText={t(label)} closeText={t('common.close')}
      renderInput={input => <TextField {...input} label={t(label)} title={value?.name} />}
      sx={{ width: 210, '& .MuiAutocomplete-clearIndicator': { visibility: 'visible' } }} />;
  };
  return <ListPageLayout fill title={t('po.title')} error={invalid ? new Error(t('prPhase.invalidRange')) : list.error ?? options.error}
    actions={me.data?.permissions.includes('PO.CREATE') && <Button component={Link} to="/purchase-needs"
      variant="contained" startIcon={<Add />}>{t('po.create')}</Button>}
    toolbar={<FilterToolbar refreshing={list.isFetching || options.isFetching} onRefresh={() => {
      void options.refetch();
      refresh(list.refetch);
    }}>
      <SearchInput label={t('common.search')} placeholder={t('po.search')} maxLength={200}
        value={search} onChange={setSearch} sx={{ flex: '1 1 240px', maxWidth: 360 }} />
      {nameFilter('supplierId', options.data?.suppliers, 'po.supplier')}
      {nameFilter('buyerId', options.data?.buyers, 'po.buyer')}
      <StatusFilterSelect label={t('common.status')} value={get('status', statuses)} values={statuses} width={170}
        renderStatus={status => <ApprovalStatusChip status={status} />} onChange={value => filter('status', value)} />
      <StatusFilterSelect label={t('po.receiptStatus')} value={get('receipt', receiptStatuses)} values={receiptStatuses} width={190}
        renderStatus={status => <ReceiptStatusChip status={status} />} onChange={value => filter('receipt', value)} />
      <FilterToolbarGroup>{(['from', 'to'] as const).map(key => <DocumentDatePicker key={key} label={t(`po.${key}`)}
        value={key === 'from' ? from : to} error={invalid} onChange={value => filter(key, value)} sx={{ width: 155 }} />)}</FilterToolbarGroup>
      <FilterToolbarItem><FormControlLabel label={t('po.eligibleForGrr')} control={<Checkbox size="small" checked={get('eligibleFor') === 'GRR'}
        onChange={e => filter('eligibleFor', e.target.checked ? 'GRR' : '')} />} /></FilterToolbarItem>
    </FilterToolbar>}>
    <DataTable tableId="purchaseOrders" rows={invalid || list.error ? [] : list.data?.items ?? []} columns={columns}
      loading={list.isFetching || debouncing} emptyHint={t(get('eligibleFor') ? 'po.emptyEligible' : filtered ? 'common.emptyFiltered' : 'po.empty')} disableColumnSorting
      fill paginationMode="server" paginationModel={paginationModel}
      rowCount={invalid || list.error ? 0 : list.data?.total ?? 0} onPaginationModelChange={onPage} />
    {leave.dialogs}
  </ListPageLayout>;
}
