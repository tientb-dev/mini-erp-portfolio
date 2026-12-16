import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ExpandCollapseAll } from '../../shared/components/ExpandCollapseAll';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Autocomplete, Box, Collapse, IconButton, LinearProgress, List, ListItemButton, ListItemText, MenuItem, Paper, Stack, TextField, Tooltip, Typography } from '@mui/material';
import ExpandMore from '@mui/icons-material/ExpandMore';
import ChevronRight from '@mui/icons-material/ChevronRight';
import AddCircleOutline from '@mui/icons-material/AddCircleOutlineOutlined';
import AccountTree from '@mui/icons-material/AccountTreeOutlined';
import Business from '@mui/icons-material/BusinessOutlined';
import Groups from '@mui/icons-material/GroupsOutlined';
import { api, ApiError } from '../../services/api-client';
import { fillMedia } from '../../config/theme';
import { ActionResultDialog, ActiveChip, DetailTabs, ErrorAlert, FormDialog, ImpactConfirmDialog, ListPageLayout } from '../../shared/components';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import { ActionButton } from '../../shared/components/ActionButton';
import { ActivityHistoryTable, type ActivityEntry } from '../../shared/components/ActivityHistoryTable';
import { DocumentFormCell, DocumentFormGrid } from '../../shared/components/DocumentFormGrid';
import { DocumentRecordList } from '../../shared/components/DocumentRecordList';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { SearchInput } from '../../shared/components/SearchInput';
import { useMe } from '../identity';
import { OrgUnitMembers, useMembers } from './OrgUnitMembers';
import { PersonRef, personLabel } from './users-api';

export interface OrgNode { id: number; code: string; name: string; parentId: number | null; isActive: boolean; version: number; memberCount?: number }
interface UnitRef { id: number; code: string; name: string }
interface OrgUnit {
  id: number; code: string; name: string; description: string | null; isActive: boolean; version: number; parent: UnitRef | null; headUserId: number | null;
  head: PersonRef | null;
  /** ORG-01: why it cannot be deleted (error code), or null for a never-used unit; the server checks again. */
  deleteBlocker: string | null;
}

const PATH = '/admin/org-units';
const CODE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,49}$/;
const label = (u: Pick<UnitRef, 'code' | 'name'>) => `${u.code} · ${u.name}`;

/** Units from the root down to `id` (inclusive), from the loaded tree. */
export function pathTo(nodes: OrgNode[], id: number | null): OrgNode[] {
  const byId = new Map(nodes.map(n => [n.id, n]));
  const path: OrgNode[] = [];
  for (let n = id === null ? undefined : byId.get(id); n && !path.includes(n); n = n.parentId === null ? undefined : byId.get(n.parentId)) path.unshift(n);
  return path;
}

/** Depth-first tree order with depth, so a flat list reads like the tree. */
export function treeOrder(children: Map<number | null, OrgNode[]>): { node: OrgNode; depth: number }[] {
  const out: { node: OrgNode; depth: number }[] = [];
  const walk = (parent: number | null, depth: number) => {
    for (const node of [...(children.get(parent) ?? [])].sort((a, b) => a.code.localeCompare(b.code))) { out.push({ node, depth }); walk(node.id, depth + 1); }
  };
  walk(null, 0);
  return out;
}

// F29: the page remounts per selected unit (AppShell keys pages by id), so the open branches live for the session here.
let rememberedExpanded = new Set<number>();
/** Test isolation only: forget the remembered open branches. */
export const forgetOrgTreeState = () => { rememberedExpanded = new Set(); };

/** Ids of `id` and every unit below it. */
function subtree(children: Map<number | null, OrgNode[]>, id: number) {
  const ids = new Set([id]);
  for (const current of ids) for (const child of children.get(current) ?? []) ids.add(child.id);
  return ids;
}

/**
 * Cơ cấu tổ chức (OA2.2, BA-UI-02): tree (~30%) + detail panel. No drag-and-drop; the parent changes through the form,
 * with a confirmation. `/org-units/:id` selects a unit.
 */
