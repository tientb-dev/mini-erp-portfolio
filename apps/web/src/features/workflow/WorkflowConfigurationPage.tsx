import { Fragment, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CircularProgress, Link, List, ListItemButton, MenuItem, Stack, Tooltip, IconButton, TextField, Typography } from '@mui/material';
import CheckCircle from '@mui/icons-material/CheckCircle';
import PlayArrow from '@mui/icons-material/PlayArrowRounded';
import Groups from '@mui/icons-material/GroupsOutlined';
import TaskAlt from '@mui/icons-material/TaskAltOutlined';
import WarningAmber from '@mui/icons-material/WarningAmberOutlined';
import { TFunction } from 'i18next';
import type { Theme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';
import { permissionName } from '../administration';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { GridText } from '../../shared/components/GridText';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import { ConflictAlert } from '../../shared/components/ConflictAlert';
import { useSearchParams } from 'react-router-dom';
import { api, isVersionConflict } from '../../services/api-client';
import { ActionResult, ActionResultDialog } from '../../shared/components/ActionResultDialog';
import { ActivityEntry, ActivityHistoryTable } from '../../shared/components/ActivityHistoryTable';
import { ActionButton } from '../../shared/components/ActionButton';
import { DataTable, FilterToolbar, FormDialog, ListPageLayout } from '../../shared/components';
import { ErrorAlert } from '../../shared/components/ErrorAlert';
import { PeoplePicker, PersonOption } from '../../shared/components/PeoplePicker';
import { useDebouncedText } from '../../shared/utils/server-list';
import { SearchInput } from '../../shared/components/SearchInput';

const root = '/admin/workflow-groups';
type Kind = 'ROLE' | 'USER';
type Member = PersonOption & { kind: Kind };
interface Group { id: number; code: string; name: string; documentType: string; processPermission: string; branchScoped: boolean; version: number }
interface Branch { id: number; code: string; name: string; active: boolean }
/** Branch-scoped groups (ADR-0019 §4) are read and written per branch; global groups never take one. */
type Location = { id: number; key: 'branchId' | 'warehouseGroupId' } | undefined;
const warehouseScoped = (group: Group) => group.documentType === 'GIR';
const locationOf = (group: Group, id?: number): Location =>
  id === undefined ? undefined : { id, key: warehouseScoped(group) ? 'warehouseGroupId' : 'branchId' };
const branchLabel = (t: TFunction, branch: Branch) => {
  const label = t('workflowConfig.branchOption', { code: branch.code, name: branch.name });
  return branch.active ? label : t('workflowConfig.branchInactive', { label });
};
const withLocation = (url: string, branchId: Location) => branchId ? `${url}${url.includes('?') ? '&' : '?'}${branchId.key}=${branchId.id}` : url;
/** Fixed system group name in the current language; the API name is the fallback. */
const groupName = (t: TFunction, group: Pick<Group, 'code' | 'name'>) => t(`workflowConfig.groups.${group.code}`, { defaultValue: group.name });
interface GroupDetail extends Group { branch?: Branch | null; warehouseGroup?: Branch | null; members: Member[] }
interface Candidate {
  id: number; employeeCode: string; fullName: string; eligible: boolean; reasonCodes: string[];
  sources: { kind: Kind; id: number; name?: string; active?: boolean }[];
}
type Payload = { version: number; branchId?: number; warehouseGroupId?: number; roleIds: number[]; userIds: number[] };
/** Document types in menu order; names and descriptions are in i18n `workflowConfig.documents`. */
const documents = ['SALES_CONTRACT', 'PR', 'PO', 'GRR', 'GR', 'GIR', 'GI'] as const;
const kindName = (t: TFunction, kind: Kind) => t(`workflowConfig.kind.${kind}`);
const memberName = (t: TFunction, member: Member) =>
  t('workflowConfig.memberName', { kind: kindName(t, member.kind), code: member.code, name: member.name });
const key = (member: Member) => `${member.kind}:${member.id}`;
const groupPath = (group: Group) => `${root}/${group.id}`;
const useGroupDetail = (group: Group, branchId: Location, enabled = true) => useQuery({ queryKey: ['workflow-groups', groupPath(group), branchId ?? null], enabled,
  queryFn: ({ signal }) => api<GroupDetail>(withLocation(groupPath(group), branchId), { signal }) });
const useEligibleCount = (group: Group, branchId: Location) => useQuery({ queryKey: ['workflow-groups', groupPath(group), 'count', branchId ?? null],
  queryFn: ({ signal }) => api<{ total: number }>(withLocation(`${groupPath(group)}/candidates?status=ELIGIBLE&pageSize=1`, branchId), { signal }) });
/**
 * Fixed workflows approved by BA, drawn for reading only (not a designer, runtime unaffected). Each column holds one node or
 * two parallel ones; a group code is a step handled by its configured candidate group, a `creator` key a step the document
 * creator performs. `assign` draws dashed links: responsibility assignment, not an approval step.
 */
type FlowStep = string | { creator: string; subtitle: string; done?: boolean };
const flows: Partial<Record<typeof documents[number], { columns: FlowStep[][]; assign?: boolean }>> = {
  SALES_CONTRACT: { columns: [[{ creator: 'stepCreate', subtitle: 'creatorContract' }], ['SC_RESPONSIBLE_SALES', 'SC_RESPONSIBLE_PM']], assign: true },
  PR: { columns: [[{ creator: 'stepCreate', subtitle: 'creator' }], ['PR_APPROVE_SALES', 'PR_APPROVE_PM'], ['PR_RECEIVE']] },
  PO: { columns: [[{ creator: 'stepCreate', subtitle: 'creator' }], ['PO_APPROVE'], [{ creator: 'stepConfirmOrder', subtitle: 'creator', done: true }]] },
  GRR: { columns: [[{ creator: 'stepCreate', subtitle: 'creator' }], ['GRR_APPROVE']] },
  GR: { columns: [[{ creator: 'stepCreate', subtitle: 'creator' }], ['GR_REVIEW'], ['GR_APPROVE']] },
  GIR: { columns: [[{ creator: 'stepCreate', subtitle: 'creator' }], ['GIR_APPROVE']] },
  GI: { columns: [[{ creator: 'stepCreate', subtitle: 'creator' }], ['GI_APPROVE']] },
};
/** Table rows follow the diagram order. */
const stepOrder = Object.values(flows).flatMap(flow => flow.columns.flat().filter((step): step is string => typeof step === 'string'));

export function WorkflowConfigurationPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const groups = useQuery({ queryKey: ['workflow-groups'], queryFn: ({ signal }) => api<Group[]>(root, { signal }) });
  const available = documents.filter(type => type !== 'SALES_CONTRACT' && type !== 'PR'
    || groups.data?.some(group => group.documentType === type));
  const document = available.find(type => type === params.get('type')) ?? available[0];
  const [result, setResult] = useState<ActionResult>();
  const [open, setOpen] = useState<{ group: Group; mode: 'edit' | 'history' | 'candidates' }>();
  const rows = (groups.data ?? []).filter(group => group.documentType === document)
    .sort((a, b) => stepOrder.indexOf(a.code) - stepOrder.indexOf(b.code));
  const warehouse = rows.some(warehouseScoped);
  const branchScoped = rows.some(group => group.branchScoped);
  const scoped = warehouse || branchScoped;
  const locationPath = warehouse ? 'warehouse-groups' : 'branches';
  const locationParam = warehouse ? 'warehouseGroup' : 'branch';
  const branches = useQuery({ queryKey: ['workflow-groups', locationPath], enabled: scoped,
    queryFn: ({ signal }) => api<Branch[]>(`${root}/${locationPath}`, { signal }) });
  const branch = scoped ? branches.data?.find(item => String(item.id) === params.get(locationParam))
    ?? branches.data?.find(item => item.active) ?? branches.data?.[0] : undefined;
  const branchId = rows[0] ? locationOf(rows[0], branch?.id) : undefined;
  const ready = !scoped || Boolean(branch);
  return <ListPageLayout title={t('nav.workflowConfiguration')} error={groups.error}>
    {groups.isPending && <CircularProgress size={24} />}
    {!groups.error && groups.data && <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: 'flex-start' }}>
      <Card sx={{ width: { xs: '100%', md: 250 }, flexShrink: 0 }}>
        <Typography variant="subtitle2" sx={{ px: 2, pt: 1.5 }}>{t('workflowConfig.documentTypes')}</Typography>
        <List aria-label={t('workflowConfig.documentTypes')} disablePadding>
          {available.map(type => <ListItemButton key={type} selected={type === document}
            onClick={() => setParams(branch && branchScoped && groups.data.some(group => group.documentType === type && group.branchScoped)
              ? { type, branch: String(branch.id) } : { type })}>
            {t(`workflowConfig.documents.${type}.name`)}
          </ListItemButton>)}
        </List>
      </Card>
      <Card sx={{ minWidth: 0, width: '100%', p: 2 }}>
        <Stack spacing={2}>
          <Box>
            <Typography variant="h6">{t(`workflowConfig.documents.${document}.name`)}</Typography>
            <Typography variant="body2" color="text.secondary">{t(`workflowConfig.documents.${document}.description`)}</Typography>
          </Box>
          {scoped && <Stack spacing={1.5}>
            <ErrorAlert error={branches.error} />
            {branches.isPending && <CircularProgress size={24} />}
            {branches.data && !branches.data.length && <Alert severity="warning">{t(warehouse ? 'workflowConfig.noWarehouseGroups' : 'workflowConfig.noBranches')}</Alert>}
            {/* The field's own label and input become grid items (display: contents), so the note centres on the input row only. */}
            {branch && <Box sx={{ display: 'grid', columnGap: 2, rowGap: 0.5, alignItems: 'center',
              gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 320px) minmax(0, 1fr)' } }}>
              <TextField select label={t(warehouse ? 'workflowConfig.warehouseGroup' : 'workflowConfig.branch')} value={branch.id} sx={{ display: 'contents' }}
                slotProps={{ inputLabel: { sx: { gridColumn: 1 } }, input: { sx: { gridColumn: 1, minWidth: 0 } } }}
                onChange={event => setParams({ type: document, [locationParam]: String(event.target.value) })}>
                {branches.data?.map(item => <MenuItem key={item.id} value={item.id}>{branchLabel(t, item)}</MenuItem>)}
              </TextField>
              <Typography variant="body2" color="text.secondary" sx={{ gridColumn: { xs: 1, sm: 2 }, gridRow: { sm: 2 } }}>
                {t(warehouse ? 'workflowConfig.warehouseGroupNote' : 'workflowConfig.branchNote')}</Typography>
            </Box>}
          </Stack>}
          {/* WF-VIZ: the fixed flow is drawn even before a branch / warehouse group exists. */}
          {flows[document] && <WorkflowDiagram {...flows[document]!} groups={rows} branchId={branchId} />}
          {ready && <><Typography variant="subtitle1">{t('workflowConfig.steps')}</Typography>
          <DataTable rows={rows} hideFooter getRowHeight={() => 'auto'} disableColumnSorting
            sx={{ '& .MuiDataGrid-cell': { py: 1 } }} columns={[
              { field: 'name', headerName: t('workflowConfig.colStep'), width: 185, valueGetter: (_v, row) => groupName(t, row) },
              { field: 'members', headerName: t('workflowConfig.colMembers'), flex: 1, minWidth: 170,
                renderCell: ({ row }) => <MembersCell group={row} branchId={branchId} /> },
              { field: 'candidates', headerName: t('workflowConfig.colCandidates'), width: 165,
                renderCell: ({ row }) => <CandidatesLink group={row} branchId={branchId} onOpen={() => setOpen({ group: row, mode: 'candidates' })} /> },
              { field: 'actions', headerName: t('common.actions'), width: 210, renderCell: ({ row }) => <EditActions group={row} branchId={branchId}
                onEdit={() => setOpen({ group: row, mode: 'edit' })} onHistory={() => setOpen({ group: row, mode: 'history' })} /> },
            ]} /></>}
          {/* B06: the eligibility rules behind the counts, for every group (global and per branch). */}
          {ready && rows.length > 0 && <Alert severity="info" icon={false}>
            <Typography variant="subtitle2">{t('workflowConfig.conditionsTitle')}</Typography>
            <Typography variant="body2">{t(branchScoped ? 'workflowConfig.conditions' : 'workflowConfig.conditionsGlobal')}</Typography>
          </Alert>}
        </Stack>
      </Card>
    </Stack>}
    {open?.mode === 'edit' && <GroupEditorLoader group={open.group} branchId={branchId} onClose={() => setOpen(undefined)} onResult={setResult} />}
    {open?.mode === 'history' && <GroupHistory group={open.group} path={groupPath(open.group)} onClose={() => setOpen(undefined)} />}
    {open?.mode === 'candidates' && <CandidatesDialog group={open.group} branch={branch} path={groupPath(open.group)} onClose={() => setOpen(undefined)} />}
    {result && <ActionResultDialog result={result} onClose={() => setResult(undefined)} />}
  </ListPageLayout>;
}

