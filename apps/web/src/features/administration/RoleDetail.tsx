import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { UNSAFE_DataRouterContext, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Checkbox, FormControlLabel, IconButton, MenuItem, Stack, Switch, TextField,
  Tooltip, Typography, Table, TableBody, TableCell, TableHead, TableRow,
} from '@mui/material';
import ContentCopy from '@mui/icons-material/ContentCopyOutlined';
import ExpandMore from '@mui/icons-material/ExpandMore';
import PersonRemove from '@mui/icons-material/PersonRemoveOutlined';
import type { GridColDef, GridPaginationModel } from '@mui/x-data-grid';
import { api, ApiError } from '../../services/api-client';
import { ActionResultDialog, ActiveChip, DataTable, DetailPageLayout, DetailTabs, FilterToolbar, FormDialog } from '../../shared/components';
import { FilterToolbarItem } from '../../shared/components/FilterToolbar';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import { ActionButton } from '../../shared/components/ActionButton';
import { ActivityHistoryTable } from '../../shared/components/ActivityHistoryTable';
import { DocumentRecordList } from '../../shared/components/DocumentRecordList';
import { RouteDiscardGuard } from '../../shared/components/FormDialog';
import { pickerSelectionColumn } from '../../shared/components/PickerSelection';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { SearchInput } from '../../shared/components/SearchInput';
import { useDebouncedText, useServerList } from '../../shared/utils/server-list';
import { effectiveAccessKey } from './EffectiveAccess';
import { PermissionLabel, ScopeChips } from './scope-labels';
import { sortModules, sortScopes } from './scope-order';
import { useMe } from '../identity';
import { CatalogPermission, roleKey, RoleUser, usePermissionCatalog, useRole } from './api';

interface Draft { code: string; name: string; description: string; permissions: string[]; scopes?: Record<string, string[]>; users: RoleUser[] }
type Field = 'code' | 'name';
const CODE = /^[A-Z][A-Z0-9_]{1,49}$/;
const scopesOf = (draft: Draft, code: string) => draft.scopes?.[code] ?? [];
const sameSet = (a: (string | number)[], b: (string | number)[]) => a.length === b.length && a.every(x => b.includes(x));

/**
 * Create / View / Edit of one role (BA-UI-05) on the Common Full Page Detail (COMMON-DETAIL-PAGE-001): header with back,
 * title, code and status; tabs; the active panel scrolls; every action sits in the fixed footer. One Save sends info,
 * permissions and users together.
 */
