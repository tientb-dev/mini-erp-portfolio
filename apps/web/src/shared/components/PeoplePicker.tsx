import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { Alert, IconButton, InputAdornment, Radio, Stack, TextField, Tooltip } from '@mui/material';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDebouncedText } from '../utils/server-list';
import { api } from '../../services/api-client';
import Search from '@mui/icons-material/Search';
import Close from '@mui/icons-material/Close';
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
        emptyHint={t(keyword ? 'common.noResults' : 'common.noOptions')}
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
type PersonPageType = 'approvers' | 'receivers' | 'reassign';

async function fetchPeople(url: string, signal: AbortSignal, type?: PersonPageType): Promise<Page> {
  if (type === 'reassign') {
    const data = await api<{ candidates: CandidateOption[]; total: number }>(url, { signal });
    return { items: data.candidates, total: data.total };
  }
  if (type) {
    const data = await api<{ approvers: CandidateOption[]; receivers: CandidateOption[]; approverTotal: number; receiverTotal: number }>(url, { signal });
    return { items: data[type], total: type === 'approvers' ? data.approverTotal : data.receiverTotal };
  }
  return api<Page>(url, { signal });
}

export function PersonPickerField({ label, path, pageType, id, fieldId, name, onChange, required, disabled, warning, error, helperText, placeholder, clearable = true }: {
  label: string; path: string; fieldId?: string; pageType?: PersonPageType; id: string; name?: string | null;
  onChange: (id: string, name: string) => void; required?: boolean; disabled?: boolean; warning?: string;
  /** Field validation (red border, label and helper) instead of the warning alert. */ error?: string;
  helperText?: string; placeholder?: string;
  /** false: no clear button (a value that must stay set, e.g. the PM of an active contract). */ clearable?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return <Stack spacing={0.5}>
    {disabled ? <ReadOnlyField id={fieldId} label={label} value={name || (id ? '#' + id : '')} /> :
    <TextField id={fieldId} label={label} value={name || (id ? '#' + id : '')} required={required} error={Boolean(error)} helperText={error ?? helperText}
      placeholder={placeholder ?? t('assignmentUi.open', { label: label.toLocaleLowerCase('vi') })} slotProps={{ input: { readOnly: true,
        endAdornment: <InputAdornment position="end">
          {id && clearable && pageType !== 'reassign' && <Tooltip title={t('assignmentUi.clearHint')}><IconButton size="small" aria-label={t('assignmentUi.clear', { label })}
            onClick={() => onChange('', '')}><Close fontSize="small" /></IconButton></Tooltip>}
          <Tooltip title={t('assignmentUi.openHint')}><IconButton size="small" aria-label={t('assignmentUi.open', { label })} onClick={() => setOpen(true)}>
            <Search fontSize="small" />
          </IconButton></Tooltip>
        </InputAdornment> } }} />}
    {warning && <Alert severity="warning" sx={{ py: 0 }}>{warning}</Alert>}
    {open && !disabled && <PeoplePicker key={path} path={path} title={label} pageType={pageType}
      map={row => ({ ...row, code: row.employeeCode ?? row.code, name: row.fullName ?? row.name })}
      onClose={() => setOpen(false)} onConfirm={([item]) => { onChange(String(item.id), item.name); setOpen(false); }} />}
  </Stack>;
}

function candidateUrl(path: string, params: URLSearchParams, type?: PersonPageType) {
  if (type === 'approvers' || type === 'receivers') params.set('slot', type === 'approvers' ? 'APPROVAL' : 'RECEIPT');
  return path + (path.includes('?') ? '&' : '?') + params;
}

export function useSelectedPerson(path: string, id: string, enabled: boolean, type?: PersonPageType) {
  const url = candidateUrl(path, new URLSearchParams({ candidateId: id, pageSize: '1' }), type);
  return useQuery({ queryKey: ['people-picker', url, type], queryFn: ({ signal }) => fetchPeople(url, signal, type),
    enabled: Boolean(id) && enabled, select: data => data.items.find(item => String(item.id) === id) ?? null });
}
