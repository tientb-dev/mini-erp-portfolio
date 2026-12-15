import { Fragment, ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MenuItem, Stack, TextField } from '@mui/material';
import { tokens } from '../../config/theme';
import { ActionButton } from './ActionButton';

/** A non-field control in a toolbar (switch, count, text actions): as tall as an input and centered on it (COMMON-LIST-TOOLBAR-001). */
export function FilterToolbarItem({ children }: { children: ReactNode }) {
  return <Stack direction="row" sx={{ height: tokens.control, alignItems: 'center', gap: 1, flexShrink: 0 }}>{children}</Stack>;
}

/** Related filters that read together (a date range): they wrap as one unit, never split over two rows (COM2.3 F02). */
export function FilterToolbarGroup({ children }: { children: ReactNode }) {
  return <Stack direction="row" sx={{ gap: 1.5, alignItems: 'flex-end', flexShrink: 0 }}>{children}</Stack>;
}

/**
 * Status/progress filter (COMMON-LIST-TOOLBAR-001, COM2.3 UAT-F01): the selected value and every option render the same
 * badge as the DataTable column (`renderStatus` = that column's chip); "Tất cả" stays plain text and means no filter.
 */
export function StatusFilterSelect({ label, value, values, renderStatus, onChange, width = 170 }: {
  label: string; value: string; values: readonly string[]; renderStatus: (status: string) => ReactNode;
  onChange: (value: string) => void; width?: number;
}) {
  const { t } = useTranslation();
  return <TextField select size="small" label={label} value={value || 'all'} sx={{ width, flexShrink: 0 }}
    onChange={e => onChange(e.target.value === 'all' ? '' : e.target.value)}>
    <MenuItem value="all">{t('common.all')}</MenuItem>
    {values.map(status => <MenuItem key={status} value={status}>{renderStatus(status)}</MenuItem>)}
  </TextField>;
}

/**
 * Standard list filter row (COMMON-LIST-002): the feature's search + filter controls, then "Làm mới" right after the
 * last control with the same gap (never pushed to the far edge) and wrapping with them. Làm mới is always available;
 * it is disabled only while that refresh runs. The caller resets keyword, filters, sort and page (keeping the page size)
 * and queries the server again, also when everything is already at its default.
 */
export function FilterToolbar({ onRefresh, refreshing, children }: {
  onRefresh?: () => void; refreshing?: boolean; children: ReactNode;
}) {
  const { t } = useTranslation();
  // Làm mới remounts the controls, so text typed but not applied (e.g. a half-typed date) is cleared too (F2-09).
  const [resets, setResets] = useState(0);
  return (
    <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1.5, alignItems: 'flex-end',
      '& .MuiOutlinedInput-root': { minHeight: tokens.control, height: tokens.control },
      '& .MuiOutlinedInput-input': { py: 0 } }}>
      <Fragment key={resets}>{children}</Fragment>
      {onRefresh && <ActionButton action="refresh" onClick={() => { setResets(n => n + 1); onRefresh(); }} disabled={refreshing}
        sx={{ flexShrink: 0, height: tokens.control }}>{t('common.refresh')}</ActionButton>}
    </Stack>
  );
}
