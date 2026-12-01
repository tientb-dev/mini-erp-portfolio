import { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, MenuItem, TextField } from '@mui/material';
import { FilterToolbar } from '../../shared/components';
import { DocumentDatePicker } from '../../shared/components/DocumentDatePicker';
import { SearchInput } from '../../shared/components/SearchInput';

type Option = { value: string; label: string };

/**
 * One compact filter control: no label above (the toolbar is not a form); the empty value reads "Tất cả …" and the
 * accessible name is the field name. Width follows the content it holds.
 */
function FilterSelect({ name, empty, value, options, width, onChange }: {
  name: string; empty: string; value: string; options: Option[]; width: number; onChange: (v: string) => void;
}) {
  return (
    <TextField select value={value} onChange={(e) => onChange(e.target.value)} sx={{ width: { xs: '100%', sm: width }, flexShrink: 0 }}
      slotProps={{ select: { displayEmpty: true, SelectDisplayProps: { 'aria-label': name } } }}>
      <MenuItem value="">{empty}</MenuItem>
      {options.map((o) => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
    </TextField>
  );
}

/**
 * Search + status/sales/customer filters and the contract date range in the shared FilterToolbar (it wraps to a second
 * row); Làm mới resets them, sort and page (keeps the page size).
 */
export function ScListFilters({ text, onText, params, update, salesOptions, customerOptions, onRefresh, refreshing }: {
  text: string; onText: (v: string) => void; params: URLSearchParams; update: (next: Record<string, string | null>) => void;
  salesOptions?: Option[]; customerOptions?: Option[]; onRefresh: () => void; refreshing: boolean;
}) {
  const { t } = useTranslation();
  const filters: ReactNode[] = [
    <FilterSelect key="status" name={t('common.status')} empty={t('sc.allStatuses')} width={170} value={params.get('status') ?? ''}
      options={['DRAFT', 'ACTIVE', 'CANCELED'].map((s) => ({ value: s, label: t(`sc.status.${s}`) }))} onChange={(v) => update({ status: v })} />,
  ];
  if (salesOptions) {
    filters.push(<FilterSelect key="sales" name={t('sc.responsibleSales')} empty={t('sc.allSales')} width={200} value={params.get('responsibleSalesUserId') ?? ''}
      options={salesOptions} onChange={(v) => update({ responsibleSalesUserId: v })} />);
  }
  if (customerOptions) {
    filters.push(<FilterSelect key="customer" name={t('sc.customer')} empty={t('sc.allCustomers')} width={240} value={params.get('customerId') ?? ''}
      options={customerOptions} onChange={(v) => update({ customerId: v })} />);
  }
  for (const [key, label] of [['contractDateFrom', 'scDoc.dateFrom'], ['contractDateTo', 'scDoc.dateTo']] as const) {
    filters.push(<Box key={key} sx={{ width: { xs: '100%', sm: 170 }, flexShrink: 0 }}>
      <DocumentDatePicker id={`sc-filter-${key}`} label={t(label)} value={params.get(key) ?? ''} onChange={(v) => update({ [key]: v || null })} />
    </Box>);
  }
  return (
    <FilterToolbar refreshing={refreshing} onRefresh={() => {
      onText('');
      update({ q: null, status: null, responsibleSalesUserId: null, customerId: null, contractDateFrom: null, contractDateTo: null, sort: null, order: null });
      onRefresh();
    }}>
      <SearchInput label={t('common.search')} value={text} onChange={onText} placeholder={t('scDoc.search')}
        sx={{ flex: { xs: '1 1 100%', sm: '1 1 300px' }, maxWidth: { sm: 420 } }} />
      {filters}
    </FilterToolbar>
  );
}
