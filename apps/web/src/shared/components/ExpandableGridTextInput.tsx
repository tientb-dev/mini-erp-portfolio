import { useState } from 'react';
import { Box, TextField } from '@mui/material';

/** Name, requirement and note: compact in the row; focused, the field floats above the rows below (up to 8 lines) so long text is readable and editable. */
export function ExpandableGridTextInput({ id, value, label, max, error, onChange }: {
  id: string; value: string; label: string; max: number; error: boolean; onChange: (value: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  return <Box sx={{ position: 'relative', height: 40 }}>
    <TextField id={id} size="small" fullWidth multiline maxRows={focused ? 8 : 1} value={value} error={error}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      slotProps={{ htmlInput: { maxLength: max, 'aria-label': label } }}
      sx={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: focused ? 6 : 'auto', bgcolor: 'background.paper', borderRadius: 1,
        boxShadow: focused ? 4 : 'none', // Same 40px as the one-line cells: the theme pads multiline root and textarea separately.
        '& .MuiInputBase-root.MuiInputBase-multiline': { p: '9px 12px', minHeight: 40, boxSizing: 'border-box' }, '& .MuiInputBase-root.MuiInputBase-multiline textarea.MuiInputBase-input': { padding: 0, lineHeight: '22px' }, '& textarea': focused ? { overflow: 'auto' } : { overflow: 'hidden !important', whiteSpace: 'nowrap', textOverflow: 'ellipsis' } }}
      onChange={e => onChange(e.target.value)} />
  </Box>;
}
