import { Box, Tooltip, type TooltipProps } from '@mui/material';
import Warning from '@mui/icons-material/WarningAmberRounded';
import type { ReactNode } from 'react';

/**
 * Error of a grid cell (COMMON-EDITABLE-GRID-002). `hint`: neutral context shown in the same tooltip while the cell is
 * valid (e.g. the edit limit); one tooltip for both, so the input underneath never remounts while the user types.
 */
export function ValidationTooltip({ title, hint, children }: Pick<TooltipProps, 'title' | 'children'> & { hint?: string }) {
  const error = Boolean(title);
  // A hint must not cover the cell being typed in (UAT R07): hover only, delayed, never catching the pointer. Errors keep focus.
  return <Tooltip title={error ? title : hint ?? ''} arrow describeChild disableInteractive
    disableFocusListener={!error} enterDelay={error ? undefined : 600} enterNextDelay={error ? undefined : 600} slotProps={error ? {
    tooltip: { sx: { bgcolor: 'background.paper', color: 'error.main', border: 1, borderColor: 'error.main' } },
    arrow: { sx: { color: 'background.paper', '&::before': { border: 1, borderColor: 'error.main' } } },
  } : undefined}>{children}</Tooltip>;
}

export function ValidationMessage({ children, warning }: { children?: ReactNode; warning?: boolean }) {
  return <Box role="status" sx={{ height: 34, px: 1, display: 'flex', alignItems: 'center', gap: 0.75,
    whiteSpace: 'nowrap', overflow: 'hidden', boxSizing: 'border-box', border: '1px solid',
    borderColor: warning ? 'error.main' : 'transparent', color: 'error.main', bgcolor: 'background.paper', borderRadius: 1 }}>
    {warning && <Warning fontSize="small" sx={{ flexShrink: 0 }} />}{children}
  </Box>;
}
