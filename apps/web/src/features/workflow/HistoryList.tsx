import { useTranslation } from 'react-i18next';
import { Typography } from '@mui/material';
import { Field } from '../../shared/components';
import { fmtDate } from '../../shared/utils/format';
import { HistoryEntry } from './types';

export function HistoryList({ history }: { history: HistoryEntry[] }) {
  const { t } = useTranslation();
  if (!history.length) return <Typography variant="body2" color="text.secondary">{t('gr.noHistory')}</Typography>;
  return (
    <>
      {history.map((h, i) => (
        <Field key={i} label={fmtDate(h.createdAt)}>
          {t(`doc.history.${h.action}`)}: {h.actorName}{h.reason ? `. ${h.reason}` : ''}
          {h.metadata?.productChange && <Typography variant="caption" sx={{ display: 'block' }}>
            {h.metadata.productChange.before.partNumber} → {h.metadata.productChange.after.partNumber}
          </Typography>}
          {h.action === 'REASSIGN' && h.metadata?.step && <Typography variant="caption" sx={{ display: 'block' }}>
            {t(`pr.step.${h.metadata.step}`)} · {h.metadata.from?.fullName} → {h.metadata.to?.fullName}
          </Typography>}
          {h.previousStatus && h.nextStatus && <Typography variant="caption" sx={{ display: 'block' }}>
            {t('pr.round', { round: h.round })} · {t(`status.${h.previousStatus}`)} → {t(`status.${h.nextStatus}`)}
          </Typography>}
        </Field>
      ))}
    </>
  );
}
