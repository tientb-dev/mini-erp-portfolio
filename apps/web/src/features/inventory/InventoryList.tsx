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
import { useListParams } from '../../shared/utils/list-params';
import { formatQuantity } from '../../shared/utils/quantity';
import { useMe } from '../identity';

type Option = { id: number; label: string };
type InventoryResponse<Row> = { items: Row[]; total: number; canViewPrice: boolean };
const noRows: never[] = [];
const sourceFilters = ['sourceSalesContractId', 'ownerUserId', 'goodsReceiptId'] as const;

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
  path, tableId, lots = false, searchHint, emptyHint, columns, priceColumn, priceColumnIndex = columns.length,
}: {
  path: string; tableId: string; lots?: boolean; searchHint: string; emptyHint: string;
  columns: GridColDef<Row>[]; priceColumn: GridColDef<Row>; priceColumnIndex?: number;
}) {
  const { t } = useTranslation();
  const me = useMe();
  const canReadPrice = Boolean(me.data?.permissions.includes('INVENTORY.VIEW_PRICE'));
  const authKey = [me.data?.id, me.data?.warehouseIds, me.data?.permissions];
  const state = useListParams();
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);
  const warehouseId = state.get('warehouseId');
  const productId = lots ? state.get('productId') : '';
  const filters = lots ? ['warehouseId', 'productId', ...sourceFilters] : ['warehouseId'];
  const sourceContext = new URLSearchParams();
  if (warehouseId) sourceContext.set('warehouseId', warehouseId);
  if (productId) sourceContext.set('productId', productId);
  const sort = columns.find(column => column.sortable !== false && column.field === state.get('sort'))?.field;
  const direction = state.get('dir') === 'desc' ? 'desc' : 'asc';
  const sortModel = useMemo<GridSortModel>(() => sort ? [{ field: sort, sort: direction }] : [], [sort, direction]);
  const query = new URLSearchParams({ page: String(state.page + 1), size: String(state.pageSize) });
  for (const key of filters) {
    if (state.get(key)) query.set(key, state.get(key));
  }
  if (state.applied) query.set('q', state.applied);
  if (sort) {
    query.set('sort', sort);
    query.set('dir', direction);
  }

  const list = useQuery({
    queryKey: [path, ...authKey, String(query)],
    queryFn: ({ signal }) => api<InventoryResponse<Row>>(path + '?' + query, { signal }),
    enabled: Boolean(me.data) && !state.searching,
    placeholderData: (previous, previousQuery) =>
      JSON.stringify(previousQuery?.queryKey.slice(1, -1)) === JSON.stringify(authKey) ? previous : undefined,
  });
  const optionsPath = '/inventories/filter-options';
  const options = useQuery({
    queryKey: [optionsPath, ...authKey], enabled: Boolean(me.data),
    queryFn: ({ signal }) => api<Record<string, Option[]>>(optionsPath, { signal }),
  });
  const visibleColumns = canReadPrice && list.data?.canViewPrice
    ? [...columns.slice(0, priceColumnIndex), priceColumn, ...columns.slice(priceColumnIndex)]
    : columns;

  const warehouseOptions = options.data?.warehouseId ?? [];
  const activeSources = sourceFilters.filter(field => state.get(field)).length;
  const switchView = (next: string) => {
    const params = new URLSearchParams(state.params);
    if (next === 'lots') params.set('view', 'lots');
    else params.delete('view');
    for (const key of ['page', 'sort', 'dir']) params.delete(key);
    navigate({ search: params.toString() });
  };
  const firstRow = list.isPlaceholderData ? undefined : list.data?.items[0];
  const sourceControls = sourceFilters.map(field => <SourceFilter key={field}
    field={field} expanded={expanded} id={state.get(field)} onChange={id => state.filter(field, id)}
    path={`/inventories/lots/filter-options?field=${field}&${sourceContext}`} />);
  return <ListPageLayout fill title={t('nav.inventory')} error={list.error ?? options.error}
    toolbar={<Stack spacing={1.5}>
    <Tabs value={lots ? 'lots' : 'summary'} onChange={(_, value) => switchView(value)} aria-label={t('nav.inventory')}>
      <Tab label={t('inventory.summary')} value="summary" />
      <Tab label={t('inventory.byLot')} value="lots" />
    </Tabs>
    <FilterToolbar refreshing={list.isFetching || options.isFetching} onRefresh={() => {
      void options.refetch();
      if (!state.applied && !sort && state.page === 0 && !activeSources && (!warehouseId || productId)) void list.refetch();
      state.setSearch('');
      state.reset(lots ? { view: 'lots', ...(productId ? Object.fromEntries(sourceContext) : {}) } : {});
    }}>
      <SearchInput label={t('common.search')} placeholder={searchHint} maxLength={200}
        value={state.search} onChange={state.setSearch} sx={{ width: 390, maxWidth: '100%' }} />
        <TextField select size="small" label={t('inventory.warehouse')} value={warehouseId || 'all'}
          onChange={event => state.filter('warehouseId', event.target.value === 'all' ? '' : event.target.value)}
          sx={{ width: 180 }}>
          <MenuItem value="all">{t('common.all')}</MenuItem>
          {warehouseId && !warehouseOptions.some(option => String(option.id) === warehouseId) && <MenuItem value={warehouseId}>—</MenuItem>}
          {warehouseOptions.map(option => <MenuItem key={option.id} value={String(option.id)}>{option.label}</MenuItem>)}
        </TextField>
        {lots && <FilterToolbarItem><Button size="small" variant="outlined" startIcon={<FilterList />}
          aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
          {t('inventory.moreFilters')}{activeSources > 0 && ` (${activeSources})`}
        </Button></FilterToolbarItem>}
    </FilterToolbar>
    {lots && expanded && <Stack direction="row" useFlexGap spacing={1.5}
      sx={{ flexWrap: 'wrap', '& > *': { flex: '1 1 175px', minWidth: 0 } }}>{sourceControls}</Stack>}
    {lots && (productId || (!expanded && activeSources > 0)) && <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap' }} spacing={1}>
      {productId && <Chip size="small" label={`PN · ${firstRow?.partNumber ?? '#' + productId}`}
        aria-label={t('inventory.clearContext')} onDelete={() => state.filter('productId', '')} />}
      {!expanded && sourceControls}
    </Stack>}
    </Stack>}>
    <DataTable fill tableId={tableId} rows={list.error ? noRows : list.data?.items ?? noRows}
      columns={visibleColumns} error={list.error}
      loading={list.isFetching || state.searching || me.isLoading}
      emptyHint={state.applied || filters.some(key => state.get(key)) ? t('inventory.emptyFiltered') : emptyHint}
      paginationMode="server" paginationModel={state.paginationModel} rowCount={list.data?.total ?? 0}
      onPaginationModelChange={state.onPage}
      sortingMode="server" sortModel={sortModel} onSortModelChange={value =>
        state.onSort(value[0]?.field, value[0]?.sort ?? '')} />
  </ListPageLayout>;
}
