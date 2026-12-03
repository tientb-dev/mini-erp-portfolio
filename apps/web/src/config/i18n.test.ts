import { afterEach, expect, it, vi } from 'vitest';

const load = async (stored?: string) => {
  vi.resetModules();
  localStorage.clear();
  if (stored !== undefined) localStorage.setItem('mini-erp.language', stored);
  return (await import('./i18n')).default;
};

afterEach(() => localStorage.clear());

it('starts in the stored language and falls back to Vietnamese when none or an unknown value is stored', async () => {
  expect((await load('en')).language).toBe('en');
  expect((await load()).language).toBe('vi');
  expect((await load('fr')).language).toBe('vi');
});

it('remembers the language chosen in the session', async () => {
  const i18n = await load();
  await i18n.changeLanguage('en');
  expect(localStorage.getItem('mini-erp.language')).toBe('en');
});

it('uses singular and plural English forms; Vietnamese has one form', async () => {
  const i18n = await load('en');
  expect(i18n.t('workflowConfig.candidatesLink', { count: 1 })).toBe('1 person');
  expect(i18n.t('workflowConfig.candidatesLink', { count: 3 })).toBe('3 people');
  expect(i18n.t('scope.summary.roles', { count: 1 })).toBe('1 role applied');
  expect(i18n.t('scope.summary.roles', { count: 2 })).toBe('2 roles applied');
  expect(i18n.t('scope.permissionCount', { count: 1 })).toBe('1 permission');
  expect(i18n.t('scope.summary.effective', { count: 8 })).toBe('8 effective permissions');
  expect(i18n.t('roles.summary.added', { count: 1 })).toBe('Grant 1 permission');
  expect(i18n.t('roles.summary.usersRemoved', { count: 2 })).toBe('Remove 2 members');
  expect(i18n.t('users.impact.warehouses_removed', { count: 1 })).toBe('Remove 1 warehouse');
  await i18n.changeLanguage('vi');
  expect(i18n.t('workflowConfig.candidatesLink', { count: 1 })).toBe('1 người');
  expect(i18n.t('scope.permissionCount', { count: 2 })).toBe('2 quyền');
});
