import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Autocomplete, Button, createFilterOptions, MenuItem, TextField } from '@mui/material';
import Add from '@mui/icons-material/Add';
import type { GridColDef } from '@mui/x-data-grid';
import { ApprovalStatusChip, DataTable, FilterToolbar, GridText, ListPageLayout } from '../../shared/components';
import { DocumentDatePicker } from '../../shared/components/DocumentDatePicker';
import { SearchInput } from '../../shared/components/SearchInput';
import { formatDocumentDate } from '../../shared/utils/document-date';
import { formatDocumentAmount } from '../../shared/utils/document-money';
import { useDebouncedText, useServerList } from '../../shared/utils/server-list';
import { useMe } from '../identity';
import { api } from '../../services/api-client';
import { documentScrollbar } from '../../shared/components/ScrollTable';
import { ReceiptStatusChip } from './ReceiptStatusChip';
import type { DocRow } from './types';

const statuses = ['DRAFT', 'WAITING_FOR_APPROVE', 'WAITING_FOR_CONFIRMATION', 'DONE', 'REJECTED', 'CANCELED'];
const receiptStatuses = ['NOT_RECEIVED', 'PARTIALLY_RECEIVED', 'RECEIVED'];
type FilterOption = { id: number; name: string; code: string };
const filterPath = '/purchase-orders/filter-options';
const filterOptionLabel = (option: FilterOption) => `${option.name} · ${option.code}`;
const searchOptions = createFilterOptions<FilterOption>({ stringify: filterOptionLabel });

