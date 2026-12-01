import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CircularProgress, List, ListItemButton, MenuItem, Stack, Tab, Tabs, Tooltip, IconButton, TextField, Typography } from '@mui/material';
import CheckCircle from '@mui/icons-material/CheckCircle';
import WarningAmber from '@mui/icons-material/WarningAmberOutlined';
import { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { GridText } from '../../shared/components/GridText';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import { ConflictAlert } from '../../shared/components/ConflictAlert';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../services/api-client';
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
interface Group { id: number; code: string; name: string; documentType: string; processPermission: string; version: number }
interface GroupDetail extends Group { members: Member[] }
interface Candidate {
  id: number; employeeCode: string; fullName: string; eligible: boolean; reasonCodes: string[];
  sources: { kind: Kind; id: number; name?: string; active?: boolean }[];
}
/** Document types in menu order; names and descriptions are in i18n `workflowConfig.documents`. */
const documents = ['SALES_CONTRACT', 'PR', 'PO', 'GRR', 'GR', 'GIR', 'GI'] as const;
const kindName = (t: TFunction, kind: Kind) => t(`workflowConfig.kind.${kind}`);
const memberName = (t: TFunction, member: Member) =>
  t('workflowConfig.memberName', { kind: kindName(t, member.kind), code: member.code, name: member.name });
const key = (member: Member) => `${member.kind}:${member.id}`;

export function WorkflowConfigurationPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const groups = useQuery({ queryKey: ['workflow-groups'], queryFn: ({ signal }) => api<Group[]>(root, { signal }) });
  const available = documents.filter(type => type !== 'SALES_CONTRACT' && type !== 'PR'
    || groups.data?.some(group => group.documentType === type));
  const document = available.find(type => type === params.get('type')) ?? available[0];
  const [result, setResult] = useState<ActionResult>();
  return <ListPageLayout title={t('nav.workflowConfiguration')} error={groups.error}>
    {groups.isPending && <CircularProgress size={24} />}
    {!groups.error && groups.data && <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: "flex-start" }}>
      <Card sx={{ width: { xs: '100%', md: 250 }, flexShrink: 0 }}>
        <Typography variant="subtitle2" sx={{ px: 2, pt: 1.5 }}>{t('workflowConfig.documentTypes')}</Typography>
        <List aria-label={t('workflowConfig.documentTypes')} disablePadding>
          {available.map(type => <ListItemButton key={type} selected={type === document} onClick={() => setParams({ type })}>
            {t(`workflowConfig.documents.${type}.name`)}
          </ListItemButton>)}
        </List>
      </Card>
      <Stack spacing={2} sx={{ minWidth: 0, width: '100%' }}>
        <Typography variant="h6">{t(`workflowConfig.documents.${document}.name`)}</Typography>
        <Typography color="text.secondary">{t(`workflowConfig.documents.${document}.description`)}</Typography>
        {document === 'PR' ? <Box sx={{ maxWidth: 800 }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1.5, textAlign: 'center' }}>
            {['SALES', 'PM'].map(route => {
              const group = groups.data.find(group => group.code === 'PR_APPROVE_' + route);
              return <Stack key={route}>
                <Typography variant="subtitle2">{t('workflowConfig.requester', { route: route === 'SALES' ? 'Sales' : route })}</Typography>
                <Connector arrow />
                {group && <GroupCard group={group} onResult={setResult} />}
                <Connector />
              </Stack>;
            })}
          </Box>
          <Box sx={{ width: 'calc((100% + 12px) / 2)', mx: 'auto', border: '1px solid', borderColor: 'divider', borderTop: 0, borderBottom: 0, height: 8 }} />
          <Box sx={{ width: 'calc((100% + 12px) / 2)', mx: 'auto', borderTop: '1px solid', borderColor: 'divider' }} />
          <Connector arrow />
          <Box sx={{ maxWidth: 385, mx: 'auto' }}>{groups.data.filter(group => group.code === 'PR_RECEIVE').map(group =>
            <GroupCard key={group.id} group={group} onResult={setResult} />)}</Box>
          <Connector arrow />
          <Typography variant="subtitle2" sx={{ textAlign: 'center' }}>{t('workflowConfig.done')}</Typography>
        </Box> : <Box sx={{ display: 'grid', gap: 2, maxWidth: 800, gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' } }}>
          {groups.data.filter(group => group.documentType === document).map(group =>
            <GroupCard key={group.id} group={group} onResult={setResult} />)}
        </Box>}
        {(document === 'PR' || document === 'SALES_CONTRACT') &&
          <Typography variant="body2" color="text.secondary">{t('workflowConfig.note')}</Typography>}
      </Stack>
    </Stack>}
    {result && <ActionResultDialog result={result} onClose={() => setResult(undefined)} />}
  </ListPageLayout>;
}

