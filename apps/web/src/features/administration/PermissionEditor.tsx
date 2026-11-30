import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Accordion, AccordionDetails, AccordionSummary, Box, Button, Checkbox, Chip, IconButton, ListSubheader, MenuItem, Stack, TextField, Tooltip, Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import ExpandMore from '@mui/icons-material/ExpandMore';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import LockOutlined from '@mui/icons-material/LockOutlined';
import UnfoldLess from '@mui/icons-material/UnfoldLess';
import UnfoldMore from '@mui/icons-material/UnfoldMore';
import WarningAmber from '@mui/icons-material/WarningAmberOutlined';
import { FilterToolbar, StickyPanelHeader } from '../../shared/components';
import { SearchInput } from '../../shared/components/SearchInput';
import type { CatalogPermission } from './api';
import { displayOrder, groupCatalog, viewOf } from './permission-objects';
import { ScopeChips } from './scope-labels';
import { sortScopes } from './scope-order';

export type PermissionFilter = 'all' | 'granted' | 'missing' | 'notGranted';
/** Search, status filter and open modules (`null` = all open); kept by the page so a tab switch does not reset them. */
export interface PermissionView { q: string; filter: PermissionFilter; open: string[] | null }
export const initialPermissionView: PermissionView = { q: '', filter: 'all', open: null };
const FILTERS: PermissionFilter[] = ['all', 'granted', 'missing', 'notGranted'];

const columns = {
  display: 'grid', gridTemplateColumns: 'minmax(0, 11fr) minmax(0, 9fr)', columnGap: 2, alignItems: 'center', pr: 2,
} as const;

/**
 * W1 (OA5.2): one table of permissions — one accordion level per module, business objects as group rows, actions in
 * business order — with the data scope beside each permission. Status reads from the row: checkbox (granted or not),
 * a highlighted row (granted, missing scope), "no data scope required", or a lock (system role only).
 */