/** Diagram of a fixed workflow. Nodes share the width and keep a readable minimum; narrower screens scroll inside the diagram only. */
function WorkflowDiagram({ columns, assign, groups, branchId }: { columns: FlowStep[][]; assign?: boolean; groups: Group[]; branchId: Location }) {
  const { t } = useTranslation();
  const last = columns.length - 1;
  const node = (step: FlowStep, done: boolean) => {
    if (typeof step !== 'string') return <FlowNode key={step.creator} tone="neutral" icon={step.done ? <TaskAlt color="success" /> : <PlayArrow />}
      title={t(`workflowConfig.${step.creator}`)} subtitle={t(`workflowConfig.${step.subtitle}`)} />;
    const group = groups.find(item => item.code === step);
    return group && <GroupNode key={step} group={group} branchId={branchId} done={done} />;
  };
  return <Box sx={{ minWidth: 0 }}>
    <Box role="img" aria-label={t('workflowConfig.flowLabel')} sx={{ overflowX: 'auto', py: 1 }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'center', minWidth: 'min-content' }}>
        {columns.map((column, index) => <Fragment key={index}>
          {index > 0 && <Connector from={columns[index - 1].length} to={column.length} dashed={assign} />}
          <Stack spacing={2} sx={{ flex: '1 1 0', minWidth: 224, maxWidth: 260 }}>
            {column.map(step => node(step, index === last && !assign))}
          </Stack>
        </Fragment>)}
      </Stack>
    </Box>
    <Stack direction="row" spacing={2.5} sx={{ justifyContent: 'center', flexWrap: 'wrap', rowGap: 0.5, color: 'text.secondary' }}>
      <Legend tone="neutral" label={t('workflowConfig.legendCreator')} />
      <Legend tone="primary" label={t(assign ? 'workflowConfig.legendAssign' : 'workflowConfig.legendGroup')} dashed={assign} />
    </Stack>
  </Box>;
}

