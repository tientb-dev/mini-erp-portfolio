import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Dialog, DialogActions, DialogContent, MenuItem, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { GridColDef, GridPaginationModel, GridSortModel } from '@mui/x-data-grid';
import { ActionButton } from './ActionButton';
import { DialogHeading } from './DialogHeading';
import { FilterToolbar } from './FilterToolbar';
import { pickerSelectionColumn } from './PickerSelection';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../services/api-client';
import { SearchInput } from './SearchInput';
import { DataTable, GridText } from './index';
import { useDebouncedText, useServerList } from '../utils/server-list';

export interface PickerProduct {
  id: number; code: string; name: string; description?: string; brandId?: number; brand?: string;
  unitOfMeasureId?: number; uom?: string; isSerialTracked?: boolean; source: 'main' | 'temporary';
}
type Source = PickerProduct['source'];
interface Filters { q: string; brand: string; page: GridPaginationModel; sort: GridSortModel }
const defaults = (): Filters => ({ q: '', brand: '', page: { page: 0, pageSize: 25 }, sort: [{ field: 'code', sort: 'asc' }] });
const keyOf = (source: Source, id: number) => source + ':' + id;

/** Multi-select by default (PR). `single`: one item, picking another replaces it and there is no page checkbox (HĐ quick fill). */
export function ProductPicker({ onClose, onConfirm, single, unitOfMeasureId, excludeProductId }: {
  onClose: () => void; onConfirm: (items: PickerProduct[]) => void; single?: boolean; unitOfMeasureId?: number; excludeProductId?: number;
}) {
  const { t } = useTranslation();
  const [source, setSource] = useState<Source>('main');
  const [filters, setFilters] = useState({ main: defaults(), temporary: defaults() });
  const [picked, setPicked] = useState(new Map<string, PickerProduct>());
  const f = filters[source];
  const q = useDebouncedText(f.q);
  const params = new URLSearchParams({ q, page: String(f.page.page + 1), size: String(f.page.pageSize),
    sort: f.sort[0]?.field ?? 'code', direction: f.sort[0]?.sort ?? 'asc' });
  if (source === 'main' && f.brand) params.set('brandId', f.brand);
  if (unitOfMeasureId !== undefined) params.set('unitOfMeasureId', String(unitOfMeasureId));
  if (excludeProductId !== undefined) params.set('excludeProductId', String(excludeProductId));
  const rows = useServerList<PickerProduct>('/product-picker/' + source, params, q === f.q);
  const brands = useQuery({ queryKey: ['brands','picker'], queryFn: () => api<{id: number; name: string}[]>('/brands?activeOnly=true') });
  const items = rows.isPlaceholderData ? [] : rows.data?.items ?? [];
  const mainCount = [...picked.values()].filter(item => item.source === 'main').length;
  function change(value: Partial<Filters>) { setFilters(previous => ({ ...previous, [source]: { ...previous[source], ...value } })); }
  function select(values: PickerProduct[], checked: boolean) {
    setPicked(previous => {
      const next = single && checked ? new Map<string, PickerProduct>() : new Map(previous);
      for (const item of single && checked ? values.slice(-1) : values) {
        const key = keyOf(source, item.id);
        if (checked) next.set(key, { ...item, source }); else next.delete(key);
      }
      return next;
    });
  }
  const columns: GridColDef<PickerProduct>[] = [
    { ...pickerSelectionColumn<PickerProduct>(row => picked.has(keyOf(source, row.id)), select, row => row.code, rows.isFetching || q !== f.q),
      ...(single && { renderHeader: () => null }) },
    { field: 'code', headerName: t('prPhase.itemCode'), width: 180, renderCell: p => <GridText value={p.row.code} tabIndex={p.tabIndex} /> },
    { field: 'name', headerName: t('product.name'), minWidth: 235, flex: 2 },
    ...(source === 'main' ? [{ field: 'brand', headerName: t('prPhase.brand'), minWidth: 150, flex: 1 }, { field: 'uom', headerName: t('product.uom'), width: 140 }]
      : [{ field: 'description', headerName: t('prPhase.description'), minWidth: 215, flex: 2 }]),
  ];
  return <Dialog open onClose={onClose} aria-labelledby="product-picker-heading" maxWidth={false}
    // AO3.2 F28: the dialog keeps one size across tabs, search, filters and pages; only the table area scrolls.
    slotProps={{ paper: { sx: { width: 1100, maxWidth: '95vw', height: 'min(760px, calc(100dvh - 16px))', m: 1, display: 'flex', flexDirection: 'column' } } }}>
    <DialogHeading id="product-picker-heading" onClose={onClose}>{t('prPhase.picker')}</DialogHeading>
    <DialogContent sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
      {unitOfMeasureId === undefined && <Tabs value={source} onChange={(_, value: Source) => setSource(value)} sx={{ mb: 1, flexShrink: 0 }}>
        <Tab value="main" label={t('prPhase.main')} /><Tab value="temporary" label={t('prPhase.temporary')} />
      </Tabs>}
      <FilterToolbar onRefresh={() => {
        if (JSON.stringify(f) === JSON.stringify(defaults())) void rows.refetch();
        change(defaults());
      }}>
        <SearchInput label={t('common.search')} placeholder={t('searchFields.product')} value={f.q}
          onChange={value => change({ q: value, page: { ...f.page, page: 0 } })} sx={{ flex: '2 1 195px', minWidth: 0 }} />
        {source === 'main' && <TextField select size="small" label={t('prPhase.brand')} value={f.brand}
          onChange={e => change({ brand: e.target.value, page: { ...f.page, page: 0 } })} sx={{ flex: '1 1 125px', minWidth: 0 }}>
          <MenuItem value="">{t('common.all')}</MenuItem>
          {brands.data?.map(b => <MenuItem key={b.id} value={String(b.id)}>{b.name}</MenuItem>)}
        </TextField>}
      </FilterToolbar>
      <Box sx={{ mt: 1.5, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <DataTable columns={columns} rows={items} rowCount={rows.data?.total ?? 0} loading={rows.isFetching || q !== f.q}
          error={rows.error} getRowClassName={({ row }) => picked.has(keyOf(source, row.id)) ? 'common-grid-selected' : ''} height="100%" paginationMode="server" sortingMode="server"
          paginationModel={f.page} sortModel={f.sort} onPaginationModelChange={page => change({ page })}
          onSortModelChange={sort => change({ sort, page: { ...f.page, page: 0 } })} />
      </Box>
    </DialogContent>
    <DialogActions sx={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <Stack direction="row" spacing={2}><Typography sx={{ fontWeight: 700 }}>{t('prPhase.selected', { count: picked.size })}</Typography>
        <Typography color="text.secondary">{mainCount} {t('prPhase.main')} · {picked.size - mainCount} {t('prPhase.temporary')}</Typography></Stack>
      <Stack direction="row" spacing={1}><ActionButton action="cancel" onClick={onClose}>{t('common.cancel')}</ActionButton>
        <ActionButton action="confirm" disabled={!picked.size} onClick={() => onConfirm([...picked.values()])}>
          {t('prPhase.confirm')} ({picked.size})
        </ActionButton></Stack>
    </DialogActions>
  </Dialog>;
}
