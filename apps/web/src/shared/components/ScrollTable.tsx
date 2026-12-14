import { ReactNode, Ref } from 'react';
import { Box, Table, TableCell, TableContainer, TableRow, Typography } from '@mui/material';
import { fillMedia, tokens } from '../../config/theme';

export const documentScrollbar = {
  '&::-webkit-scrollbar': { width: 12, height: 12 },
  '&::-webkit-scrollbar-track': { backgroundColor: '#E8EEF5' },
  '&::-webkit-scrollbar-thumb': { backgroundColor: '#77869A', border: '2px solid #E8EEF5', borderRadius: 6 },
  '@supports not selector(::-webkit-scrollbar)': { scrollbarColor: '#77869A #E8EEF5' },
};

/**
 * Data table of a document detail (items, materials, serials): sticky column headers, horizontal scroll inside its own
 * box, natural height for a few rows. On fill screens it is the region that shrinks and scrolls vertically, so the page
 * header, tabs and footer stay put; elsewhere the main area scrolls as a whole.
 */
/** `containerRef`: the scroll container, for a virtualized body (UAT-06). Always its own stacking context, so sticky header and
 * column cells (z-index 1–3) never paint over the page's sticky footer (INV5.1a UI04). */
export function ScrollTable({ label, minWidth, children, maxHeight, columnWidths, stickyLeftWidth, stickyRightWidth, visibleScrollbar, containerRef }: { label: string; minWidth?: number; children: ReactNode; maxHeight?: string; columnWidths?: (number | string | undefined)[]; stickyLeftWidth?: number; stickyRightWidth?: number; visibleScrollbar?: boolean; containerRef?: Ref<HTMLDivElement> }) {
  const width = columnWidths?.reduce<number>((total, column) => total + (typeof column === 'number' ? column : 0), 0);
  return (
    <TableContainer ref={containerRef} data-fill-grow tabIndex={visibleScrollbar ? 0 : undefined} role={visibleScrollbar ? 'region' : undefined}
      aria-label={visibleScrollbar ? label : undefined} sx={{ overflow: 'auto', maxHeight, containerType: 'inline-size', isolation: 'isolate',
      ...(visibleScrollbar && documentScrollbar),
      scrollPaddingLeft: stickyLeftWidth, scrollPaddingRight: stickyRightWidth ?? (stickyLeftWidth ? 96 : undefined), scrollPaddingTop: stickyLeftWidth ? 44 : undefined,
      [fillMedia]: { flex: '0 1 auto', minHeight: 0 } }}>
      <Table stickyHeader size="small" aria-label={label} sx={{
        minWidth: minWidth ?? width,
        '& thead th:not(:last-of-type)': { borderRight: '1px solid', borderRightColor: tokens.gridSeparator },
        '& tbody tr': {
          height: columnWidths ? 44 : undefined,
          '--grid-row-bg': tokens.surface,
          bgcolor: 'var(--grid-row-bg)',
          '&:nth-of-type(even)': { '--grid-row-bg': tokens.gridEven },
          '&:hover': { '--grid-row-bg': tokens.gridHover },
          '&.Mui-selected': {
            '--grid-row-bg': tokens.gridSelected, bgcolor: 'var(--grid-row-bg)',
            '&:hover': { '--grid-row-bg': tokens.gridSelectedHover, bgcolor: 'var(--grid-row-bg)' },
          },
          '& > td, & > th': { borderBottomColor: tokens.gridSeparator },
        },
        ...(columnWidths && {
          tableLayout: 'fixed',
          '& td': { paddingBlock: '6px', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' },
          '& th': { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
          ...(stickyLeftWidth && { '& th, & td': { paddingInline: '8px' } }),
          '& [data-grid-left]': { position: 'sticky', zIndex: 1, bgcolor: 'var(--grid-row-bg, #fff)' },
          '& thead [data-grid-left]': { zIndex: 3, bgcolor: tokens.gridHeader },
          '& [data-grid-actions]': { position: 'sticky', right: 0, zIndex: 1, bgcolor: 'var(--grid-row-bg, #fff)', borderLeft: 1, borderColor: tokens.gridSeparator },
          '& thead [data-grid-actions]': { zIndex: 3, bgcolor: tokens.gridHeader },
          '& .MuiTableCell-alignRight': { fontVariantNumeric: 'tabular-nums' },
        }),
      }}>
        {columnWidths && <colgroup>{columnWidths.map((column, index) => <col key={index} style={{ width: column }} />)}</colgroup>}
        {children}
      </Table>
    </TableContainer>
  );
}

/** Empty row of a ScrollTable, centred in the visible part of the box however wide the table scrolls (UAT R13; DataTable alike). */
export function ScrollTableEmpty({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return <TableRow><TableCell colSpan={colSpan} sx={{ p: 0, '&&': { overflow: 'visible' } }}>
    <Box sx={{ position: 'sticky', left: 0, width: '100cqw', py: 3, px: 2, boxSizing: 'border-box', textAlign: 'center', whiteSpace: 'normal' }}>
      <Typography variant="body2" color="text.secondary">{children}</Typography>
    </Box>
  </TableCell></TableRow>;
}