/** One to one, one to two (fork) or two to one (merge); sized for 64px nodes 16px apart, drawn 48 wide and fitted to 40px. */
function Connector({ from, to, dashed }: { from: number; to: number; dashed?: boolean }) {
  const line = { fill: 'none', strokeWidth: 1.5, strokeDasharray: dashed ? '4 3' : undefined } as const;
  const [height, d, heads] = from === 1 && to === 1 ? [64, 'M4 32 H42', [32]]
    : to > from ? [144, 'M6 72 H24 M24 72 V40 Q24 32 32 32 H42 M24 72 V104 Q24 112 32 112 H42', [32, 112]]
    : [144, 'M0 32 H16 Q24 32 24 40 V104 Q24 112 16 112 H0 M24 72 H42', [72]];
  return <Box component="svg" aria-hidden width={40} height={height} viewBox={`0 0 48 ${height}`} preserveAspectRatio="none"
    sx={{ flexShrink: 0, color: 'text.disabled', stroke: 'currentColor' }}>
    <path {...line} d={d} />
    {heads.map(y => <path key={y} d={`M42 ${y - 4} L48 ${y} L42 ${y + 4} Z`} fill="currentColor" stroke="none" />)}
  </Box>;
}

function Legend({ tone, label, dashed }: { tone: Tone; label: string; dashed?: boolean }) {
  return <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
    <Box sx={{ width: 14, height: 14, borderRadius: 0.5, border: 1, borderStyle: dashed ? 'dashed' : 'solid', borderColor: toneColor(tone), bgcolor: toneFill(tone) }} />
    <Typography variant="caption">{label}</Typography>
  </Stack>;
}

