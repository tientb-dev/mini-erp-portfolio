import type { ReactNode } from 'react';
import { Box } from '@mui/material';

export function DocumentFormGrid({ children, compact }: { children: ReactNode; compact?: boolean }) {
  return <Box sx={{
    // AO3.2 F14: cells align to the top, so a validation message under one field never shifts its neighbours.
    display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', columnGap: 2, rowGap: compact ? 0.75 : 1.5, alignItems: 'start',
    '& .MuiInputLabel-root': { fontWeight: 600 },
    // Form textareas show at least two lines (AO3.2 F14); grid cells outside this layout keep their one-line height.
    // Not on the hidden mirror textarea MUI measures rows with, or every row counts double (UAT R10).
    '& .MuiOutlinedInput-root.MuiInputBase-multiline textarea': { padding: 0 },
    '& .MuiOutlinedInput-root.MuiInputBase-multiline textarea:not([aria-hidden])': { minHeight: '3.1em' },
    ...(compact && {
      '& .MuiOutlinedInput-root:not(.MuiInputBase-multiline)': { minHeight: 36 },
      '& .MuiOutlinedInput-root:not(.MuiInputBase-multiline) > .MuiInputBase-input': { py: '7px' },
    }),
  }}>{children}</Box>;
}

export function DocumentFormCell({ span = 12, children }: { span?: number; children: ReactNode }) {
  return <Box sx={{ minWidth: 0, gridColumn: { xs: 'span 12', md: `span ${span}` } }}>{children}</Box>;
}
