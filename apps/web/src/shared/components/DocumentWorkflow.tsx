import { ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { Box, Paper, Stack, Step, StepLabel, Stepper, Tooltip, Typography } from '@mui/material';
import Check from '@mui/icons-material/Check';
import MoreHoriz from '@mui/icons-material/MoreHoriz';
import Close from '@mui/icons-material/Close';
import { useTranslation } from 'react-i18next';

export type WorkflowStepState = 'creating' | 'completed' | 'pending' | 'future' | 'rejected';

interface WorkflowStep {
  key: string;
  label: string;
  state: WorkflowStepState;
  details?: ReactNode;
  action?: ReactNode;
  status?: ReactNode;
}

const marks = {
  completed: { color: '#2E7D32', icon: <Check /> },
  creating: { color: '#1F5FC4', icon: <MoreHoriz /> },
  pending: { color: '#D08A00', icon: <MoreHoriz /> },
  future: { color: '#8793A5', icon: null },
  rejected: { color: '#D32F2F', icon: <Close /> },
};

export function DocumentWorkflowStepper({ steps, caption, compact }: {
  steps: Pick<WorkflowStep, 'key' | 'label' | 'state'>[]; caption?: string; compact?: boolean;
}) {
  const { t } = useTranslation();
  const markSize = compact ? 24 : 38;
  return (
    <Stack sx={{ minHeight: compact ? 48 : 92, justifyContent: 'center', position: 'relative' }}>
      {caption && <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'flex-end', pr: 1 }}>{caption}</Typography>}
      <Stepper activeStep={steps.findIndex(step => step.state === 'pending' || step.state === 'creating')} alternativeLabel sx={{
        '& .MuiStepConnector-root': { top: markSize / 2 - 1, left: `calc(-50% + ${markSize / 2 + 5}px)`, right: `calc(50% + ${markSize / 2 + 5}px)` },
        '& .MuiStepConnector-line': { borderTopWidth: 2 },
        '& .MuiStepLabel-label.MuiStepLabel-alternativeLabel': { mt: compact ? 0.25 : 1, fontSize: compact ? 13 : 14 },
      }}>
      {steps.map(step => (
        <Step key={step.key} completed={step.state === 'completed'} disabled={false}>
          <StepLabel error={step.state === 'rejected'} icon={
            <Box sx={{ display: 'grid', placeItems: 'center', width: markSize, height: markSize, borderRadius: '50%', color: 'white',
              '& > svg': { fontSize: compact ? 16 : undefined },
              border: '2px solid', borderColor: marks[step.state].color, bgcolor: step.state === 'future' ? 'transparent' : marks[step.state].color }}>
              {marks[step.state].icon}
            </Box>
          }
            aria-label={`${step.label}: ${t(`pr.stepState.${step.state}`)}`} data-step-state={step.state}>
            {step.label}
          </StepLabel>
        </Step>
      ))}
      </Stepper>
    </Stack>
  );
}

export function DocumentWorkflowNodes({ steps, compact }: { steps: WorkflowStep[]; compact?: boolean }) {
  const hasActions = steps.some(step => step.action);
  return (
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={compact ? 1 : 2}>
      {steps.map(step => (
        <Paper key={step.key} variant="outlined" sx={{ flex: 1, p: compact ? 1.25 : 2, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <Typography sx={{ fontSize: 16, fontWeight: 600, mb: compact ? 0.75 : 1.5 }}>{step.label}</Typography>
          <Stack spacing={compact ? 0.5 : 1.5} sx={{ flexGrow: 1 }}>{step.details}</Stack>
          {(hasActions || step.status) && <Stack direction="row" useFlexGap spacing={0.5}
            sx={{ mt: 0.75, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', minHeight: hasActions ? 36 : undefined,
              // AO3.3 F30: step-card badge 26px, 13px/600, 10px sides, 6px radius; scoped here (DataTable chips stay 24px).
              '& > .MuiChip-root': { height: 26, fontSize: 13, fontWeight: 600, borderRadius: '6px', '& .MuiChip-label': { px: '10px' } } }}>
            {step.status}
            {step.action && <Box sx={{ ml: 'auto', '& .MuiButton-root': { minHeight: 32 } }}>{step.action}</Box>}
          </Stack>}
        </Paper>
      ))}
    </Stack>
  );
}

export function WorkflowCardField({ label, value, control, badge, alignControl }: {
  label: string; value?: string | null; control?: ReactNode; badge?: ReactNode; alignControl?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [truncated, setTruncated] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setTruncated(el.scrollWidth > el.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [value, control]);
  return <Box sx={{ minWidth: 0, minHeight: alignControl ? 64 : undefined }}>
    {control ?? <>
    <Typography component="div" sx={{ fontSize: 13, fontWeight: 600, lineHeight: 1.4, color: 'text.secondary' }}>{label}</Typography>
    {badge ?? <Tooltip title={truncated ? value : ''} describeChild>
      <Typography ref={ref} component="span" tabIndex={truncated ? 0 : undefined}
        noWrap sx={{ fontSize: 14, display: 'block' }}>{value || '—'}</Typography>
    </Tooltip>}
    </>}
  </Box>;
}
