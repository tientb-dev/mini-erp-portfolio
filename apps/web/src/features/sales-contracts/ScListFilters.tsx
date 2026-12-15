import { useTranslation } from 'react-i18next';
import { MenuItem, TextField } from '@mui/material';
import { FilterToolbar, FilterToolbarGroup, StatusFilterSelect } from '../../shared/components';
import { ScStatusChip } from './ScStatusChip';
import { DocumentDatePicker } from '../../shared/components/DocumentDatePicker';
import { SearchInput } from '../../shared/components/SearchInput';
import type { useListParams } from '../../shared/utils/list-params';

type Option = { value: string; label: string };
export const SC_STATUSES = ['DRAFT', 'ACTIVE', 'CANCELED'];
export const SC_DATES = ['contractDateFrom', 'contractDateTo'] as const;
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^\d+$/;

/** One filter select: label above (BA-Q3), "Tất cả" for no value; a value no longer offered shows "—". */
function FilterSelect({ label, value, options, width, onChange }: {
  label: string; value: string; options: Option[]; width: number; onChange: (v: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <TextField select size="small" label={label} value={value || 'all'} onChange={(e) => onChange(e.target.value === 'all' ? '' : e.target.value)}
      sx={{ width: { xs: '100%', sm: width }, flexShrink: 0 }}>
      <MenuItem value="all">{t('common.all')}</MenuItem>
      {value && !options.some(o => o.value === value) && <MenuItem value={value} disabled>—</MenuItem>}
      {options.map((o) => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
    </TextField>
  );
}

/**
 * Search + status/sales/customer filters and the contract date range in the shared FilterToolbar (COMMON-LIST-003); Làm mới
 * resets them, sort and page (keeps the page size). A filter without options (no permission) is hidden.
 */
export function ScListFilters({ state, salesOptions, customerOptions, onRefresh, refreshing, invalidRange }: {
  state: ReturnType<typeof useListParams>; salesOptions?: Option[]; customerOptions?: Option[];
  onRefresh: () => void; refreshing: boolean; invalidRange: boolean;
}) {
  const { t } = useTranslation();
  return (
    <FilterToolbar refreshing={refreshing} onRefresh={onRefresh}>
      <SearchInput label={t('common.search')} value={state.search} onChange={state.setSearch} placeholder={t('scDoc.search')} maxLength={200}
        sx={{ flex: { xs: '1 1 100%', sm: '1 1 240px' }, maxWidth: { sm: 360 } }} />
      <StatusFilterSelect label={t('common.status')} width={170} value={state.get('status', SC_STATUSES)} values={SC_STATUSES}
        renderStatus={(status) => <ScStatusChip status={status} />} onChange={(v) => state.filter('status', v)} />
      {salesOptions && <FilterSelect label={t('sc.responsibleSales')} width={200} value={state.get('responsibleSalesUserId', ID)}
        options={salesOptions} onChange={(v) => state.filter('responsibleSalesUserId', v)} />}
      {customerOptions && <FilterSelect label={t('sc.customer')} width={220} value={state.get('customerId', ID)}
        options={customerOptions} onChange={(v) => state.filter('customerId', v)} />}
      <FilterToolbarGroup>{SC_DATES.map((key) => <DocumentDatePicker key={key} id={`sc-filter-${key}`} label={t(key === 'contractDateFrom' ? 'scDoc.dateFrom' : 'scDoc.dateTo')}
        value={state.get(key, ISO_DATE)} error={invalidRange} onChange={(v) => state.filter(key, v)} sx={{ width: 160 }} />)}</FilterToolbarGroup>
    </FilterToolbar>
  );
}