/** Members of the group (at the selected branch for branch-scoped groups): configured data, never a hardcoded title. */
function GroupNode({ group, branchId, done }: { group: Group; branchId: Location; done?: boolean }) {
  const { t } = useTranslation();
  // Scoped groups have members only per branch / warehouse group: without one there is nothing to read.
  const located = Boolean(branchId) || !(group.branchScoped || warehouseScoped(group));
  const detail = useGroupDetail(group, branchId, located);
  const members = detail.data?.members;
  return <FlowNode icon={done ? <TaskAlt /> : <Groups />} tone={done ? 'success' : 'primary'} title={groupName(t, group)}
    subtitle={!located ? t('workflowConfig.noLocation') : detail.error ? t('common.loadFailed')
      : members ? members.map(member => member.name).join(', ') || t('workflowConfig.noMembers') : '…'} />;
}

type Tone = 'primary' | 'success' | 'neutral';
const toneColor = (tone: Tone) => tone === 'neutral' ? 'grey.500' : `${tone}.main`;
const toneFill = (tone: Tone) => (theme: Theme) => theme.palette.mode === 'dark' || tone === 'neutral' ? 'background.paper'
  : `color-mix(in srgb, ${theme.palette[tone].main} 6%, white)`;

function FlowNode({ icon, title, subtitle, tone = 'primary' }: { icon: React.ReactNode; title: string; subtitle: string; tone?: Tone }) {
  return <Stack direction="row" spacing={1} sx={{ height: 64, px: 1.25, alignItems: 'center', border: 1, borderRadius: 1.5,
    borderColor: toneColor(tone), bgcolor: toneFill(tone) }}>
    <Box sx={{ display: 'flex', color: tone === 'neutral' ? 'text.secondary' : `${tone}.main`, '& svg': { fontSize: 28 } }}>{icon}</Box>
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="subtitle2" noWrap title={title}>{title}</Typography>
      <Typography variant="body2" color="text.secondary" noWrap title={subtitle}>{subtitle}</Typography>
    </Box>
  </Stack>;
}

