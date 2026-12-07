import { useState } from 'react';
import { IconButton, TextField, Tooltip, Typography } from '@mui/material';
import SwapHorizontalCircleOutlined from '@mui/icons-material/SwapHorizontalCircleOutlined';
import Undo from '@mui/icons-material/Undo';
import { useTranslation } from 'react-i18next';
import { FormDialog } from '../../shared/components';
import { ActionButton } from '../../shared/components/ActionButton';
import { PickerProduct, ProductPicker } from '../../shared/components/ProductPicker';

export interface ProductLine {
  productId?: number | null; uomId?: number; partNumber: string; productName: string; productChangeReason?: string | null;
}
export interface PendingProductChange {
  fromProductId: number | null; productId: number; reason: string; code: string; name: string; brandName?: string;
}

export function productChangeInput(change?: PendingProductChange) {
  return change && { fromProductId: change.fromProductId, productId: change.productId, reason: change.reason };
}

export function ChangeProduct({ line, pending, onChange, compact }: {
  line: ProductLine; pending?: PendingProductChange; onChange: (change?: PendingProductChange) => void; compact?: boolean;
}) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);
  const [product, setProduct] = useState<PickerProduct>();
  const [reason, setReason] = useState('');
  if (line.uomId === undefined || line.productId === undefined) return null;
  return <>
    {compact ? <Tooltip title={t(pending ? 'productChange.undo' : 'productChange.action')}>
      <IconButton size="small" aria-label={t(pending ? 'productChange.undo' : 'productChange.action')}
        onClick={() => pending ? onChange() : setPicking(true)}>{pending ? <Undo fontSize="small" /> : <SwapHorizontalCircleOutlined fontSize="small" />}</IconButton>
    </Tooltip> : pending
      ? <ActionButton action="cancel" variant="outlined" onClick={() => onChange()}>{t('productChange.undo')}</ActionButton>
      : <ActionButton action="edit" variant="outlined" onClick={() => setPicking(true)}>{t('productChange.action')}</ActionButton>}
    {picking && <ProductPicker single unitOfMeasureId={line.uomId} excludeProductId={line.productId ?? undefined}
      onClose={() => setPicking(false)} onConfirm={([chosen]) => { setPicking(false); setReason(''); setProduct(chosen); }} />}
    {product && <FormDialog title={t('productChange.action')} submitLabel={t('common.confirm')} submitAction="confirm"
      pending={false} error={null} canSubmit={Boolean(reason.trim())} onClose={() => setProduct(undefined)}
      onSubmit={() => {
        onChange({ fromProductId: line.productId ?? null, productId: product.id, reason: reason.trim(), code: product.code, name: product.name,
          brandName: product.brand });
        setProduct(undefined);
      }}>
      <Typography>{t('productChange.before', { code: line.partNumber, name: line.productName })}</Typography>
      <Typography>{t('productChange.after', { code: product.code, name: product.name })}</Typography>
      <TextField required multiline label={t('productChange.reason')} value={reason} onChange={event => setReason(event.target.value)}
        slotProps={{ htmlInput: { maxLength: 2000 } }} />
    </FormDialog>}
  </>;
}
