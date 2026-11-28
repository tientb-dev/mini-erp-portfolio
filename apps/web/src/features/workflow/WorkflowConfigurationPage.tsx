import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CircularProgress, List, ListItemButton, MenuItem, Stack, Tab, Tabs, Tooltip, IconButton, TextField, Typography } from '@mui/material';
import CheckCircle from '@mui/icons-material/CheckCircle';
import WarningAmber from '@mui/icons-material/WarningAmberOutlined';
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
const documents = [
  ['SALES_CONTRACT', 'Hợp đồng bán', 'Phân công trách nhiệm Sales và PM trên hợp đồng.'],
  ['PR', 'Đề nghị mua hàng', 'Quy trình cố định theo hai luồng người đề nghị Sales và PM. Sau khi duyệt, cả hai luồng chuyển đến bước tiếp nhận chung.'],
  ['PO', 'Đơn đặt hàng', 'Duyệt đơn đặt hàng theo quy trình mua hàng hiện hành.'],
  ['GRR', 'Đề nghị nhập kho', 'Kiểm tra và duyệt yêu cầu nhập kho.'],
  ['GR', 'Phiếu nhập kho', 'Xác nhận hàng thực nhập theo yêu cầu nhập kho.'],
  ['GIR', 'Đề nghị xuất kho', 'Duyệt yêu cầu xuất kho theo nghiệp vụ xuất hàng.'],
  ['GI', 'Phiếu xuất kho', 'Xác nhận hàng thực xuất theo yêu cầu xuất kho.'],
] as const;
const permissions: Record<string, string> = {
  'SALES_CONTRACT.CREATE': 'Tạo hợp đồng bán', 'PR.CREATE': 'Tạo đề nghị mua hàng',
  'PR.APPROVE': 'Duyệt đề nghị mua hàng', 'PR.RECEIVE': 'Tiếp nhận đề nghị mua hàng',
};
const reasons: Record<string, string> = {
  ROLE_INACTIVE: 'Vai trò đã ngừng hoạt động', NO_ACCOUNT: 'Chưa có tài khoản',
  EMPLOYMENT_INACTIVE: 'Nhân sự đã ngừng hoạt động', ACCOUNT_INACTIVE: 'Tài khoản đã ngừng hoạt động',
  MISSING_PERMISSION: 'Thiếu quyền nghiệp vụ',
};
const kindName = (kind: Kind) => kind === 'ROLE' ? 'Vai trò' : 'Người dùng';
const memberName = (member: Member) => `${kindName(member.kind)} · ${member.code} · ${member.name}`;
const key = (member: Member) => `${member.kind}:${member.id}`;

