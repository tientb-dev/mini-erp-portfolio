import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Chip, Divider, Stack, TextField, Typography } from '@mui/material';
import CheckCircle from '@mui/icons-material/CheckCircle';
import { api, ApiError } from '../../services/api-client';
import { ActionResultDialog, DataTable, DetailTabs, FormDialog, StatusChip } from '../../shared/components';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import { DocumentFormCell, DocumentFormGrid } from '../../shared/components/DocumentFormGrid';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { fmtDay } from '../../shared/utils/format';

interface Ref { id: number; code: string; name: string }
interface Person { id: number; employeeCode: string; fullName: string }
interface Profile {
  id: number; employeeCode: string; fullName: string; email: string | null; phone: string | null; employmentStatus: 'ACTIVE' | 'INACTIVE';
  username: string | null; accountStatus: 'ACTIVE' | 'INACTIVE' | 'LOCKED' | 'NONE'; version: number; primaryOrgUnit: Ref | null; primaryJobTitle: Ref | null;
  memberships: { orgUnit: Ref; jobTitle: Ref; isPrimary: boolean; manager: Person | null; isHead: boolean; startedAt: string }[];
  roles: (Ref & { isActive: boolean })[];
  warehouses?: Ref[];
}
type Field = 'email' | 'phone';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[0-9+().\s-]*$/;
const ref = (r: Ref | null) => (r ? `${r.code} · ${r.name}` : '');
const person = (p: Person | null) => (p ? `${p.employeeCode} · ${p.fullName}` : '');

/**
 * Hồ sơ cá nhân (BA-UI-07, OA2.4): own employee, account, organization and roles read-only; only email and phone are
 * editable (BA-USR-09; the API rejects any other field). Saved with the profile version; a conflict keeps the input.
 * `readOnly` (PROD4 Public Demo session): contact fields are shown, not edited; the API refuses the change as well.
 */
