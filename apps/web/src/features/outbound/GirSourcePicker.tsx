import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { MenuItem, TextField } from '@mui/material';
import type { GridColDef } from '@mui/x-data-grid';
import { api } from '../../services/api-client';
import { DataTable, FilterToolbar, FormDialog, GridText } from '../../shared/components';
import { SearchInput } from '../../shared/components/SearchInput';
import { formatQuantity } from '../../shared/utils/quantity';
import { pickerSelectionColumn } from '../../shared/components/PickerSelection';
import type { PrLineOption } from './types';

export const sourceKey = (line: PrLineOption) => `${line.id}:${line.productId}`;

export function GirSourcePicker({ contract, onClose, category: fixedCategory, exclude, documentId, onPick }: {
  contract: { id: number; documentNumber: string }; onClose: () => void; category?: string; exclude?: Set<string>;
  documentId?: number; onPick?: (items: PrLineOption[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [category, setCategory] = useState(fixedCategory ?? 'SALES_GOODS');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const source = useQuery({ queryKey: ['gir-pr-lines', contract.id, documentId],
    queryFn: () => api<PrLineOption[]>(`/sales-contracts/${contract.id}/gir-pr-lines${documentId ? `?excludeGirId=${documentId}` : ''}`) });
  const rows = (source.data ?? []).filter(row => row.category === category && row.remainingQuantity > 0 && !exclude?.has(sourceKey(row)));
  const selected = rows.filter(row => picked.has(sourceKey(row)));
  const keyword = search.trim().toLocaleLowerCase();
  const visible = rows.filter(row => [row.prNumber, row.partNumber, row.productName, row.contractItemCode, row.contractItem].some(value => value?.toLocaleLowerCase().includes(keyword)));
  const columns: GridColDef<PrLineOption>[] = [
    pickerSelectionColumn(row => picked.has(sourceKey(row)), (selection, checked) => setPicked(current => {
      const next = new Set(current);
      for (const row of selection) {
        if (checked) next.add(sourceKey(row));
        else next.delete(sourceKey(row));
      }
      return next;
    }), row => row.partNumber, source.isFetching),
    { field: 'contractLineNumber', headerName: t('gir.contractItem'), type: 'number', width: 86 },
    { field: 'contractItemCode', headerName: t('gir.contractItemCode'), width: 111 },
    { field: 'contractItem', headerName: t('gir.contractItemName'), flex: 1, minWidth: 116, renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'prNumber', headerName: t('gir.prCode'), width: 156 },
    { field: 'partNumber', headerName: t('product.partNumber'), width: 114 },
    { field: 'productName', headerName: t('product.name'), flex: 1, minWidth: 140, renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'approvedReceiptQuantity', headerName: t('gir.received'), type: 'number', width: 91, valueFormatter: value => value == null ? '' : formatQuantity(value, i18n.language) },
    { field: 'receiptWarehouseCodes', headerName: t('inventory.warehouse'), width: 178, valueGetter: (value?: string[]) => value?.join(', '), renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'remainingQuantity', headerName: t('gir.remainingLabel'), type: 'number', width: 137, valueFormatter: value => formatQuantity(value, i18n.language) },
    { field: 'uom', headerName: t('product.uom'), width: 58 },
  ];
  return <FormDialog title={t('gir.selectLines')} description={contract.documentNumber} width={1272}
    error={source.error} pending={false} canSubmit={selected.length > 0 && !source.isFetching}
    submitAction="confirm" submitLabel={t('prPhase.confirm')} onClose={onClose} footerAside={t('prPhase.selected', { count: selected.length })}
    onSubmit={() => onPick ? onPick(selected) : navigate(`/goods-issue-requests/new?contractId=${contract.id}`, { state: { contract, selected } })}>
    <FilterToolbar refreshing={source.isFetching} onRefresh={() => { setSearch(''); void source.refetch(); }}>
    <SearchInput autoFocus label={t('common.search')} placeholder={t('gir.sourceSearch')} value={search} onChange={setSearch} sx={{ width: 295 }} />
    {!fixedCategory && <TextField size="small" select label={t('pr.category')} value={category} sx={{ width: 145 }} onChange={event => {
      setCategory(event.target.value);
      setPicked(new Set());
    }}>
      {['SALES_GOODS', 'MATERIAL'].map(value => <MenuItem key={value} value={value}>{t(`category.${value}`)}</MenuItem>)}
    </TextField>}
    </FilterToolbar>
    <DataTable rows={visible} getRowId={sourceKey} columns={columns} height="min(42dvh, 360px)" hideFooter loading={source.isLoading}
      emptyHint={t(keyword ? 'common.noResults' : 'gir.noPoDonePr')} />
  </FormDialog>;
}
