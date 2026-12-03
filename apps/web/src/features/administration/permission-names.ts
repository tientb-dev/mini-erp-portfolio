import type { TFunction } from 'i18next';
import type { CatalogPermission } from './api';

/** Display name of a system permission in the current language; i18n keys use "_" for the code's "." (key separator). */
export const permissionName = (t: TFunction, code: string, fallback?: string) =>
  t(`permissionNames.${code.replace('.', '_')}`, { defaultValue: fallback ?? code });

export const localizeCatalog = (t: TFunction, catalog: CatalogPermission[]) =>
  catalog.map(p => ({ ...p, name: permissionName(t, p.code, p.name) }));