function Connector({ arrow }: { arrow?: boolean }) {
  return <Box aria-hidden sx={{ position: 'relative', width: 0, mx: 'auto', height: 16, borderLeft: '1px solid',
    borderColor: 'divider', ...(arrow && { '&::after': { content: '""', position: 'absolute', bottom: 0, left: -4,
      borderTop: '5px solid', borderLeft: '4px solid transparent', borderRight: '4px solid transparent', borderTopColor: 'text.secondary' } }) }} />;
}

function GroupCard({ group, onResult }: { group: Group; onResult: (result: ActionResult) => void }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'edit' | 'history'>();
  const path = `${root}/${group.id}`;
  const detail = useQuery({ queryKey: ['workflow-groups', path], queryFn: ({ signal }) => api<GroupDetail>(path, { signal }) });
  const summary = useQuery({ queryKey: ['workflow-groups', path, 'count'], queryFn: ({ signal }) =>
    api<{ total: number }>(`${path}/candidates?status=ELIGIBLE&pageSize=1`, { signal }) });
  return <Card variant="outlined" sx={{ p: 1.5, textAlign: 'left', flex: 1 }}>
    <Stack spacing={1} useFlexGap sx={{ height: '100%' }}>
      <Typography variant="h6">{group.name}</Typography>
      <ErrorAlert error={detail.error ?? summary.error} />
      <Typography variant="body2">
        {detail.data ? t('workflowConfig.memberCounts', { roles: detail.data.members.filter(member => member.kind === 'ROLE').length,
          users: detail.data.members.filter(member => member.kind === 'USER').length }) : '—'}
      </Typography>
      {!detail.error && !summary.error && (detail.isFetching || summary.isFetching
        ? <Typography variant="body2">{t('workflowConfig.loadingCandidates')}</Typography>
        : summary.data?.total ? <Typography variant="body2">{t('workflowConfig.eligibleCount', { n: summary.data.total })}</Typography>
        : <Alert severity="warning" sx={{ py: 0 }}>{t(detail.data?.members.length ? 'workflowConfig.noEligible' : 'workflowConfig.noMembers')}</Alert>)}
      <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', mt: 'auto' }} spacing={1}>
        <ActionButton action="edit" disabled={!detail.data || !!detail.error} onClick={() => setMode('edit')}>{t('workflowConfig.edit')}</ActionButton>
        <Button onClick={() => setMode('history')}>{t('workflowConfig.history')}</Button>
      </Stack>
    </Stack>
    {mode === 'edit' && detail.data && <GroupEditor initial={detail.data} path={path} onClose={() => setMode(undefined)} onResult={onResult} />}
    {mode === 'history' && <GroupHistory group={group} path={path} onClose={() => setMode(undefined)} />}
  </Card>;
}

