import type { TFunction } from 'i18next';
import type { ActionResult } from '../../shared/components/ActionResultDialog';

export function girActionResult(t: TFunction, action: string, number: string | undefined, outcome: ActionResult, status?: string): ActionResult {
  return {
    ...outcome,
    title: t(outcome.success ? 'gir.successTitle' : 'gir.failureTitle', { action }),
    message: [t('gir.title'), number].filter(Boolean).join(' '),
    status: outcome.success && status ? t('pr.resultStatus', { status }) : undefined,
  };
}
