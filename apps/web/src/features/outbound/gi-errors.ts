import type { i18n } from 'i18next';
import { ApiError } from '../../services/api-client';

export function giErrorMessage(i18n: i18n, error: unknown) {
  const key = error instanceof ApiError ? 'errors.' + error.code : '';
  return key && i18n.exists(key) ? i18n.t(key) : i18n.t('gi.operationFailed');
}