export function WorkflowConfigurationPage() {
  const [params, setParams] = useSearchParams();
  const groups = useQuery({ queryKey: ['workflow-groups'], queryFn: ({ signal }) => api<Group[]>(root, { signal }) });
  const available = documents.filter(([type]) => type !== 'SALES_CONTRACT' && type !== 'PR'
    || groups.data?.some(group => group.documentType === type));
  const document = available.find(([type]) => type === params.get('type')) ?? available[0];
  const [result, setResult] = useState<ActionResult>();
  return <ListPageLayout title="Cấu hình quy trình" error={groups.error}>
    {groups.isPending && <CircularProgress size={24} />}
    {!groups.error && groups.data && <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: "flex-start" }}>
      <Card sx={{ width: { xs: '100%', md: 250 }, flexShrink: 0 }}>
        <Typography variant="subtitle2" sx={{ px: 2, pt: 1.5 }}>Loại chứng từ</Typography>
        <List aria-label="Loại chứng từ" disablePadding>
          {available.map(([type, name]) => <ListItemButton key={type} selected={type === document[0]} onClick={() => setParams({ type })}>
            {name}
          </ListItemButton>)}
        </List>
      </Card>
      <Stack spacing={2} sx={{ minWidth: 0, width: '100%' }}>
        <Typography variant="h6">{document[1]}</Typography>
        <Typography color="text.secondary">{document[2]}</Typography>
        {document[0] === 'PR' ? <Box sx={{ maxWidth: 800 }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1.5, textAlign: 'center' }}>
            {['SALES', 'PM'].map(route => {
              const group = groups.data.find(group => group.code === 'PR_APPROVE_' + route);
              return <Stack key={route}>
                <Typography variant="subtitle2">Người đề nghị {route === 'SALES' ? 'Sales' : route}</Typography>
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
          <Typography variant="subtitle2" sx={{ textAlign: 'center' }}>Hoàn tất</Typography>
        </Box> : <Box sx={{ display: 'grid', gap: 2, maxWidth: 800, gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' } }}>
          {groups.data.filter(group => group.documentType === document[0]).map(group =>
            <GroupCard key={group.id} group={group} onResult={setResult} />)}
        </Box>}
        {(document[0] === 'PR' || document[0] === 'SALES_CONTRACT') &&
          <Typography variant="body2" color="text.secondary">Số ứng viên tính theo điều kiện nhóm. Cấu hình thành viên không tự cấp quyền hoặc phân công lại chứng từ.</Typography>}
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
        {detail.data ? `${detail.data.members.filter(member => member.kind === 'ROLE').length} vai trò · ${detail.data.members.filter(member => member.kind === 'USER').length} người dùng` : '—'}

      </Typography>
      {!detail.error && !summary.error && (detail.isFetching || summary.isFetching
        ? <Typography variant="body2">Đang tải ứng viên</Typography>
        : summary.data?.total ? <Typography variant="body2">{summary.data.total} ứng viên đủ điều kiện</Typography>
        : <Alert severity="warning" sx={{ py: 0 }}>{detail.data?.members.length ? 'Không có ứng viên đủ điều kiện' : 'Chưa cấu hình thành viên'}</Alert>)}
      <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', mt: 'auto' }} spacing={1}>
        <ActionButton action="edit" disabled={!detail.data || !!detail.error} onClick={() => setMode('edit')}>Chỉnh sửa</ActionButton>
        <Button onClick={() => setMode('history')}>Lịch sử</Button>
      </Stack>
    </Stack>
    {mode === 'edit' && detail.data && <GroupEditor initial={detail.data} path={path} onClose={() => setMode(undefined)} onResult={onResult} />}
    {mode === 'history' && <GroupHistory group={group} path={path} onClose={() => setMode(undefined)} />}
  </Card>;
}

function GroupEditor({ initial, path, onClose, onResult }: {
  initial: GroupDetail; path: string; onClose: () => void; onResult: (value: ActionResult) => void;
}) {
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
      onResult({ success: true, title: 'Đã lưu cấu hình', message: base.name });
    } });
  const reload = useMutation({ mutationFn: () => api<GroupDetail>(path), onSuccess: value => {
    const removedKeys = new Set(removed.map(key));
    const merged = new Map(value.members.filter(member => !removedKeys.has(key(member))).map(member => [key(member), member]));
    for (const member of added) if (!merged.has(key(member))) merged.set(key(member), member);
    setMembers([...merged.values()]); setBase(value); setReconciled(true); save.reset();
  } });
  const conflict = [save.error, candidates.error].some(error => (error as { status?: number })?.status === 409);
  return <>
    <FormDialog title="Cấu hình nhóm ứng viên" width={960} height="min(700px, calc(100dvh - 64px))" dirty={dirty} submitAction="save" submitLabel="Lưu"
      pending={save.isPending} canSubmit={dirty && !conflict && !reload.isPending && candidates.isSuccess && !candidates.isFetching} error={reload.error ?? (conflict ? null : save.error)} onClose={onClose}
      onSubmit={() => setConfirm(true)}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
      <ReadOnlyField label="Tên nhóm" value={base.name} />
      <ReadOnlyField label="Quyền nghiệp vụ bắt buộc" value={permissions[base.processPermission] ?? '—'} />
      </Stack>
      {conflict && <ConflictAlert onReload={() => reload.mutate()} pending={reload.isPending} />}
      {reconciled && !conflict && <Alert severity="info">Đã áp dụng phần thêm/gỡ của bạn lên phiên bản mới và giữ các thay đổi độc lập. Hãy kiểm tra lại trước khi lưu.</Alert>}
      <Tabs value={tab} onChange={(_, value) => setTab(value)} aria-label="Cấu hình nhóm">
        <Tab label={`Thành viên cấu hình (${members.length})`} />
        <Tab label={`Ứng viên dự kiến${candidates.data ? ` (${candidates.data.eligibleTotal + candidates.data.ineligibleTotal})` : ''}`} />
      </Tabs>
      {tab === 0 && <Stack role="tabpanel" aria-label="Thành viên cấu hình" spacing={1} sx={{ minWidth: 0 }}>
      <Stack direction="row" spacing={1}>
        <ActionButton action="add" disabled={reload.isPending} onClick={() => setPicker('ROLE')}>Thêm vai trò</ActionButton>
        <ActionButton action="add" disabled={reload.isPending} onClick={() => setPicker('USER')}>Thêm người dùng</ActionButton>
      </Stack>
      {members.length === 0 && <Alert severity="warning">Nhóm rỗng sẽ không cung cấp ứng viên cho nghiệp vụ này.</Alert>}
        <DataTable rows={members} getRowId={key} height="min(36dvh, 345px)" columns={[
          { field: 'kind', headerName: 'Loại', width: 120, valueGetter: kindName },
          { field: 'code', headerName: 'Mã', width: 155 },
          { field: 'name', headerName: 'Tên', flex: 1, minWidth: 160 },
          { field: 'active', headerName: 'Trạng thái', width: 155, valueGetter: value => value === false ? 'Ngừng hoạt động' : 'Đang hoạt động' },
          { field: 'actions', headerName: 'Thao tác', width: 85, sortable: false, renderCell: ({ row, tabIndex }) =>
            <Tooltip title="Gỡ thành viên"><IconButton color="error" size="small" disabled={reload.isPending} tabIndex={tabIndex}
              aria-label={`Gỡ ${memberName(row)}`} onClick={() => {
                setMembers(current => current.filter(item => key(item) !== key(row))); setPage(p => ({ ...p, page: 0 }));
              }}><DeleteOutlined fontSize="small" /></IconButton></Tooltip> },
        ]} />
      {candidates.data && <Typography variant="body2">{members.length} thành viên · {candidates.data.eligibleTotal + candidates.data.ineligibleTotal} ứng viên · {candidates.data.eligibleTotal} đủ điều kiện</Typography>}
      </Stack>}
      {tab === 1 && <Stack role="tabpanel" aria-label="Ứng viên dự kiến" spacing={1} sx={{ minWidth: 0 }}>
      <Typography variant="subtitle1">{dirty ? 'Ứng viên dự kiến theo thay đổi chưa lưu' : 'Ứng viên theo cấu hình đã lưu'}</Typography>
      {candidates.data && <Typography variant="body2">{candidates.data.eligibleTotal} đủ điều kiện · {candidates.data.ineligibleTotal} chưa đủ điều kiện</Typography>}
      <FilterToolbar refreshing={candidates.isFetching} onRefresh={() => { setSearch(''); setStatus('ALL'); setPage({ page: 0, pageSize: 25 }); void candidates.refetch(); }}>
        <SearchInput label="Tìm ứng viên" placeholder="Nhập mã nhân sự hoặc họ tên" value={search} sx={{ width: 320, maxWidth: "100%" }}
          onChange={value => { setSearch(value); setPage(p => ({ ...p, page: 0 })); }} />
        <TextField label="Điều kiện nhóm" select value={status} sx={{ width: 175 }}
          onChange={event => { setStatus(event.target.value); setPage(p => ({ ...p, page: 0 })); }}>
          <MenuItem value="ALL">Tất cả</MenuItem><MenuItem value="ELIGIBLE">Đủ điều kiện</MenuItem><MenuItem value="INELIGIBLE">Chưa đủ điều kiện</MenuItem>
        </TextField>
      </FilterToolbar>
      <ErrorAlert error={conflict ? null : candidates.error} />
      <DataTable rows={candidates.data?.items ?? []} error={candidates.error} loading={candidates.isFetching || search.trim() !== keyword} rowCount={candidates.data?.total ?? 0}
        paginationMode="server" paginationModel={page} onPaginationModelChange={setPage} height="min(36dvh, 345px)"
        columns={[
          { field: 'employeeCode', headerName: 'Mã nhân sự', width: 115, sortable: false },
          { field: 'fullName', headerName: 'Họ tên', flex: 1, minWidth: 140, sortable: false },
          { field: 'sources', headerName: 'Nguồn', flex: 1, minWidth: 150, sortable: false,
            valueGetter: (_, row) => row.sources.map((source: Candidate['sources'][number]) =>
              source.kind === 'USER' ? 'Người dùng' : `Vai trò · ${source.name}${source.active ? '' : ' (ngừng hoạt động)'}`).join(', ') },
          { field: 'eligible', headerName: 'Điều kiện nhóm', flex: 1, minWidth: 190, sortable: false,
            renderCell: ({ row, tabIndex }) => <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', width: '100%', minWidth: 0, '& svg': { flexShrink: 0 } }}>
              {row.eligible ? <CheckCircle color="success" fontSize="small" /> : <WarningAmber color="warning" fontSize="small" />}
              <GridText tabIndex={tabIndex} value={row.eligible ? 'Đủ điều kiện' : row.reasonCodes.map((reason: string) =>
                reasons[reason] ?? 'Chưa đủ điều kiện').join(', ')} />
            </Stack> },
        ]} />
      </Stack>}
    </FormDialog>
    {picker && <PeoplePicker multiple kind={picker} title={`Thêm ${kindName(picker).toLocaleLowerCase('vi')}`} path={`${path}/member-options?kind=${picker}`}
      map={row => row} selectedIds={members.filter(m => m.kind === picker).map(m => m.id)} onClose={() => setPicker(undefined)}
      onConfirm={items => { setMembers(current => [...current, ...items.map(item => ({ ...item, kind: picker }))]);
        setPage(p => ({ ...p, page: 0 })); setPicker(undefined); }} />}
    {confirm && <FormDialog title="Xác nhận lưu cấu hình" description={base.name} submitLabel="Xác nhận"
      error={null} pending={save.isPending} canSubmit={!conflict && !candidates.isFetching} pageGuardsNavigation onClose={() => setConfirm(false)} onSubmit={() => save.mutate()}>
      <Typography>Thêm {added.length} · Gỡ {removed.length}</Typography>
      {added.map(member => <Typography key={key(member)}>Thêm · {memberName(member)}</Typography>)}
      {removed.map(member => <Typography key={key(member)}>Gỡ · {memberName(member)}</Typography>)}
      <Alert severity="warning">{members.length
        ? 'Thay đổi tập ứng viên của nghiệp vụ. Quyền của thành viên và người đã được phân công tiếp tục theo dữ liệu hiện hành.'
        : 'Nhóm rỗng sẽ không cung cấp ứng viên cho nghiệp vụ này.'}</Alert>
      {members.length > 0 && candidates.data?.eligibleTotal === 0 && <Alert severity="warning">Sau khi lưu, nhóm sẽ không có người đủ điều kiện để chọn cho nghiệp vụ này.</Alert>}
    </FormDialog>}
  </>;
}

