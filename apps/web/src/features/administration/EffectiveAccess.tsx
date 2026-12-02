import { Fragment, useMemo } from 'react';
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Chip, IconButton, LinearProgress, Stack, Tooltip, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import ExpandMore from '@mui/icons-material/ExpandMore';
import WarningAmber from '@mui/icons-material/WarningAmberOutlined';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { permissionName } from './permission-names';
import { api } from '../../services/api-client';
import { ErrorAlert, FilterToolbar, StickyPanelHeader } from '../../shared/components';
import { SearchInput } from '../../shared/components/SearchInput';
import type { CatalogPermission } from './api';
import { groupCatalog } from './permission-objects';
import { ScopeChips } from './scope-labels';
import { USERS } from './users-api';

interface OrgUnit { id: number; code: string; name: string; parentId: number | null }
interface Source { roleId: number; roleCode: string; roleName: string; scopes: string[] }
interface EffectiveAccessSnapshot {
  grants: Record<string, string[] | null>;
  permissionModules: Record<string, string>;
  permissionNames: Record<string, string>;
  sources: Record<string, Source[]>;
  orgUnitIds: number[];
  orgUnits: OrgUnit[];
}

export const effectiveAccessKey = [USERS, 'effective-access'] as const;

/**
 * OA3 semantics, read as four mutually exclusive states (W3): `null` grant = no data scope required; a non-empty grant
 * is effective, `partial` when some source role grants it without a scope; an empty grant has no valid source (every
 * source lacks a scope) and gives no access.
 */
export type AccessState = 'unscoped' | 'valid' | 'partial' | 'invalid';
const FILTERS = ['all', 'unscoped', 'valid', 'partial', 'invalid'] as const;
type Filter = typeof FILTERS[number];
/** FIX02: search, filter, closed modules and open source details, kept by the user page across tab switches. */
export interface AccessView { search: string; filter: Filter; closed: string[]; expanded: string[] }
export const initialAccessView: AccessView = { search: '', filter: 'all', closed: [], expanded: [] };

export function accessState(grant: string[] | null, sources: Source[]): AccessState {
  if (grant === null) return 'unscoped';
  if (!grant.length) return 'invalid';
  return sources.some(source => !source.scopes.length) ? 'partial' : 'valid';
}

function UnitTree({ units, parent = null }: { units: OrgUnit[]; parent?: number | null }) {
  const children = units.filter(unit => parent === null ? !units.some(other => other.id === unit.parentId) : unit.parentId === parent);
  if (!children.length) return null;
  return <Box component="ul" sx={{ my: 0, pl: 2.5 }}>
    {children.map(unit => <Box component="li" key={unit.id}>
      <Typography variant="body2">{unit.code} · {unit.name}</Typography>
      <UnitTree units={units} parent={unit.id} />
    </Box>)}
  </Box>;
}

const columns = { display: 'grid', gridTemplateColumns: 'minmax(0, 9fr) minmax(0, 7fr) minmax(0, 5fr)', columnGap: 2, alignItems: 'center', pr: 2 } as const;

/**
 * Quyền hiệu lực (W3, OA5.3): read-only diagnosis of what the user really holds and from which roles. Same module →
 * object → action order as the Role editor (OA5.2); nothing here grants anything.
 * `pending`: the form holds unsaved role/warehouse/organization changes, which this saved snapshot does not include.
 * `inactiveReason`: why the user holds nothing (no account, account or employment inactive), shown instead of an empty list.
 */