export function RoleDetailPage({ id, copyId, startEditing, backTo }: { id: number; copyId?: number; startEditing: boolean; backTo: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useMe().data;
  const router = useContext(UNSAFE_DataRouterContext);
  const locationState: unknown = useLocation().state;
  const canManage = Boolean(me?.permissions.includes('ROLE.MANAGE'));
  const creating = id === 0;
  const role = useRole(creating ? copyId ?? 0 : id, !creating || Boolean(copyId));
  const catalog = usePermissionCatalog();
  const loaded = role.data;
  const loadedDraft = useMemo<Draft | undefined>(() => {
    if (creating && !copyId) return { code: '', name: '', description: '', permissions: [], users: [] };
    if (!loaded) return undefined;
    // Copy the role description and grants into the new draft.
    if (creating) return { code: '', name: loaded.name, description: loaded.description ?? '', permissions: loaded.permissions, scopes: loaded.scopes, users: [] };
    return { code: loaded.code, name: loaded.name, description: loaded.description ?? '', permissions: loaded.permissions, scopes: loaded.scopes, users: loaded.users };
  }, [creating, copyId, loaded]);
  const [draft, setDraft] = useState<Draft>();
  // Requested by the URL or the Edit button; effective only once ROLE.MANAGE is confirmed for the signed-in user.
  const [editRequested, setEditing] = useState(creating || startEditing);
  const editing = editRequested && canManage;
  const [tab, setTab] = useState('general');
  // FE-VALIDATION-001: errors show once a field was left or Save was pressed, never on opening Create.
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<Partial<Record<Field, string>>>({});
  const [confirmSave, setConfirmSave] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState(false);
  // A role just created arrives with its result in the route state (shown once on the new page).
  const [result, setResult] = useState<ActionResult | undefined>(() => (locationState as { roleResult?: ActionResult } | null)?.roleResult);
  const [created, setCreated] = useState<{ id: number; result: ActionResult }>();
  const fieldRefs = { code: useRef<HTMLInputElement>(null), name: useRef<HTMLInputElement>(null) };
  // Open the new role only after the cleared draft has rendered, so the unsaved-changes guard does not hold the navigation.
  useEffect(() => {
    if (created && !editing) navigate(`/roles/${created.id}`, { replace: true, state: { listSearch: backTo.replace(/^\/roles/, ''), roleResult: created.result } });
  }, [created, editing, navigate, backTo]);
  const [editBase, setEditBase] = useState<{ draft: Draft; version?: number }>();
  const initial = editBase?.draft ?? loadedDraft;
  const value = draft ?? initial;
  const system = Boolean(loaded?.isSystem) && !creating;
  const version = editBase?.version ?? loaded?.version;
  const missing = (catalog.data ?? []).filter(p => value?.permissions.includes(p.code)
    && p.supportedScopes?.length && !scopesOf(value, p.code).length).map(p => p.code);
  const dirty = Boolean(draft && initial && (draft.name !== initial.name || draft.description !== initial.description || draft.code !== initial.code
    || permissionDiff(initial, draft).length > 0 || !sameSet(draft.users.map(u => u.id), initial.users.map(u => u.id))));
  const rules: Partial<Record<Field, string>> = value ? {
    ...(creating && !value.code.trim() ? { code: t('roles.codeRequired') } : creating && !CODE.test(value.code) ? { code: t('roles.codeRule') } : {}),
    ...(!value.name.trim() ? { name: t('roles.nameRequired') } : {}),
  } : {};
  const errorOf = (field: Field) => (submitted || touched[field] ? rules[field] : undefined) ?? serverErrors[field];
  const update = (changes: Partial<Draft>) => {
    if (!draft && initial) setEditBase({ draft: initial, version: loaded?.version });
    setDraft(previous => ({ ...(previous ?? initial!), ...changes }));
    setServerErrors(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => !(key in changes))));
  };

  const save = useMutation({
    mutationFn: async () => {
      const scopes = value!.scopes ?? {};
      const body = { name: value!.name.trim(), description: value!.description.trim() || null, permissions: value!.permissions, scopes, userIds: value!.users.map(u => u.id) };
      if (creating) return api<{ id: number }>('/admin/roles', { method: 'POST', body: JSON.stringify({ ...body, code: value!.code, ...(copyId ? { copiedFrom: copyId } : {}) }) });
      await api(`/admin/roles/${id}`, { method: 'PUT', body: JSON.stringify({ ...body, version }) });
      return { id };
    },
    onSuccess: async ({ id: saved }) => {
      setConfirmSave(false);
      await qc.invalidateQueries({ queryKey: ['/admin/roles'] });
      await qc.invalidateQueries({ queryKey: roleKey(saved) });
      // My own effective permissions may come from this role: refresh identity (menu, routes, buttons).
      await qc.invalidateQueries({ queryKey: ['me'] });
      await qc.invalidateQueries({ queryKey: effectiveAccessKey });
      setDraft(undefined);
      setEditBase(undefined);
      setEditing(false);
      setSubmitted(false);
      setTouched({});
      const done: ActionResult = { success: true, title: t(creating ? 'roles.created' : 'roles.saved'), message: `${value!.code} · ${value!.name.trim()}` };
      if (creating) setCreated({ id: saved, result: done }); else setResult(done);
    },
    // The draft stays as typed; a field-level reason goes next to the field, the rest to the result dialog.
    onError: error => {
      setConfirmSave(false);
      if (error instanceof ApiError && error.code === 'DUPLICATE_VALUE' && creating) {
        setServerErrors({ code: t('roles.codeTaken') });
        setTab('general');
        queueMicrotask(() => fieldRefs.code.current?.focus());
      }
      setResult({ success: false, error, title: t('roles.saveFailed'), hint: conflictHint(error) });
    },
  });
  const status = useMutation({
    mutationFn: () => api(`/admin/roles/${id}/status`, { method: 'PATCH', body: JSON.stringify({ isActive: !loaded!.isActive, version: loaded!.version }) }),
    onSuccess: async () => {
      setConfirmStatus(false);
      await qc.invalidateQueries({ queryKey: roleKey(id) });
      await qc.invalidateQueries({ queryKey: ['/admin/roles'] });
      await qc.invalidateQueries({ queryKey: ['me'] });
      await qc.invalidateQueries({ queryKey: effectiveAccessKey });
      setResult({ success: true, title: t(loaded!.isActive ? 'roles.deactivated' : 'roles.activated'), message: `${loaded!.code} · ${loaded!.name}`,
        status: t(loaded!.isActive ? 'common.inactive' : 'common.active') });
    },
    onError: error => { setConfirmStatus(false); setResult({ success: false, error, title: t('roles.statusFailed'), hint: conflictHint(error) }); },
  });
  function conflictHint(error: unknown) {
    return error instanceof ApiError && error.code === 'VERSION_CONFLICT' ? t('roles.conflictHint') : undefined;
  }

  const title = creating ? t(copyId ? 'roles.copyTitle' : 'roles.createTitle') : t('roles.detailTitle');
  if (!value || catalog.isPending) {
    return <DetailPageLayout title={title} loading error={role.error ?? catalog.error} backTo={backTo} />;
  }
  const baseline = creating ? { ...initial!, permissions: [], scopes: {} } : initial!;
  const impact = saveImpact(baseline, value, creating || (loaded?.isActive ?? true));
  const diff = permissionDiff(baseline, value);
  const requestSave = () => {
    const first = (['code', 'name'] as Field[]).find(field => rules[field]);
    if (first) {
      setSubmitted(true);
      setTab('general');
      queueMicrotask(() => fieldRefs[first].current?.focus());
      return;
    }
    if (!system && missing.length) {
      setSubmitted(true);
      setTab('permissions');
      return;
    }
    if (diff.length || impact.usersAdded || impact.usersRemoved) {
      setConfirmSave(true);
    } else save.mutate();
  };
  const cancelEdit = () => {
    if (creating) { navigate(backTo); return; }
    setDraft(undefined);
    setEditBase(undefined);
    setEditing(false);
    setSubmitted(false);
    setTouched({});
    setServerErrors({});
  };
  const footer = editing
    ? <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
        <ActionButton action="cancel" onClick={cancelEdit} disabled={save.isPending}>{t('common.cancel')}</ActionButton>
        <ActionButton action="save" onClick={requestSave} disabled={save.isPending}>{t('roles.save')}</ActionButton>
      </Stack>
    : canManage && loaded && <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
        {!system && (loaded.isActive
          ? <ActionButton action="void" onClick={() => setConfirmStatus(true)}>{t('roles.deactivate')}</ActionButton>
          : <ActionButton action="confirm" variant="outlined" onClick={() => setConfirmStatus(true)}>{t('roles.activate')}</ActionButton>)}
        {!system && <ActionButton action="edit" variant="outlined" startIcon={<ContentCopy />}
          onClick={() => navigate(`/roles/new?copy=${id}`, { state: { listSearch: backTo.replace(/^\/roles/, '') } })}>{t('roles.copy')}</ActionButton>}
        <ActionButton action="edit" onClick={() => setEditing(true)}>{t('roles.edit')}</ActionButton>
      </Stack>;
  const affected = loaded?.users.length ?? 0;

  return (
    <>
      <DetailPageLayout title={title} documentNumber={creating ? undefined : loaded?.code} backTo={backTo}
        status={!creating && loaded && <ActiveChip active={loaded.isActive} />}
        subtitle={system ? t('roles.systemHint') : undefined} footer={footer || undefined}>
        <DetailTabs value={tab} onChange={setTab} tabs={[
          { key: 'general', label: t('roles.tabGeneral'), invalid: Boolean(errorOf('code') || errorOf('name')), content:
            <GeneralTab value={value} editing={editing} creating={creating}
              errorOf={errorOf} refs={fieldRefs} onTouch={field => setTouched(previous => ({ ...previous, [field]: true }))} onChange={update} /> },
          { key: 'permissions', label: t('roles.tabPermissions'), invalid: submitted && missing.length > 0, content:
            <PermissionsTab catalog={catalog.data ?? []} selected={value.permissions} readOnly={!editing || system} system={system}
              scopes={value.scopes ?? {}} missing={missing}
              onChange={permissions => update({ permissions, scopes: Object.fromEntries(Object.entries(value.scopes ?? {}).filter(([code]) => permissions.includes(code))) })}
              onScopeChange={(code, scopes) => update({ scopes: { ...value.scopes, [code]: scopes } })} /> },
          { key: 'users', label: t('roles.tabUsers'), content:
            <UsersTab users={value.users} editing={editing} selfId={me?.id} onChange={users => update({ users })} /> },
          { key: 'history', label: t('roles.tabHistory'), hidden: creating, content: loaded &&
            <DocumentRecordList key={`${id}-${loaded.version}`} path={`/admin/roles/${id}/history`} items={loaded.history}
              nextCursor={loaded.historyCursor} render={items => <ActivityHistoryTable entries={items}
                actionLabel={action => t(`roles.history.${action}`, { defaultValue: action })}
                fieldLabel={field => t(`roles.${field}`, { defaultValue: field })}
                listLabel={(key, action) => t(`roles.historyList.${key}.${action.endsWith('REMOVED') ? 'removed' : action.endsWith('ADDED') ? 'added' : 'set'}`)} />} /> },
        ]} />
      </DetailPageLayout>
      {editing && router && <RouteDiscardGuard dirty={dirty} pending={save.isPending} />}
      {confirmSave && <FormDialog title={t('scope.confirm')} description={value.code + ' · ' + value.name} width={820} submitLabel={t('roles.save')} submitAction="save"
        pending={save.isPending} canSubmit error={null} onClose={() => setConfirmSave(false)} onSubmit={() => save.mutate()}>
        <SaveImpact impact={impact} />
        {diff.length > 0 && <Table size="small">
          <TableHead><TableRow>
            <TableCell>{t('scope.functional')}</TableCell><TableCell>{t('scope.before')}</TableCell><TableCell>{t('scope.after')}</TableCell>
          </TableRow></TableHead>
          <TableBody>{sortDiff(diff, catalog.data ?? []).map(({ code, before, after }) => {
            const permission = catalog.data?.find(p => p.code === code);
            const display = (scopes: string[] | null) => scopes?.length ? <ScopeChips scopes={scopes} />
              : t(scopes === null ? 'scope.notGranted' : permission?.supportedScopes?.length ? 'scope.missing' : 'scope.unscoped');
            return <TableRow key={code}>
              <TableCell component="th" scope="row"><PermissionLabel code={code} name={permission?.name} /></TableCell>
              <TableCell>{display(before)}</TableCell><TableCell>{display(after)}</TableCell>
            </TableRow>;
          })}</TableBody>
        </Table>}
      </FormDialog>}
      {confirmStatus && loaded && <FormDialog title={t(loaded.isActive ? 'roles.deactivateTitle' : 'roles.activateTitle')}
        description={`${loaded.code} · ${loaded.name}`} submitLabel={t(loaded.isActive ? 'roles.deactivate' : 'roles.activate')}
        submitAction={loaded.isActive ? 'void' : 'confirm'} pending={status.isPending} canSubmit error={null}
        onClose={() => setConfirmStatus(false)} onSubmit={() => status.mutate()}>
        {t(loaded.isActive ? 'roles.deactivateHint' : 'roles.activateHint', { count: affected })}
      </FormDialog>}
      {result && <ActionResultDialog result={result} onClose={() => setResult(undefined)} />}
    </>
  );
}