function GroupEditor({ initial, path, onClose, onResult }: {
  initial: GroupDetail; path: string; onClose: () => void; onResult: (value: ActionResult) => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [base, setBase] = useState(initial);
  const [members, setMembers] = useState(initial.members);
  const [tab, setTab] = useState(0);
  const [reconciled, setReconciled] = useState(false);
  const [picker, setPicker] = useState<Kind>();
  const [confirm, setConfirm] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState({ page: 0, pageSize: 25 });
  const added = members.filter(member => !base.members.some(old => key(old) === key(member)));
  const removed = base.members.filter(member => !members.some(current => key(current) === key(member)));
  const dirty = Boolean(added.length || removed.length);
  const payload = { version: base.version, roleIds: members.filter(m => m.kind === 'ROLE').map(m => m.id),
    userIds: members.filter(m => m.kind === 'USER').map(m => m.id) };
  const keyword = useDebouncedText(search);
  const params = new URLSearchParams({ q: keyword, page: String(page.page + 1), pageSize: String(page.pageSize) });
  if (status !== 'ALL') params.set('status', status);
  const candidates = useQuery({ queryKey: ['workflow-groups', path, 'preview', dirty ? payload : null, params.toString()],
    queryFn: ({ signal }) => api<{ items: Candidate[]; total: number; eligibleTotal: number; ineligibleTotal: number }>(`${path}/${dirty ? 'preview' : 'candidates'}?${params}`,
      dirty ? { method: 'POST', body: JSON.stringify(payload), signal } : { signal }) });
  const save = useMutation({ mutationFn: () => api(path, { method: 'PUT', body: JSON.stringify(payload) }),
    onSettled: () => setConfirm(false),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['workflow-groups'], predicate: query => query.queryKey[2] !== 'preview' });
      void qc.invalidateQueries({ queryKey: ['people-picker'] });
      onClose();
      onResult({ success: true, title: t('workflowConfig.saved'), message: base.name });
    } });
  const reload = useMutation({ mutationFn: () => api<GroupDetail>(path), onSuccess: value => {
    const removedKeys = new Set(removed.map(key));
    const merged = new Map(value.members.filter(member => !removedKeys.has(key(member))).map(member => [key(member), member]));
    for (const member of added) if (!merged.has(key(member))) merged.set(key(member), member);
    setMembers([...merged.values()]); setBase(value); setReconciled(true); save.reset();
  } });
  const conflict = [save.error, candidates.error].some(error => (error as { status?: number })?.status === 409);
  return <>
    <FormDialog title={t('workflowConfig.editorTitle')} width={960} height="min(700px, calc(100dvh - 64px))" dirty={dirty} submitAction="save" submitLabel={t('workflowConfig.save')}
      pending={save.isPending} canSubmit={dirty && !conflict && !reload.isPending && candidates.isSuccess && !candidates.isFetching} error={reload.error ?? (conflict ? null : save.error)} onClose={onClose}
      onSubmit={() => setConfirm(true)}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
      <ReadOnlyField label={t('workflowConfig.groupName')} value={base.name} />
      <ReadOnlyField label={t('workflowConfig.requiredPermission')} value={t(`workflowConfig.permissions.${base.processPermission.replace(".", "_")}`, { defaultValue: '—' })} />
      </Stack>
      {conflict && <ConflictAlert onReload={() => reload.mutate()} pending={reload.isPending} />}
      {reconciled && !conflict && <Alert severity="info">{t('workflowConfig.reconciled')}</Alert>}
      <Tabs value={tab} onChange={(_, value) => setTab(value)} aria-label={t('workflowConfig.tabs')}>
        <Tab label={t('workflowConfig.membersTabCount', { n: members.length })} />
        <Tab label={candidates.data ? t('workflowConfig.candidatesTabCount', { n: candidates.data.eligibleTotal + candidates.data.ineligibleTotal })
          : t('workflowConfig.candidatesTab')} />
      </Tabs>
      {tab === 0 && <Stack role="tabpanel" aria-label={t('workflowConfig.membersTab')} spacing={1} sx={{ minWidth: 0 }}>
      <Stack direction="row" spacing={1}>
        <ActionButton action="add" disabled={reload.isPending} onClick={() => setPicker('ROLE')}>{t('workflowConfig.addRole')}</ActionButton>
        <ActionButton action="add" disabled={reload.isPending} onClick={() => setPicker('USER')}>{t('workflowConfig.addUser')}</ActionButton>
      </Stack>
      {members.length === 0 && <Alert severity="warning">{t('workflowConfig.emptyGroup')}</Alert>}
        <DataTable rows={members} getRowId={key} height="min(36dvh, 345px)" columns={[
          { field: 'kind', headerName: t('workflowConfig.colKind'), width: 120, valueGetter: (kind: Kind) => kindName(t, kind) },
          { field: 'code', headerName: t('workflowConfig.colCode'), width: 155 },
          { field: 'name', headerName: t('workflowConfig.colName'), flex: 1, minWidth: 160 },
          { field: 'active', headerName: t('common.status'), width: 155, valueGetter: value => t(value === false ? 'assignmentUi.disabled' : 'assignmentUi.enabled') },
          { field: 'actions', headerName: t('common.actions'), width: 85, sortable: false, renderCell: ({ row, tabIndex }) =>
            <Tooltip title={t('workflowConfig.removeMember')}><IconButton color="error" size="small" disabled={reload.isPending} tabIndex={tabIndex}
              aria-label={t('workflowConfig.removeMemberLabel', { member: memberName(t, row) })} onClick={() => {
                setMembers(current => current.filter(item => key(item) !== key(row))); setPage(p => ({ ...p, page: 0 }));
              }}><DeleteOutlined fontSize="small" /></IconButton></Tooltip> },
        ]} />
      {candidates.data && <Typography variant="body2">{t('workflowConfig.membersSummary', { members: members.length,
        total: candidates.data.eligibleTotal + candidates.data.ineligibleTotal, eligible: candidates.data.eligibleTotal })}</Typography>}
      </Stack>}
      {tab === 1 && <Stack role="tabpanel" aria-label={t('workflowConfig.candidatesTab')} spacing={1} sx={{ minWidth: 0 }}>
      <Typography variant="subtitle1">{t(dirty ? 'workflowConfig.previewDirty' : 'workflowConfig.previewSaved')}</Typography>
      {candidates.data && <Typography variant="body2">{t('workflowConfig.eligibleSummary',
        { eligible: candidates.data.eligibleTotal, ineligible: candidates.data.ineligibleTotal })}</Typography>}
      <FilterToolbar refreshing={candidates.isFetching} onRefresh={() => { setSearch(''); setStatus('ALL'); setPage({ page: 0, pageSize: 25 }); void candidates.refetch(); }}>
        <SearchInput label={t('workflowConfig.searchCandidates')} placeholder={t('workflowConfig.searchCandidatesHint')} value={search} sx={{ width: 320, maxWidth: "100%" }}
          onChange={value => { setSearch(value); setPage(p => ({ ...p, page: 0 })); }} />
        <TextField label={t('workflowConfig.eligibility')} select value={status} sx={{ width: 175 }}
          onChange={event => { setStatus(event.target.value); setPage(p => ({ ...p, page: 0 })); }}>
          <MenuItem value="ALL">{t('common.all')}</MenuItem><MenuItem value="ELIGIBLE">{t('workflowConfig.eligible')}</MenuItem>
          <MenuItem value="INELIGIBLE">{t('workflowConfig.ineligible')}</MenuItem>
        </TextField>
      </FilterToolbar>
      <ErrorAlert error={conflict ? null : candidates.error} />
      <DataTable rows={candidates.data?.items ?? []} error={candidates.error} loading={candidates.isFetching || search.trim() !== keyword} rowCount={candidates.data?.total ?? 0}
        paginationMode="server" paginationModel={page} onPaginationModelChange={setPage} height="min(36dvh, 345px)"
        columns={[
          { field: 'employeeCode', headerName: t('assignmentUi.employeeCode'), width: 115, sortable: false },
          { field: 'fullName', headerName: t('assignmentUi.fullName'), flex: 1, minWidth: 140, sortable: false },
          { field: 'sources', headerName: t('workflowConfig.source'), flex: 1, minWidth: 150, sortable: false,
            valueGetter: (_, row) => row.sources.map((source: Candidate['sources'][number]) => source.kind === 'USER' ? kindName(t, 'USER')
              : t('workflowConfig.sourceRole', { name: source.name, inactive: source.active ? '' : t('workflowConfig.sourceInactive') })).join(', ') },
          { field: 'eligible', headerName: t('workflowConfig.eligibility'), flex: 1, minWidth: 190, sortable: false,
            renderCell: ({ row, tabIndex }) => <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', width: '100%', minWidth: 0, '& svg': { flexShrink: 0 } }}>
              {row.eligible ? <CheckCircle color="success" fontSize="small" /> : <WarningAmber color="warning" fontSize="small" />}
              <GridText tabIndex={tabIndex} value={row.eligible ? t('workflowConfig.eligible') : row.reasonCodes.map((reason: string) =>
                t(`workflowConfig.reasons.${reason}`, { defaultValue: t('workflowConfig.ineligible') })).join(', ')} />
            </Stack> },
        ]} />
      </Stack>}
    </FormDialog>
    {picker && <PeoplePicker multiple kind={picker} title={t('workflowConfig.pickerTitle', { kind: kindName(t, picker).toLocaleLowerCase('vi') })} path={`${path}/member-options?kind=${picker}`}
      map={row => row} selectedIds={members.filter(m => m.kind === picker).map(m => m.id)} onClose={() => setPicker(undefined)}
      onConfirm={items => { setMembers(current => [...current, ...items.map(item => ({ ...item, kind: picker }))]);
        setPage(p => ({ ...p, page: 0 })); setPicker(undefined); }} />}
    {confirm && <FormDialog title={t('workflowConfig.confirmTitle')} description={base.name} submitLabel={t('common.confirm')}
      error={null} pending={save.isPending} canSubmit={!conflict && !candidates.isFetching} pageGuardsNavigation onClose={() => setConfirm(false)} onSubmit={() => save.mutate()}>
      <Typography>{t('workflowConfig.changeSummary', { added: added.length, removed: removed.length })}</Typography>
      {added.map(member => <Typography key={key(member)}>{t('workflowConfig.addedItem', { member: memberName(t, member) })}</Typography>)}
      {removed.map(member => <Typography key={key(member)}>{t('workflowConfig.removedItem', { member: memberName(t, member) })}</Typography>)}
      <Alert severity="warning">{t(members.length ? 'workflowConfig.confirmWarning' : 'workflowConfig.emptyGroup')}</Alert>
      {members.length > 0 && candidates.data?.eligibleTotal === 0 && <Alert severity="warning">{t('workflowConfig.noEligibleAfterSave')}</Alert>}
    </FormDialog>}
  </>;
}

