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

type Part = 'profile' | 'memberships' | 'roles' | 'warehouses';
const RELATION_BODY = { memberships: 'memberships', roles: 'roleIds', warehouses: 'warehouseIds' } as const;

/**
 * Create / Detail of one employee (BA-UI-04, PROD5.4 UX-01) on the Common Full Page Detail. Create keeps one draft and one
 * Save (atomic on the server). Detail has no page-level edit mode: the General tab saves the profile with its own
 * Hủy bỏ → Lưu, and each confirmed change on Tổ chức/Vai trò/Kho is saved at once (only that list and `version`).
 * Account security actions stay separate, each with its own confirmation (UserAccount).
 */
export function UserDetailPage({ id, backTo }: { id: number; backTo: string }) {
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
  const editing = canManage;
  // Detail: the relation list waiting for its confirmation (applied to the draft, saved on confirm, reverted on cancel/failure).
  const [confirmPart, setConfirmPart] = useState<Exclude<Part, 'profile'>>();
  const [tab, setTab] = useState('general');
  // FIX02: the effective-access view survives tab switches; a new user mounts a new page (UsersPage keys it by id).
  const [accessView, setAccessView] = useState(initialAccessView);
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<Partial<Record<Field, string>>>({});
  const [employment, setEmployment] = useState(false);
  const [result, setResult] = useState<ActionResult | undefined>(locationState?.userResult);
  const [created, setCreated] = useState<{ id: number; result: ActionResult }>();
  const refs = { employeeCode: useRef<HTMLInputElement>(null), fullName: useRef<HTMLInputElement>(null), email: useRef<HTMLInputElement>(null),
    phone: useRef<HTMLInputElement>(null), username: useRef<HTMLInputElement>(null), password: useRef<HTMLInputElement>(null) };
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

  // A created user opens its Detail once the draft is cleared (no dirty guard on the way).
  useEffect(() => {
    if (created && !dirty) navigate(`/users/${created.id}`, { replace: true, state: { listSearch: backTo.replace(/^\/users/, ''), userResult: created.result } });
  }, [created, dirty, navigate, backTo]);
  /** Detail: the saved value of one part goes back into the draft (cancel, failed save); other parts keep their input. */
  // With nothing else unsaved the draft goes away, so its captured version does too (no false 409 on the next save).
  const revert = (part: Part) => {
    if (!initial) return;
    if (part === 'profile' || !changed?.profile) setDraft(undefined);
    else setDraft((previous = initial) => ({ ...previous, [part]: initial[part] }));
  };

  const save = useMutation({
    mutationFn: async (part?: Part) => {
      const v = value!;
      const profile = { fullName: v.fullName.trim(), email: v.email.trim() || null, phone: v.phone.trim() || null };
      const relations = {
        memberships: v.memberships.map(m => ({ orgUnitId: m.orgUnit.id, jobTitleId: m.jobTitle.id, managerUserId: m.manager?.id ?? null, isPrimary: m.isPrimary })),
        roleIds: v.roles.map(r => r.id), warehouseIds: v.warehouses.map(w => w.id),
      };
      if (creating) return api<{ id: number }>(USERS, { method: 'POST', body: JSON.stringify({ profile: { ...profile, employeeCode: v.employeeCode.trim() },
        ...(v.withAccount && { account: { username: v.username.trim(), initialPassword: v.password } }), ...relations }) });
      // UX-01: one part per request; absent lists and profile stay unchanged on the server (no needless grant gate, no self-change).
      const body = part === 'profile' ? { profile } : { [RELATION_BODY[part!]]: relations[RELATION_BODY[part!]] };
      await api(`${USERS}/${id}`, { method: 'PUT', body: JSON.stringify({ ...body, version: draftVersion ?? loaded!.version }) });
      return { id };
    },
    onSuccess: async ({ id: saved }, part) => {
      setConfirmPart(undefined);
      await refresh();
      await qc.invalidateQueries({ queryKey: userKey(saved) });
      await qc.invalidateQueries({ queryKey: ['/admin/roles'] });
      // AO3.1 F02: my own units/warehouses change my effective scope; refresh identity (warehouses, menus).
      if (self) await qc.invalidateQueries({ queryKey: ['me'] });
      // A relation saved while the profile has unsaved input keeps that input; the next save reads the refreshed version.
      if (creating || part === 'profile' || !changed?.profile) setDraft(undefined); else setDraftVersion(undefined);
      if (creating || part === 'profile') { setSubmitted(false); setTouched({}); }
      const done: ActionResult = { success: true, title: t(creating ? 'users.created' : 'users.saved'), message: `${value!.employeeCode.trim()} · ${value!.fullName.trim()}` };
      if (creating) setCreated({ id: saved, result: done }); else setResult(done);
    },
    onError: (error, part) => {
      setConfirmPart(undefined);
      // A failed relation save never leaves unsaved rows on screen as if they were saved.
      if (part && part !== 'profile') revert(part);
      const code = error instanceof ApiError ? error.code ?? '' : '';
      const field = FIELD_ERRORS[code];
      if (field) {
        setServerErrors({ [field]: t(`errors.${code}`) });
        setTab(tabOfField(field));
        queueMicrotask(() => refs[field].current?.focus());
      } else if (creating && TAB_OF_ERROR[code]) setTab(TAB_OF_ERROR[code]);
      setResult({ success: false, error, title: t('users.saveFailed'), hint: code === 'VERSION_CONFLICT' && (creating || part === 'profile') ? t('users.conflictHint') : undefined });
    },
  });

  const title = creating ? t('users.createTitle') : t('users.detailTitle');
  if (!value) return <DetailPageLayout title={title} loading error={user.error} backTo={backTo} />;
  /** Create: every field; Detail: the General tab's profile fields only. */
  const requestSave = (part?: 'profile') => {
    const first = (part ? PROFILE_FIELDS : Object.keys(refs) as Field[]).find(field => rules[field]);
    if (first) {
      setSubmitted(true);
      setTab(tabOfField(first));
      queueMicrotask(() => refs[first].current?.focus());
      return;
    }
    save.mutate(part);
  };
  const cancelProfile = () => { revert('profile'); setSubmitted(false); setTouched({}); setServerErrors({}); };
  /** Detail: a change on Tổ chức/Vai trò/Kho goes to the draft and asks for confirmation; confirm saves it at once. */
  const changeRelation = (part: Exclude<Part, 'profile'>, changes: Partial<Draft>) => {
    update(changes);
    if (!creating) setConfirmPart(part);
  };
  const cancelRelation = () => { if (confirmPart) revert(confirmPart); setConfirmPart(undefined); };
  const active = loaded?.employmentStatus === 'ACTIVE';
  const footer = creating
    ? <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
        <ActionButton action="cancel" onClick={() => navigate(backTo)} disabled={save.isPending}>{t('common.cancel')}</ActionButton>
        <ActionButton action="save" onClick={() => requestSave()} disabled={save.isPending}>{t('users.save')}</ActionButton>
      </Stack>
    : canManage && loaded && !self && <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
        {active ? <ActionButton action="void" onClick={() => setEmployment(true)}>{t('users.deactivate')}</ActionButton>
          : <ActionButton action="confirm" variant="outlined" onClick={() => setEmployment(true)}>{t('users.activate')}</ActionButton>}
      </Stack>;
  const relationsLocked = !editing || self;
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
            <Stack spacing={2}>
              <GeneralTab {...tabProps} />
              {/* UX-01: form-level actions below the form, right-aligned; enabled only with unsaved profile input. */}
              {editing && !creating && <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
                <ActionButton action="cancel" onClick={cancelProfile} disabled={!changed?.profile || save.isPending}>{t('common.cancel')}</ActionButton>
                <ActionButton action="save" variant="outlined" onClick={() => requestSave('profile')} disabled={!changed?.profile || save.isPending}>{t('users.save')}</ActionButton>
              </Stack>}
            </Stack> },
          { key: 'account', label: t('users.tabAccount'), invalid: Boolean(errorOf('username') || errorOf('password')), content:
            <AccountTab {...tabProps} /> },
          { key: 'org', label: t('users.tabOrg'), content:
            <OrgTab employee={loaded ?? { id: 0, employeeCode: value.employeeCode, fullName: value.fullName }} memberships={value.memberships}
              readOnly={!editing} self={self} onChange={memberships => changeRelation('memberships', { memberships })} /> },
          { key: 'roles', label: t('users.tabRoles'), content:
            <RefListTab kind="roles" items={value.roles} readOnly={relationsLocked} self={self} onChange={roles => changeRelation('roles', { roles })}
              blockedReason={(creating ? !value.withAccount : !loaded?.username) ? t('users.rolesNeedAccount') : undefined}
              blockedAction={{ label: t('users.goToAccount'), onClick: () => setTab('account') }} /> },
          { key: 'warehouses', label: t('users.tabWarehouses'), content:
            <RefListTab kind="warehouses" items={value.warehouses} readOnly={!editing} self={self} onChange={warehouses => changeRelation('warehouses', { warehouses })} /> },
          { key: 'access', label: t('users.tabAccess'), content:
            <EffectiveAccess id={id} view={accessView} onViewChange={setAccessView} pending={creating && Boolean(changed?.roles || changed?.memberships || changed?.warehouses)}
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
      {editing && router && <RouteDiscardGuard dirty={dirty} pending={save.isPending} />}
      {confirmPart && <ImpactConfirmDialog title={t('users.confirmSaveTitle')} target={`${value.employeeCode} · ${value.fullName}`}
        summary={[...(['roles', 'warehouses'] as const).flatMap(key => (['added', 'removed'] as const).map(kind => {
          const list = kind === 'added' ? added(key) : removed(key);
          return list.length > 0 && t(`users.impact.${key}_${kind}`, { count: list.length });
        })), ...(['added', 'changed', 'ended'] as const).map(kind =>
          orgChanges[kind].length > 0 && t(`users.impact.memberships_${kind}`, { count: orgChanges[kind].length }))]}
        note={<>{t('users.impact.nextRequest')}{changed?.memberships && <> {t('users.impact.orgScope')}</>}</>}
        sections={confirmSections} submitLabel={t('users.save')} submitAction="save" pending={save.isPending}
        onConfirm={() => save.mutate(confirmPart)} onClose={cancelRelation} />}
      {employment && loaded && <EmploymentDialog user={loaded} onClose={() => setEmployment(false)} onResult={setResult} onChanged={refresh} />}
      {result && <ActionResultDialog result={result} onClose={() => setResult(undefined)} />}
    </>
  );
}