function GeneralTab({ value, editing, creating, errorOf, refs, onTouch, onChange }: {
  value: Draft; editing: boolean; creating: boolean; errorOf: (field: Field) => string | undefined;
  refs: Record<Field, React.RefObject<HTMLInputElement | null>>; onTouch: (field: Field) => void; onChange: (changes: Partial<Draft>) => void;
}) {
  const { t } = useTranslation();
  const codeError = errorOf('code');
  const nameError = errorOf('name');
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 2fr' }, gap: 2, maxWidth: 1080, pt: 0.5 }}>
      {creating
        ? <TextField label={t('roles.code')} value={value.code} required error={Boolean(codeError)} inputRef={refs.code}
            helperText={codeError ?? t('roles.codeHint')} onBlur={() => onTouch('code')}
            onChange={e => onChange({ code: e.target.value.toUpperCase() })} slotProps={{ htmlInput: { maxLength: 50 } }} />
        : <ReadOnlyField label={t('roles.code')} value={value.code} helperText={editing ? t('roles.codeLocked') : undefined} />}
      {editing
        ? <TextField label={t('roles.name')} value={value.name} required error={Boolean(nameError)} helperText={nameError} inputRef={refs.name}
            onBlur={() => onTouch('name')} onChange={e => onChange({ name: e.target.value })} slotProps={{ htmlInput: { maxLength: 200 } }} />
        : <ReadOnlyField label={t('roles.name')} value={value.name} />}
      <Box sx={{ gridColumn: '1 / -1' }}>
        {editing
          ? <TextField label={t('roles.description')} value={value.description} multiline minRows={2} fullWidth
              onChange={e => onChange({ description: e.target.value })} slotProps={{ htmlInput: { maxLength: 1000 } }} />
          : <ReadOnlyField label={t('roles.description')} value={value.description} multiline minRows={2} />}
      </Box>
    </Box>
  );
}