export function PermissionEditor({ catalog, selected, scopes, missing, readOnly, system, view, onViewChange, jump, onChange, onScopeChange }: {
  catalog: CatalogPermission[]; selected: string[]; scopes: Record<string, string[]>; missing: string[]; readOnly: boolean; system: boolean;
  view: PermissionView; onViewChange: (view: PermissionView) => void;
  /** Bring this permission into view and focus it (Save with a missing scope); `seq` repeats the request. */ jump?: { code: string; seq: number };
  onChange: (codes: string[]) => void; onScopeChange: (code: string, scopes: string[]) => void;
}) {
  const { t } = useTranslation();
  const groups = useMemo(() => groupCatalog(catalog), [catalog]);
  const order = useMemo(() => displayOrder(catalog), [catalog]);
  const byCode = useMemo(() => new Map(catalog.map(p => [p.code, p])), [catalog]);
  const [focusCode, setFocusCode] = useState<string>();
  const lastJump = useRef<string | undefined>(undefined);
  const needle = view.q.trim().toLocaleLowerCase();
  const matchesQ = (p: CatalogPermission, q = needle) => !q || p.name.toLocaleLowerCase().includes(q) || p.code.toLocaleLowerCase().includes(q);
  const matchesFilter = (code: string, filter = view.filter) => filter === 'all' || (filter === 'notGranted' ? !selected.includes(code)
    : filter === 'missing' ? missing.includes(code) : selected.includes(code));
  const visible = (p: CatalogPermission) => matchesQ(p) && matchesFilter(p.code);
  const counts: Record<PermissionFilter, number> = {
    all: catalog.length, granted: catalog.filter(p => selected.includes(p.code)).length,
    missing: missing.length, notGranted: catalog.filter(p => !selected.includes(p.code)).length,
  };
  const missingInOrder = order.filter(code => missing.includes(code));

  /** Make the row reachable (open its module, lift a search or filter hiding it), then focus it after rendering. */
  const goTo = (code: string) => {
    const permission = byCode.get(code);
    if (!permission) return;
    const q = matchesQ(permission) ? view.q : '';
    const filter = matchesFilter(code) ? view.filter : 'missing';
    const open = view.open === null || view.open.includes(permission.module) ? view.open : [...view.open, permission.module];
    if (q !== view.q || filter !== view.filter || open !== view.open) onViewChange({ q, filter, open });
    lastJump.current = code;
    setFocusCode(code);
  };
  const nextMissing = () => {
    const after = missingInOrder.indexOf(lastJump.current ?? '');
    goTo(missingInOrder[(after + 1) % missingInOrder.length]!);
  };
  useEffect(() => { if (jump) goTo(jump.code); }, [jump?.seq]);  // only on a new request
  useEffect(() => {
    if (!focusCode) return;
    const row = document.querySelector<HTMLElement>(`[data-permission-row="${focusCode}"]`);
    if (!row) return;
    row.scrollIntoView?.({ block: 'center' });
    (row.querySelector<HTMLElement>('[role="combobox"]') ?? row.querySelector<HTMLElement>('input'))?.focus();
    setFocusCode(undefined);
  });

  const toggle = (code: string, checked: boolean) => onChange(checked ? [...selected, code] : selected.filter(c => c !== code));
  const isOpen = (module: string) => view.open === null || view.open.includes(module);
  const setOpen = (module: string, open: boolean) => onViewChange({ ...view,
    open: open ? [...(view.open ?? []), module] : (view.open ?? groups.map(g => g.module)).filter(m => m !== module) });
  const anyVisible = catalog.some(visible);

  return (
    <Stack spacing={0.75} useFlexGap>
      <StickyPanelHeader sx={{ pb: 0 }}>
        <FilterToolbar>
          {/* No floating label: the placeholder names the field, keeping the toolbar one control high. */}
          <SearchInput placeholder={t('roles.permissionSearch')} value={view.q}
            onChange={q => onViewChange({ ...view, q })} sx={{ flex: '0 1 290px', minWidth: 260 }} />
          <Stack direction="row" role="group" aria-label={t('roles.filterLabel')} useFlexGap sx={{ gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
            {FILTERS.map(filter => <Chip key={filter} clickable aria-pressed={view.filter === filter}
              color={view.filter === filter ? (filter === 'missing' ? 'warning' : 'primary') : 'default'}
              variant={view.filter === filter ? 'filled' : 'outlined'}
              label={`${t(`roles.filters.${filter}`)} ${counts[filter]}`}
              onClick={() => onViewChange({ ...view, filter, open: null })} />)}
          </Stack>
          {!system && missing.length > 0 && <Tooltip describeChild title={t('roles.missingSummary', { count: missing.length })}>
            <Button size="small" color="warning" startIcon={<WarningAmber />} onClick={nextMissing} sx={{ height: 32, alignSelf: 'center' }}>
              {t('roles.nextMissing')}
            </Button>
          </Tooltip>}
          <Box sx={{ flex: 1 }} />
          <Stack direction="row">
            {([['expandAll', UnfoldMore, groups.map(g => g.module)], ['collapseAll', UnfoldLess, []]] as const).map(([key, Icon, open]) =>
              <Tooltip key={key} title={t(`roles.${key}`)}>
                <IconButton aria-label={t(`roles.${key}`)} onClick={() => onViewChange({ ...view, open: [...open] })}><Icon fontSize="small" /></IconButton>
              </Tooltip>)}
          </Stack>
        </FilterToolbar>
        {system && <Typography variant="body2" color="text.secondary">{t('roles.systemPermissions')}</Typography>}
      </StickyPanelHeader>
      {groups.map(({ module, objects }) => {
        const all = objects.flatMap(o => o.permissions);
        const shown = all.filter(visible);
        if (!shown.length) return null;
        const granted = all.filter(p => selected.includes(p.code)).length;
        const missed = all.filter(p => missing.includes(p.code)).length;
        const label = t(`roles.modules.${module}`, { defaultValue: module });
        return (
          <Accordion key={module} disableGutters variant="outlined" expanded={isOpen(module) || Boolean(needle)} onChange={(_e, open) => setOpen(module, open)}
            slotProps={{ transition: { timeout: 0 } }}>
            {/* The module row doubles as the column header: permission on the left, data scope on the right. */}
            <AccordionSummary expandIcon={<ExpandMore />} sx={{ minHeight: 36, pl: '13px', '& .MuiAccordionSummary-content': { my: 0.5 } }}>
              <Box sx={{ ...columns, pr: 0, flex: 1 }}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 600 }}>{label}</Typography>
                  <Typography variant="body2" color="text.secondary">{granted}/{all.length}</Typography>
                  {missed > 0 && <Chip size="small" color="warning" variant="outlined" label={t('roles.moduleMissing', { count: missed })} />}
                </Stack>
                {(isOpen(module) || Boolean(needle)) && <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', color: 'text.secondary' }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>{t('scope.label')}</Typography>
                  <Tooltip title={t('scope.union')}><InfoOutlined aria-label={t('scope.union')} sx={{ fontSize: 16 }} /></Tooltip>
                </Stack>}
              </Box>
            </AccordionSummary>
            <AccordionDetails sx={{ p: 0 }}>
              {objects.map(({ object, permissions }) => {
                const rows = permissions.filter(visible);
                if (!rows.length) return null;
                return <Box key={object}>
                  {objects.length > 1 && <Typography data-permission-object variant="caption" component="div"
                    sx={{ px: 2, py: 0.25, fontWeight: 600, color: 'text.secondary', borderTop: 1, borderColor: 'divider', bgcolor: 'grey.50' }}>
                    {t(`roles.objects.${object}`, { defaultValue: object })}
                  </Typography>}
                  {rows.map(p => <PermissionRow key={p.code} permission={p} catalog={byCode} selected={selected} scopes={scopes[p.code] ?? []}
                    missing={missing.includes(p.code)} readOnly={readOnly} system={system} onToggle={toggle}
                    onGrantView={() => onChange([...selected, viewOf(p.code)])} onScopeChange={onScopeChange} />)}
                </Box>;
              })}
            </AccordionDetails>
          </Accordion>
        );
      })}
      {!anyVisible && <Typography color="text.secondary">{t('roles.noPermissionMatch')}</Typography>}
    </Stack>
  );
}

