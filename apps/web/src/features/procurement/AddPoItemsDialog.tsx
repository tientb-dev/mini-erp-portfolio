import { useState } from 'react';
import { Box, Stack } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { Trans, useTranslation } from 'react-i18next';
import { api } from '../../services/api-client';
import { DataTable, FilterToolbar, FormDialog } from '../../shared/components';
import { pickerSelectionColumn } from '../../shared/components/PickerSelection';
import { SearchInput } from '../../shared/components/SearchInput';
import { fetchNeeds, matchesNeed, NEEDS_KEY, needColumns, PurchaseNeed } from './purchase-needs';

/**
 * PO3 "Thêm hàng" (po0-ba-specification §2): needs of the PO's supplier and currency only, without the lines already on
 * the PO; no grouping and no supplier change here. The caller adds the picked rows at their remaining quantity.
 */
export function AddPoItemsDialog({ supplierId, supplierName, currencyId, currencyCode, excluded, poId, onClose, onConfirm }: {
  supplierId: number; supplierName: string; currencyId: number; currencyCode: string; excluded: number[]; poId?: number;
  onClose: () => void; onConfirm: (rows: PurchaseNeed[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState(new Set<number>());
  const [page, setPage] = useState({ page: 0, pageSize: 25 });
  const needs = useQuery({
    queryKey: poId ? [...NEEDS_KEY, 'po', poId] : NEEDS_KEY,
    queryFn: ({ signal }) => poId ? api<PurchaseNeed[]>(`/purchase-needs?excludePurchaseOrderId=${poId}`, { signal }) : fetchNeeds(),
  });
  const keyword = search.trim().toLocaleLowerCase();
  const eligible = (needs.data ?? []).filter(row => row.supplierId === supplierId && row.currencyId === currencyId
    && !excluded.includes(row.id));
  const rows = eligible.filter(row => matchesNeed(row, keyword));
  const selected = eligible.filter(row => picked.has(row.id));
  const loading = needs.isPending || needs.isFetching;
  const hiddenSelection = selected.length - rows.filter(row => picked.has(row.id)).length;
  const allColumns = needColumns(t, i18n.language);
  const columns = ['prNumber', 'partNumber', 'productName', 'remaining', 'unitPrice', 'requiredDate', 'uom',
    'itemType', 'brandName', 'quantity', 'allocated', 'requirementDescription']
    .map(field => allColumns.find(column => column.field === field)!);
  const change = (items: PurchaseNeed[], checked: boolean) => setPicked(previous => {
    const next = new Set(previous);
    for (const item of items) { if (checked) next.add(item.id); else next.delete(item.id); }
    return next;
  });
  // B7: the PO's supplier and currency scope the list; shown read-only under the title (they are changed on the PO, not here).
  const context = <Trans i18nKey="po.addItemsScope" values={{ supplier: supplierName, currency: currencyCode }}
    components={{ b: <Box component="strong" sx={{ color: 'text.primary', fontWeight: 600, overflowWrap: 'anywhere' }} /> }} />;
  return <FormDialog title={t('needs.addItems')} description={context} width={1600} submitAction="add" submitLabel={t('needs.addCount', { count: selected.length })}
    constrainContent canSubmit={needs.isSuccess && selected.length > 0 && !loading} pending={false} error={needs.error}
    footerAside={needs.isError ? undefined : hiddenSelection > 0
      ? t('po.addItemsSelectedOutsideSearch', { count: selected.length, hidden: hiddenSelection })
      : t('needs.selected', { count: selected.length })}
    onClose={onClose} onSubmit={() => onConfirm(selected)}>
    <Stack spacing={1} sx={{ minHeight: 0, '& > :first-child': { flexShrink: 0 } }}>
      <FilterToolbar refreshing={loading} onRefresh={() => { setSearch(''); setPage(model => ({ ...model, page: 0 })); void needs.refetch(); }}>
        <SearchInput label={t('master.search')} placeholder={t('needs.searchPlaceholder')} value={search}
          onChange={value => { setSearch(value); setPage(model => ({ ...model, page: 0 })); }} sx={{ flex: '1 1 240px' }} />
      </FilterToolbar>
      <DataTable rows={rows} loading={loading} error={needs.error} maxHeight="100%" paginationModel={page} onPaginationModelChange={setPage}
        emptyHint={t(keyword && eligible.length ? 'po.addItemsNoMatch' : 'po.addItemsNone')} getRowClassName={({ id }) => picked.has(Number(id)) ? 'common-grid-selected' : ''}
        columns={[pickerSelectionColumn<PurchaseNeed>(row => picked.has(row.id), change, row => `${row.prNumber} ${row.partNumber}`, loading),
          ...columns]} />
    </Stack>
  </FormDialog>;
}
