import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { UNSAFE_DataRouterContext, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Box, LinearProgress, Stack, Typography } from '@mui/material';
import { api, ApiError } from '../../services/api-client';
import { ActionResultDialog, DetailPageLayout, PageBreadcrumbs, DetailTabs, ErrorAlert, ImpactConfirmDialog } from '../../shared/components';
import type { ImpactSection } from '../../shared/components';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import { ActionButton } from '../../shared/components/ActionButton';
import { ActivityHistoryTable } from '../../shared/components/ActivityHistoryTable';
import { DocumentRecordList } from '../../shared/components/DocumentRecordList';
import { RouteDiscardGuard } from '../../shared/components/FormDialog';
import { EffectiveAccess, initialAccessView } from './EffectiveAccess';
import { membershipChanges } from './membership-changes';
import { useMe } from '../identity';
import { AccountChip, EmploymentChip } from './UserChips';
import { EmploymentDialog } from './UserAccount';
import { AccountTab, Draft, Field, GeneralTab, validate } from './UserGeneralTab';
import { OrgTab, RefListTab } from './UserRelationTabs';
import { Membership, personLabel, Ref, refLabel, USERS, userKey, useUser, useUserHistory } from './users-api';

const sameIds = (a: { id: number }[], b: { id: number }[]) => a.length === b.length && a.every(x => b.some(y => y.id === x.id));
const membershipKey = (d: Draft) => JSON.stringify(d.memberships.map(m => [m.orgUnit.id, m.jobTitle.id, m.manager?.id ?? null, m.isPrimary]).sort());
/** MEMBERSHIPS_CHANGED items: `{orgUnit, jobTitle, isPrimary}` or `{before, after}` of one unit. */
function membershipLabel(item: unknown, primary: string): string | undefined {
  const m = item as { orgUnit?: Ref; jobTitle?: Ref; isPrimary?: boolean; before?: unknown; after?: unknown } | null;
  if (m?.before && m.after) return `${membershipLabel(m.before, primary)} → ${membershipLabel(m.after, primary)}`;
  if (!m?.orgUnit) return undefined;
  return `${refLabel(m.orgUnit)} — ${m.jobTitle?.name ?? ''}${m.isPrimary ? ` (${primary})` : ''}`;
}
const FIELD_ERRORS: Record<string, Field> = { EMPLOYEE_CODE_TAKEN: 'employeeCode', USERNAME_TAKEN: 'username', PASSWORD_POLICY: 'password' };
const TAB_OF_ERROR: Record<string, string> = {
  PRIMARY_ORG_UNIT_REQUIRED: 'org', MEMBERSHIP_DUPLICATE_UNIT: 'org', ORG_UNIT_NOT_FOUND: 'org', ORG_UNIT_INACTIVE: 'org', JOB_TITLE_NOT_FOUND: 'org',
  JOB_TITLE_INACTIVE: 'org', MANAGER_SELF: 'org', MANAGER_NOT_FOUND: 'org', MANAGER_INACTIVE: 'org', MANAGER_CYCLE: 'org', ORG_UNIT_HEAD_MEMBERSHIP: 'org',
  UNKNOWN_ROLE: 'roles', NO_ACCOUNT: 'roles', LAST_ADMIN: 'roles', UNKNOWN_WAREHOUSE: 'warehouses', WAREHOUSE_INACTIVE: 'warehouses',
};
/** W3: the sign-in fields live on the Account tab, the profile fields on General. */
const tabOfField = (field: Field) => (field === 'username' || field === 'password' ? 'account' : 'general');
const PROFILE_FIELDS: Field[] = ['employeeCode', 'fullName', 'email', 'phone'];
const FIELD_LABEL = { jobTitle: 'users.jobTitle', manager: 'users.manager', isPrimary: 'users.primaryUnit' } as const;

/**
 * Create / View / Edit of one employee (BA-UI-04) on the Common Full Page Detail. Every tab edits one draft held here, so
 * switching tabs or a failed save keeps the input; one Save sends profile, memberships, roles and warehouses in a single
 * request (atomic on the server). Account security actions are separate, each with its own confirmation (UserAccount).
 */