const permissionColumns = {
  display: 'grid', gridTemplateColumns: 'minmax(0, 55fr) minmax(0, 45fr)',
  gap: { xs: 1, sm: 2 }, alignItems: 'center', px: { xs: 1, sm: 2 }, py: 0.5,
};

function PermissionsTab({ catalog, selected, readOnly, system, scopes, missing, onChange, onScopeChange }: {
  scopes: Record<string, string[]>; missing: string[]; onScopeChange: (code: string, scopes: string[]) => void;
  catalog: CatalogPermission[]; selected: string[]; readOnly: boolean; system: boolean; onChange: (codes: string[]) => void;
}) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [onlySelected, setOnlySelected] = useState(false);
  const modules = sortModules([...new Set(catalog.map(p => p.module))]);
  const [open, setOpen] = useState<string[]>(modules);
  const needle = q.trim().toLowerCase();
  const visible = (p: CatalogPermission) => (!needle || p.name.toLowerCase().includes(needle) || p.code.toLowerCase().includes(needle))
    && (!onlySelected || selected.includes(p.code));
  const toggle = (code: string, checked: boolean) => onChange(checked ? [...selected, code] : selected.filter(c => c !== code));
  return (
    <Stack spacing={1.5}>
      {/* COMMON-LIST-TOOLBAR-001: the controls of a long list stay in view (sticky at the top of the one panel scroller). */}
      {/* The panel's own padding (spacing 2) is covered too, so rows never show above the pinned toolbar. */}
      <Stack spacing={1.5} data-permission-toolbar sx={{ position: 'sticky', top: theme => theme.spacing(-2), mt: -2, pt: 2, zIndex: 2, bgcolor: 'background.paper', pb: 1.5,
        boxShadow: theme => `0 1px 0 ${theme.palette.divider}` }}>
        {missing.length > 0 && <Alert severity="warning">{t('scope.requiredPermissions', { codes: missing.join(', ') })}</Alert>}
        <Typography variant="caption" color="text.secondary">{t('scope.union')}</Typography>
        {system && <Alert severity="info">{t('roles.systemPermissions')}</Alert>}
        <FilterToolbar>
          <SearchInput label={t('common.search')} placeholder={t('roles.permissionSearch')} value={q} onChange={setQ} sx={{ flex: '0 1 380px', minWidth: 220 }} />
          <FilterToolbarItem>
            <FormControlLabel sx={{ m: 0 }} control={<Switch checked={onlySelected} onChange={e => setOnlySelected(e.target.checked)} />} label={t('roles.onlySelected')} />
          </FilterToolbarItem>
          <FilterToolbarItem><Typography variant="body2" sx={{ fontWeight: 600 }}>{t('roles.totalSelected', { count: selected.length, total: catalog.length })}</Typography></FilterToolbarItem>
          <FilterToolbarItem>
            <Button size="small" onClick={() => setOpen(modules)}>{t('roles.expandAll')}</Button>
            <Button size="small" onClick={() => setOpen([])}>{t('roles.collapseAll')}</Button>
          </FilterToolbarItem>
        </FilterToolbar>
      </Stack>
      {modules.map(module => {
        const all = catalog.filter(p => p.module === module);
        const shown = all.filter(visible);
        if (!shown.length) return null;
        const count = all.filter(p => selected.includes(p.code)).length;
        const expanded = open.includes(module) || Boolean(needle);
        return (
          <Accordion key={module} disableGutters variant="outlined" expanded={expanded}
            onChange={(_e, isOpen) => setOpen(previous => isOpen ? [...previous, module] : previous.filter(m => m !== module))}>
            <AccordionSummary expandIcon={<ExpandMore />}>
              <Typography sx={{ fontWeight: 600 }}>{t(`roles.modules.${module}`, { defaultValue: module })}</Typography>
              <Typography color="text.secondary" sx={{ ml: 1 }}>{t('roles.selectedCount', { count, total: all.length })}</Typography>
            </AccordionSummary>
            <AccordionDetails sx={{ p: 0 }}>
              <Box sx={{ ...permissionColumns, bgcolor: 'action.hover' }}>
                <Typography variant="subtitle2">{t('scope.functional')}</Typography>
                <Typography variant="subtitle2">{t('scope.label')}</Typography>
              </Box>
              {shown.map(p => {
                const locked = p.adminOnly && !system;
                const checked = selected.includes(p.code);
                const view = p.code.slice(0, p.code.lastIndexOf('.')) + '.VIEW';
                const needsView = checked && p.code !== view && catalog.some(permission => permission.code === view) && !selected.includes(view);
                const control = <Checkbox checked={checked} disabled={readOnly || locked} onChange={e => toggle(p.code, e.target.checked)}
                  slotProps={{ input: { 'aria-label': `${p.name} (${p.code})`, ...(locked ? { 'aria-describedby': `admin-only-${p.code}` } : {}) } }}
                  // Read-only stays legible: the checked state keeps the primary color (not the disabled grey).
                  sx={readOnly && !locked ? { '&.Mui-disabled': { color: checked ? 'primary.main' : 'action.active' } } : undefined} />;
                return (
                  <Box key={p.code} data-permission-row sx={{ ...permissionColumns, borderTop: 1, borderColor: 'divider' }}>
                    <Stack direction="row" sx={{ alignItems: 'center' }}>
                      {readOnly && system ? <Typography aria-hidden sx={{ px: 1 }}>{checked ? '✓' : '·'}</Typography> : control}
                      <Box sx={{ minWidth: 0, flex: 1, py: 0.5 }}>
                        <PermissionLabel name={p.name} code={p.code} />
                        {needsView && <Typography variant="caption" color="warning.main" sx={{ display: 'block' }}>
                          {t('scope.missingView', { code: view })}
                        </Typography>}
                        {locked && <Typography id={`admin-only-${p.code}`} variant="caption" color="text.secondary" sx={{ display: 'block' }}>{t('roles.adminOnly')}</Typography>}
                      </Box>
                    </Stack>
                    {checked && Boolean(p.supportedScopes?.length) && (readOnly
                      ? <Box sx={{ color: missing.includes(p.code) ? 'warning.dark' : 'text.secondary' }}>
                          {missing.includes(p.code) ? t('scope.missing') : <ScopeChips scopes={scopes[p.code] ?? []} />}
                        </Box>
                      : <TextField select size="small" value={scopes[p.code] ?? []}
                          error={missing.includes(p.code)} helperText={missing.includes(p.code) ? t('scope.missing') : undefined}
                          fullWidth
                          slotProps={{ select: { multiple: true, renderValue: value =>
                            <ScopeChips scopes={value as string[]} focusable={false} />,
                            inputProps: { 'aria-label': t('scope.label') + ' · ' + p.code } } }}
                          onChange={event => {
                            const raw = event.target.value as unknown as string | string[];
                            const next = typeof raw === 'string' ? raw.split(',') : raw;
                            const current = scopes[p.code] ?? [];
                            onScopeChange(p.code, next.includes('ALL') ? (current.includes('ALL') ? next.filter(scope => scope !== 'ALL') : ['ALL']) : next);
                          }}>
                          {sortScopes(p.supportedScopes).map(scope => <MenuItem key={scope} value={scope} title={t('scope.hints.' + scope)}>
                            <Box component="span" aria-hidden sx={{ width: 26 }}>{(scopes[p.code] ?? []).includes(scope) ? '✓' : ''}</Box>{t('scope.types.' + scope)}
                          </MenuItem>)}
                        </TextField>)}
                  </Box>
                );
              })}
            </AccordionDetails>
          </Accordion>
        );
      })}
      {!catalog.some(visible) && <Typography color="text.secondary">{t('roles.noPermissionMatch')}</Typography>}
    </Stack>
  );
}