export function OrgUnitsPage({ initialId }: { initialId?: number }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const canManage = Boolean(useMe().data?.permissions.includes('ORGANIZATION.MANAGE'));
  const tree = useQuery({ queryKey: [PATH, 'tree'], queryFn: () => api<OrgNode[]>(`${PATH}/tree`) });
  const nodes = useMemo(() => tree.data ?? [], [tree.data]);
  const children = useMemo(() => {
    const map = new Map<number | null, OrgNode[]>();
    for (const n of nodes) map.set(n.parentId, [...(map.get(n.parentId) ?? []), n]);
    return map;
  }, [nodes]);
  const [q, setQ] = useState('');
  const [expanded, setExpandedState] = useState<Set<number>>(() => new Set(rememberedExpanded));
  const setExpanded = (next: Set<number> | ((previous: Set<number>) => Set<number>)) => setExpandedState(previous => {
    const value = typeof next === 'function' ? next(previous) : next;
    rememberedExpanded = value;
    return value;
  });
  // F29: a deep link, a selection or a move always shows the selected unit: open its ancestors and bring it into view.
  // Keyed by the unit's ancestor path, so a move to another parent opens the new branch too.
  const revealed = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!initialId || !nodes.length) return;
    const ancestors = pathTo(nodes, initialId).slice(0, -1).map(n => n.id);
    const key = `${initialId}:${ancestors.join('/')}`;
    if (revealed.current === key) return;
    revealed.current = key;
    if (ancestors.some(id => !expanded.has(id))) setExpanded(previous => new Set([...previous, ...ancestors]));
    requestAnimationFrame(() => document.querySelector(`[data-org-node="${initialId}"]`)?.scrollIntoView?.({ block: 'nearest' }));
  }, [initialId, nodes]);
  const [dialog, setDialog] = useState<{ parentId: number | null } | { edit: OrgUnit }>();
  // Creating opens the new unit (new route key, remount): the result travels in the history state.
  const listResult = (useLocation().state as { listResult?: ActionResult } | null)?.listResult;
  const [result, setResult] = useState<ActionResult | undefined>(listResult);
  const term = q.trim().toLowerCase();
  // Search keeps each match's ancestor path so the result stays in context (BA-UI-02).
  const shown = useMemo(() => {
    if (!term) return undefined;
    const byId = new Map(nodes.map(n => [n.id, n]));
    const ids = new Set<number>();
    for (const n of nodes) if (n.code.toLowerCase().includes(term) || n.name.toLowerCase().includes(term)) {
      for (let p: OrgNode | undefined = n; p && !ids.has(p.id); p = byId.get(p.parentId ?? -1)) ids.add(p.id);
    }
    return ids;
  }, [nodes, term]);
  const open = (id: number) => shown ? shown.has(id) : expanded.has(id);
  const toggle = (id: number) => setExpanded(previous => {
    const next = new Set(previous);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const refresh = () => qc.invalidateQueries({ queryKey: [PATH] });

  const renderLevel = (parentId: number | null, depth: number) => (children.get(parentId) ?? [])
    .filter(n => !shown || shown.has(n.id))
    .map(n => {
      const kids = (children.get(n.id) ?? []).filter(c => !shown || shown.has(c.id));
      const parent = Boolean(children.get(n.id)?.length);
      return <Box key={n.id} component="li" sx={{ listStyle: 'none' }}>
        {/* F09: icon by depth (level 1 business, 2 tree, 3+ groups), parents in bold; guide lines and the level mark the depth. */}
        <ListItemButton dense selected={n.id === initialId} data-org-node={n.id} onClick={() => navigate(`/org-units/${n.id}`)}
          sx={{ pl: 0.5, color: n.isActive ? undefined : 'text.disabled', '&:hover .org-add-child, &:focus-within .org-add-child': { opacity: 1 } }}>
          <IconButton size="small" edge="start" aria-label={t(open(n.id) ? 'orgUnits.collapse' : 'orgUnits.expand', { code: n.code })}
            sx={{ visibility: kids.length ? 'visible' : 'hidden', mr: 0.25 }} onClick={event => { event.stopPropagation(); toggle(n.id); }}>
            {open(n.id) ? <ExpandMore fontSize="small" /> : <ChevronRight fontSize="small" />}
          </IconButton>
          <Box aria-hidden sx={{ display: 'flex', mr: 1, color: n.isActive ? (parent ? 'primary.main' : 'text.secondary') : 'text.disabled' }}>
            {depth === 0 ? <Business fontSize="small" /> : depth === 1 ? <AccountTree fontSize="small" /> : <Groups fontSize="small" />}
          </Box>
          <ListItemText primary={<OverflowTooltip text={label(n)} />}
            secondary={[t('orgUnits.level', { n: depth + 1 }), t('orgUnits.childCount', { count: children.get(n.id)?.length ?? 0 }),
              t('orgUnits.memberCount', { count: n.memberCount ?? 0 }), !n.isActive && t('common.inactive')].filter(Boolean).join(' · ')}
            slotProps={{ primary: { variant: 'body2', component: 'div', sx: { fontWeight: parent ? 600 : 400 } }, secondary: { variant: 'caption' } }} sx={{ minWidth: 0 }} />
          {canManage && n.isActive && <Tooltip title={t('orgUnits.addChild')}>
            <IconButton className="org-add-child" size="small" aria-label={t('orgUnits.addChildTo', { code: n.code })}
              sx={{ ml: 0.5, opacity: { xs: 1, md: 0 }, color: 'primary.main' }}
              onClick={event => { event.stopPropagation(); setDialog({ parentId: n.id }); }}><AddCircleOutline fontSize="small" /></IconButton>
          </Tooltip>}
        </ListItemButton>
        {kids.length > 0 && <Collapse in={open(n.id)} unmountOnExit>
          <List disablePadding sx={{ ml: 1.75, pl: 1, borderLeft: 1, borderColor: 'divider' }}>{renderLevel(n.id, depth + 1)}</List>
        </Collapse>}
      </Box>;
    });

  return (
    <>
      <ListPageLayout fill title={t('nav.orgUnits')} error={tree.error}
        actions={canManage && <ActionButton action="add" onClick={() => setDialog({ parentId: null })}>{t('orgUnits.create')}</ActionButton>}>
        {/* Fill screens: both panels take the remaining height and scroll on their own; search/toolbar and unit header stay put. */}
        <Stack data-fill-grow direction={{ xs: 'column', md: 'row' }} spacing={2}
          sx={{ alignItems: 'flex-start', [fillMedia]: { flex: '1 1 0', minHeight: 0, alignItems: 'stretch' } }}>
          <Paper sx={{ width: { xs: '100%', md: '30%' }, minWidth: { md: 280 }, flexShrink: 0, p: 1.5,
            [fillMedia]: { display: 'flex', flexDirection: 'column', minHeight: 0 } }}>
            <Stack spacing={1} sx={{ flexShrink: 0, pb: 1 }}>
              <SearchInput label={t('common.search')} placeholder={t('searchFields.codeOrName')} value={q} onChange={setQ} />
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <ExpandCollapseAll expandLabel={t('orgUnits.expandAll')} collapseLabel={t('orgUnits.collapseAll')} disabled={!nodes.length}
                  onExpand={() => setExpanded(new Set(nodes.map(n => n.id)))} onCollapse={() => setExpanded(new Set())} />
                <Box sx={{ flex: 1 }} />
                <ActionButton action="refresh" size="small" disabled={tree.isFetching} onClick={() => void refresh()} sx={{ height: 32 }}>{t('common.refresh')}</ActionButton>
              </Stack>
            </Stack>
            <Box sx={{ [fillMedia]: { flex: '1 1 0', minHeight: 0, overflowY: 'auto' } }}>
              {tree.isSuccess && (shown?.size === 0 || !nodes.length)
                ? <Typography variant="body2" color="text.secondary" sx={{ p: 1 }}>{t(nodes.length ? 'orgUnits.noMatch' : 'orgUnits.empty')}</Typography>
                : <List dense disablePadding aria-label={t('nav.orgUnits')}>{renderLevel(null, 0)}</List>}
            </Box>
          </Paper>
          <Box sx={{ flex: 1, minWidth: 0, width: '100%', [fillMedia]: { display: 'flex', flexDirection: 'column', minHeight: 0 } }}>
            {initialId ? <OrgUnitDetail key={initialId} id={initialId} canManage={canManage}
              childCount={children.get(initialId)?.length ?? 0} memberCount={nodes.find(n => n.id === initialId)?.memberCount ?? 0} activeChildCount={children.get(initialId)?.filter(c => c.isActive).length ?? 0}
              onAddChild={parentId => setDialog({ parentId })} onEdit={edit => setDialog({ edit })} onResult={setResult} onChanged={refresh}
              // ORG-01: the deleted unit's parent stays selected (its branch is already open), or nothing for a root.
              onDeleted={(deleted, parentId) => {
                void qc.invalidateQueries({ queryKey: [PATH], predicate: q => !q.queryKey.includes(initialId) });
                navigate(parentId ? `/org-units/${parentId}` : '/org-units', { replace: true, state: { listResult: deleted } });
              }} />
              : <Paper sx={{ p: 3 }}><Typography color="text.secondary">{t('orgUnits.selectHint')}</Typography></Paper>}
          </Box>
        </Stack>
      </ListPageLayout>
      {dialog && <OrgUnitDialog nodes={nodes} subtreeOf={id => subtree(children, id)}
        unit={'edit' in dialog ? dialog.edit : undefined} parentId={'edit' in dialog ? dialog.edit.parent?.id ?? null : dialog.parentId}
        onClose={() => setDialog(undefined)} onFailed={setResult}
        onSaved={(saved, id) => { setDialog(undefined); void refresh(); if (id) navigate(`/org-units/${id}`, { state: { listResult: saved } }); else setResult(saved); }} />}
      {result && <ActionResultDialog result={result} onClose={() => { setResult(undefined); if (listResult) navigate({ search: window.location.search }, { replace: true, state: null }); }} />}
    </>
  );
}

/** F01: the native-looking tooltip only when the text is cut by the ellipsis. */
function OverflowTooltip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  // F30: measure through a ref; with enterDelay the event's currentTarget is already null when onOpen runs.
  const ref = useRef<HTMLSpanElement>(null);
  return <Tooltip title={text} open={open} onClose={() => setOpen(false)} enterDelay={400}
    onOpen={() => { const el = ref.current; setOpen(Boolean(el && el.scrollWidth > el.clientWidth)); }}>
    <Box ref={ref} component="span" sx={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text}</Box>
  </Tooltip>;
}