export function EffectiveAccess({ id, pending, inactiveReason, view, onViewChange }: {
  id: number; pending: boolean; inactiveReason?: string; view: AccessView; onViewChange: (view: AccessView) => void;
}) {
  const { t } = useTranslation();
  const { search, filter, expanded, closed } = view;
  const setSearch = (value: string) => onViewChange({ ...view, search: value });
  const setFilter = (value: Filter) => onViewChange({ ...view, filter: value });
  const setExpanded = (next: (previous: string[]) => string[]) => onViewChange({ ...view, expanded: next(expanded) });
  const setClosed = (next: (previous: string[]) => string[]) => onViewChange({ ...view, closed: next(closed) });
  const access = useQuery({ queryKey: [...effectiveAccessKey, id], enabled: id > 0,
    queryFn: () => api<EffectiveAccessSnapshot>(USERS + '/' + id + '/effective-access') });
  const data = access.data;
  const catalog = useMemo<CatalogPermission[]>(() => data ? Object.keys(data.grants).map(code => ({ code, module: data.permissionModules[code] ?? '',
    name: permissionName(t, code, data.permissionNames[code]), description: null, adminOnly: false, supportedScopes: [] })) : [], [data, t]);
  const groups = useMemo(() => groupCatalog(catalog), [catalog]);
  if (!id) return <Alert severity="info">{t('scope.newUser')}</Alert>;
  // FIX03: no account or an inactive one holds nothing — the explanation alone, without search, filters or table.
  if (inactiveReason) return <Alert severity="info">{inactiveReason}</Alert>;
  if (access.error) return <ErrorAlert error={access.error} />;
  if (!data) return <LinearProgress aria-label={t('common.loading')} />;
  const { grants, sources, orgUnitIds, orgUnits } = data;
  const stateOf = (code: string) => accessState(grants[code], sources[code] ?? []);
  const counts = Object.fromEntries(FILTERS.map(f => [f, f === 'all' ? catalog.length : catalog.filter(p => stateOf(p.code) === f).length])) as Record<Filter, number>;
  const roles = new Map(Object.values(sources).flat().map(source => [source.roleId, source]));
  const needle = search.trim().toLocaleLowerCase();
  const visible = (p: CatalogPermission) => (!needle || p.code.toLocaleLowerCase().includes(needle) || p.name.toLocaleLowerCase().includes(needle))
    && (filter === 'all' || stateOf(p.code) === filter);
  const toggle = (code: string) => setExpanded(previous => previous.includes(code) ? previous.filter(c => c !== code) : [...previous, code]);
  return <Stack spacing={0.75} useFlexGap>
    <StickyPanelHeader>
      {pending && <Alert severity="info" sx={{ py: 0 }}>{t('scope.pending')}</Alert>}
      {/* Summary: effective permissions exclude the ones with no valid source (OA5.0 §10). */}
      <Stack direction="row" data-access-summary useFlexGap sx={{ flexWrap: 'wrap', columnGap: 2, rowGap: 0.5, alignItems: 'center',
        px: 1.5, py: 0.75, borderRadius: 1, bgcolor: 'action.hover' }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>{t('scope.summary.effective', { count: catalog.length - counts.invalid })}</Typography>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>{t('scope.summary.roles', { count: roles.size })}</Typography>
        {roles.size > 0 && <Typography variant="body2" color="text.secondary">{[...roles.values()].map(r => r.roleCode).sort().join(', ')}</Typography>}
        {counts.partial + counts.invalid > 0 && <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', color: 'warning.dark' }}>
          <WarningAmber sx={{ fontSize: 18 }} />
          <Typography variant="body2" sx={{ fontWeight: 600 }}>{t('scope.summary.missingSource', { count: counts.partial + counts.invalid })}</Typography>
        </Stack>}
      </Stack>
      {/* AO3.3 F19: permissions come from roles; data scope from role settings over units and granted warehouses. */}
      <Typography variant="caption" color="text.secondary" sx={{ px: 0.5 }}>{t('scope.summary.explain')}</Typography>
      <FilterToolbar>
        <SearchInput placeholder={t('roles.permissionSearch')} value={search} onChange={setSearch} sx={{ flex: '0 1 290px', minWidth: 240 }} />
        <Stack direction="row" role="group" aria-label={t('scope.filter')} useFlexGap sx={{ gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
          {FILTERS.map(f => <Tooltip key={f} describeChild title={f === 'partial' || f === 'invalid' ? t(`scope.stateHints.${f}`) : ''}>
            <Chip clickable aria-pressed={filter === f} variant={filter === f ? 'filled' : 'outlined'}
              color={filter === f ? (f === 'partial' || f === 'invalid' ? 'warning' : 'primary') : 'default'}
              label={`${t(`scope.states.${f}`)} ${counts[f]}`} onClick={() => setFilter(f)} /></Tooltip>)}
        </Stack>
      </FilterToolbar>
    </StickyPanelHeader>
    {!catalog.length && <Typography color="text.secondary">{t('scope.empty')}</Typography>}
    {catalog.length > 0 && !catalog.some(visible) && <Typography color="text.secondary">{t('scope.emptyFilter')}</Typography>}
    {groups.map(({ module, objects }) => {
      const shown = objects.flatMap(o => o.permissions).filter(visible);
      if (!shown.length) return null;
      const label = t('roles.modules.' + module, { defaultValue: module });
      return <Accordion key={module} variant="outlined" disableGutters expanded={!closed.includes(module) || Boolean(needle)}
        onChange={(_e, open) => setClosed(previous => open ? previous.filter(m => m !== module) : [...previous, module])} slotProps={{ transition: { timeout: 0 } }}>
        <AccordionSummary expandIcon={<ExpandMore />} sx={{ minHeight: 36, pl: '13px', '& .MuiAccordionSummary-content': { my: 0.5 } }}>
          <Box sx={{ ...columns, pr: 0, flex: 1 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography sx={{ fontWeight: 600 }}>{label}</Typography>
              <Typography variant="body2" color="text.secondary">{t('scope.permissionCount', { count: shown.length })}</Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>{t('scope.effective')}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>{t('scope.source')}</Typography>
          </Box>
        </AccordionSummary>
        <AccordionDetails sx={{ p: 0 }} role="list" aria-label={label}>
          {objects.map(({ object, permissions }) => {
            const rows = permissions.filter(visible);
            if (!rows.length) return null;
            return <Fragment key={object}>
              {objects.length > 1 && <Typography data-permission-object variant="caption" component="div"
                sx={{ px: 2, py: 0.25, fontWeight: 600, color: 'text.secondary', borderTop: 1, borderColor: 'divider', bgcolor: 'grey.50' }}>
                {t(`roles.objects.${object}`, { defaultValue: object })}
              </Typography>}
              {rows.map(p => <AccessRow key={p.code} permission={p} state={stateOf(p.code)} grant={grants[p.code]} sources={sources[p.code] ?? []}
                open={expanded.includes(p.code)} onToggle={() => toggle(p.code)}
                units={grants[p.code]?.includes('ALL') ? [] : orgUnits.filter(unit => grants[p.code]?.includes('ORG_UNIT_TREE')
                  || (grants[p.code]?.includes('ORG_UNIT') && orgUnitIds.includes(unit.id)))} />)}
            </Fragment>;
          })}
        </AccordionDetails>
      </Accordion>;
    })}
  </Stack>;
}

function AccessRow({ permission: p, state, grant, sources, open, units, onToggle }: {
  permission: CatalogPermission; state: AccessState; grant: string[] | null; sources: Source[]; open: boolean; units: OrgUnit[]; onToggle: () => void;
}) {
  const { t } = useTranslation();
  const label = t('scope.details', { code: p.code });
  const warn = state === 'partial' || state === 'invalid';
  return <Box role="listitem" data-access-row={p.code} data-state={state} sx={{ borderTop: 1, borderColor: 'divider', borderLeft: 3,
    borderLeftColor: state === 'invalid' ? 'warning.main' : 'transparent',
    bgcolor: state === 'invalid' ? theme => alpha(theme.palette.warning.main, 0.08) : undefined }}>
    <Box sx={{ ...columns, minHeight: 36, pl: 0.5 }}>
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', minWidth: 0 }}>
        <IconButton size="small" aria-label={label} aria-expanded={open} onClick={onToggle}>
          <ExpandMore fontSize="small" sx={{ transform: open ? 'rotate(180deg)' : undefined }} />
        </IconButton>
        <Stack direction="row" useFlexGap sx={{ columnGap: 1, flexWrap: 'wrap', alignItems: 'baseline', minWidth: 0 }}>
          <Typography variant="body2">{p.name}</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace' }}>{p.code}</Typography>
        </Stack>
      </Stack>
      <Box sx={{ minWidth: 0 }}>
        {state === 'unscoped' && <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic' }}>{t('scope.unscoped')}</Typography>}
        {(state === 'valid' || state === 'partial') && <ScopeChips scopes={grant ?? []} />}
        {state === 'invalid' && <Typography variant="body2" sx={{ color: 'warning.dark' }}>{t('scope.noValidSource')}</Typography>}
      </Box>
      <Stack direction="row" useFlexGap sx={{ gap: 0.5, flexWrap: 'wrap', alignItems: 'center' }}>
        {sources.map(source => {
          const missing = grant !== null && !source.scopes.length;
          return <Tooltip key={source.roleId} title={`${source.roleName}${missing ? ' · ' + t('scope.missing') : ''}`}>
            <Chip size="small" variant="outlined" tabIndex={0} color={missing ? 'warning' : 'default'}
              icon={missing ? <WarningAmber /> : undefined} label={source.roleCode} />
          </Tooltip>;
        })}
      </Stack>
    </Box>
    {warn && <Typography variant="caption" component="div" sx={{ color: 'warning.dark', pl: 5.5, pb: 0.5, mt: -0.5 }}>
      {t(state === 'partial' ? 'scope.partialHint' : 'scope.invalidHint')}
    </Typography>}
    {open && <Stack spacing={1} role="region" aria-label={label} sx={{ px: 5.5, py: 1, bgcolor: 'action.hover' }}>
      {sources.map(source => <Stack key={source.roleId} spacing={0.5}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>{source.roleCode} · {source.roleName}</Typography>
        {source.scopes.length ? <ScopeChips scopes={source.scopes} />
          : <Typography variant="body2" sx={{ color: grant === null ? 'text.secondary' : 'warning.dark' }}>
            {grant === null ? t('scope.unscoped') : t('scope.missing') + ' · ' + t('scope.missingGrant')}
          </Typography>}
      </Stack>)}
      {units.length > 0 && <Box>
        <Typography variant="subtitle2">{t('scope.units')}</Typography>
        <UnitTree units={units} />
      </Box>}
    </Stack>}
  </Box>;
}
