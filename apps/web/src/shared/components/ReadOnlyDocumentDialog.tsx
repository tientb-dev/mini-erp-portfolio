import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogActions, DialogContent, Stack } from '@mui/material';
import { ActionButton } from './ActionButton';
import { DialogHeading } from './DialogHeading';

export function ReadOnlyDocumentDialog({ title, children, onClose, maxWidth = 'sm', summary }: {
  title: string; children: ReactNode; onClose: () => void; maxWidth?: 'sm' | 'md' | 'lg'; summary?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open fullWidth maxWidth={maxWidth} onClose={onClose} aria-labelledby="record-detail-title">
      <DialogHeading id="record-detail-title" onClose={onClose}>{title}</DialogHeading>
      {summary}
      <DialogContent><Stack spacing={1.5} sx={{ overflowWrap: 'anywhere' }}>{children}</Stack></DialogContent>
      <DialogActions><ActionButton action="cancel" onClick={onClose}>{t('common.close')}</ActionButton></DialogActions>
    </Dialog>
  );
}
