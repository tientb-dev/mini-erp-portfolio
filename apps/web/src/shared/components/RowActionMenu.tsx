import { Fragment, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Divider, IconButton, ListItemIcon, ListItemText, Menu, MenuItem, Tooltip } from '@mui/material';
import type { GridColDef, GridValidRowModel } from '@mui/x-data-grid';
import MoreHoriz from '@mui/icons-material/MoreHoriz';
import type { SvgIconComponent } from '@mui/icons-material';

/** Groups in menu order (COMMON-ROW-ACTION-001): Xem chi tiết, Tạo chứng từ kế tiếp, Thu hồi/Hủy. */
export type RowActionGroup = 'view' | 'create' | 'leave';
export interface RowAction {
  key: string; label: string; icon: SvgIconComponent; group: RowActionGroup; onClick: () => void;
  /** Hủy chứng từ: error color. */ destructive?: boolean;
  /** Thu hồi: warning color (COMMON-ACTION-STYLE-001). */ warning?: boolean;
  /** Only while a mutation of the list runs (no double submit); never for missing permission or condition. */ disabled?: boolean;
}
const GROUPS: RowActionGroup[] = ['view', 'create', 'leave'];

/** COMMON-ROW-ACTION-001: one `⋯` menu per document row, available actions only, dividers only between non-empty groups. */
export function RowActionMenu({ documentNumber, actions, tabIndex }: { documentNumber: string; actions: RowAction[]; tabIndex?: number }) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const groups = GROUPS.map(group => actions.filter(action => action.group === group)).filter(items => items.length);
  // Clicks and keys stay in the cell: the grid must not navigate or move focus while the menu is used.
  const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();
  return <>
    {/* Left and non-interactive: a tooltip below would cover the next row's button (browser review INV2.7). */}
    <Tooltip title={t('common.actions')} placement="left" disableInteractive>
      <IconButton size="small" tabIndex={tabIndex} aria-label={t('common.rowActions', { number: documentNumber })} aria-haspopup="menu"
        aria-expanded={Boolean(anchor)} onKeyDown={stop} onClick={(event: MouseEvent<HTMLElement>) => { stop(event); setAnchor(event.currentTarget); }}>
        <MoreHoriz fontSize="small" />
      </IconButton>
    </Tooltip>
    <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)} onClick={stop} onKeyDown={stop}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      slotProps={{ paper: { sx: { minWidth: 184 } } }}>
      {groups.map((items, index) => <Fragment key={items[0].group}>
        {index > 0 && <Divider />}
        {items.map(action => {
          const tone = action.destructive ? { color: 'error.main' } : action.warning ? { color: 'warning.main' } : undefined;
          return <MenuItem key={action.key} disabled={action.disabled} sx={tone}
          onClick={() => { setAnchor(null); action.onClick(); }}>
          <ListItemIcon sx={tone}><action.icon fontSize="small" /></ListItemIcon>
          <ListItemText>{action.label}</ListItemText>
        </MenuItem>;
        })}
      </Fragment>)}
    </Menu>
  </>;
}

/** The "Thao tác" column: last, fixed 72px, always shown, sticky right through DataTable's `common-grid-actions`. */
export function rowActionColumn<R extends GridValidRowModel>(headerName: string, actions: (row: R) => RowAction[],
  documentNumber: (row: R) => string): GridColDef<R> {
  return {
    field: 'actions', headerName, width: 72, minWidth: 72, maxWidth: 72, resizable: false, sortable: false, filterable: false,
    disableColumnMenu: true, align: 'center', headerAlign: 'center', cellClassName: 'common-grid-actions', headerClassName: 'common-row-actions',
    renderCell: p => <RowActionMenu documentNumber={documentNumber(p.row)} actions={actions(p.row)} tabIndex={p.tabIndex} />,
  };
}