function UsersTab({ users, editing, selfId, onChange }: { users: RoleUser[]; editing: boolean; selfId?: number; onChange: (users: RoleUser[]) => void }) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);
  const columns: GridColDef<RoleUser>[] = [
    { field: 'username', headerName: t('login.username'), minWidth: 160, flex: 1 },
    { field: 'fullName', headerName: t('account.fullName'), minWidth: 200, flex: 1.5 },
    { field: 'isActive', headerName: t('roles.accountStatus'), width: 150, renderCell: ({ row }) => <ActiveChip active={row.isActive} /> },
  ];
  if (editing) columns.push({ field: 'actions', headerName: t('common.actions'), width: 96, sortable: false, align: 'center',
    renderCell: ({ row, tabIndex }) => row.id === selfId
      ? <Tooltip title={t('roles.selfHint')}><span><IconButton size="small" disabled tabIndex={tabIndex}><PersonRemove fontSize="small" /></IconButton></span></Tooltip>
      : <Tooltip title={t('roles.removeUser')}><IconButton size="small" color="error" tabIndex={tabIndex} aria-label={`${t('roles.removeUser')} ${row.username}`}
          onClick={() => onChange(users.filter(u => u.id !== row.id))}><PersonRemove fontSize="small" /></IconButton></Tooltip> });
  return (
    <Stack spacing={1.5}>
      <Stack direction="row" sx={{ alignItems: 'center', gap: 1.5 }}>
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>{t('roles.usersHint')}</Typography>
        {editing && <ActionButton action="add" variant="outlined" onClick={() => setPicking(true)}>{t('roles.addUsers')}</ActionButton>}
      </Stack>
      <DataTable rows={users} columns={columns} emptyHint={t('roles.noUsers')} />
      {picking && <UserPicker assigned={users.map(u => u.id)} selfId={selfId} onClose={() => setPicking(false)}
        onConfirm={picked => { onChange([...users, ...picked]); setPicking(false); }} />}
    </Stack>
  );
}