export function ProfileDialog({ onClose, readOnly = false }: { onClose: () => void; readOnly?: boolean }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  // F04: every opening reads the latest profile (no cached copy is kept after closing).
  const profile = useQuery({ queryKey: ['me', 'profile'], queryFn: () => api<Profile>('/me'), gcTime: 0, refetchOnMount: 'always' });
  const p = profile.isFetchedAfterMount ? profile.data : undefined;
  const [tab, setTab] = useState('general');
  const [draft, setDraft] = useState<Record<Field, string>>();
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [result, setResult] = useState<ActionResult>();
  const refs = { email: useRef<HTMLInputElement>(null), phone: useRef<HTMLInputElement>(null) };
  const initial = { email: p?.email ?? '', phone: p?.phone ?? '' };
  const value = draft ?? initial;
  const dirty = Boolean(draft) && (value.email.trim() !== initial.email || value.phone.trim() !== initial.phone);
  const issues: Partial<Record<Field, string>> = {
    ...(value.email.trim() && !EMAIL.test(value.email.trim()) ? { email: t('users.emailFormat') } : {}),
    ...(!PHONE.test(value.phone) ? { phone: t('users.phoneFormat') } : {}),
  };
  const save = useMutation({
    mutationFn: () => api('/me', { method: 'PATCH', body: JSON.stringify({ email: value.email.trim() || null, phone: value.phone.trim() || null, version: p!.version }) }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['me'], exact: true });
      setDraft(undefined);
      setTouched({});
      setResult({ success: true, title: t('profile.saved'), message: `${p!.employeeCode} · ${p!.fullName}` });
    },
    // VERSION_CONFLICT: the input stays as typed; no automatic reload or retry.
    onError: error => setResult({ success: false, error, title: t('profile.saveFailed'),
      hint: error instanceof ApiError && error.code === 'VERSION_CONFLICT' ? t('profile.conflictHint') : undefined }),
  });
  const submit = () => {
    const first = (['email', 'phone'] as Field[]).find(f => issues[f]);
    if (first) {
      setTouched({ email: true, phone: true });
      setTab('general');
      queueMicrotask(() => refs[first].current?.focus());
      return;
    }
    save.mutate();
  };
  const input = (field: Field, max: number) => {
    if (readOnly) return <ReadOnlyField label={t(`users.${field}`)} value={value[field]} />;
    const error = touched[field] ? issues[field] : undefined;
    return <TextField fullWidth size="small" label={t(`users.${field}`)} value={value[field]} inputRef={refs[field]} error={Boolean(error)} helperText={error}
      disabled={save.isPending} onBlur={() => setTouched(previous => ({ ...previous, [field]: true }))}
      onChange={e => setDraft({ ...value, [field]: e.target.value })} slotProps={{ htmlInput: { maxLength: max }, inputLabel: { shrink: true } }} />;
  };
  // AO3.3 F26: a section title may carry its status badge on the same row.
  const section = (title: string, badge?: React.ReactNode) => <DocumentFormCell span={12}><Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
    <Typography variant="subtitle2">{title}</Typography>{badge}</Stack></DocumentFormCell>;
  const check = (on: boolean, label: string) => on && <CheckCircle fontSize="small" color="success" titleAccess={label} sx={{ verticalAlign: 'middle' }} />;
  const invalid = Boolean((touched.email && issues.email) || (touched.phone && issues.phone));
  return (
    <>
      {/* F01: one FormDialog, tabs over one draft so switching tabs keeps the input; F04: Save only when changed.
          AO3.3 F26 (BA): 3 tabs; height sized on the General tab and fixed across tabs; tabs stick, only content scrolls;
          footer shows Close until something changes, then Cancel / Save. */}
      <FormDialog title={t('account.profile')} width={860} height="min(560px, calc(100dvh - 32px))"
        submitLabel={dirty ? t('profile.save') : undefined} closeLabel={dirty ? undefined : t('common.close')}
        submitAction="save" dirty={dirty} pending={save.isPending} canSubmit={Boolean(p) && dirty}
        error={profile.error} onClose={onClose} onSubmit={submit}>
        {!p ? <Typography color="text.secondary">{t('common.loading')}</Typography> : <Box sx={{
          '& .MuiTabs-root': { position: 'sticky', top: -20, zIndex: 2, bgcolor: 'background.paper' } }}>
          <DetailTabs value={tab} onChange={setTab} tabs={[
            { key: 'general', label: t('users.tabGeneral'), invalid, content: <>
              <Alert severity="info" sx={{ py: 0, '& .MuiAlert-icon': { py: 0.75 }, '& .MuiAlert-message': { py: 0.75, fontSize: 13 } }}>{t(readOnly ? 'profile.demoHint' : 'profile.editHint')}</Alert>
              <DocumentFormGrid compact>
                {section(t('profile.employee'), <StatusChip label={t(`users.employment.${p.employmentStatus}`)} tone={p.employmentStatus === 'ACTIVE' ? 'success' : 'muted'} />)}
                <DocumentFormCell span={6}><ReadOnlyField label={t('users.employeeCode')} value={p.employeeCode} /></DocumentFormCell>
                <DocumentFormCell span={6}><ReadOnlyField label={t('users.fullName')} value={p.fullName} /></DocumentFormCell>
                <DocumentFormCell span={6}>{input('email', 200)}</DocumentFormCell>
                <DocumentFormCell span={6}>{input('phone', 50)}</DocumentFormCell>
                <DocumentFormCell span={12}><Divider sx={{ my: 0.25 }} /></DocumentFormCell>
                {section(t('profile.account'))}
                <DocumentFormCell span={6}><ReadOnlyField label={t('users.username')} value={p.username ?? ''} /></DocumentFormCell>
                <DocumentFormCell span={6}><StatusLine label={t('users.accountStatus')}>
                  <StatusChip label={t(`users.account.${p.accountStatus}`)} tone={p.accountStatus === 'ACTIVE' ? 'success' : 'muted'} /></StatusLine></DocumentFormCell>
              </DocumentFormGrid>
            </> },
            { key: 'org', label: t('users.tabOrg'), content: <DocumentFormGrid>
              <DocumentFormCell span={6}><ReadOnlyField label={t('users.primaryOrgUnit')} value={ref(p.primaryOrgUnit)} /></DocumentFormCell>
              <DocumentFormCell span={6}><ReadOnlyField label={t('users.primaryJobTitle')} value={p.primaryJobTitle?.name ?? ''} /></DocumentFormCell>
              <DocumentFormCell span={12}>
                {/* Widths keep every header whole; unit, title and manager take the spare width; the grid scrolls sideways. */}
                <DataTable aria-label={t('profile.memberships')} hideFooter rows={p.memberships} getRowId={m => m.orgUnit.id} emptyHint={t('users.noMemberships')} columns={[
                  { field: 'orgUnit', headerName: t('users.orgUnit'), flex: 1.3, minWidth: 190, valueGetter: (_v, m) => ref(m.orgUnit) },
                  { field: 'jobTitle', headerName: t('users.jobTitle'), flex: 1, minWidth: 150, valueGetter: (_v, m) => m.jobTitle.name },
                  { field: 'isPrimary', headerName: t('users.primaryUnit'), width: 125, align: 'center', headerAlign: 'center',
                    renderCell: ({ row }) => check(row.isPrimary, t('users.primaryUnit')) },
                  { field: 'isHead', headerName: t('orgUnits.head'), width: 130, align: 'center', headerAlign: 'center',
                    renderCell: ({ row }) => check(row.isHead, t('orgUnits.head')) },
                  { field: 'manager', headerName: t('users.manager'), flex: 1.2, minWidth: 180, valueGetter: (_v, m) => person(m.manager) || '—' },
                  { field: 'startedAt', headerName: t('users.startedAt'), width: 130, valueGetter: (_v, m) => fmtDay(m.startedAt) },
                ]} />
              </DocumentFormCell>
            </DocumentFormGrid> },
            { key: 'access', label: t('profile.rolesWarehouses'), content: <Stack spacing={1.5}>
              <Typography variant="subtitle2">{t('profile.grantedRoles')}</Typography>
              {chips(p.roles.map(r => ({ id: r.id, label: r.isActive ? ref(r) : `${ref(r)} (${t('common.inactive')})`, inactive: !r.isActive })), t('users.no_roles'))}
              <Divider />
              <Typography variant="subtitle2">{t('profile.grantedWarehouses')}</Typography>
              {chips((p.warehouses ?? []).map(w => ({ id: w.id, label: ref(w) })), t('users.no_warehouses'))}
              <Typography variant="caption" color="text.secondary">{t('profile.accessCaption')}</Typography>
            </Stack> },
          ]} />
        </Box>}
      </FormDialog>
      {/* F04: once the success result closes, the profile closes too, back to the untouched screen underneath. */}
      {result && <ActionResultDialog result={result} onClose={() => { const ok = result.success; setResult(undefined); if (ok) onClose(); }} />}
    </>
  );
}

function chips(items: { id: number; label: string; inactive?: boolean }[], empty: string) {  return items.length ? <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>    {items.map(item => <Chip key={item.id} size="small" variant="outlined" label={item.label} color={item.inactive ? 'default' : 'primary'}      sx={item.inactive ? { color: 'text.disabled' } : undefined} />)}  </Stack> : <Typography variant="body2" color="text.secondary">{empty}</Typography>;}
function StatusLine({ label, children }: { label: string; children: React.ReactNode }) {
  return <Box>
    <Typography variant="body2" sx={{ fontWeight: 600, fontSize: 13, lineHeight: '20px', mb: 0.5 }}>{label}</Typography>
    <Box sx={{ height: 40, display: 'flex', alignItems: 'center' }}>{children}</Box>
  </Box>;
}
