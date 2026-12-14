import { ReactNode } from 'react';
import { DialogTitle, IconButton, Tooltip } from '@mui/material';
import Close from '@mui/icons-material/Close';
import { useTranslation } from 'react-i18next';

export function DialogHeading({ id, children, onClose, disabled }: {
  id?: string; children: ReactNode; onClose: () => void; disabled?: boolean;
}) {
  const { t } = useTranslation();
  // DialogTitle inherits the dialog's label ID by default. Reserve it for the text-only span.
  return <DialogTitle id={id ? `${id}-container` : undefined}>
    <span id={id}>{children}</span>
    <Tooltip title={t('common.close')}><span>
      <IconButton aria-label={t('common.close')} onClick={onClose} disabled={disabled}><Close /></IconButton>
    </span></Tooltip>
  </DialogTitle>;
}
