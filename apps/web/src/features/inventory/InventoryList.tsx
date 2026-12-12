import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Chip, MenuItem, Stack, Tab, Tabs, TextField } from '@mui/material';
import FilterList from '@mui/icons-material/FilterList';
import { useNavigate } from 'react-router-dom';
import type { GridColDef, GridSortModel, GridValidRowModel } from '@mui/x-data-grid';
import { useTranslation } from 'react-i18next';
import { api } from '../../services/api-client';
import { DataTable, FilterToolbar, FilterToolbarItem, ListPageLayout } from '../../shared/components';
import { PersonPickerField, useSelectedPerson } from '../../shared/components/PeoplePicker';
import { SearchInput } from '../../shared/components/SearchInput';
import { DocumentDatePicker } from '../../shared/components/DocumentDatePicker';
import { formatDocumentDate, parseDocumentDate } from '../../shared/utils/document-date';
import { useListParams } from '../../shared/utils/list-params';
import { formatQuantity } from '../../shared/utils/quantity';
import { useMe } from '../identity';

type Option = { id: number; label: string };
type InventoryResponse<Row> = { items: Row[]; total: number; canViewPrice?: boolean };
type LotContext = { label: { warehouseId: number; productId: number; goodsReceiptNumber: string } | null };
const noRows: never[] = [];
const sourceFilters = ['sourceSalesContractId', 'ownerUserId', 'goodsReceiptId'] as const;
const historyFilters = ['warehouseId', 'productId', 'lotId', 'movementType', 'from', 'to'];
const isDocumentDate = (value: string) => parseDocumentDate(formatDocumentDate(value, 'vi'), 'vi') === value;

function SourceFilter({ field, path, id, expanded, onChange }: {
  field: (typeof sourceFilters)[number]; path: string; id: string; expanded: boolean; onChange: (id: string) => void;
}) {
  const { t } = useTranslation();
  const label = t(`lots.filter.${field}`);
  const placeholder = t(`inventory.sourceSearch.${field}`);
  const selected = useSelectedPerson(path, id, true);
  const name = selected.data?.name;
  if (!expanded) return id ? <Chip size="small" label={`${label} · ${name ?? '#' + id}`} onDelete={() => onChange('')} /> : null;
  return <PersonPickerField path={path} label={label} placeholder={placeholder} id={id} name={name} onChange={onChange} />;
}

export function quantityColumn<Row extends GridValidRowModel>(field: string, headerName: string, locale: string): GridColDef<Row> {
  return {
    field, headerName, width: 100, align: 'right', headerAlign: 'right', type: 'number',
    valueFormatter: value => formatQuantity(value, locale),
  };
}

