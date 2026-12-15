import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Button, Dialog, DialogActions, DialogContent, LinearProgress, Stack, Typography } from '@mui/material';
import Check from '@mui/icons-material/Check';
import Close from '@mui/icons-material/Close';

const AUTO_CLOSE_MS = 3000;

export type ActionResult = ({ success: true } | { success: false; error: unknown }) & {
  /** Translated action label (Lưu, Gửi duyệt…): the title becomes "<action> thành công / không thành công". */
  action?: string;
  /** Document number shown when the caller gives no message. */
  reference?: string;
  title?: string; message?: string; status?: string; hint?: string };

export function ActionResultDialog({ result, onClose }: { result: ActionResult; onClose: () => void }) {
  const { t } = useTranslation();
  const failure = result.success ? undefined : result.error as { code?: string; message?: string } | undefined;
  const detail = failure?.code ? t(`errors.${failure.code}`, { defaultValue: failure.message }) : failure?.message;
  const [remaining, setRemaining] = useState(100);
  // The 3 s countdown starts once per result; a caller's new onClose on re-render must not restart it.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!result.success) return;
    const timer = window.setTimeout(() => close.current(), AUTO_CLOSE_MS);
    // Next frame: start the drain from full so the CSS transition runs.
    const frame = window.requestAnimationFrame(() => setRemaining(0));
    return () => { window.clearTimeout(timer); window.cancelAnimationFrame(frame); };
  }, [result]);
  return (
    <Dialog open maxWidth={false} fullWidth aria-labelledby="action-result-title" onClose={result.success ? onClose : undefined}
      slotProps={{ paper: { sx: { width: 460, minHeight: 260, borderRadius: 3 } } }}>
      <DialogContent sx={{ display: 'grid', placeItems: 'center' }}>
        <Stack spacing={1.5} sx={{ alignItems: 'center', textAlign: 'center', overflowWrap: 'anywhere' }}>
          <Box aria-hidden sx={{ width: 64, height: 64, borderRadius: '50%', display: 'grid', placeItems: 'center',
            color: 'common.white', bgcolor: result.success ? 'success.main' : 'error.main', '& svg': { fontSize: 38 } }}>
            {result.success ? <Check /> : <Close />}
          </Box>
          <Typography id="action-result-title" variant="h2" sx={{ fontSize: '1.25rem' }}>
            {result.title ?? (result.action
              ? t(result.success ? 'common.actionSucceededFor' : 'common.actionFailedFor', { action: result.action })
              : t(result.success ? 'common.actionSucceeded' : 'common.actionFailed'))}
          </Typography>
          {(result.message ?? result.reference) && <Typography>{result.message ?? result.reference}</Typography>}
          {result.status && <Typography color="text.secondary">{result.status}</Typography>}
          {detail && <Typography role="alert" color="text.secondary">{detail}</Typography>}
          {result.hint && <Typography color="text.secondary">{result.hint}</Typography>}
        </Stack>
      </DialogContent>
      {result.success ? (
        // AO3.2 F10/F11: a thin bar at the bottom edge drains over the 3 s before the dialog closes itself.
        <LinearProgress variant="determinate" value={remaining} aria-hidden color="success"
          sx={{ height: 4, '& .MuiLinearProgress-bar': { transition: `transform ${AUTO_CLOSE_MS}ms linear` } }} />
      ) : (
        <DialogActions sx={{ minHeight: 52, justifyContent: 'flex-end' }}>
          <Button onClick={onClose} variant="contained">{t('common.understood')}</Button>
        </DialogActions>
      )}
    </Dialog>
  );
}