/** Actual roles/users configured (F20), not only counts: the admin sees which group is configured. */
function MembersCell({ group, branchId }: { group: Group; branchId: Location }) {
  const { t } = useTranslation();
  const detail = useGroupDetail(group, branchId);
  if (detail.error) return <Typography variant="body2" color="error">{t('common.loadFailed')}</Typography>;
  if (!detail.data) return <Typography variant="body2">…</Typography>;
  if (!detail.data.members.length) return <Typography variant="body2" color="warning.main">{t('workflowConfig.noMembers')}</Typography>;
  return <Stack spacing={0.25} sx={{ minWidth: 0 }}>{detail.data.members.map(member =>
    <Typography key={key(member)} variant="body2" noWrap title={memberName(t, member)}
      color={member.active === false ? 'text.disabled' : undefined}>{memberName(t, member)}</Typography>)}</Stack>;
}

function CandidatesLink({ group, branchId, onOpen }: { group: Group; branchId: Location; onOpen: () => void }) {
  const { t } = useTranslation();
  const count = useEligibleCount(group, branchId);
  if (count.error) return <Typography variant="body2" color="error">{t('common.loadFailed')}</Typography>;
  if (!count.data) return <Typography variant="body2">…</Typography>;
  return <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
    {!count.data.total && <WarningAmber color="warning" fontSize="small" />}
    <Link component="button" type="button" variant="body2" onClick={onOpen}>{t('workflowConfig.candidatesLink', { count: count.data.total })}</Link>
  </Stack>;
}

function EditActions({ group, branchId, onEdit, onHistory }: { group: Group; branchId: Location; onEdit: () => void; onHistory: () => void }) {
  const { t } = useTranslation();
  const detail = useGroupDetail(group, branchId);
  return <Stack direction="row" spacing={1}>
    <ActionButton action="edit" size="small" disabled={!detail.data} onClick={onEdit}>{t('workflowConfig.edit')}</ActionButton>
    <Button size="small" onClick={onHistory}>{t('workflowConfig.history')}</Button>
  </Stack>;
}

function GroupEditorLoader({ group, branchId, onClose, onResult }: {
  group: Group; branchId: Location; onClose: () => void; onResult: (value: ActionResult) => void;
}) {
  const detail = useGroupDetail(group, branchId);
  return detail.data ? <GroupEditor initial={detail.data} path={groupPath(group)} onClose={onClose} onResult={onResult} /> : null;
}

