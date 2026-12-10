import { useTranslation } from 'react-i18next';
import { StatusTone } from '../../config/theme';
import { StatusChip } from '../../shared/components';

/** CT12 receipt status of a PO or a PO line (03 §1): from received quantity only. */
const receiptTone: Record<string, StatusTone> = { NOT_RECEIVED: 'neutral', PARTIALLY_RECEIVED: 'pending', RECEIVED: 'success' };
export function ReceiptStatusChip({ status }: { status: string }) {
  const { t } = useTranslation();
  return <StatusChip label={t(`po.receipt.${status}`)} tone={receiptTone[status] ?? 'neutral'} />;
}
