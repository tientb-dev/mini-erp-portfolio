import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Box, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { ImpactConfirmDialog } from '../../shared/components';
import type { ImpactSection } from '../../shared/components';
import { memberLabel } from './api';
import type { CatalogPermission, RoleUser } from './api';
import { comparePermissions } from './permission-objects';
import { PermissionLabel, ScopeChips } from './scope-labels';
import { sortModules } from './scope-order';

export interface RoleGrants { permissions: string[]; scopes?: Record<string, string[]> }
export type ChangeKind = 'added' | 'removed' | 'rescoped';
export interface PermissionChange { code: string; kind: ChangeKind; before: string[] | null; after: string[] | null }
export interface MemberChanges { added: RoleUser[]; removed: RoleUser[]; kept: RoleUser[] }

const scopesOf = (grants: RoleGrants, code: string) => grants.scopes?.[code] ?? [];
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x));

/**
 * One entry per changed permission, in display order (module, object, action). A newly granted permission is `added`
 * only, never also `rescoped`; `rescoped` means granted before and after with a different set of scopes.
 */
export function permissionChanges(before: RoleGrants, after: RoleGrants, catalog: CatalogPermission[]): PermissionChange[] {
  const moduleOf = (code: string) => catalog.find(p => p.code === code)?.module ?? '';
  const changes = [...new Set([...before.permissions, ...after.permissions])].flatMap((code): PermissionChange[] => {
    const was = before.permissions.includes(code) ? scopesOf(before, code) : null;
    const is = after.permissions.includes(code) ? scopesOf(after, code) : null;
    if (was && is) return sameSet(was, is) ? [] : [{ code, kind: 'rescoped', before: was, after: is }];
    return [{ code, kind: was ? 'removed' : 'added', before: was, after: is }];
  });
  const modules = sortModules([...new Set(changes.map(c => moduleOf(c.code)))]);
  return changes.sort((a, b) => modules.indexOf(moduleOf(a.code)) - modules.indexOf(moduleOf(b.code)) || comparePermissions(a.code, b.code));
}

export function memberChanges(before: RoleUser[], after: RoleUser[]): MemberChanges {
  return {
    added: after.filter(u => !before.some(b => b.id === u.id)),
    removed: before.filter(u => !after.some(a => a.id === u.id)),
    kept: after.filter(u => before.some(b => b.id === u.id)),
  };
}

const count = (changes: PermissionChange[], kind: ChangeKind) => changes.filter(c => c.kind === kind).length;

/** Summary lines shared by the confirmation and the footer's unsaved-changes note; zero counts are left out. */
export function changeSummary(t: TFunction, changes: PermissionChange[], members: MemberChanges, infoChanged = false): string[] {
  return [
    infoChanged && t('roles.summary.info'),
    ...(['added', 'removed', 'rescoped'] as const).map(kind => count(changes, kind) > 0 && t(`roles.summary.${kind}`, { count: count(changes, kind) })),
    members.added.length > 0 && t('roles.summary.usersAdded', { count: members.added.length }),
    members.removed.length > 0 && t('roles.summary.usersRemoved', { count: members.removed.length }),
  ].filter((line): line is string => Boolean(line));
}

const KIND_COLOR: Record<ChangeKind, string> = { added: 'success.main', removed: 'error.main', rescoped: 'text.primary' };
const KIND_MARK: Record<ChangeKind, string> = { added: '+', removed: '−', rescoped: '~' };

/**
 * W2 (OA5.2): what Save changes in the role. The member list is the role's membership, never a count of people whose
 * effective access changes — they may hold the same permissions through other roles. No preview API (D05).
 */
export function RoleSaveConfirm({ target, changes, members, active, catalog, pending, onConfirm, onClose }: {
  target: string; changes: PermissionChange[]; members: MemberChanges; active: boolean; catalog: CatalogPermission[];
  pending: boolean; onConfirm: () => void; onClose: () => void;
}) {
  const { t } = useTranslation();
  const display = (change: PermissionChange, scopes: string[] | null) => {
    const permission = catalog.find(p => p.code === change.code);
    if (scopes === null) return <Typography variant="body2" color="text.secondary">{t('scope.notGranted')}</Typography>;
    if (scopes.length) return <ScopeChips scopes={scopes} />;
    return permission?.supportedScopes?.length
      ? <Typography variant="body2" sx={{ color: 'warning.dark' }}>{t('scope.missing')}</Typography>
      : <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic' }}>{t('scope.unscoped')}</Typography>;
  };
  const membersChanged = members.added.length > 0 || members.removed.length > 0;
  const group = (kind: keyof MemberChanges, users: RoleUser[]) => users.length > 0 && <Box key={kind} data-members={kind}>
    <Typography variant="body2" sx={{ fontWeight: 600, color: kind === 'removed' ? 'error.main' : kind === 'added' ? 'success.main' : 'text.secondary' }}>
      {t(`roles.members.${kind}`)} ({users.length})
    </Typography>
    <Typography variant="body2">{users.map(memberLabel).join(', ')}</Typography>
  </Box>;
  const sections: ImpactSection[] = [];
  if (changes.length) sections.push({ key: 'permissions', title: t('roles.diffTitle'), count: changes.length, content:
    <Table size="small">
      <TableHead><TableRow>
        <TableCell>{t('scope.functional')}</TableCell><TableCell>{t('roles.change')}</TableCell>
        <TableCell>{t('scope.before')}</TableCell><TableCell>{t('scope.after')}</TableCell>
      </TableRow></TableHead>
      <TableBody>{changes.map(change => <TableRow key={change.code} data-change={change.kind}>
        <TableCell component="th" scope="row"><PermissionLabel code={change.code} name={catalog.find(p => p.code === change.code)?.name} /></TableCell>
        <TableCell sx={{ color: KIND_COLOR[change.kind], whiteSpace: 'nowrap' }}>{KIND_MARK[change.kind]} {t(`roles.diffKind.${change.kind}`)}</TableCell>
        <TableCell>{display(change, change.before)}</TableCell><TableCell>{display(change, change.after)}</TableCell>
      </TableRow>)}</TableBody>
    </Table> });
  const after = members.added.length + members.kept.length;
  sections.push({ key: 'members', title: t('roles.membersTitle'), collapsible: true, defaultExpanded: membersChanged, content:
    <Stack spacing={1}>
      <Typography variant="body2" data-members-total sx={{ fontWeight: 600 }}>{t('roles.membersTotal', { count: after })}</Typography>
      {after + members.removed.length === 0 ? <Typography variant="body2" color="text.secondary">{t('roles.noUsers')}</Typography>
        : [group('added', members.added), group('removed', members.removed), group('kept', members.kept)]}
    </Stack> });
  const warn = count(changes, 'removed') > 0 || members.removed.length > 0;
  return <ImpactConfirmDialog title={t('roles.confirmTitle')} target={target} summary={changeSummary(t, changes, members)} sections={sections}
    note={t(active ? 'roles.noteActive' : 'roles.noteInactive')} noteSeverity={warn || !active ? 'warning' : 'info'}
    submitLabel={t('roles.save')} submitAction="save" pending={pending} onConfirm={onConfirm} onClose={onClose} />;
}
