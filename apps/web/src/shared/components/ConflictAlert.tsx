import { useTranslation } from 'react-i18next';
import { Alert, AlertTitle } from '@mui/material';
import { ActionButton } from './ActionButton';

export function ConflictAlert({ onReload, pending }: { onReload: () => void; pending?: boolean }) {
  const { t } = useTranslation();
  return <Alert severity="warning" sx={{
    flexWrap: 'wrap',
    '& .MuiAlert-message': { flex: '1 1 365px', minWidth: 0 },
    '& .MuiAlert-action': { flex: '0 0 auto', ml: 'auto', pl: 1, mr: 0, alignItems: 'center' },
  }} action={<ActionButton action="refresh" sx={{ whiteSpace: 'nowrap' }} disabled={pending} onClick={onReload}>{t('assignmentUi.conflictReload')}</ActionButton>}>
    <AlertTitle>{t('assignmentUi.conflictTitle')}</AlertTitle>
    {t('assignmentUi.conflictMessage')}
  </Alert>;
}