export function PoList() {
  const { t, i18n } = useTranslation();
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const [dateReset, setDateReset] = useState(0);
  const get = (key: string) => params.get(key) ?? '';
  const search = get('q');
  const delayedSearch = useDebouncedText(search);
  const debouncing = search !== delayedSearch;
  const options = useQuery({
    queryKey: [filterPath], enabled: Boolean(me.data),
    queryFn: ({ signal }) => api<{ suppliers: FilterOption[]; buyers: FilterOption[] }>(filterPath, { signal }),
  });
  const invalid = Boolean(get('from') && get('to') && get('from') > get('to'));
  const pageNumber = Number(get('page'));
  const page = Number.isInteger(pageNumber) && pageNumber > 0 && pageNumber <= 1000000 ? pageNumber - 1 : 0;
  const size = Number(get('size'));
  const pageSize = [25, 50, 100].includes(size) ? size : 25;
  const paginationModel = useMemo(() => ({ page, pageSize }), [page, pageSize]);
  const query = new URLSearchParams({ page: String(page + 1), size: String(pageSize) });
  for (const key of ['status', 'receipt', 'from', 'to', 'supplierId', 'buyerId']) {
    if (get(key)) query.set(key, get(key));
  }
  if (delayedSearch) query.set('q', delayedSearch);
  const list = useServerList<DocRow>('/purchase-orders/list', query, !invalid && !debouncing && Boolean(me.data));
  function filter(key: string, value: string) {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      next.delete('page');
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  }
  const text = (field: string, label: string, width: number): GridColDef<DocRow> => ({
    field, headerName: t(label), width, valueFormatter: value => value || '—',
    renderCell: p => <GridText value={String(p.formattedValue)} tabIndex={p.tabIndex} />,
  });
  const date = (field: string, label: string): GridColDef<DocRow> => ({
    ...text(field, label, 150), valueFormatter: value => value ? formatDocumentDate(String(value), i18n.language) : '—',
  });
  const columns: GridColDef<DocRow>[] = [
    { ...text('documentNumber', 'po.number', 154), renderCell: p =>
      <GridText value={p.value} to={`/purchase-orders/${p.id}${params.size ? '?' + params : ''}`} tabIndex={p.tabIndex} /> },
    { ...text('supplierName', 'po.supplier', 165), flex: 3 },
    { ...text('supplierContractNumber', 'po.supplierContractNumber', 120), flex: 1 },
    text('createdByName', 'po.buyer', 170),
    date('orderDate', 'po.orderDate'),
    date('expectedDeliveryDate', 'needs.expectedDate'),
    ...(me.data?.permissions.includes('PO.VIEW_PRICE') ? [{ ...text('total', 'prPhase.total', 140), align: 'right' as const, headerAlign: 'right' as const, renderCell: p =>
      formatDocumentAmount(p.value, Number(p.row.currencyDecimalPlaces ?? 0), i18n.language) } satisfies GridColDef<DocRow>,
      text('currencyCode', 'needs.currency', 88)] : []),
    { ...text('receiptStatus', 'po.receiptStatus', 155), renderCell: p => p.value ? <ReceiptStatusChip status={p.value} /> : '—' },
    { ...text('approvalStatus', 'common.status', 148), renderCell: p => <ApprovalStatusChip status={p.value} /> },
    text('handlerName', 'prPhase.handler', 180),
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
  return <ListPageLayout title={t('po.title')} error={invalid ? new Error(t('prPhase.invalidRange')) : list.error ?? options.error}
    actions={me.data?.permissions.includes('PO.CREATE') && <Button component={Link} to="/purchase-needs"
      variant="contained" startIcon={<Add />}>{t('po.create')}</Button>}
    toolbar={<FilterToolbar refreshing={list.isFetching || options.isFetching} onRefresh={() => {
      setDateReset(previous => previous + 1);
      void options.refetch();
      if (!invalid && !debouncing && query.size === 2 && page === 0) void list.refetch();
      setParams(pageSize === 25 ? {} : { size: String(pageSize) }, { replace: true });
    }}>
      <SearchInput label={t('common.search')} placeholder={t('po.search')} maxLength={200}
        value={search} onChange={value => filter('q', value)} sx={{ width: 270 }} />
      {nameFilter('supplierId', options.data?.suppliers, 'po.supplier')}
      {nameFilter('buyerId', options.data?.buyers, 'po.buyer')}
      <TextField select size="small" label={t('common.status')} value={get('status') || 'all'}
        onChange={e => filter('status', e.target.value === 'all' ? '' : e.target.value)} sx={{ width: 155 }}>
        <MenuItem value="all">{t('common.all')}</MenuItem>
        {statuses.map(value => <MenuItem key={value} value={value}>{t(`status.${value}`)}</MenuItem>)}
      </TextField>
      <TextField select size="small" label={t('po.receiptStatus')} value={get('receipt') || 'all'}
        onChange={e => filter('receipt', e.target.value === 'all' ? '' : e.target.value)} sx={{ width: 170 }}>
        <MenuItem value="all">{t('common.all')}</MenuItem>
        {receiptStatuses.map(value => <MenuItem key={value} value={value}>{t(`po.receipt.${value}`)}</MenuItem>)}
      </TextField>
      {(['from', 'to'] as const).map(key => <DocumentDatePicker key={key + dateReset} label={t(`po.${key}`)}
        value={get(key)} error={invalid} onChange={value => filter(key, value)} sx={{ width: 155 }} />)}
    </FilterToolbar>}>
    <DataTable tableId="purchaseOrders" rows={invalid || list.error ? [] : list.data?.items ?? []} columns={columns}
      scrollbarSize={12} sx={{ '& .MuiDataGrid-scrollbar': documentScrollbar }}
      loading={list.isFetching || debouncing} emptyHint={t('po.empty')} disableColumnSorting
      maxHeight="clamp(320px, calc(100dvh - 270px), 760px)" paginationMode="server" paginationModel={paginationModel}
      rowCount={invalid || list.error ? 0 : list.data?.total ?? 0} onPaginationModelChange={model => {
        if (model.page === page && model.pageSize === pageSize) return;
        setParams(previous => {
          const next = new URLSearchParams(previous);
          next.set('page', String(model.page + 1));
          next.set('size', String(model.pageSize));
          return next;
        }, { replace: true });
      }} />
  </ListPageLayout>;
}