function GroupEditor({ initial, path, onClose, onResult }: {
  initial: GroupDetail; path: string; onClose: () => void; onResult: (value: ActionResult) => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [base, setBase] = useState(initial);
  const [members, setMembers] = useState(initial.members);
  const [reconciled, setReconciled] = useState(false);
  const [picker, setPicker] = useState<Kind>();
  const [confirm, setConfirm] = useState(false);
  const added = members.filter(member => !base.members.some(old => key(old) === key(member)));
  const removed = base.members.filter(member => !members.some(current => key(current) === key(member)));
  const dirty = Boolean(added.length || removed.length);
  const branch = base.warehouseGroup ?? base.branch;
  const location = locationOf(base, branch?.id);
  const warehouse = warehouseScoped(base);
  const locked = Boolean(branch && !branch.active);
  const payload: Payload = { version: base.version, ...(location && { [location.key]: location.id }), roleIds: members.filter(m => m.kind === 'ROLE').map(m => m.id),
    userIds: members.filter(m => m.kind === 'USER').map(m => m.id) };
  // Totals only; the list opens from the steps table (F20: no nested popup here).
  const candidates = useCandidates(path, dirty ? payload : undefined, new URLSearchParams({ page: '1', pageSize: '1' }), location);
  const save = useMutation({ mutationFn: () => api(path, { method: 'PUT', body: JSON.stringify(payload) }),
    onSettled: () => setConfirm(false),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['workflow-groups'], predicate: query => query.queryKey[2] !== 'preview' });
      void qc.invalidateQueries({ queryKey: ['people-picker'] });
      onClose();
      onResult({ success: true, title: t('workflowConfig.saved'), message: [groupName(t, base), branch && branchLabel(t, branch)].filter(Boolean).join(' · ') });
    } });
  const reload = useMutation({ mutationFn: () => api<GroupDetail>(withLocation(path, location)), onSuccess: value => {
    const removedKeys = new Set(removed.map(key));
    const merged = new Map(value.members.filter(member => !removedKeys.has(key(member))).map(member => [key(member), member]));
    for (const member of added) if (!merged.has(key(member))) merged.set(key(member), member);
    setMembers([...merged.values()]); setBase(value); setReconciled(true); save.reset();
  } });
  const conflict = [save.error, candidates.error].some(isVersionConflict);
  return <>
    <FormDialog title={t('workflowConfig.editorTitle')} width={960} dirty={dirty} submitAction="save" submitLabel={t('workflowConfig.save')}
      pending={save.isPending} canSubmit={dirty && !conflict && !reload.isPending && candidates.isSuccess && !candidates.isFetching}
      error={reload.error ?? (conflict ? null : save.error ?? candidates.error)} onClose={onClose}
      onSubmit={() => setConfirm(true)}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
      <ReadOnlyField label={t('workflowConfig.groupName')} value={groupName(t, base)} />
      {branch && <ReadOnlyField label={t(warehouse ? 'workflowConfig.warehouseGroup' : 'workflowConfig.branch')} value={branchLabel(t, branch)} />}
      <ReadOnlyField label={t('workflowConfig.requiredPermission')} value={permissionName(t, base.processPermission)} />
      </Stack>
      {locked && <Alert severity="info">{t(warehouse ? 'workflowConfig.warehouseGroupInactiveEdit' : 'workflowConfig.branchInactiveEdit')}</Alert>}
      {conflict && <ConflictAlert onReload={() => reload.mutate()} pending={reload.isPending} />}
      {reconciled && !conflict && <Alert severity="info">{t('workflowConfig.reconciled')}</Alert>}
      <Stack spacing={1} sx={{ minWidth: 0 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Typography variant="subtitle1">{t('workflowConfig.membersTabCount', { n: members.length })}</Typography>
        <Box sx={{ flex: 1 }} />
        <ActionButton action="add" disabled={reload.isPending || locked} onClick={() => setPicker('ROLE')}>{t('workflowConfig.addRole')}</ActionButton>
        <ActionButton action="add" disabled={reload.isPending || locked} onClick={() => setPicker('USER')}>{t('workflowConfig.addUser')}</ActionButton>
      </Stack>
      {members.length === 0 && <Alert severity="warning">{t('workflowConfig.emptyGroup')}</Alert>}
        <DataTable rows={members} getRowId={key} maxHeight="min(40dvh, 345px)" columns={[
          { field: 'kind', headerName: t('workflowConfig.colKind'), width: 120, valueGetter: (kind: Kind) => kindName(t, kind) },
          { field: 'code', headerName: t('workflowConfig.colCode'), width: 155 },
          { field: 'name', headerName: t('workflowConfig.colName'), flex: 1, minWidth: 160 },
          { field: 'active', headerName: t('common.status'), width: 155, valueGetter: value => t(value === false ? 'assignmentUi.disabled' : 'assignmentUi.enabled') },
          { field: 'actions', headerName: t('common.actions'), width: 85, sortable: false, renderCell: ({ row, tabIndex }) =>
            <Tooltip title={t('workflowConfig.removeMember')}><IconButton color="error" size="small" disabled={reload.isPending} tabIndex={tabIndex}
              aria-label={t('workflowConfig.removeMemberLabel', { member: memberName(t, row) })} onClick={() => {
                setMembers(current => current.filter(item => key(item) !== key(row)));
              }}><DeleteOutlined fontSize="small" /></IconButton></Tooltip> },
        ]} />
      {candidates.data && <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Typography variant="body2" color="text.secondary">{t(dirty ? 'workflowConfig.previewDirty' : 'workflowConfig.previewSaved')}:</Typography>
        <Typography variant="body2">{t('workflowConfig.eligibleSummary',
          { eligible: candidates.data.eligibleTotal, ineligible: candidates.data.ineligibleTotal })}</Typography>
      </Stack>}
      </Stack>
    </FormDialog>
    {picker && <PeoplePicker multiple kind={picker} title={t('workflowConfig.pickerTitle', { kind: kindName(t, picker).toLocaleLowerCase('vi') })} path={withLocation(`${path}/member-options?kind=${picker}`, location)}
      map={row => row} selectedIds={members.filter(m => m.kind === picker).map(m => m.id)} onClose={() => setPicker(undefined)}
      onConfirm={items => { setMembers(current => [...current, ...items.map(item => ({ ...item, kind: picker }))]);
        setPicker(undefined); }} />}
    {confirm && <FormDialog title={t('workflowConfig.confirmTitle')} description={[groupName(t, base), branch && branchLabel(t, branch)].filter(Boolean).join(' · ')} submitLabel={t('common.confirm')}
      error={null} pending={save.isPending} canSubmit={!conflict && !candidates.isFetching} pageGuardsNavigation onClose={() => setConfirm(false)} onSubmit={() => save.mutate()}>
      <Typography>{t('workflowConfig.changeSummary', { added: added.length, removed: removed.length })}</Typography>
      {added.map(member => <Typography key={key(member)}>{t('workflowConfig.addedItem', { member: memberName(t, member) })}</Typography>)}
      {removed.map(member => <Typography key={key(member)}>{t('workflowConfig.removedItem', { member: memberName(t, member) })}</Typography>)}
      <Alert severity="warning">{t(members.length ? 'workflowConfig.confirmWarning' : 'workflowConfig.emptyGroup')}</Alert>
      {members.length > 0 && candidates.data?.eligibleTotal === 0 && <Alert severity="warning">{t('workflowConfig.noEligibleAfterSave')}</Alert>}
    </FormDialog>}
  </>;
}

/** Saved candidates, or the preview of unsaved members when `payload` is given. */
function useCandidates(path: string, payload: Payload | undefined, params: URLSearchParams, branchId: Location) {
  if (branchId && !payload) params.set(branchId.key, String(branchId.id));
  return useQuery({ queryKey: ['workflow-groups', path, payload ? 'preview' : 'candidates', payload ?? null, params.toString()],
    queryFn: ({ signal }) => api<{ items: Candidate[]; total: number; eligibleTotal: number; ineligibleTotal: number }>(
      `${path}/${payload ? 'preview' : 'candidates'}?${params}`, payload ? { method: 'POST', body: JSON.stringify(payload), signal } : { signal }) });
}

/** Eligible candidates are derived from the configured members (F20): shown on demand, apart from the members list. */
function CandidatesDialog({ group, branch, path, onClose }: { group: Group; branch?: Branch; path: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ELIGIBLE');
  const [page, setPage] = useState({ page: 0, pageSize: 25 });
  const keyword = useDebouncedText(search);
  const params = new URLSearchParams({ q: keyword, page: String(page.page + 1), pageSize: String(page.pageSize) });
  if (status !== 'ALL') params.set('status', status);
  const candidates = useCandidates(path, undefined, params, locationOf(group, branch?.id));
  // Compact header: group, then the totals on one line.
  return <FormDialog title={t('workflowConfig.candidatesTitle')} description={[groupName(t, group), branch && branchLabel(t, branch), candidates.data && t('workflowConfig.eligibleSummary',
      { eligible: candidates.data.eligibleTotal, ineligible: candidates.data.ineligibleTotal })].filter(Boolean).join(' · ')}
    width={960} closeLabel={t('common.close')} error={null} pending={false} canSubmit={false}
    pageGuardsNavigation onClose={onClose} onSubmit={() => undefined}>
    <FilterToolbar refreshing={candidates.isFetching} onRefresh={() => { setSearch(''); setStatus('ELIGIBLE'); setPage({ page: 0, pageSize: 25 }); void candidates.refetch(); }}>
      <SearchInput label={t('workflowConfig.searchCandidates')} placeholder={t('workflowConfig.searchCandidatesHint')} value={search} sx={{ width: 320, maxWidth: "100%" }}
        onChange={value => { setSearch(value); setPage(p => ({ ...p, page: 0 })); }} />
      <TextField label={t('workflowConfig.eligibility')} select value={status} sx={{ width: 175 }}
        onChange={event => { setStatus(event.target.value); setPage(p => ({ ...p, page: 0 })); }}>
        <MenuItem value="ALL">{t('common.all')}</MenuItem><MenuItem value="ELIGIBLE">{t('workflowConfig.eligible')}</MenuItem>
        <MenuItem value="INELIGIBLE">{t('workflowConfig.ineligible')}</MenuItem>
      </TextField>
    </FilterToolbar>
    <ErrorAlert error={candidates.error} />
    <DataTable rows={candidates.data?.items ?? []} error={candidates.error} loading={candidates.isFetching || search.trim() !== keyword} rowCount={candidates.data?.total ?? 0}
      paginationMode="server" paginationModel={page} onPaginationModelChange={setPage} maxHeight="min(46dvh, 420px)"
      columns={[
        { field: 'employeeCode', headerName: t('assignmentUi.employeeCode'), width: 115, sortable: false },
        { field: 'fullName', headerName: t('assignmentUi.fullName'), flex: 1, minWidth: 140, sortable: false },
        { field: 'sources', headerName: t('workflowConfig.source'), flex: 1.6, minWidth: 240, sortable: false,
          valueGetter: (_, row) => row.sources.map((source: Candidate['sources'][number]) => source.kind === 'USER' ? kindName(t, 'USER')
            : t('workflowConfig.sourceRole', { name: source.name, inactive: source.active ? '' : t('workflowConfig.sourceInactive') })).join(', ') },
        { field: 'eligible', headerName: t('workflowConfig.eligibility'), flex: 1, minWidth: 170, sortable: false,
          renderCell: ({ row, tabIndex }) => <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', width: '100%', minWidth: 0, '& svg': { flexShrink: 0 } }}>
            {row.eligible ? <CheckCircle color="success" fontSize="small" /> : <WarningAmber color="warning" fontSize="small" />}
            <GridText tabIndex={tabIndex} value={row.eligible ? t('workflowConfig.eligible') : row.reasonCodes.map((reason: string) =>
              t(`workflowConfig.reasons.${reason}`, { defaultValue: t('workflowConfig.ineligible') })).join(', ')} />
          </Stack> },
      ]} />
  </FormDialog>;
}

function GroupHistory({ group, path, onClose }: { group: Group; path: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [previous, setPrevious] = useState<ActivityEntry[]>([]);
  const [cursor, setCursor] = useState<number>();
  const history = useQuery({ queryKey: ['workflow-groups', path, 'history', cursor], queryFn: ({ signal }) =>
    api<{ items: ActivityEntry[]; nextCursor: number | null }>(`${path}/history${cursor ? `?before=${cursor}` : ''}`, { signal }) });
  const entries = [...previous, ...(history.data?.items ?? [])].map(entry => {
    const { added, removed, before, after, branch, warehouseGroup } = entry.metadata ?? {};
    return { ...entry, metadata: { added, removed, branch: branch ? branchLabel(t, { ...(branch as Branch), active: true }) : undefined, warehouseGroup: warehouseGroup ? branchLabel(t, { ...(warehouseGroup as Branch), active: true }) : undefined, before: { version: (before as { version?: number })?.version },
      after: { version: (after as { version?: number })?.version } } };
  });
  return <FormDialog title={t('workflowConfig.historyTitle')} description={groupName(t, group)} width={920} closeLabel={t('common.close')}
    error={history.error} pending={false} canSubmit={false} onClose={onClose} onSubmit={() => undefined}>
    {history.isFetching && <CircularProgress size={24} />}
    <ActivityHistoryTable entries={entries} withSeconds actionLabel={() => t('workflowConfig.historyAction')}
      scalarFields={['branch', 'warehouseGroup']} fieldLabel={field => t(field === 'version' ? 'workflowConfig.version' : `workflowConfig.${field}`)} listLabel={field => t(field === 'added' ? 'workflowConfig.added' : 'workflowConfig.removed')}
      formatItem={item => memberName(t, item as Member)} />
    {history.data?.nextCursor && <Button onClick={() => {
      setPrevious(current => [...current, ...history.data.items]); setCursor(history.data.nextCursor ?? undefined);
    }}>{t('workflowConfig.loadMore')}</Button>}
  </FormDialog>;
}
