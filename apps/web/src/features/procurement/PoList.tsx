import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Autocomplete, Button, MenuItem, TextField } from '@mui/material';
import Add from '@mui/icons-material/Add';
import { ActionButton } from '../../shared/components/ActionButton';
import type { GridColDef } from '@mui/x-data-grid';
import { ApprovalStatusChip, DataTable, FilterToolbar, GridText, ListPageLayout } from '../../shared/components';
import { DocumentDatePicker } from '../../shared/components/DocumentDatePicker';
import { SearchInput } from '../../shared/components/SearchInput';
import { formatDocumentDate } from '../../shared/utils/document-date';
import { formatDocumentAmount } from '../../shared/utils/document-money';
import { useDebouncedText, useServerList } from '../../shared/utils/server-list';
import { useMe } from '../identity';
import { ReceiptStatusChip } from './DocListPage';
import type { DocRow } from './types';

const statuses = ['DRAFT', 'WAITING_FOR_APPROVE', 'WAITING_FOR_CONFIRMATION', 'DONE', 'REJECTED', 'CANCELED'];
const receiptStatuses = ['NOT_RECEIVED', 'PARTIALLY_RECEIVED', 'RECEIVED'];

export function PoList() {
  const { t, i18n } = useTranslation();
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const [dateReset, setDateReset] = useState(0);
  const get = (key: string) => params.get(key) ?? '';
  const search = get('q');
  const supplier = get('supplier');
  const buyer = get('buyer');
  const delayedSearch = useDebouncedText(search);
  const delayedSupplier = useDebouncedText(supplier);
  const delayedBuyer = useDebouncedText(buyer);
  const debouncing = search !== delayedSearch || supplier !== delayedSupplier || buyer !== delayedBuyer;
  const invalid = Boolean(get('from') && get('to') && get('from') > get('to'));
  const pageNumber = Number(get('page'));
  const page = Number.isInteger(pageNumber) && pageNumber > 0 && pageNumber <= 1000000 ? pageNumber - 1 : 0;
  const size = Number(get('size'));
  const pageSize = [25, 50, 100].includes(size) ? size : 25;
  const paginationModel = useMemo(() => ({ page, pageSize }), [page, pageSize]);
  const query = new URLSearchParams({ page: String(page + 1), size: String(pageSize) });
  for (const key of ['status', 'receipt', 'from', 'to']) {
    if (get(key)) query.set(key, get(key));
  }
  if (delayedSearch) query.set('q', delayedSearch);
  if (delayedSupplier) query.set('supplier', delayedSupplier);
  if (delayedBuyer) query.set('buyer', delayedBuyer);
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
    ...text(field, label, 128), valueFormatter: value => value ? formatDocumentDate(String(value), i18n.language) : '—',
  });
  const columns: GridColDef<DocRow>[] = [
    { ...text('documentNumber', 'po.number', 154), renderCell: p =>
      <GridText value={p.value} to={`/purchase-orders/${p.id}${params.size ? '?' + params : ''}`} tabIndex={p.tabIndex} /> },
    text('supplierName', 'po.supplier', 165),
    text('supplierContractNumber', 'po.supplierContractNumber', 120),
    text('createdByName', 'po.buyer', 140),
    date('orderDate', 'po.orderDate'),
    date('expectedDeliveryDate', 'needs.expectedDate'),
    { ...text('total', 'prPhase.total', 140), align: 'right', headerAlign: 'right', renderCell: p =>
      formatDocumentAmount(p.value, Number(p.row.currencyDecimalPlaces ?? 0), i18n.language) },
    text('currencyCode', 'needs.currency', 88),
    { ...text('receiptStatus', 'po.receiptStatus', 155), renderCell: p => p.value ? <ReceiptStatusChip status={p.value} /> : '—' },
    { ...text('approvalStatus', 'common.status', 148), renderCell: p => <ApprovalStatusChip status={p.value} /> },
    text('handlerName', 'prPhase.handler', 148),
  ];
  const nameFilter = (key: 'supplier' | 'buyer', field: 'supplierName' | 'createdByName', label: string) => {
    const names = [...new Set((list.data?.items ?? []).map(row => String(row[field] ?? '')).filter(Boolean))];
    return <Autocomplete freeSolo forcePopupIcon size="small" options={names} inputValue={get(key)}
      onInputChange={(_event, value, reason) => { if (reason === 'input' || reason === 'clear') filter(key, value); }}
      onChange={(_event, value) => filter(key, value ?? '')}
      renderInput={input => <TextField {...input} label={t(label)} />}
      sx={{ width: 182 }} />;
  };
  return <ListPageLayout title={t('po.title')} error={invalid ? new Error(t('prPhase.invalidRange')) : list.error}
    actions={me.data?.permissions.includes('PO.CREATE') && <Button component={Link} to="/purchase-needs"
      variant="contained" startIcon={<Add />}>{t('po.create')}</Button>}
    toolbar={<FilterToolbar>
      <SearchInput label={t('common.search')} placeholder={t('po.search')} maxLength={200}
        value={search} onChange={value => filter('q', value)} sx={{ width: 315 }} />
      {nameFilter('supplier', 'supplierName', 'po.supplier')}
      {nameFilter('buyer', 'createdByName', 'po.buyer')}
      <TextField select size="small" label={t('common.status')} value={get('status') || 'all'}
        onChange={e => filter('status', e.target.value === 'all' ? '' : e.target.value)} sx={{ width: 175 }}>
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
      <ActionButton action="refresh" onClick={() => {
        setDateReset(previous => previous + 1);
        if (!params.size) void list.refetch();
        setParams({}, { replace: true });
      }}>{t('prPhase.refresh')}</ActionButton>
    </FilterToolbar>}>
    <DataTable tableId="purchaseOrders" rows={invalid || list.error ? [] : list.data?.items ?? []} columns={columns}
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