/**
 * Common Picker pattern (COMMON-LIST-002, like Product Picker): server-side search, sort and pages; selection kept across
 * pages and searches; assigned users locked; Cancel changes nothing. The role keeps the picked users only on Save.
 */
function UserPicker({ assigned, selfId, onClose, onConfirm }: { assigned: number[]; selfId?: number; onClose: () => void; onConfirm: (users: RoleUser[]) => void }) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const debounced = useDebouncedText(q);
  const [page, setPage] = useState<GridPaginationModel>({ page: 0, pageSize: 25 });
  const [sort, setSort] = useState<{ field: string; sort: 'asc' | 'desc' }>({ field: 'username', sort: 'asc' });
  const [picked, setPicked] = useState(new Map<number, RoleUser>());
  // Stable reference: a new sortModel object each render reads as a sort change and sends the grid back to page 1.
  const sortModel = useMemo(() => [sort], [sort]);
  const params = new URLSearchParams({ sort: sort.field, direction: sort.sort, page: String(page.page), size: String(page.pageSize) });
  if (debounced.trim()) params.set('q', debounced.trim());
  const options = useServerList<RoleUser>('/admin/roles/user-options', params);
  const rows = options.data?.items ?? [];
  const select = (changed: RoleUser[], checked: boolean) => setPicked(previous => {
    const next = new Map(previous);
    for (const user of changed) if (checked) next.set(user.id, user); else next.delete(user.id);
    return next;
  });
  return (
    <FormDialog title={t('roles.addUsers')} submitLabel={t('roles.addPicked')} submitAction="confirm" width={900}
      canSubmit={picked.size > 0} pending={false} error={options.error} pageGuardsNavigation
      footerAside={t('roles.pickedCount', { count: picked.size })} onClose={onClose} onSubmit={() => onConfirm([...picked.values()])}>
      <FilterToolbar refreshing={options.isFetching} onRefresh={() => {
        setQ(''); setSort({ field: 'username', sort: 'asc' }); setPage(previous => ({ ...previous, page: 0 })); void options.refetch();
      }}>
        <SearchInput label={t('common.search')} placeholder={t('roles.userSearch')} value={q}
          onChange={value => { setQ(value); setPage(previous => ({ ...previous, page: 0 })); }} sx={{ flex: '1 1 260px' }} />
      </FilterToolbar>
      <DataTable rows={rows} rowCount={options.data?.total ?? 0} loading={options.isFetching} error={options.error}
        paginationMode="server" sortingMode="server" paginationModel={page} onPaginationModelChange={setPage}
        sortModel={sortModel} onSortModelChange={model => { if (model[0]?.sort) setSort({ field: model[0].field, sort: model[0].sort }); setPage(previous => ({ ...previous, page: 0 })); }}
        maxHeight="min(48dvh, 460px)" emptyHint={t('roles.noUserMatch')}
        getRowClassName={({ id }) => picked.has(Number(id)) ? 'common-grid-selected' : ''}
        columns={[
          pickerSelectionColumn<RoleUser>(row => picked.has(row.id), select, row => row.username, false, row => assigned.includes(row.id)),
          { field: 'username', headerName: t('login.username'), minWidth: 160, flex: 1 },
          { field: 'fullName', headerName: t('account.fullName'), minWidth: 200, flex: 1.5 },
          { field: 'isActive', headerName: t('roles.accountStatus'), width: 150, renderCell: ({ row }) => <ActiveChip active={row.isActive} /> },
          { field: 'assigned', headerName: '', width: 110, sortable: false, renderCell: ({ row }) => assigned.includes(row.id)
            ? <Typography variant="caption" color="text.secondary">{t('roles.alreadyAssigned')}</Typography> : null },
        ]} />
    </FormDialog>
  );
}

