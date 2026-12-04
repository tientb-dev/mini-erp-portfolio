import { useState } from 'react';
import { Radio, Stack } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api, catalogSelectionPath } from '../../services/api-client';
import { DataTable, FilterToolbar, FormDialog } from '../../shared/components';
import { SearchInput } from '../../shared/components/SearchInput';
import type { Entry } from './catalogs';

/** Common Supplier Picker, single selection (PO3 refinement): every active supplier, one radio choice. */
export function SupplierPicker({ onClose, onConfirm }: { onClose: () => void; onConfirm: (entry: Entry) => void }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<Entry>();
  const [page, setPage] = useState({ page: 0, pageSize: 25 });
  const query = useQuery({ queryKey: ['suppliers', 'selection'],
    queryFn: () => api<Entry[]>(catalogSelectionPath('/suppliers')) });
  const available = (query.data ?? []).filter(row => row.isActive);
  const selected = available.find(row => row.id === picked?.id);
  const keyword = search.trim().toLocaleLowerCase();
  const rows = available.filter(row => [row.code ?? '', row.name].some(value => value.toLocaleLowerCase().includes(keyword)));
  return <FormDialog title={t('master.chooseSupplier')} submitAction="confirm" submitLabel={t('common.confirm')}
    canSubmit={Boolean(selected) && !query.isFetching && !query.error} pending={false} error={query.error} pageGuardsNavigation
    onClose={onClose} onSubmit={() => selected && onConfirm(selected)}>
    <Stack spacing={1}>
      <FilterToolbar refreshing={query.isFetching} onRefresh={() => {
        setSearch(''); setPage(model => ({ ...model, page: 0 })); void query.refetch();
      }}>
        <SearchInput label={t('master.search')} placeholder={t('searchFields.codeOrName')} value={search}
          onChange={value => { setSearch(value); setPage(model => ({ ...model, page: 0 })); }} sx={{ flex: '1 1 220px' }} />
      </FilterToolbar>
      <DataTable rows={rows} loading={query.isFetching} maxHeight="min(42dvh, 430px)" paginationModel={page} onPaginationModelChange={setPage}
        getRowClassName={({ id }) => picked?.id === Number(id) ? 'common-grid-selected' : ''}
        onRowClick={({ row }) => setPicked(row as Entry)}
        columns={[
          { field: 'selection', headerName: '', width: 54, sortable: false, filterable: false, resizable: false, disableColumnMenu: true,
            align: 'center', cellClassName: 'common-picker-check',
            renderCell: ({ row, tabIndex }) => <Radio size="small" checked={picked?.id === row.id} disabled={query.isFetching}
              slotProps={{ input: { 'aria-label': row.code, tabIndex } }} onChange={() => setPicked(row)} /> },
          { field: 'code', headerName: t('master.supplierCode'), width: 150 },
          { field: 'name', headerName: t('master.supplierName'), flex: 1, minWidth: 180 },
        ]} />
    </Stack>
  </FormDialog>;
}
