import { useEffect, useState, type ReactNode } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ActionButton } from '../../shared/components/ActionButton';
import { DataTable, GridText } from '../../shared/components';
import { SearchInput } from '../../shared/components/SearchInput';
import { formatQuantity } from '../../shared/utils/quantity';
import { fillMedia } from '../../config/theme';

/** UI-F01: a column of the allocation workspace on fill screens; only its `data-fill-grow` table shrinks and scrolls. */
export const fillColumn = { [fillMedia]: { minHeight: 0, '& > :not([data-fill-grow])': { flexShrink: 0 } } };

export interface GiAllocationLine {
  id: number;
  requestLineNumber: number;
  prNumber?: string | null;
  partNumber: string;
  productName: string;
  quantity: string;
  uom: string;
  isSerialTracked: boolean;
  allocated: number;
  invalid?: boolean;
}

export function GiAllocationWorkspace<T extends GiAllocationLine>({ lines, renderDetail, focusLine }: {
  lines: T[];
  renderDetail: (line: T) => ReactNode;
  focusLine?: { id: number };
}) {
  const { t, i18n } = useTranslation();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number>();
  const [page, setPage] = useState({ page: 0, pageSize: 25 });
  useEffect(() => {
    if (!focusLine) return;
    setSearch('');
    setSelectedId(focusLine.id);
    setPage(previous => ({ ...previous, page: Math.max(0, Math.floor(lines.findIndex(line => line.id === focusLine.id) / previous.pageSize)) }));
    // A new action requests focus. Typing must not trigger another jump.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusLine]);
  const keyword = search.trim().toLocaleLowerCase();
  const rows = lines.filter(line => [line.partNumber, line.productName, line.prNumber, String(line.requestLineNumber)]
    .some(value => value?.toLocaleLowerCase().includes(keyword)));
  const selected = rows.find(line => line.id === selectedId) ?? rows[0];
  const complete = (line: T) => !line.invalid && Math.round(line.allocated * 100) === Math.round(Number(line.quantity) * 100);
  const unfinished = lines.find(line => line.invalid) ?? lines.find(line => !complete(line));
  const quantity = (value: number | string) => formatQuantity(value, i18n.language);
  return <Box data-fill-grow sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'minmax(300px, 2fr) minmax(0, 3fr)' },
    // Fill screens: as tall as its content, at most the panel; each column's table then scrolls inside (FRONTEND §11).
    [fillMedia]: { flex: '0 1 auto', minHeight: 0, gridTemplateRows: { md: 'minmax(0, 1fr)' } } }}>
    <Stack spacing={1} sx={{ minWidth: 0, ...fillColumn }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <Typography variant="subtitle2">{t('gi.allocationProgress', { count: lines.filter(complete).length, total: lines.length })}</Typography>
        {unfinished && <ActionButton action="confirm" size="small" variant="outlined" onClick={() => {
          setSearch('');
          setSelectedId(unfinished.id);
          setPage(previous => ({ ...previous, page: Math.floor(lines.indexOf(unfinished) / previous.pageSize) }));
        }}>
          {t('gi.nextAllocation')}
        </ActionButton>}
      </Stack>
      <SearchInput label={t('common.search')} placeholder={t('gir.sourceSearch')} value={search} onChange={value => {
        setSearch(value);
        setPage(previous => ({ ...previous, page: 0 }));
      }} />
      <DataTable rows={rows} fill rowHeight={55}
        paginationModel={page} onPaginationModelChange={setPage}
        emptyHint={keyword ? t('common.noResults') : t('gi.noAllocationLines')}
        getRowClassName={({ id }) => id === selected?.id ? 'common-grid-selected' : ''}
        columns={[
          { field: 'productName', headerName: t('gir.goods'), flex: 1, minWidth: 180, sortable: false,
            renderCell: ({ row, tabIndex }) => <Stack sx={{ justifyContent: 'center', minWidth: 0, height: '100%', lineHeight: 1.4 }}>
              <GridText value={row.partNumber + ' · ' + row.productName} tabIndex={tabIndex} onActivate={() => setSelectedId(row.id)} />
              <Typography noWrap variant="caption" color="text.secondary">
                #{row.requestLineNumber}{row.prNumber && ' · ' + row.prNumber} · {row.isSerialTracked ? 'SN' : t('gi.lots')}
              </Typography>
            </Stack> },
          { field: 'allocated', headerName: t('gi.allocated'), width: 118, align: 'right', headerAlign: 'right', sortable: false,
            renderCell: ({ row }) => <Typography variant="body2" color={complete(row) ? 'success.main' : row.invalid ? 'error.main' : 'text.secondary'}
              sx={{ alignSelf: 'center', minWidth: 0, whiteSpace: 'normal', overflowWrap: 'anywhere', fontVariantNumeric: 'tabular-nums' }}>
              {quantity(row.allocated)}/{quantity(row.quantity)} {row.uom}
            </Typography> },
        ]} onRowClick={({ row }) => setSelectedId(row.id)} />
    </Stack>
    {selected && <Stack key={selected.id} spacing={1.25} sx={{ minWidth: 0, ...fillColumn }}>
      <Typography variant="subtitle2">#{selected.requestLineNumber} · {selected.partNumber} · {selected.productName}</Typography>
      {selected.prNumber && <Typography variant="body2" color="text.secondary">{t('gir.prCode')} {selected.prNumber}</Typography>}
      {renderDetail(selected)}
    </Stack>}
  </Box>;
}