function PermissionRow({ permission: p, catalog, selected, scopes, missing, readOnly, system, onToggle, onGrantView, onScopeChange }: {
  permission: CatalogPermission; catalog: Map<string, CatalogPermission>; selected: string[]; scopes: string[]; missing: boolean;
  readOnly: boolean; system: boolean; onToggle: (code: string, checked: boolean) => void; onGrantView: () => void;
  onScopeChange: (code: string, scopes: string[]) => void;
}) {
  const { t } = useTranslation();
  const locked = p.adminOnly && !system;
  const checked = selected.includes(p.code);
  const view = viewOf(p.code);
  // D03: warn only; granting VIEW is the admin's explicit choice and copies no scope.
  const needsView = checked && p.code !== view && catalog.has(view) && !selected.includes(view);
  const scoped = p.supportedScopes?.length > 0;
  const control = readOnly && system
    ? <Typography aria-hidden sx={{ width: 34, textAlign: 'center' }}>{checked ? '✓' : '·'}</Typography>
    : <Checkbox size="small" checked={checked} disabled={readOnly || locked} onChange={e => onToggle(p.code, e.target.checked)}
        slotProps={{ input: { 'aria-label': `${p.name} (${p.code})`, ...(locked ? { 'aria-describedby': `admin-only-${p.code}` } : {}) } }}
        // Read-only stays legible: the checked state keeps the primary color (not the disabled grey).
        sx={{ p: 0.75, ...(readOnly && !locked && { '&.Mui-disabled': { color: checked ? 'primary.main' : 'action.active' } }) }} />;
  let scopeCell: React.ReactNode = null;
  if (locked) scopeCell = <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', color: 'text.secondary' }}>
    <LockOutlined sx={{ fontSize: 16 }} /><Typography id={`admin-only-${p.code}`} variant="caption">{t('roles.adminOnly')}</Typography>
  </Stack>;
  else if (checked && !scoped) scopeCell = <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic' }}>{t('scope.unscoped')}</Typography>;
  else if (checked && readOnly) scopeCell = missing
    ? <Typography variant="body2" sx={{ color: 'warning.dark' }}>{t('scope.missing')}</Typography> : <ScopeChips scopes={scopes} />;
  else if (checked) scopeCell = <TextField select size="small" fullWidth value={scopes} error={missing}
    sx={{ '& .MuiOutlinedInput-root': { minHeight: 0 }, '& .MuiSelect-select': { py: '2px', minHeight: 26, display: 'flex', alignItems: 'center' } }}
    slotProps={{ select: { multiple: true, displayEmpty: true,
      renderValue: value => (value as string[]).length ? <ScopeChips scopes={value as string[]} focusable={false} />
        : <Typography variant="body2" sx={{ color: 'warning.dark' }}>{t('roles.chooseScope')}</Typography>,
      inputProps: { 'aria-label': t('scope.label') + ' · ' + p.code } } }}
    onChange={event => {
      const raw = event.target.value as unknown as string | string[];
      const next = (typeof raw === 'string' ? raw.split(',') : raw).filter(Boolean);
      // Canonical ALL: choosing it clears the others; choosing another scope while ALL is set drops ALL.
      onScopeChange(p.code, next.includes('ALL') ? (scopes.includes('ALL') ? next.filter(scope => scope !== 'ALL') : ['ALL']) : next);
    }}>
    {sortScopes(p.supportedScopes).map(scope => <MenuItem key={scope} value={scope} title={t('scope.hints.' + scope)} dense>
      <Checkbox size="small" checked={scopes.includes(scope)} tabIndex={-1} sx={{ p: 0, mr: 1 }} slotProps={{ input: { 'aria-hidden': true } }} />
      {t('scope.types.' + scope)}
    </MenuItem>)}
    {p.supportedScopes.includes('ALL') && <ListSubheader sx={{ lineHeight: 2, fontSize: 12, fontWeight: 400, position: 'static' }}>{t('roles.allReplaces')}</ListSubheader>}
  </TextField>;
  return (
    <Box data-permission-row={p.code} data-missing={missing || undefined}
      sx={{ ...columns, minHeight: 36, py: 0, pl: 1.25, borderTop: 1, borderColor: 'divider', borderLeft: 3,
        borderLeftColor: missing ? 'warning.main' : 'transparent', bgcolor: missing ? theme => alpha(theme.palette.warning.main, 0.08) : undefined }}>
      <Stack direction="row" sx={{ alignItems: 'center', minWidth: 0 }}>
        {control}
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Stack direction="row" useFlexGap sx={{ columnGap: 1, flexWrap: 'wrap', alignItems: 'baseline' }}>
            <Typography variant="body2">{p.name}</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace' }}>{p.code}</Typography>
          </Stack>
          {needsView && <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            {/* Business name first; the technical code is secondary. */}
            <Typography variant="caption" sx={{ color: 'warning.dark' }}>{t('scope.missingView', { name: catalog.get(view)?.name ?? view })}</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace' }}>{view}</Typography>
            {!readOnly && <Button size="small" onClick={onGrantView} sx={{ py: 0, minHeight: 0, fontSize: 12 }}
              aria-label={`${t('roles.grantView')} ${view}`}>{t('roles.grantView')}</Button>}
          </Stack>}
        </Box>
      </Stack>
      <Box sx={{ minWidth: 0 }}>{scopeCell}</Box>
    </Box>
  );
}
