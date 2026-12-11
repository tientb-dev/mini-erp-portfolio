import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Button, CircularProgress, Paper, Stack, Typography, useMediaQuery } from '@mui/material';
import RestartAlt from '@mui/icons-material/RestartAlt';
import { readColumnWidths, writeColumnWidths } from '../utils/column-widths';
import { fillMedia, tokens } from '../../config/theme';
import { GridText } from './GridText';
import { documentScrollbar } from './ScrollTable';
import { DataGrid, GridColDef, DataGridProps, GridValidRowModel } from '@mui/x-data-grid';

/**
 * Standard data table: 44px rows from the theme, bordered surface, localized empty state with a hint.
 * `fill` (inside a fill page, e.g. ListPageLayout fill): on fill screens the grid keeps its natural height for a few
 * rows and, with many, takes the remaining height and scrolls its rows under sticky headers; elsewhere it grows with
 * its rows and the main area scrolls.
 * Loading (pass the query's `isFetching`): a light overlay with a spinner over the previous rows (kept underneath, no
 * empty state, no layout jump) and pagination locked until the request settles.
 * `error`: the rows are cleared and the table says the data could not be loaded (the page shows the API detail).
 */
export function DataTable<R extends GridValidRowModel>({ emptyHint, fill, error, height, maxHeight, columns, tableId, ...props }: DataGridProps<R> & {
  emptyHint?: string; fill?: boolean; error?: unknown; maxHeight?: string; height?: string;
  /** List tables (AO3.2 F24/F29): stable id; column widths the user drags are kept per account and table, with a reset. */
  tableId?: string;
}) {
  const { t } = useTranslation();
  const filling = useMediaQuery(fillMedia.replace('@media ', '')) && Boolean(fill);
  const bounded = filling || Boolean(height || maxHeight);
  const hasActions = columns.at(-1)?.field === 'actions';
  const [widths, setWidths] = useState(() => tableId ? readColumnWidths(tableId) : {});
  const [gridKey, setGridKey] = useState(0);
  const customized = Object.keys(widths).length > 0;
  const displayColumns = useMemo(() => columns.map((given): GridColDef<R> => {
    // A user width replaces the default width and any flex (flex would stretch it back).
    // A flex column (long text) keeps its declared width as the floor: wide screens share the spare room, narrow ones scroll.
    const column = widths[given.field] ? { ...given, width: widths[given.field], flex: undefined }
      : given.flex ? { ...given, minWidth: given.minWidth ?? given.width } : given;
    if (column.field === 'actions' && hasActions) return { ...column, cellClassName: 'common-grid-actions', headerClassName: ['common-grid-actions', column.headerClassName].filter(Boolean).join(' ') };
    if (column.renderCell || (column.type && !['string', 'number'].includes(column.type))) return column;
    return {
      ...column,
      renderCell: params => <GridText value={String(params.formattedValue ?? params.value ?? '')} tabIndex={params.tabIndex} />,
    };
  }), [columns, hasActions, widths]);
  const saveWidth = (field: string, width: number) => {
    const next = { ...widths, [field]: Math.round(width) };
    setWidths(next);
    if (tableId) writeColumnWidths(tableId, next);
  };
  const resetWidths = () => { setWidths({}); if (tableId) writeColumnWidths(tableId, undefined); setGridKey(k => k + 1); };
  const loading = Boolean(props.loading);
  const failed = Boolean(error) && !loading;
  const onPage = props.onPaginationModelChange;
  // Keep the last known total on error: a 0 rowCount would make the grid jump back to page 1 by itself.
  const lastRowCount = useRef(props.rowCount);
  if (!failed && props.rowCount !== undefined) lastRowCount.current = props.rowCount;
  // While loading, pagination keeps describing the rows on screen; it moves to the new page together with its data.
  const shownModel = useRef(props.paginationModel);
  if (!loading) shownModel.current = props.paginationModel;
  // An auto-sized grid can shrink before MUI updates the measured overlay height after the last row disappears.
  const messageHeight = height ? '100%' : 'min(100%, var(--DataGrid-overlayHeight, calc(var(--height) * 2)))';
  const message = (
    <Stack sx={{ height: messageHeight, alignItems: 'center', justifyContent: 'center', px: 2, py: 1, textAlign: 'center' }}>
      <Typography variant="body2" color={failed ? 'error' : 'text.secondary'}>{failed ? t('common.loadFailed') : emptyHint ?? t('common.empty')}</Typography>
    </Stack>
  );
  return (
    <Paper data-fill-grow={fill ? '' : undefined}
      sx={{ position: 'relative', overflow: 'hidden', ...(height && { width: '100%', minWidth: 0, height }), '& .MuiDataGrid-root': { border: 0 }, ...(bounded && { display: 'flex', flexDirection: 'column', flex: '0 1 auto', minHeight: 0, maxHeight }) }}>
      <DataGrid key={gridKey}
        autoHeight={!bounded}
        columns={displayColumns}
        columnBufferPx={hasActions ? columns.reduce((width, column) => width + Math.max(column.width ?? 100, column.minWidth ?? 0), 0) : undefined}
        disableRowSelectionOnClick
        disableColumnMenu
        // COMMON-LIST-001: a classic, always visible horizontal scrollbar (OS overlay scrollbars only show on hover).
        scrollbarSize={12}
        pageSizeOptions={[25, 50, 100]}
        initialState={{ pagination: { paginationModel: { pageSize: 25 } } }}
        slots={{
          noRowsOverlay: () => message,
          noResultsOverlay: () => message,
          // The grid stays in loading mode (no empty state) but draws nothing; the veil below covers the rows area.
          loadingOverlay: () => null,
        }}
        {...props}
        getRowClassName={params => [params.indexRelativeToCurrentPage % 2 ? 'common-grid-even' : '', props.getRowClassName?.(params)].join(' ')}
        // The caller's sx is merged after the table's own, never replacing it (overlay tint, pagination lock).
        sx={[
          {
            '& .MuiDataGrid-row': {
              '--grid-row-bg': tokens.surface,
              bgcolor: 'var(--grid-row-bg)',
              '&.common-grid-even': { '--grid-row-bg': tokens.gridEven },
              '&:hover': { '--grid-row-bg': tokens.gridHover, bgcolor: 'var(--grid-row-bg)' },
              '&.Mui-selected, &.common-grid-selected': {
                '--grid-row-bg': tokens.gridSelected, bgcolor: 'var(--grid-row-bg)',
                '&:hover': { '--grid-row-bg': tokens.gridSelectedHover },
              },
            },
            '& .MuiDataGrid-scrollbar': documentScrollbar,
            '& .common-picker-check': { display: 'flex', alignItems: 'center', justifyContent: 'center', p: 0, textOverflow: 'clip' },
            '& .MuiDataGrid-cell--textRight, & .MuiDataGrid-columnHeader--alignRight': { fontVariantNumeric: 'tabular-nums' },
            '& .common-grid-actions': { position: 'sticky', right: 0, zIndex: 2, bgcolor: 'var(--grid-row-bg, #fff)', borderLeft: 1, borderColor: tokens.gridSeparator },
            '& .MuiDataGrid-columnHeader.common-grid-actions': { zIndex: 4, bgcolor: tokens.gridHeader },
            // COMMON-ROW-ACTION-001: 'Thao tác' fits the fixed 72px column.
            '& .MuiDataGrid-columnHeader.common-row-actions': { px: 0.5 },
          },
          loading && { '& .MuiTablePagination-root': { pointerEvents: 'none', opacity: 0.6 } },
          ...(Array.isArray(props.sx) ? props.sx : [props.sx]),
        ]}
        rows={failed ? [] : props.rows}
        rowCount={props.rowCount === undefined ? undefined : lastRowCount.current}
        paginationModel={props.paginationModel && shownModel.current}
        // Locked while a page is loading (keyboard included), so clicks cannot queue up page changes.
        onPaginationModelChange={onPage && ((m, d) => { if (!loading) onPage(m, d); })}
        onColumnWidthChange={(params, event, details) => { if (tableId) saveWidth(params.colDef.field, params.width); props.onColumnWidthChange?.(params, event, details); }}
      />
      {loading && (
        // Previous rows stay visible under a light veil between the column headers (40px) and the pagination footer.
        <Box role="progressbar" aria-label={t('common.loading')}
          sx={{ position: 'absolute', left: 0, right: 0, top: 40, bottom: props.hideFooter ? 0 : 52, zIndex: 3,
            display: 'grid', placeItems: 'center', bgcolor: 'rgba(255, 255, 255, 0.6)' }}>
          <CircularProgress size={32} thickness={4} disableShrink />
        </Box>
      )}
      {tableId && customized && !props.hideFooter && (
        // Left side of the pagination footer, which list tables leave empty.
        <Button size="small" startIcon={<RestartAlt fontSize="small" />} onClick={resetWidths}
          sx={{ position: 'absolute', left: 8, bottom: 10, zIndex: 3, color: 'text.secondary' }}>{t('common.resetColumnWidths')}</Button>
      )}
    </Paper>
  );
}