function GroupHistory({ group, path, onClose }: { group: Group; path: string; onClose: () => void }) {
  const [previous, setPrevious] = useState<ActivityEntry[]>([]);
  const [cursor, setCursor] = useState<number>();
  const history = useQuery({ queryKey: ['workflow-groups', path, 'history', cursor], queryFn: ({ signal }) =>
    api<{ items: ActivityEntry[]; nextCursor: number | null }>(`${path}/history${cursor ? `?before=${cursor}` : ''}`, { signal }) });
  const entries = [...previous, ...(history.data?.items ?? [])].map(entry => {
    const { added, removed, before, after } = entry.metadata ?? {};
    return { ...entry, metadata: { added, removed, before: { version: (before as { version?: number })?.version },
      after: { version: (after as { version?: number })?.version } } };
  });
  return <FormDialog title="Lịch sử cấu hình" description={group.name} width={920} closeLabel="Đóng"
    error={history.error} pending={false} canSubmit={false} onClose={onClose} onSubmit={() => undefined}>
    {history.isFetching && <CircularProgress size={24} />}
    <ActivityHistoryTable entries={entries} withSeconds actionLabel={() => 'Cập nhật thành viên'}
      fieldLabel={() => 'Phiên bản'} listLabel={field => field === 'added' ? 'Thêm' : 'Gỡ'}
      formatItem={item => memberName(item as Member)} />
    {history.data?.nextCursor && <Button onClick={() => {
      setPrevious(current => [...current, ...history.data.items]); setCursor(history.data.nextCursor ?? undefined);
    }}>Xem thêm</Button>}
  </FormDialog>;
}
