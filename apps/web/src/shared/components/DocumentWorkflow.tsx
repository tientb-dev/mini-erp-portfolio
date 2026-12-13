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

// COMMON-WORKFLOW-CARD-001: one mark size for every document (BA: 30px, PO compact layout).
const markSize = 30;

export function DocumentWorkflowStepper({ steps, caption }: {
  steps: Pick<WorkflowStep, 'key' | 'label' | 'state'>[]; caption?: string;
}) {
  const { t } = useTranslation();
  return (
    <Stack sx={{ minHeight: 54, justifyContent: 'center', position: 'relative' }}>
      {caption && <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'flex-end', pr: 1 }}>{caption}</Typography>}
      <Stepper activeStep={steps.findIndex(step => step.state === 'pending' || step.state === 'creating')} alternativeLabel sx={{
        '& .MuiStepConnector-root': { top: markSize / 2 - 1, left: `calc(-50% + ${markSize / 2 + 5}px)`, right: `calc(50% + ${markSize / 2 + 5}px)` },
        '& .MuiStepConnector-line': { borderTopWidth: 2 },
        '& .MuiStepLabel-label.MuiStepLabel-alternativeLabel': { mt: 0.5, fontSize: 13 },
      }}>
      {steps.map(step => (
        <Step key={step.key} completed={step.state === 'completed'} disabled={false}>
          <StepLabel error={step.state === 'rejected'} icon={
            <Box sx={{ display: 'grid', placeItems: 'center', width: markSize, height: markSize, borderRadius: '50%', color: 'white',
              '& > svg': { fontSize: 18 },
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
          {/* UAT-03: the step status sits beside the step title on every card, so it is found in one place. */}
          <Stack direction="row" useFlexGap spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', mb: compact ? 1 : 1.5,
            // INV4 follow-up: a hairline separates the step header from the people fields.
            pb: compact ? 1 : 1.5, borderBottom: 1, borderColor: 'divider',
            // AO3.3 F30: step-card badge 26px, 13px/600, 10px sides, 6px radius; scoped here (DataTable chips stay 24px).
            '& > .MuiChip-root': { ml: 'auto', height: 26, fontSize: 13, fontWeight: 600, borderRadius: '6px', '& .MuiChip-label': { px: '10px' } } }}>
            <Typography sx={{ fontSize: 16, fontWeight: 600 }}>{step.label}</Typography>
            {step.status}
          </Stack>
          <Stack spacing={compact ? 0.75 : 1.25} sx={{ flexGrow: 1 }}>{step.details}</Stack>
          {hasActions && <Stack direction="row" sx={{ mt: 1, alignItems: 'center', justifyContent: 'flex-end', minHeight: 36 }}>
            {step.action && <Box sx={{ '& .MuiButton-root': { minHeight: 32 } }}>{step.action}</Box>}
          </Stack>}
        </Paper>
      ))}
    </Stack>
  );
}

/**
 * UAT-03: `person` (who acts: Người tạo/duyệt/tiếp nhận…) puts the label above a prominent name; every other field reads
 * "label  value" on one row. A long value stays on one line with a tooltip only when cut.
 */
export function WorkflowCardField({ label, value, control, badge, alignControl, person }: {
  label: string; value?: string | null; control?: ReactNode; badge?: ReactNode; alignControl?: boolean; person?: boolean;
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
  const inline = !person && !control;
  return <Box sx={{ minWidth: 0, minHeight: alignControl && person ? 64 : undefined,
    ...(inline && { display: 'grid', gridTemplateColumns: 'minmax(84px, max-content) minmax(0, 1fr)', columnGap: 1, alignItems: 'baseline' }) }}>
    {control ?? <>
    <Typography component="div" sx={{ fontSize: 13, fontWeight: inline ? 400 : 600, lineHeight: 1.5, color: 'text.secondary',
      ...(inline && { '&::after': { content: '":"' } }) }}>{label}</Typography>
    {badge ?? <Tooltip title={truncated ? value : ''} describeChild>
      <Typography ref={ref} component="span" tabIndex={truncated ? 0 : undefined} noWrap
        sx={{ display: 'block', lineHeight: 1.5, ...(person ? { fontSize: 15, fontWeight: 600, color: 'text.primary' } : { fontSize: 14 }) }}>{value || '—'}</Typography>
    </Tooltip>}
    </>}
  </Box>;
}