function GroupHistory({ group, path, onClose }: { group: Group; path: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [previous, setPrevious] = useState<ActivityEntry[]>([]);
  const [cursor, setCursor] = useState<number>();
  const history = useQuery({ queryKey: ['workflow-groups', path, 'history', cursor], queryFn: ({ signal }) =>
    api<{ items: ActivityEntry[]; nextCursor: number | null }>(`${path}/history${cursor ? `?before=${cursor}` : ''}`, { signal }) });
  const entries = [...previous, ...(history.data?.items ?? [])].map(entry => {
    const { added, removed, before, after } = entry.metadata ?? {};
    return { ...entry, metadata: { added, removed, before: { version: (before as { version?: number })?.version },
      after: { version: (after as { version?: number })?.version } } };
  });
  return <FormDialog title={t('workflowConfig.historyTitle')} description={group.name} width={920} closeLabel={t('common.close')}
    error={history.error} pending={false} canSubmit={false} onClose={onClose} onSubmit={() => undefined}>
    {history.isFetching && <CircularProgress size={24} />}
    <ActivityHistoryTable entries={entries} withSeconds actionLabel={() => t('workflowConfig.historyAction')}
      fieldLabel={() => t('workflowConfig.version')} listLabel={field => t(field === 'added' ? 'workflowConfig.added' : 'workflowConfig.removed')}
      formatItem={item => memberName(t, item as Member)} />
    {history.data?.nextCursor && <Button onClick={() => {
      setPrevious(current => [...current, ...history.data.items]); setCursor(history.data.nextCursor ?? undefined);
    }}>{t('workflowConfig.loadMore')}</Button>}
  </FormDialog>;
}