function OrgUnitDetail({ id, canManage, childCount, memberCount, activeChildCount, onAddChild, onEdit, onResult, onChanged, onDeleted }: {
  id: number; canManage: boolean; childCount: number; memberCount: number; activeChildCount: number; onAddChild: (parentId: number) => void; onEdit: (unit: OrgUnit) => void;
  onResult: (result: ActionResult) => void; onChanged: () => void; onDeleted: (result: ActionResult, parentId: number | null) => void;
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState('general');
  const [confirmStatus, setConfirmStatus] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const unit = useQuery({ queryKey: [PATH, 'detail', id], queryFn: () => api<OrgUnit>(`${PATH}/${id}`) });
  const history = useQuery({ queryKey: [PATH, 'history', id, unit.data?.version], enabled: tab === 'history' && unit.isSuccess,
    queryFn: () => api<{ items: ActivityEntry[]; nextCursor: number | null }>(`${PATH}/${id}/history`) });
  const u = unit.data;
  const status = useMutation({
    mutationFn: () => api(`${PATH}/${id}/status`, { method: 'PATCH', body: JSON.stringify({ isActive: !u!.isActive, version: u!.version }) }),
    onSettled: () => { setConfirmStatus(false); onChanged(); },
    onSuccess: () => onResult({ success: true, message: label(u!), status: t(u!.isActive ? 'common.inactive' : 'common.active'),
      title: t('master.resultSuccess', { action: t(u!.isActive ? 'master.disable' : 'master.activate') }) }),
    onError: error => onResult({ success: false, error, message: label(u!),
      title: t('master.resultFailure', { action: t(u!.isActive ? 'master.disable' : 'master.activate') }) }),
  });
  const remove = useMutation({
    mutationFn: () => api(`${PATH}/${id}`, { method: 'DELETE', body: JSON.stringify({ version: u!.version }) }),
    onSettled: () => setConfirmDelete(false),
    // The page refreshes everything but this unit's own queries (a 404 while it moves to the parent).
    onSuccess: () => { onDeleted({ success: true, message: label(u!), title: t('master.resultSuccess', { action: t('orgUnits.delete') }) }, u!.parent?.id ?? null); },
    onError: error => { onChanged(); onResult({ success: false, error, message: label(u!), title: t('master.resultFailure', { action: t('orgUnits.delete') }) }); },
  });
  if (!u) return <Paper sx={{ p: 3 }}>{unit.isError ? <ErrorAlert error={unit.error} /> : <LinearProgress aria-label={t('common.loading')} />}</Paper>;
  return (
    <Stack spacing={1.5} sx={{ [fillMedia]: { flex: '1 1 0', minHeight: 0 } }}>
      <Paper sx={{ p: 2, flexShrink: 0 }}>
        {/* ORG-01: four actions no longer fit beside the title at 1366px; below xl they wrap under it instead of squeezing the name. */}
        <Stack direction={{ xs: 'column', xl: 'row' }} spacing={1.5} sx={{ alignItems: { xl: 'center' } }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="h6" sx={{ overflowWrap: 'anywhere' }}>{u.name}</Typography>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography variant="body2" color="text.secondary">{u.code}</Typography>
              <ActiveChip active={u.isActive} />
            </Stack>
          </Box>
          {canManage && <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
            {/* ORG-01: only a never-used unit; otherwise disabled with the reason (the server decides on delete). */}
            <Tooltip title={u.deleteBlocker ? t(`errors.${u.deleteBlocker}`) : ''}>
              <span><ActionButton action="delete" variant="outlined" disabled={Boolean(u.deleteBlocker)}
                onClick={() => setConfirmDelete(true)}>{t('orgUnits.delete')}</ActionButton></span>
            </Tooltip>
            {/* F05: blocked up front from the loaded tree; the server still enforces ORG_UNIT_HAS_ACTIVE_CHILDREN. */}
            {/* ORG_UNIT_IN_USE: ACTIVE memberships block it too (server re-checks under org-tree). */}
            <Tooltip title={!u.isActive ? '' : activeChildCount ? t('orgUnits.disableBlocked', { count: activeChildCount }) : memberCount ? t('orgUnits.disableBlockedMembers', { count: memberCount }) : ''}>
              <span><ActionButton action={u.isActive ? 'void' : 'confirm'} variant="outlined" disabled={u.isActive && (activeChildCount > 0 || memberCount > 0)}
                onClick={() => setConfirmStatus(true)}>{t(u.isActive ? 'master.disable' : 'master.activate')}</ActionButton></span>
            </Tooltip>
            <ActionButton action="add" variant="outlined" disabled={!u.isActive} onClick={() => onAddChild(u.id)}>{t('orgUnits.addChild')}</ActionButton>
            <ActionButton action="edit" onClick={() => onEdit(u)}>{t('master.editAction')}</ActionButton>
          </Stack>}
        </Stack>
      </Paper>
      <DetailTabs value={tab} onChange={setTab} tabs={[
        { key: 'general', label: t('orgUnits.tabGeneral'), content: <DocumentFormGrid>
          <DocumentFormCell span={4}><ReadOnlyField label={t('orgUnits.code')} value={u.code} /></DocumentFormCell>
          <DocumentFormCell span={8}><ReadOnlyField label={t('orgUnits.name')} value={u.name} /></DocumentFormCell>
          <DocumentFormCell span={6}><ReadOnlyField label={t('orgUnits.parent')} value={u.parent ? label(u.parent) : t('orgUnits.root')} /></DocumentFormCell>
          <DocumentFormCell span={6}><ReadOnlyField label={t('orgUnits.head')} value={u.head ? personLabel(u.head) : t('orgUnits.headNone')} helperText={u.head ? undefined : t('orgUnits.headPending')} /></DocumentFormCell>
          <DocumentFormCell span={3}><ReadOnlyField label={t('orgUnits.childUnits')} value={String(childCount)} /></DocumentFormCell>
          <DocumentFormCell span={3}><ReadOnlyField label={t('orgUnits.members')} value={String(memberCount)} /></DocumentFormCell>
          <DocumentFormCell span={12}><ReadOnlyField label={t('master.fields.description')} value={u.description ?? ''} multiline minRows={2} /></DocumentFormCell>
        </DocumentFormGrid> },
        { key: 'members', label: `${t('orgUnits.tabMembers')} (${memberCount})`, content:
          <OrgUnitMembers unit={u} canManage={canManage} onResult={onResult} onChanged={onChanged} /> },
        { key: 'history', label: t('orgUnits.tabHistory'), content: history.data
          ? <DocumentRecordList key={u.version} path={`${PATH}/${id}/history`} items={history.data.items} nextCursor={history.data.nextCursor}
            render={items => <ActivityHistoryTable entries={items}
              actionLabel={action => t(`orgUnits.history.${action}`, { defaultValue: action })}
              fieldLabel={field => t(`orgUnits.${field}`, { defaultValue: field })} listLabel={key => key} />} />
          : history.error ? <ErrorAlert error={history.error} /> : <LinearProgress aria-label={t('common.loading')} /> },
      ]} />
      {confirmStatus && <FormDialog title={t(u.isActive ? 'orgUnits.disableTitle' : 'orgUnits.enableTitle')} description={label(u)}
        submitLabel={t(u.isActive ? 'master.disable' : 'master.activate')} submitAction={u.isActive ? 'void' : 'confirm'}
        pending={status.isPending} canSubmit error={null} onClose={() => setConfirmStatus(false)} onSubmit={() => status.mutate()}>
        {t(u.isActive ? 'orgUnits.disableHint' : 'orgUnits.enableHint')}
      </FormDialog>}
      {/* ORG-UX-01: onSuccess navigates to the parent while the mutation is still pending; the pending guard would drop it. */}
      {confirmDelete && <FormDialog pageGuardsNavigation title={t('orgUnits.deleteTitle')} description={label(u)} submitLabel={t('orgUnits.delete')} submitAction="delete"
        pending={remove.isPending} canSubmit error={null} onClose={() => setConfirmDelete(false)} onSubmit={() => remove.mutate()}>
        {t('orgUnits.deleteHint')}
      </FormDialog>}
    </Stack>
  );
}

function OrgUnitDialog({ nodes, subtreeOf, unit, parentId, onClose, onSaved, onFailed }: {
  nodes: OrgNode[]; subtreeOf: (id: number) => Set<number>; unit?: OrgUnit; parentId: number | null;
  onClose: () => void; onSaved: (result: ActionResult, id?: number) => void; onFailed: (result: ActionResult) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState({ code: unit?.code ?? '', name: unit?.name ?? '', description: unit?.description ?? '', parentId, headUserId: unit?.headUserId ?? null });
  // BA-ORG-10: the head is picked among the unit's ACTIVE members who are ACTIVE employees (server: HEAD_NOT_MEMBER, HEAD_INACTIVE).
  const members = useMembers(unit?.id ?? 0, Boolean(unit));
  const headOptions = (members.data ?? []).filter(m => m.employmentStatus === 'ACTIVE' || m.id === value.headUserId);
  // FE-VALIDATION-001 (AO3.2 F08): errors after leaving a field or pressing Save; Save is not disabled by validation.
  const [touched, setTouched] = useState<Partial<Record<string, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [confirmMove, setConfirmMove] = useState(false);
  const moved = Boolean(unit) && value.parentId !== (unit?.parent?.id ?? null);
  const dirty = value.code !== (unit?.code ?? '') || value.name !== (unit?.name ?? '') || value.description !== (unit?.description ?? '') || value.parentId !== parentId
    || value.headUserId !== (unit?.headUserId ?? null);
  // Active units only, and never the unit itself or its subtree (cycle); the server re-checks both.
  const blocked = unit ? subtreeOf(unit.id) : new Set<number>();
  const children = useMemo(() => {
    const map = new Map<number | null, OrgNode[]>();
    for (const n of nodes) map.set(n.parentId, [...(map.get(n.parentId) ?? []), n]);
    return map;
  }, [nodes]);
  const pathLabel = (id: number | null) => pathTo(nodes, id).map(n => n.code).join(' › ');
  // F17: tree order with depth and path; same validity rules as before (no self/subtree; inactive only if already the parent).
  type ParentOption = { id: number | null; code: string; name: string; depth: number; path: string; isActive: boolean };
  // Stable identities: a new option object per render would reset the typed search text (Autocomplete sees a new value).
  const parentOptions = useMemo<ParentOption[]>(() => [{ id: null, code: '', name: t('orgUnits.root'), depth: 0, path: '', isActive: true },
    ...treeOrder(children).filter(({ node }) => !blocked.has(node.id) && (node.isActive || node.id === unit?.parent?.id))
      .map(({ node, depth }) => ({ id: node.id, code: node.code, name: node.name, depth, isActive: node.isActive,
        path: pathTo(nodes, node.parentId).map(n => n.code).join(' › ') }))], [children, nodes, unit?.id, unit?.parent?.id, t]);
  const optionLabel = (o: ParentOption) => o.id === null ? o.name : label(o);
  const action = t(unit ? 'doc.saveEdit' : 'master.addAction');
  const target = () => label({ code: value.code.trim(), name: value.name.trim() });
  const save = useMutation({
    mutationFn: () => {
      const body = { name: value.name.trim(), description: value.description.trim() || null, parentId: value.parentId };
      return unit ? api(`${PATH}/${unit.id}`, { method: 'PUT', body: JSON.stringify({ ...body, version: unit.version,
          ...(value.headUserId !== unit.headUserId && { headUserId: value.headUserId }) }) })
        : api<{ id: number }>(PATH, { method: 'POST', body: JSON.stringify({ ...body, code: value.code.trim() }) });
    },
    onSuccess: created => onSaved({ success: true, title: t('master.resultSuccess', { action }), message: target() }, (created as { id?: number } | undefined)?.id),
    onError: error => {
      setConfirmMove(false);
      if (!(error instanceof ApiError && error.code === 'DUPLICATE_VALUE')) onFailed({ success: false, error, title: t('master.resultFailure', { action }), message: target() });
    },
  });
  const issues = {
    code: !value.code.trim() ? t('master.required') : !CODE.test(value.code.trim()) ? t('jobTitles.codeFormat')
      : save.error instanceof ApiError && save.error.code === 'DUPLICATE_VALUE' ? t('errors.DUPLICATE_VALUE') : undefined,
    name: !value.name.trim() ? t('master.required') : value.name.trim().length > 200 ? t('master.tooLong', { count: 200 }) : undefined,
    description: value.description.length > 1000 ? t('master.tooLong', { count: 1000 }) : undefined,
  };
  const ready = !issues.code && !issues.name && !issues.description;
  const shownIssue = (key: keyof typeof issues) => (submitted || touched[key] || save.isError) ? issues[key] : undefined;
  const blur = (key: keyof typeof issues) => () => setTouched(previous => ({ ...previous, [key]: true }));
  const focusFirstInvalid = () => { setSubmitted(true); requestAnimationFrame(() => document.querySelector<HTMLElement>('[role="dialog"] [aria-invalid="true"]')?.focus()); };
  const branch = blocked;
  const parentName = (id: number | null) => { const p = nodes.find(n => n.id === id); return p ? label(p) : t('orgUnits.root'); };
  const edit = (changes: Partial<typeof value>) => { setValue({ ...value, ...changes }); save.reset(); };
  const title = unit ? t('master.edit', { name: t('orgUnits.entity') }) : parentId ? t('orgUnits.addChildTitle') : t('master.create', { name: t('orgUnits.entity') });
  return (
    <>
      <FormDialog pageGuardsNavigation title={title} dirty={dirty} pending={save.isPending} error={null}
        submitLabel={action} submitAction="save" canSubmit onClose={onClose}
        onSubmit={() => !ready ? focusFirstInvalid() : moved ? setConfirmMove(true) : save.mutate()}>
        <DocumentFormGrid>
          <DocumentFormCell span={4}>{unit ? <ReadOnlyField label={t('orgUnits.code')} value={value.code} />
            : <TextField fullWidth size="small" required label={t('orgUnits.code')} value={value.code} disabled={save.isPending}
              error={Boolean(shownIssue('code'))} helperText={shownIssue('code')} onBlur={blur('code')} onChange={e => edit({ code: e.target.value })} />}</DocumentFormCell>
          <DocumentFormCell span={8}><TextField fullWidth size="small" required label={t('orgUnits.name')} value={value.name} disabled={save.isPending}
            error={Boolean(shownIssue('name'))} helperText={shownIssue('name')} onBlur={blur('name')} onChange={e => edit({ name: e.target.value })} /></DocumentFormCell>
          <DocumentFormCell span={6}><Autocomplete size="small" disableClearable options={parentOptions} disabled={save.isPending}
            value={parentOptions.find(o => o.id === value.parentId) ?? parentOptions[0]} getOptionLabel={optionLabel}
            isOptionEqualToValue={(a, b) => a.id === b.id} noOptionsText={t('orgUnits.parentNoMatch')}
            filterOptions={(list, { inputValue }) => {
              const q = inputValue.trim().toLocaleLowerCase();
              return !q ? list : list.filter(o => [o.code, o.name, o.path].some(v => v.toLocaleLowerCase().includes(q)));
            }}
            onChange={(_e, o) => edit({ parentId: o.id })}
            renderOption={({ key, ...props }, o) => <li key={key} {...props}>
              <Box sx={{ pl: o.depth * 2, minWidth: 0, width: '100%' }} title={optionLabel(o)}>
                <Typography variant="body2" noWrap>{optionLabel(o)}{!o.isActive && ` (${t('orgUnits.inactiveMark')})`}</Typography>
                {o.path && <Typography variant="caption" color="text.secondary" noWrap component="div">{o.path}</Typography>}
              </Box>
            </li>}
            renderInput={params => <TextField {...params} label={t('orgUnits.parent')} placeholder={t('orgUnits.parentSearch')}
              helperText={value.parentId ? pathLabel(value.parentId) : undefined} />} /></DocumentFormCell>
          <DocumentFormCell span={6}>{unit
            // F34: an unset head reads "Chưa chỉ định" instead of an empty box.
            ? <TextField select fullWidth size="small" label={t('orgUnits.head')} value={value.headUserId ?? ''} disabled={save.isPending}
                slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }} helperText={t('orgUnits.headPending')} onChange={e => edit({ headUserId: e.target.value === '' ? null : Number(e.target.value) })}>
                <MenuItem value="">{t('orgUnits.headNone')}</MenuItem>
                {headOptions.map(m => <MenuItem key={m.id} value={m.id}>{personLabel(m)}</MenuItem>)}
              </TextField>
            : <ReadOnlyField label={t('orgUnits.head')} value={t('orgUnits.headNone')} helperText={t('orgUnits.headAfterCreate')} />}</DocumentFormCell>
          <DocumentFormCell span={12}><TextField fullWidth size="small" multiline minRows={2} label={t('master.fields.description')} value={value.description}
            disabled={save.isPending} error={Boolean(shownIssue('description'))} helperText={shownIssue('description')} onBlur={blur('description')} onChange={e => edit({ description: e.target.value })} /></DocumentFormCell>
          {unit && <DocumentFormCell span={4}><Stack spacing={0.5} sx={{ alignItems: 'flex-start' }}>
            <Typography variant="caption">{t('common.status')}</Typography><ActiveChip active={unit.isActive} />
          </Stack></DocumentFormCell>}
        </DocumentFormGrid>
      </FormDialog>
      {confirmMove && unit && <ImpactConfirmDialog title={t('orgUnits.moveTitle')} target={label(unit)}
        summary={[t('orgUnits.moveSummary'), (value.name.trim() !== unit.name || value.description !== (unit.description ?? '') || value.headUserId !== unit.headUserId) && t('orgUnits.moveInfo')]}
        note={t('orgUnits.moveWarning')} noteSeverity="warning"
        sections={[
          { key: 'position', title: t('orgUnits.movePosition'), content: <Stack spacing={0.5} data-move-position>
            <Typography variant="body2"><b>{t('orgUnits.moveBefore')}:</b> {[pathLabel(unit.parent?.id ?? null) || t('orgUnits.root'), unit.code].join(' › ')}</Typography>
            <Typography variant="body2"><b>{t('orgUnits.moveAfter')}:</b> {[pathLabel(value.parentId) || t('orgUnits.root'), unit.code].join(' › ')}</Typography>
            <Typography variant="body2" color="text.secondary">{t('orgUnits.moveFromTo', { from: parentName(unit.parent?.id ?? null), to: parentName(value.parentId) })}</Typography>
          </Stack> },
          { key: 'branch', title: t('orgUnits.moveBranch'), content: <Typography variant="body2" data-move-branch>
            {t('orgUnits.moveBranchCounts', { units: t('orgUnits.moveBranchUnits', { count: branch.size - 1 }),
              members: t('orgUnits.moveBranchMembers', { count: [...branch].reduce((sum, id) => sum + (nodes.find(n => n.id === id)?.memberCount ?? 0), 0) }) })}
          </Typography> },
        ]}
        submitLabel={t('orgUnits.moveConfirm')} submitAction="confirm" pending={save.isPending}
        onConfirm={() => save.mutate()} onClose={() => setConfirmMove(false)} />}
    </>
  );
}