export function UserDetailPage({ id, startEditing, backTo }: { id: number; startEditing: boolean; backTo: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useMe().data;
  const router = useContext(UNSAFE_DataRouterContext);
  const locationState = useLocation().state as { userResult?: ActionResult } | null;
  const canManage = Boolean(me?.permissions.includes('USER.MANAGE'));
  const creating = id === 0;
  const self = !creating && me?.id === id;
  const user = useUser(id, !creating);
  const loaded = user.data;
  const initial = useMemo<Draft | undefined>(() => creating
    ? { employeeCode: '', fullName: '', email: '', phone: '', withAccount: false, username: '', password: '', memberships: [], roles: [], warehouses: [] }
    : loaded && { employeeCode: loaded.employeeCode, fullName: loaded.fullName, email: loaded.email ?? '', phone: loaded.phone ?? '', withAccount: false,
      username: '', password: '', memberships: loaded.memberships, roles: loaded.roles, warehouses: loaded.warehouses }, [creating, loaded]);
  const [draft, setDraftState] = useState<Draft>();
  // F01: the version the draft was started from; a save with it fails (409) if another admin changed the user meanwhile.
  const [draftVersion, setDraftVersion] = useState<number>();
  const setDraft = (next: Draft | undefined | ((previous: Draft | undefined) => Draft)) => {
    if (next === undefined) setDraftVersion(undefined); else setDraftVersion(previous => previous ?? loaded?.version);
    setDraftState(next);
  };
  const [editRequested, setEditing] = useState(creating || startEditing);
  const editing = editRequested && canManage;
  const [tab, setTab] = useState('general');
  // FIX02: the effective-access view survives tab switches; a new user mounts a new page (UsersPage keys it by id).
  const [accessView, setAccessView] = useState(initialAccessView);
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<Partial<Record<Field, string>>>({});
  const [confirmSave, setConfirmSave] = useState(false);
  const [employment, setEmployment] = useState(false);
  const [result, setResult] = useState<ActionResult | undefined>(locationState?.userResult);
  const [created, setCreated] = useState<{ id: number; result: ActionResult }>();
  const refs = { employeeCode: useRef<HTMLInputElement>(null), fullName: useRef<HTMLInputElement>(null), email: useRef<HTMLInputElement>(null),
    phone: useRef<HTMLInputElement>(null), username: useRef<HTMLInputElement>(null), password: useRef<HTMLInputElement>(null) };
  useEffect(() => {
    if (created && !editing) navigate(`/users/${created.id}`, { replace: true, state: { listSearch: backTo.replace(/^\/users/, ''), userResult: created.result } });
  }, [created, editing, navigate, backTo]);
  // AO3.2 F12: an edit opened from the list returns to that list (filters, sort, page) with the result.
  const [returning, setReturning] = useState<ActionResult>();
  useEffect(() => {
    if (returning && !editing) navigate(backTo, { replace: true, state: { listResult: returning } });
  }, [returning, editing, navigate, backTo]);
  const history = useUserHistory(id, loaded?.version, tab === 'history' && Boolean(loaded));
  const value = draft ?? initial;
  const changed = value && initial ? {
    profile: (['fullName', 'email', 'phone'] as const).some(k => value[k].trim() !== initial[k].trim()) || value.employeeCode !== initial.employeeCode || value.withAccount,
    memberships: membershipKey(value) !== membershipKey(initial), roles: !sameIds(value.roles, initial.roles), warehouses: !sameIds(value.warehouses, initial.warehouses),
  } : undefined;
  const dirty = Boolean(draft && changed && Object.values(changed).some(Boolean));
  const rules = value ? validate(value, creating, t) : {};
  const errorOf = (field: Field) => (submitted || touched[field] ? rules[field] : undefined) ?? serverErrors[field];
  const update = (changes: Partial<Draft>) => {
    setDraft(previous => ({ ...(previous ?? initial!), ...changes }));
    setServerErrors(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => !(key in changes))));
  };
  const refresh = async () => { await qc.invalidateQueries({ queryKey: [USERS] }); await qc.invalidateQueries({ queryKey: ['/admin/org-units'] }); };

  const save = useMutation({
    mutationFn: async () => {
      const v = value!;
      const profile = { fullName: v.fullName.trim(), email: v.email.trim() || null, phone: v.phone.trim() || null };
      const memberships = v.memberships.map(m => ({ orgUnitId: m.orgUnit.id, jobTitleId: m.jobTitle.id, managerUserId: m.manager?.id ?? null, isPrimary: m.isPrimary }));
      // Absent lists stay unchanged on the server (no needless grant gate, no self-change on parts not edited).
      const relations = {
        ...((creating || changed!.memberships) && { memberships }), ...((creating || changed!.roles) && { roleIds: v.roles.map(r => r.id) }),
        ...((creating || changed!.warehouses) && { warehouseIds: v.warehouses.map(w => w.id) }),
      };
      if (creating) return api<{ id: number }>(USERS, { method: 'POST', body: JSON.stringify({ profile: { ...profile, employeeCode: v.employeeCode.trim() },
        ...(v.withAccount && { account: { username: v.username.trim(), initialPassword: v.password } }), ...relations }) });
      const version = draftVersion ?? loaded!.version;
      // Roles managed from View change the roles only, never the profile (UAT R15, F01).
      const body = editing ? { profile, ...relations, version } : { roleIds: v.roles.map(r => r.id), version };
      await api(`${USERS}/${id}`, { method: 'PUT', body: JSON.stringify(body) });
      return { id };
    },
    onSuccess: async ({ id: saved }) => {
      setConfirmSave(false);
      await refresh();
      await qc.invalidateQueries({ queryKey: userKey(saved) });
      await qc.invalidateQueries({ queryKey: ['/admin/roles'] });
      // AO3.1 F02: my own units/warehouses change my effective scope; refresh identity (warehouses, menus).
      if (self) await qc.invalidateQueries({ queryKey: ['me'] });
      setDraft(undefined);
      setEditing(false);
      setSubmitted(false);
      setTouched({});
      const done: ActionResult = { success: true, title: t(creating ? 'users.created' : 'users.saved'), message: `${value!.employeeCode.trim()} · ${value!.fullName.trim()}` };
      if (creating) setCreated({ id: saved, result: done }); else if (startEditing && editing) setReturning(done); else setResult(done);
    },
    onError: error => {
      setConfirmSave(false);
      const code = error instanceof ApiError ? error.code ?? '' : '';
      const field = FIELD_ERRORS[code];
      if (field) {
        setServerErrors({ [field]: t(`errors.${code}`) });
        setTab(tabOfField(field));
        queueMicrotask(() => refs[field].current?.focus());
      } else if (TAB_OF_ERROR[code]) setTab(TAB_OF_ERROR[code]);
      setResult({ success: false, error, title: t('users.saveFailed'), hint: code === 'VERSION_CONFLICT' ? t('users.conflictHint') : undefined });
    },
  });

  const title = creating ? t('users.createTitle') : t('users.detailTitle');
  if (!value) return <DetailPageLayout title={title} loading error={user.error} backTo={backTo} />;
  const requestSave = () => {
    const first = (Object.keys(refs) as Field[]).find(field => rules[field]);
    if (first) {
      setSubmitted(true);
      setTab(tabOfField(first));
      queueMicrotask(() => refs[first].current?.focus());
      return;
    }
    // F14: organization changes can move unit-scoped access, so they are confirmed like roles and warehouses.
    if (!creating && (changed!.roles || changed!.warehouses || changed!.memberships)) setConfirmSave(true); else save.mutate();
  };
  const cancelEdit = () => {
    if (creating) { navigate(backTo); return; }
    setDraft(undefined); setEditing(false); setSubmitted(false); setTouched({}); setServerErrors({});
  };
  const active = loaded?.employmentStatus === 'ACTIVE';
  const footer = editing
    ? <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
        <ActionButton action="cancel" onClick={cancelEdit} disabled={save.isPending}>{t('common.cancel')}</ActionButton>
        <ActionButton action="save" onClick={requestSave} disabled={save.isPending}>{t('users.save')}</ActionButton>
      </Stack>
    : canManage && loaded && <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
        {!self && (active ? <ActionButton action="void" onClick={() => setEmployment(true)}>{t('users.deactivate')}</ActionButton>
          : <ActionButton action="confirm" variant="outlined" onClick={() => setEmployment(true)}>{t('users.activate')}</ActionButton>)}
        <ActionButton action="edit" onClick={() => setEditing(true)}>{t('users.edit')}</ActionButton>
      </Stack>;
  const relationsLocked = !editing || self;
  // UAT R15: roles are managed in place from View (same permission, confirmation and request as Edit, roles only).
  const quickRoles = !editing && canManage && !self && Boolean(loaded?.username);
  const quickRolesDirty = quickRoles && Boolean(changed?.roles);
  const touch = (field: Field) => setTouched(previous => ({ ...previous, [field]: true }));
  const added = (key: 'roles' | 'warehouses') => value[key].filter(x => !initial![key].some(y => y.id === x.id));
  const removed = (key: 'roles' | 'warehouses') => initial![key].filter(x => !value[key].some(y => y.id === x.id));

  // FIX04: saved vs draft assignments; summary and blocks show only what actually changes.
  const orgChanges = membershipChanges(initial!.memberships, value.memberships);
  const fieldValue = (m: Membership, field: 'jobTitle' | 'manager' | 'isPrimary') => field === 'jobTitle' ? m.jobTitle.name
    : field === 'manager' ? (m.manager ? personLabel(m.manager) : '—') : t(m.isPrimary ? 'users.primaryMark' : 'users.secondaryMark');
  const tabProps = { value, user: loaded, editing, creating, self, canManage, errorOf, refs, onTouch: touch, onChange: update, onResult: setResult, onChanged: refresh };
  const refList = (key: 'roles' | 'warehouses') => [['added', added(key)], ['removed', removed(key)]] as const;
  const confirmSections: ImpactSection[] = [
    ...(['roles', 'warehouses'] as const).filter(key => added(key).length || removed(key).length).map(key => ({
      key, title: t(`users.impactSections.${key}`), content: <Stack spacing={0.5}>
        {refList(key).filter(([, list]) => list.length).map(([kind, list]) => <Box key={kind} data-change={`${key}-${kind}`}>
          <Typography variant="body2" component="span" sx={{ fontWeight: 600, color: kind === 'added' ? 'success.main' : 'error.main' }}>
            {kind === 'added' ? '+ ' + t('users.impactAdded') : '− ' + t('users.impactRemoved')}:
          </Typography>{' '}
          <Typography variant="body2" component="span">{list.map(refLabel).join(', ')}</Typography>
        </Box>)}
      </Stack> })),
    ...(changed?.memberships ? [{ key: 'memberships', title: t('users.impactSections.memberships'), content: <Stack spacing={1}>
      {(['added', 'changed', 'ended', 'kept'] as const).filter(kind => orgChanges[kind].length).map(kind => <Box key={kind} data-change={`memberships-${kind}`}>
        <Typography variant="body2" sx={{ fontWeight: 600, color: kind === 'added' ? 'success.main' : kind === 'ended' ? 'error.main' : kind === 'kept' ? 'text.secondary' : 'text.primary' }}>
          {t(`users.membershipGroups.${kind}`)} ({orgChanges[kind].length})
        </Typography>
        {kind === 'changed' ? orgChanges.changed.map(c => <Box key={c.after.orgUnit.id} sx={{ pl: 1.5 }}>
          <Typography variant="body2">{refLabel(c.after.orgUnit)}</Typography>
          {c.fields.map(field => <Typography key={field} variant="body2" color="text.secondary" data-field={field} sx={{ pl: 1.5 }}>
            {t(FIELD_LABEL[field])}: {fieldValue(c.before, field)} → {fieldValue(c.after, field)}
          </Typography>)}
        </Box>) : (orgChanges[kind] as Membership[]).map(m => <Typography key={m.orgUnit.id} variant="body2" sx={{ pl: 1.5 }}>
          {refLabel(m.orgUnit)} — {m.jobTitle.name}{m.isPrimary ? ` (${t('users.primaryMark')})` : ''}</Typography>)}
      </Box>)}
    </Stack> }] : []),
  ];
  return (
    <>
      <DetailPageLayout title={title} documentNumber={creating ? undefined : loaded?.employeeCode} backTo={backTo}
        breadcrumbs={<PageBreadcrumbs items={[{ label: t('nav.system') }, { label: t('nav.users'), to: backTo }, { label: creating ? t('common.createNew') : loaded?.employeeCode ?? '' }]} />}
        // F35: employment and sign-in account are two statuses, both in the header.
        status={loaded && <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <EmploymentChip status={loaded.employmentStatus} prominent />
          <AccountChip status={loaded.accountStatus} prefix={t('users.tabAccount')} />
        </Stack>} subtitle={loaded?.fullName} footer={footer || undefined}>
        <DetailTabs value={tab} onChange={setTab} tabs={[
          { key: 'general', label: t('users.tabGeneral'), invalid: PROFILE_FIELDS.some(f => errorOf(f)), content:
            <GeneralTab {...tabProps} /> },
          { key: 'account', label: t('users.tabAccount'), invalid: Boolean(errorOf('username') || errorOf('password')), content:
            <AccountTab {...tabProps} /> },
          { key: 'org', label: t('users.tabOrg'), content:
            <OrgTab employee={loaded ?? { id: 0, employeeCode: value.employeeCode, fullName: value.fullName }} memberships={value.memberships}
              readOnly={!editing} self={self} onChange={memberships => update({ memberships })} /> },
          { key: 'roles', label: t('users.tabRoles'), content:
            <Stack spacing={1.5}>
              <RefListTab kind="roles" items={value.roles} readOnly={relationsLocked && !quickRoles} self={self} onChange={roles => update({ roles })}
                blockedReason={(creating ? !value.withAccount : !loaded?.username) ? t('users.rolesNeedAccount') : undefined}
                blockedAction={{ label: t('users.goToAccount'), onClick: () => setTab('account') }} />
              {quickRolesDirty && <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
                <ActionButton action="cancel" onClick={() => setDraft(undefined)} disabled={save.isPending}>{t('common.cancel')}</ActionButton>
                <ActionButton action="save" onClick={requestSave} disabled={save.isPending}>{t('users.saveRoles')}</ActionButton>
              </Stack>}
            </Stack> },
          { key: 'warehouses', label: t('users.tabWarehouses'), content:
            <RefListTab kind="warehouses" items={value.warehouses} readOnly={!editing} self={self} onChange={warehouses => update({ warehouses })} /> },
          { key: 'access', label: t('users.tabAccess'), content:
            <EffectiveAccess id={id} view={accessView} onViewChange={setAccessView} pending={editing && Boolean(changed?.roles || changed?.memberships || changed?.warehouses)}
              inactiveReason={!loaded ? undefined : !loaded.username ? t('users.accessNoAccount') : !loaded.accountActive ? t('users.accessAccountInactive') : undefined} /> },
          { key: 'history', label: t('users.tabHistory'), hidden: creating, content: history.data
            ? <DocumentRecordList key={loaded?.version} path={`${USERS}/${id}/history`} items={history.data.items} nextCursor={history.data.nextCursor}
                render={items => <ActivityHistoryTable entries={items} actionLabel={action => t(`users.history.${action}`, { defaultValue: action })}
                  fieldLabel={field => t(`users.${field}`, { defaultValue: field })} formatItem={item => membershipLabel(item, t('users.primaryMark'))}
                  // F07: security times to the second; the automatic lock shows the system as its cause (stored actor kept).
                  withSeconds scalarFields={['username', 'minutes']}
                  actorLabel={entry => (entry.action === 'ACCOUNT_LOCKED' ? t('users.systemActor', { name: entry.actorName }) : entry.actorName)}
                  listLabel={(key, action) => t(`users.historyList.${action}.${key}`, { defaultValue: key })} />} />
            : history.error ? <ErrorAlert error={history.error} /> : <LinearProgress aria-label={t('common.loading')} /> },
        ]} />
      </DetailPageLayout>
      {(editing || quickRolesDirty) && router && <RouteDiscardGuard dirty={dirty} pending={save.isPending} />}
      {confirmSave && <ImpactConfirmDialog title={t('users.confirmSaveTitle')} target={`${value.employeeCode} · ${value.fullName}`}
        summary={[...(['roles', 'warehouses'] as const).flatMap(key => (['added', 'removed'] as const).map(kind => {
          const list = kind === 'added' ? added(key) : removed(key);
          return list.length > 0 && t(`users.impact.${key}_${kind}`, { count: list.length });
        })), ...(['added', 'changed', 'ended'] as const).map(kind =>
          orgChanges[kind].length > 0 && t(`users.impact.memberships_${kind}`, { count: orgChanges[kind].length }))]}
        note={<>{t('users.impact.nextRequest')}{changed?.memberships && <> {t('users.impact.orgScope')}</>}</>}
        sections={confirmSections} submitLabel={t('users.save')} submitAction="save" pending={save.isPending}
        onConfirm={() => save.mutate()} onClose={() => setConfirmSave(false)} />}
      {employment && loaded && <EmploymentDialog user={loaded} onClose={() => setEmployment(false)} onResult={setResult} onChanged={refresh} />}
      {result && <ActionResultDialog result={result} onClose={() => setResult(undefined)} />}
    </>
  );
}