/** F31: diff rows follow the shared module order, then the permission code. */
function sortDiff<T extends { code: string }>(rows: T[], catalog: CatalogPermission[]) {
  const moduleOf = (code: string) => catalog.find(p => p.code === code)?.module ?? '';
  const modules = sortModules([...new Set(rows.map(row => moduleOf(row.code)))]);
  return [...rows].sort((a, b) => modules.indexOf(moduleOf(a.code)) - modules.indexOf(moduleOf(b.code)) || a.code.localeCompare(b.code));
}

function permissionDiff(initial: Draft, next: Draft) {
  return [...new Set([...initial.permissions, ...next.permissions])].sort().flatMap(code => {
    const before = initial.permissions.includes(code) ? scopesOf(initial, code) : null;
    const after = next.permissions.includes(code) ? scopesOf(next, code) : null;
    return before && after && sameSet(before, after) ? [] : [{ code, before, after }];
  });
}

interface Impact {
  usersAdded: number; usersRemoved: number; usersKept: number; usersAfter: number;
  permissionsAdded: number; permissionsRemoved: number; active: boolean;
}

/** F-OA1.3-18: who a save affects, from the loaded and the prepared role (no double counting). */
export function saveImpact(initial: Draft, next: Draft, active: boolean): Impact {
  const before = initial.users.map(u => u.id);
  const after = next.users.map(u => u.id);
  return {
    usersAdded: after.filter(id => !before.includes(id)).length,
    usersRemoved: before.filter(id => !after.includes(id)).length,
    usersKept: after.filter(id => before.includes(id)).length,
    usersAfter: after.length,
    permissionsAdded: next.permissions.filter(p => !initial.permissions.includes(p)).length,
    permissionsRemoved: initial.permissions.filter(p => !next.permissions.includes(p)).length,
    active,
  };
}

