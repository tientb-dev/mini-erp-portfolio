import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { Alert, Autocomplete, Radio, Stack, TextField, Typography } from '@mui/material';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDebouncedText } from '../utils/server-list';
import { api } from '../../services/api-client';
import { DataTable } from './DataTable';
import { FilterToolbar } from './FilterToolbar';
import { FormDialog } from './FormDialog';
import { ReadOnlyField } from './ReadOnlyField';
import { SearchInput } from './SearchInput';
import { pickerSelectionColumn } from './PickerSelection';

export interface PersonOption {
  id: number;
  code: string;
  name: string;
  active?: boolean;
  role?: string;
  isLocked?: boolean;
}

export function PeoplePicker({ title, path, multiple, kind, map, pageType, selectedIds, onClose, onConfirm }: {
  title: string;
  path: string;
  multiple?: boolean;
  kind?: 'ROLE' | 'USER';
  pageType?: PersonPageType;
  map: (row: PersonOption & { employeeCode?: string; fullName?: string }) => PersonOption;
  selectedIds?: number[];
  onClose: () => void;
  onConfirm: (items: PersonOption[]) => void;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const keyword = useDebouncedText(search.trim());
  const [page, setPage] = useState({ page: 0, pageSize: 25 });
  const [selected, setSelected] = useState(new Map<number, PersonOption>());
  const params = new URLSearchParams({ q: keyword, page: String(page.page + 1), pageSize: String(page.pageSize) });
  const url = candidateUrl(path, params, pageType);
  const query = useQuery({ queryKey: ['people-picker', url, pageType], placeholderData: keepPreviousData, queryFn: ({ signal }) =>
    fetchPeople(url, signal, pageType) });
  const rows = (query.isPlaceholderData ? [] : query.data?.items ?? []).map(item => ({ ...map(item), isLocked: selectedIds?.includes(item.id) }));
  const waiting = query.isFetching || search.trim() !== keyword;
  const change = (items: PersonOption[], checked: boolean) => setSelected(previous => {
    const next = multiple ? new Map(previous) : new Map<number, PersonOption>();
    for (const item of items) {
      if (checked) next.set(item.id, item);
      else next.delete(item.id);
    }
    return next;
  });
  return <FormDialog title={title} width={760} height="min(590px, calc(100dvh - 64px))" submitLabel={t('common.confirm')} pending={false} error={query.error}
    canSubmit={selected.size > 0 && !waiting && !query.error} footerAside={multiple ? t('common.selectedCount', { n: selected.size }) : undefined}
    onClose={onClose} onSubmit={() => onConfirm([...selected.values()])}>
    <Stack spacing={1}>
      <FilterToolbar refreshing={waiting} onRefresh={() => {
        setSearch(''); setPage({ page: 0, pageSize: 25 }); void query.refetch();
      }}>
        <SearchInput label={t('common.search')} placeholder={t('common.searchCodeOrName')} value={search} onChange={value => { setSearch(value); setPage(p => ({ ...p, page: 0 })); }} sx={{ flex: '1 1 220px' }} />
      </FilterToolbar>
      <DataTable rows={rows} error={query.error} loading={waiting} paginationMode="server" rowCount={query.data?.total ?? 0}
        emptyHint={t(keyword ? 'common.noResults' : pageType === 'reassign' ? 'doc.noReplacement' : 'common.noOptions')}
        getRowClassName={({ row }) => selected.has(row.id) ? 'common-grid-selected' : ''}
        paginationModel={page} onPaginationModelChange={setPage} height="min(42dvh, 430px)"
        columns={[
          multiple ? { ...pickerSelectionColumn<PersonOption>(item => selected.has(item.id), change, item => item.name, waiting, item => Boolean(item.isLocked)), width: 48 }
            : { field: 'selection', headerName: '', width: 48, sortable: false, filterable: false, resizable: false, align: 'center', headerAlign: 'center', cellClassName: 'common-picker-check', renderCell: ({ row, tabIndex }) =>
              <Radio size="small" checked={selected.has(row.id)} disabled={waiting}
                slotProps={{ input: { 'aria-label': row.name, tabIndex } }} onChange={() => change([row], true)} /> },
          { field: 'code', headerName: kind === 'ROLE' ? t('assignmentUi.roleCode') : t('assignmentUi.employeeCode'), width: 155, sortable: false },
          { field: 'name', headerName: kind === 'ROLE' ? t('assignmentUi.roleName') : t('assignmentUi.fullName'), flex: 1, minWidth: 160, sortable: false },
          ...(kind ? [{ field: 'active', headerName: t('common.status'), width: 175, sortable: false,
            valueGetter: (_: unknown, row: PersonOption) => row.active === false ? t('assignmentUi.disabled') : t('assignmentUi.enabled') },
          { field: 'isLocked', headerName: t('assignmentUi.member'), width: 95, sortable: false,
            valueGetter: (_: unknown, row: PersonOption) => row.isLocked ? t('assignmentUi.added') : '' }]
            : pageType ? [{ field: 'role', headerName: t('assignmentUi.businessRole'), width: 170, sortable: false }] : []),
        ]} />
    </Stack>
  </FormDialog>;
}


type CandidateOption = PersonOption & { employeeCode?: string; fullName?: string };
type Page = { items: CandidateOption[]; total: number };
/** `reviewers`: GR step Xem xét (INV2.7). */
export type PersonPageType = 'approvers' | 'receivers' | 'reviewers' | 'reassign';
const SLOTS = { approvers: ['APPROVAL', 'approverTotal'], receivers: ['RECEIPT', 'receiverTotal'], reviewers: ['REVIEW', 'reviewerTotal'] } as const;

async function fetchPeople(url: string, signal: AbortSignal, type?: PersonPageType): Promise<Page> {
  if (type === 'reassign') {
    const data = await api<{ candidates: CandidateOption[]; total: number }>(url, { signal });
    return { items: data.candidates, total: data.total };
  }
  if (type) {
    const data = await api<Record<string, CandidateOption[] & number>>(url, { signal });
    return { items: data[type], total: data[SLOTS[type][1]] };
  }
  return api<Page>(url, { signal });
}

/**
 * AO3.2 F21/F22: one person (Sales, PM, approver, receiver, new assignee) is chosen directly in a searchable
 * Autocomplete; it shows name, employee code and business role. Candidates load only when the list opens (F05):
 * the same endpoint, eligibility and pagination as before, first page of the typed keyword.
 */
export function PersonPickerField({ label, path, pageType, id, fieldId, name, onChange, required, disabled, warning, error, helperText, placeholder, clearable = true }: {
  label: string; path: string; fieldId?: string; pageType?: PersonPageType; id: string; name?: string | null;
  onChange: (id: string, name: string) => void; required?: boolean; disabled?: boolean; warning?: string;
  /** Field validation (red border, label and helper) instead of the warning alert. */ error?: string;
  helperText?: string; placeholder?: string;
  /** false: no clear button (a value that must stay set, e.g. the PM of an active contract). */ clearable?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const keyword = useDebouncedText(search.trim());
  const url = candidateUrl(path, new URLSearchParams({ q: keyword, page: '1', pageSize: String(PERSON_OPTIONS) }), pageType);
  const query = useQuery({ queryKey: ['people-picker', url, pageType], enabled: open && !disabled, placeholderData: keepPreviousData,
    queryFn: ({ signal }) => fetchPeople(url, signal, pageType) });
  // A response from another path (document context) is never offered.
  const options = query.isPlaceholderData ? [] : (query.data?.items ?? []).map(row => ({ ...row, code: row.employeeCode ?? row.code, name: row.fullName ?? row.name }));
  const value: PersonOption | null = id ? { id: Number(id), code: '', name: name || '#' + id } : null;
  const waiting = query.isFetching || search.trim() !== keyword;
  const more = (query.data?.total ?? 0) > options.length;
  return <Stack spacing={0.5}>
    {disabled ? <ReadOnlyField id={fieldId} label={label} value={name || (id ? '#' + id : '')} /> :
    <Autocomplete id={fieldId} open={open} onOpen={() => setOpen(true)} onClose={() => { setOpen(false); setSearch(''); }}
      value={value} options={options} loading={waiting} filterOptions={x => x} autoHighlight
      disableClearable={!clearable || pageType === 'reassign'} clearText={t('assignmentUi.clear', { label })} openText={t('assignmentUi.open', { label })}
      isOptionEqualToValue={(a, b) => a.id === b.id} getOptionLabel={o => o.name}
      onInputChange={(_, text, reason) => { if (reason === 'input') setSearch(text); }}
      onChange={(_, item) => onChange(item ? String(item.id) : '', item?.name ?? '')}
      loadingText={t('common.loading')}
      noOptionsText={t(keyword ? 'common.noResults' : pageType === 'reassign' ? 'doc.noReplacement' : 'common.noOptions')}
      renderOption={({ key, ...props }, o) => <li key={key} {...props}>
        <Stack sx={{ minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>{o.name}</Typography>
          <Typography variant="caption" color="text.secondary">{[o.code, o.role].filter(Boolean).join(' · ')}</Typography>
        </Stack>
      </li>}
      slotProps={{ listbox: { 'aria-label': label } }}
      renderInput={params => <TextField {...params} label={label} required={required} error={Boolean(error)}
        helperText={error ?? (open && more ? t('assignmentUi.moreHint', { n: options.length }) : helperText)}
        placeholder={placeholder ?? t('assignmentUi.search')} />} />}
    {warning && <Alert severity="warning" sx={{ py: 0 }}>{warning}</Alert>}
  </Stack>;
}

const PERSON_OPTIONS = 25;

function candidateUrl(path: string, params: URLSearchParams, type?: PersonPageType) {
  if (type && type !== 'reassign') params.set('slot', SLOTS[type][0]);
  return path + (path.includes('?') ? '&' : '?') + params;
}

export function useSelectedPerson(path: string, id: string, enabled: boolean, type?: PersonPageType) {
  const url = candidateUrl(path, new URLSearchParams({ candidateId: id, pageSize: '1' }), type);
  return useQuery({ queryKey: ['people-picker', url, type], queryFn: ({ signal }) => fetchPeople(url, signal, type),
    enabled: Boolean(id) && enabled, select: data => data.items.find(item => String(item.id) === id) ?? null });
}
