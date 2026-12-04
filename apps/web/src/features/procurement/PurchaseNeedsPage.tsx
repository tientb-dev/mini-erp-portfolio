import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Checkbox, IconButton, MenuItem, Stack, TextField, Tooltip, Typography } from '@mui/material';
import ExpandLess from '@mui/icons-material/ExpandLess';
import ExpandMore from '@mui/icons-material/ExpandMore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api-client';
import { ActionResultDialog, DataTable, ExpandCollapseAll, FilterToolbar, ImpactConfirmDialog, ListPageLayout } from '../../shared/components';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import { ActionButton } from '../../shared/components/ActionButton';
import { pickerSelectionColumn } from '../../shared/components/PickerSelection';
import { SearchInput } from '../../shared/components/SearchInput';
import { SupplierPicker, type CatalogEntry as Entry } from '../master-data';
import { fetchNeeds, matchesNeed, NEEDS_KEY, needColumns, PurchaseNeed } from './purchase-needs';

const NO_SUPPLIER = 0;
interface Group { key: number; name: string; rows: PurchaseNeed[] }

/** PO3 Danh sách hàng cần mua (po0-ba-specification §2): needs grouped by supplier, supplier assignment, Tạo PO per group. */
export function PurchaseNeedsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const needs = useQuery({ queryKey: NEEDS_KEY, queryFn: fetchNeeds });
  const [search, setSearch] = useState('');
  const [supplier, setSupplier] = useState('');
  const [currency, setCurrency] = useState('');
  const [selected, setSelected] = useState(new Set<number>());
  const [collapsed, setCollapsed] = useState(new Set<number>());
  const [picking, setPicking] = useState(false);
  const [target, setTarget] = useState<Entry | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [groupError, setGroupError] = useState<{ key: number; message: string } | null>(null);
  const all = useMemo(() => needs.data ?? [], [needs.data]);
  const keyword = search.trim().toLocaleLowerCase();
  const visible = useMemo(() => all.filter(row => matchesNeed(row, keyword)
    && (!supplier || String(row.supplierId ?? NO_SUPPLIER) === supplier) && (!currency || row.currencyCode === currency)), [all, keyword, supplier, currency]);
  // A filter change drops the selection of rows it hides (spec §2).
  useEffect(() => {
    const shown = new Set(visible.map(row => row.id));
    setSelected(previous => [...previous].every(id => shown.has(id)) ? previous : new Set([...previous].filter(id => shown.has(id))));
  }, [visible]);
  const groups = useMemo(() => group(visible, t('needs.noSupplier')), [visible, t]);
  const supplierOptions = useMemo(() => group(all, t('needs.noSupplier')), [all, t]);
  const currencies = [...new Set(all.map(row => row.currencyCode))].sort();
  const chosen = visible.filter(row => selected.has(row.id));
  const change = (rows: PurchaseNeed[], checked: boolean) => setSelected(previous => {
    const next = new Set(previous);
    for (const row of rows) { if (checked) next.add(row.id); else next.delete(row.id); }
    return next;
  });
  // One call for every chosen line, whatever its group; the confirm closes before the result so popups never stack.
  const assign = useMutation({
    mutationFn: (supplier: Entry) => api<void>('/purchase-needs/supplier', { method: 'POST', body: JSON.stringify({ lineIds: chosen.map(row => row.id), supplierId: supplier.id }) }),
    onSuccess: async (_, supplier) => {
      setTarget(null);
      setResult({ success: true, title: t('needs.assignSuccess', { name: supplier.name, count: chosen.length }) });
      setSelected(new Set());
      await qc.invalidateQueries({ queryKey: NEEDS_KEY });
    },
    onError: (error, supplier) => { setTarget(null); setResult({ success: false, error, title: t('needs.assignFailure', { name: supplier.name }) }); },
  });
  const createPo = (g: Group) => {
    const rows = g.rows.filter(row => selected.has(row.id));
    if (new Set(rows.map(row => row.currencyId)).size > 1) {
      setGroupError({ key: g.key, message: t('needs.mixedCurrency') });
      return;
    }
    navigate('/purchase-orders/new', { state: { supplierId: g.key, supplierName: g.name, lines: rows } });
  };
  const columns = needColumns(t, i18n.language);
  return (
    <ListPageLayout title={t('needs.title')} error={needs.error} onBack={() => navigate('/purchase-orders')}
      toolbar={<FilterToolbar refreshing={needs.isFetching} onRefresh={() => {
        setSearch(''); setSupplier(''); setCurrency(''); void needs.refetch();
      }}>
        <SearchInput label={t('master.search')} placeholder={t('needs.searchPlaceholder')} value={search} onChange={setSearch} sx={{ flex: '0 1 360px', minWidth: 240 }} />
        <TextField select label={t('po.supplier')} value={supplier} onChange={event => setSupplier(event.target.value)} sx={{ width: 260 }}>
          <MenuItem value="">{t('needs.all')}</MenuItem>
          {supplierOptions.map(g => <MenuItem key={g.key} value={String(g.key)}>{g.name}</MenuItem>)}
        </TextField>
        <TextField select label={t('needs.currency')} value={currency} onChange={event => setCurrency(event.target.value)} sx={{ width: 160 }}>
          <MenuItem value="">{t('needs.all')}</MenuItem>
          {currencies.map(code => <MenuItem key={code} value={code}>{code}</MenuItem>)}
        </TextField>
      </FilterToolbar>}>
      <Stack spacing={2}>
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end', alignItems: 'center' }}>
          <ExpandCollapseAll expandLabel={t('needs.expandAll')} collapseLabel={t('needs.collapseAll')} disabled={!groups.length}
            onExpand={() => setCollapsed(new Set())} onCollapse={() => setCollapsed(new Set(groups.map(g => g.key)))} />
          <ActionButton action="edit" variant="outlined" disabled={!chosen.length} onClick={() => setPicking(true)}>
            {t('needs.assignSupplier', { count: chosen.length })}
          </ActionButton>
        </Stack>
        {!needs.isFetching && !groups.length && <Typography color="text.secondary">{t('po.noLines')}</Typography>}
        {groups.map(g => {
          const open = !collapsed.has(g.key);
          const count = g.rows.filter(row => selected.has(row.id)).length;
          return <Box key={g.key} component="section" aria-label={g.name} sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}>
            {/* Neutral header, distinct from the grid header; the 54px box lines the checkbox up with the row checkbox column. */}
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', pr: 1, py: 0.75, bgcolor: 'background.paper',
              borderBottom: open ? 1 : 0, borderColor: 'divider' }}>
              <Box sx={{ width: 54, flexShrink: 0, display: 'flex', justifyContent: 'center' }}>
                <Checkbox size="small" checked={count > 0 && count === g.rows.length} indeterminate={count > 0 && count < g.rows.length}
                  slotProps={{ input: { 'aria-label': t('needs.selectGroup', { name: g.name }) } }}
                  onChange={event => change(g.rows, event.target.checked)} />
              </Box>
              <Typography sx={{ fontWeight: 600, flex: 1, minWidth: 0 }}>{g.name} <Typography component="span" color="text.secondary" sx={{ fontWeight: 400 }}>({g.rows.length})</Typography></Typography>
              {g.key !== NO_SUPPLIER && <ActionButton action="add" size="small" variant="contained" disabled={!count} onClick={() => createPo(g)}>
                {t('needs.createPo', { count })}
              </ActionButton>}
              <Tooltip title={t(open ? 'needs.collapseGroup' : 'needs.expandGroup')}>
                <IconButton size="small" aria-expanded={open} aria-label={g.name} onClick={() => setCollapsed(previous => {
                  const next = new Set(previous);
                  if (open) next.add(g.key); else next.delete(g.key);
                  return next;
                })}>{open ? <ExpandLess /> : <ExpandMore />}</IconButton>
              </Tooltip>
            </Stack>
            {groupError?.key === g.key && <Alert severity="error" onClose={() => setGroupError(null)} sx={{ m: 1 }}>{groupError.message}</Alert>}
            {open && <DataTable rows={g.rows} hideFooter disableColumnSorting
              getRowClassName={({ id }) => selected.has(Number(id)) ? 'common-grid-selected' : ''}
              columns={[
                // The group header checkbox is the only "select all" (PO3 refinement).
                { ...pickerSelectionColumn<PurchaseNeed>(row => selected.has(row.id), change, row => `${row.prNumber} ${row.partNumber}`), renderHeader: () => null },
                { field: 'index', headerName: t('needs.index'), width: 60, sortable: false, valueGetter: (_, row) => g.rows.indexOf(row) + 1 },
                ...columns,
              ]} />}
          </Box>;
        })}
      </Stack>
      {picking && <SupplierPicker onClose={() => setPicking(false)} onConfirm={entry => { setPicking(false); setTarget(entry); }} />}
      {target && <ImpactConfirmDialog title={t('needs.assignTitle')} target={t('needs.assignQuestion', { code: target.code ?? '', name: target.name, count: chosen.length })}
        summary={[t('needs.assignSummary', { count: chosen.length })]} note={t('needs.assignNote')}
        submitLabel={t('needs.assignConfirm')} pending={assign.isPending} width={560}
        onConfirm={() => assign.mutate(target)} onClose={() => setTarget(null)} />}
      {result && <ActionResultDialog result={result} onClose={() => setResult(null)} />}
    </ListPageLayout>
  );
}

/** Supplier groups: "Chưa xác định NCC" first, then by name; rows keep the server order (PR DONE time, then PR line). */
function group(rows: PurchaseNeed[], noSupplier: string): Group[] {
  const groups = new Map<number, Group>();
  for (const row of rows) {
    const key = row.supplierId ?? NO_SUPPLIER;
    const entry = groups.get(key) ?? { key, name: key === NO_SUPPLIER ? noSupplier : row.supplierName ?? '', rows: [] };
    entry.rows.push(row);
    groups.set(key, entry);
  }
  return [...groups.values()].sort((a, b) => a.key === NO_SUPPLIER ? -1 : b.key === NO_SUPPLIER ? 1 : a.name.localeCompare(b.name));
}