function SaveImpact({ impact: i }: { impact: Impact }) {
  const { t } = useTranslation();
  const permissionsChanged = i.permissionsAdded > 0 || i.permissionsRemoved > 0;
  const lines = [
    i.usersAdded > 0 && t('roles.impact.usersAdded', { count: i.usersAdded }),
    i.usersRemoved > 0 && t('roles.impact.usersRemoved', { count: i.usersRemoved }),
    permissionsChanged && t('roles.impact.permissions', { added: i.permissionsAdded, removed: i.permissionsRemoved }),
    t('scope.assignedUsers', { count: i.usersAfter }),
  ].filter(Boolean) as string[];
  const effects = !i.active ? [t('roles.impact.inactive')] : [
    i.usersAdded > 0 && t('roles.impact.addedGet'),
    i.usersRemoved > 0 && t('roles.impact.removedLose'),
    permissionsChanged && i.usersKept > 0 && t('roles.impact.keptChange', { count: i.usersKept }),
  ].filter(Boolean) as string[];
  return (
    <Stack spacing={1}>
      {lines.map(line => <Typography key={line}>{line}</Typography>)}
      {effects.map(line => <Typography key={line} color="text.secondary">{line}</Typography>)}
      <Typography color="text.secondary">{t('roles.impact.otherRoles')}</Typography>
    </Stack>
  );
}
