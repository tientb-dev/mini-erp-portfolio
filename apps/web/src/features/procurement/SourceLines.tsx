import { useTranslation } from 'react-i18next';
import { Stack, Typography } from '@mui/material';
import { QuantityInput } from '../../shared/components/QuantityInput';
import { formatQuantity, quantityIssue } from '../../shared/utils/quantity';
import { num } from '../../shared/utils/format';
import { DocDetail } from './types';
import { ChangeProduct, PendingProductChange, ProductLine, productChangeInput } from './ChangeProduct';

export interface SourceLine extends ProductLine { id: number; uom: string; quantity: string; remaining: string; prNumber: string | null; salesContractNumber?: string | null }

export function editableSourceLines(listed: SourceLine[], edit?: DocDetail) {
  const rows = new Map(listed.map(line => [line.id, line]));
  for (const line of edit?.lines ?? []) {
    const key = line.sourceLineId ?? -line.id;
    const source = rows.get(key);
    rows.set(key, { ...source, ...line, id: key, prNumber: line.ref, remaining: line.availableQuantity ?? source?.remaining ?? line.quantity });
  }
  return [...rows.values()];
}

/** Quantity input bounded by what the source line still allows. */
function QtyField({ value, max, onChange, label, serialTracked }: { value: string; max: number; onChange: (v: string) => void; label: string; serialTracked?: boolean }) {
  const { t, i18n } = useTranslation();
  return <QuantityInput label={label} value={value} onChange={onChange} max={max} overText={t('doc.overRemaining', { max: formatQuantity(max, i18n.language) })}
    serialTracked={serialTracked} sx={{ maxWidth: { sm: 160 } }} />;
}

/** Lines of a source document with a quantity per line, prefilled with the remaining quantity. */
export function SourceLinesPicker({ lines, qty, setQty, changes, onChangeProduct, temporaryOnly }: {
  lines: SourceLine[]; qty: Record<number, string>; setQty: (q: Record<number, string>) => void;
  changes?: Record<number, PendingProductChange | undefined>; onChangeProduct?: (id: number, change?: PendingProductChange) => void; temporaryOnly?: boolean;
}) {
  const { t, i18n } = useTranslation();
  return (
    <>
      {lines.map((l) => (
        <Stack key={l.id} direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ pt: 1, borderTop: 1, borderColor: 'divider', alignItems: { sm: 'center' } }}>
          <Stack sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>{changes?.[l.id]?.code ?? l.partNumber}: {changes?.[l.id]?.name ?? l.productName}</Typography>
            {(changes?.[l.id]?.reason ?? l.productChangeReason) && <Typography variant="body2">{changes?.[l.id]?.reason ?? l.productChangeReason}</Typography>}
            <Typography variant="body2" color="text.secondary">
              {[l.prNumber, l.salesContractNumber].filter(Boolean).join(', ')}. {t('doc.remaining', { remaining: formatQuantity(l.remaining, i18n.language), uom: l.uom })}
            </Typography>
          </Stack>
          {onChangeProduct && num(qty[l.id]) > 0 && (!temporaryOnly || l.productId === null) &&
            <ChangeProduct line={l} quantity={qty[l.id]} pending={changes?.[l.id]} onChange={change => onChangeProduct(l.id, change)} />}
          <QtyField label={l.id < 0 ? `${l.partNumber}: ${l.productName} · ${t('gr.quantity')}` : t('gr.quantity')}
            value={qty[l.id] ?? ''} max={num(l.remaining)} serialTracked={changes?.[l.id]?.isSerialTracked} onChange={(v) => setQty({ ...qty, [l.id]: v })} />
        </Stack>
      ))}
    </>
  );
}

export function editableSourceInput(lines: SourceLine[], qty: Record<number, string>, edit: DocDetail | undefined,
  changes: Record<number, PendingProductChange | undefined>) {
  const saved = new Map(edit?.lines.map(line => [line.sourceLineId ?? -line.id, line.id]));
  return pickedLines(lines, qty).map(({ sourceLineId, quantity }) => ({
    sourceLineId: sourceLineId > 0 ? sourceLineId : undefined, id: saved.get(sourceLineId), quantity,
    productChange: productChangeInput(changes[sourceLineId]),
  }));
}

export const pickedLines = (lines: SourceLine[] | undefined, qty: Record<number, string>) =>
  (lines ?? []).filter((l) => num(qty[l.id] ?? 0) > 0).map((l) => ({ sourceLineId: l.id, quantity: num(qty[l.id]) }));
/** Every entered quantity is valid (QTY-001; whole for a pending SN target) and within the source line's remaining. */
export const withinRemaining = (lines: SourceLine[] | undefined, qty: Record<number, string>, changes?: Record<number, PendingProductChange | undefined>) =>
  (lines ?? []).every((l) => !qty[l.id] || (!quantityIssue(qty[l.id], changes?.[l.id]?.isSerialTracked) && num(qty[l.id]) <= num(l.remaining)));

export const editQty = (edit?: DocDetail) => Object.fromEntries((edit?.lines ?? []).map((l) => [l.sourceLineId ?? -l.id, String(num(l.quantity))]));

export function EditHint({ edit, hint }: { edit?: DocDetail; hint: string }) {
  const { t } = useTranslation();
  return <Typography variant="body2" color="text.secondary">{edit?.approvalStatus === 'REJECTED' ? t('doc.editRejectedHint') : hint}</Typography>;
}