export function InventoryList<Row extends GridValidRowModel>({
  path, tableId, lots = false, history = false, serials = false, searchHint, emptyHint, columns, priceColumn, priceColumnIndex = columns.length,
}: {
  path: string; tableId: string; lots?: boolean; history?: boolean; serials?: boolean; searchHint: string; emptyHint: string;
  columns: GridColDef<Row>[]; priceColumn?: GridColDef<Row>; priceColumnIndex?: number;
}) {
  const { t } = useTranslation();
  const me = useMe();
  const canReadPrice = Boolean(me.data?.permissions.includes('INVENTORY.VIEW_PRICE'));
  const authKey = [me.data?.id, me.data?.warehouseIds, me.data?.permissions];
  const state = useListParams();
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);
  const warehouseId = state.get('warehouseId');
  const productId = lots || history || serials ? state.get('productId') : '';
  const lotId = lots || history || serials ? state.get('lotId') : '';
  const serialId = history && serials ? state.get('serialId') : '';
  const filterSerialStatus = serials && !history;
  const statusParam = state.get('serialStatus');
  const serialStatus = filterSerialStatus && (statusParam === 'IN_STOCK' || statusParam === 'RESERVED') ? statusParam : '';
  const filters = history ? [...historyFilters, ...(serials ? ['serialId'] : [])]
    : lots ? ['warehouseId', 'productId', 'lotId', ...sourceFilters]
    : serials ? ['warehouseId', 'productId', 'lotId'] : ['warehouseId'];
  const from = history ? state.get('from') : '';
  const to = history ? state.get('to') : '';
  const invalidFrom = Boolean(from && !isDocumentDate(from));
  const invalidTo = Boolean(to && !isDocumentDate(to));
  const invalidRange = Boolean(from && to && from > to && !invalidFrom && !invalidTo);
  const invalidDates = invalidFrom || invalidTo || invalidRange;
  const sourceContext = new URLSearchParams();
  if (warehouseId) sourceContext.set('warehouseId', warehouseId);
  if (productId) sourceContext.set('productId', productId);
  const sort = columns.find(column => column.sortable !== false && column.field === state.get('sort'))?.field;
  const direction = state.get('dir') === 'desc' ? 'desc' : 'asc';
  const sortModel = useMemo<GridSortModel>(() => sort ? [{ field: sort, sort: direction }] : [], [sort, direction]);
  const query = new URLSearchParams({ page: String(state.page + 1), size: String(state.pageSize) });
  if (serials && history) query.set('view', 'serials');
  for (const key of filters) {
    if (state.get(key)) query.set(key, state.get(key));
  }
  if (state.applied) query.set('q', state.applied);
  if (serialStatus) query.set('serialStatus', serialStatus);
  if (sort) {
    query.set('sort', sort);
    query.set('dir', direction);
  }

  const list = useQuery({
    queryKey: [path, tableId, ...authKey, String(query)],
    queryFn: ({ signal }) => api<InventoryResponse<Row>>(path + '?' + query, { signal }),
    enabled: Boolean(me.data) && !state.searching && !invalidDates,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === tableId &&
      JSON.stringify(previousQuery.queryKey.slice(2, -1)) === JSON.stringify(authKey) ? previous : undefined,
  });
  const optionsPath = '/inventories/filter-options';
  const options = useQuery({
    queryKey: [optionsPath, ...authKey], enabled: Boolean(me.data),
    queryFn: ({ signal }) => api<Record<string, Option[]>>(optionsPath, { signal }),
  });
  const lotContext = useQuery({
    queryKey: ['/inventories/lots/context', ...authKey, lotId],
    enabled: Boolean(me.data) && /^\d+$/.test(lotId),
    queryFn: ({ signal }) => api<LotContext>('/inventories/lots/context?' + new URLSearchParams({ lotId }), { signal }),
  });
  const scopedLot = lotContext.data?.label;
  const lotReceiptNumber = scopedLot &&
    (!warehouseId || Number(warehouseId) === scopedLot.warehouseId) &&
    (!productId || Number(productId) === scopedLot.productId) ? scopedLot.goodsReceiptNumber : undefined;
  const visibleColumns = priceColumn && canReadPrice && list.data?.canViewPrice
    ? [...columns.slice(0, priceColumnIndex), priceColumn, ...columns.slice(priceColumnIndex)]
    : columns;

  const warehouseOptions = options.data?.warehouseId ?? [];
  const activeSources = sourceFilters.filter(field => state.get(field)).length;
  const switchView = (next: string) => {
    const params = new URLSearchParams(state.params);
    if (next === 'lots' || next === 'serials') params.set('view', next);
    else params.delete('view');
    for (const key of ['page', 'sort', 'dir']) params.delete(key);
    if (next !== 'serials') {
      params.delete('serialId');
      params.delete('serialStatus');
    }
    if (next === 'summary' && !history) {
      params.delete('productId');
      params.delete('lotId');
    }
    navigate({ search: params.toString() });
  };
  const firstRow = list.isPlaceholderData ? undefined : list.data?.items[0];
  const sourceControls = sourceFilters.map(field => <SourceFilter key={field}
    field={field} expanded={expanded} id={state.get(field)} onChange={id => state.filter(field, id)}
    path={`/inventories/lots/filter-options?field=${field}&${sourceContext}`} />);
  return <ListPageLayout fill title={t(history ? 'nav.inventoryTransactions' : 'nav.inventory')} error={list.error ?? options.error}
    toolbar={<Stack spacing={1.5}>
    <Tabs value={serials ? 'serials' : lots ? 'lots' : 'summary'} onChange={(_, value) => switchView(value)}
      aria-label={t(history ? 'nav.inventoryTransactions' : 'nav.inventory')}>
      <Tab label={t(history ? 'inventory.history.byMovement' : 'inventory.summary')} value="summary" />
      {!history && <Tab label={t('inventory.byLot')} value="lots" />}
      <Tab label={t('inventory.bySerial')} value="serials" />
    </Tabs>
    <FilterToolbar refreshing={list.isFetching || options.isFetching} onRefresh={() => {
      void options.refetch();
      if (lotId && lotContext.isEnabled) void lotContext.refetch();
      const alreadyDefault = history ? !filters.some(key => state.get(key)) : !activeSources && (!warehouseId || productId);
      if (!state.applied && !sort && !serialStatus && state.page === 0 && alreadyDefault) void list.refetch();
      state.setSearch('');
      state.reset(history ? (serials ? { view: 'serials' } : {})
        : lots || serials ? { view: serials ? 'serials' : 'lots',
          ...(productId ? Object.fromEntries(sourceContext) : {}), ...(lotId ? { lotId } : {}) } : {});
    }}>
      <SearchInput label={t('common.search')} placeholder={searchHint} maxLength={200}
        value={state.search} onChange={state.setSearch} sx={{ width: history ? 290 : 390, maxWidth: '100%' }} />
        <TextField select size="small" label={t('inventory.warehouse')} value={warehouseId || 'all'}
          onChange={event => state.filter('warehouseId', event.target.value === 'all' ? '' : event.target.value)}
          sx={{ width: history ? 160 : 180 }}>
          <MenuItem value="all">{t('common.all')}</MenuItem>
          {warehouseId && !warehouseOptions.some(option => String(option.id) === warehouseId) && <MenuItem value={warehouseId}>—</MenuItem>}
          {warehouseOptions.map(option => <MenuItem key={option.id} value={String(option.id)}>{option.label}</MenuItem>)}
        </TextField>
        {filterSerialStatus && <TextField select size="small" label={t('inventory.serialStatus')}
          value={serialStatus || 'all'}
          onChange={event => state.filter('serialStatus', event.target.value === 'all' ? '' : event.target.value)}
          sx={{ width: 160 }}>
          <MenuItem value="all">{t('common.all')}</MenuItem>
          <MenuItem value="IN_STOCK">{t('inventory.serialStates.IN_STOCK')}</MenuItem>
          <MenuItem value="RESERVED">{t('inventory.serialStates.RESERVED')}</MenuItem>
        </TextField>}
        {history && <TextField select size="small" label={t('inventory.history.type')}
          value={['IN', 'OUT'].includes(state.get('movementType')) ? state.get('movementType') : 'all'}
          onChange={event => state.filter('movementType', event.target.value === 'all' ? '' : event.target.value)}
          sx={{ width: 118 }}>
          <MenuItem value="all">{t('common.all')}</MenuItem>
          <MenuItem value="IN">{t('inventory.history.IN')}</MenuItem>
          <MenuItem value="OUT">{t('inventory.history.OUT')}</MenuItem>
        </TextField>}
        {history && <DocumentDatePicker id="transactions-from" label={t('inventory.history.from')} value={from} size="small" sx={{ width: 163 }}
          error={invalidFrom} helperText={invalidFrom ? t('common.invalidDate') : undefined}
          onChange={value => state.filter('from', value)} />}
        {history && <DocumentDatePicker id="transactions-to" label={t('inventory.history.to')} value={to} size="small" sx={{ width: 163 }}
          error={invalidTo || invalidRange} helperText={invalidTo ? t('common.invalidDate') : invalidRange ? t('inventory.history.invalidRange') : undefined}
          onChange={value => state.filter('to', value)} />}
        {lots && <FilterToolbarItem><Button size="small" variant="outlined" startIcon={<FilterList />}
          aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
          {t('inventory.moreFilters')}{activeSources > 0 && ` (${activeSources})`}
        </Button></FilterToolbarItem>}
    </FilterToolbar>
    {lots && expanded && <Stack direction="row" useFlexGap spacing={1.5}
      sx={{ flexWrap: 'wrap', '& > *': { flex: '1 1 175px', minWidth: 0 } }}>{sourceControls}</Stack>}
    {(productId || lotId || serialId || (lots && !expanded && activeSources > 0)) && <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap' }} spacing={1}>
      {productId && <Chip size="small" label={`PN · ${firstRow?.partNumber ?? '#' + productId}`}
        aria-label={t('inventory.clearContext')} onDelete={() => state.filter('productId', '')} />}
      {lotId && <Chip size="small" label={lotReceiptNumber
        ? `${t('lots.goodsReceipt')} · ${lotReceiptNumber}` : t('inventory.lotContext')}
        onDelete={() => state.filter('lotId', '')} />}
      {serialId && <Chip size="small" label={`SN · ${firstRow?.serialNumber ?? '#' + serialId}`}
        onDelete={() => state.filter('serialId', '')} />}
      {lots && !expanded && sourceControls}
    </Stack>}
    </Stack>}>
    <DataTable fill tableId={tableId} rows={list.error || invalidDates ? noRows : list.data?.items ?? noRows}
      columns={visibleColumns} error={list.error}
      loading={list.isFetching || state.searching || me.isLoading}
      emptyHint={invalidDates ? t('inventory.history.correctDates') : state.applied || serialStatus || filters.some(key => state.get(key))
        ? t(history ? 'inventory.history.emptyFiltered' : 'inventory.emptyFiltered') : emptyHint}
      paginationMode="server" paginationModel={state.paginationModel} rowCount={invalidDates ? 0 : list.data?.total ?? 0}
      onPaginationModelChange={state.onPage}
      sortingMode="server" sortModel={sortModel} onSortModelChange={value =>
        state.onSort(value[0]?.field, value[0]?.sort ?? '')} />
  </ListPageLayout>;
}
