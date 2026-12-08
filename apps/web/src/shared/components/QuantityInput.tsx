import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DocumentNumericInput } from './DocumentNumericInput';
import { QUANTITY_PRECISION, quantityIssue } from '../utils/quantity';

type Props = Pick<Parameters<typeof DocumentNumericInput>[0], 'id' | 'label' | 'sx' | 'disabled' | 'size' | 'inputLabel'> & {
  value: string; onChange: (value: string) => void; serialTracked?: boolean;
  /** Source limit: above it `overText` is shown (a warning only, the server decides). */
  max?: number; overText?: string;
};

/** Quantity of a document line (QTY-001): locale input, ≤ 2 decimals, whole for SN; the format error shows on blur, never rounded. */
export function QuantityInput({ value, onChange, serialTracked, max, overText, ...props }: Props) {
  const { t } = useTranslation();
  const [blurred, setBlurred] = useState(false);
  const issue = value === '' ? undefined : quantityIssue(value, serialTracked);
  const over = !issue && max !== undefined && Number(value) > max;
  const message = issue && blurred ? t(`qty.${issue}`) : over ? overText : undefined;
  return <DocumentNumericInput {...props} value={value} precision={QUANTITY_PRECISION} alignRight onChange={onChange}
    onBlur={() => setBlurred(true)} error={Boolean(message)} helperText={message} />;
}
