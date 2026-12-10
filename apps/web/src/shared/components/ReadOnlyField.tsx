import { Link, TextField, TextFieldProps } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { tokens } from '../../config/theme';

/**
 * COMMON-READONLY-001: a read-only value (View mode, or an immutable field such as a code in Edit). Background #F8FAFC,
 * text #334155, light border; selectable and copyable; never the disabled style; no required mark, dropdown or clear.
 * COMMON-DOC-REF-001: `to` turns a document reference into a link; the target page checks access (403).
 */
export function ReadOnlyField({ value, muted, to, ...props }: Pick<TextFieldProps, 'label' | 'multiline' | 'minRows' | 'rows' | 'id' | 'helperText'> & {
  /** null, undefined or '' shows a muted "—" (OA7.2 TD-C2); any other value, '0' included, is shown as is. */
  value: string | null | undefined;
  /** Overrides the muted style, e.g. a caller placeholder such as "no unit" is not data. Default: muted only when empty. */ muted?: boolean;
  to?: string;
}) {
  const empty = value == null || value === '';
  const link = to && !empty ? <Link component={RouterLink} to={to} underline="hover" noWrap sx={{ fontWeight: 500 }}>{value}</Link> : null;
  return <TextField {...props} value={link ? '' : empty ? '—' : value} size="small" fullWidth
    slotProps={{ input: { readOnly: true, startAdornment: link, sx: link ? { '& input': { width: 0, px: 0 } } : undefined }, inputLabel: { shrink: true } }}
    sx={{ '& .MuiOutlinedInput-root': { bgcolor: tokens.surfaceAlt, color: (muted ?? empty) ? 'text.disabled' : tokens.readOnlyText },
      '& .MuiOutlinedInput-notchedOutline, & .MuiOutlinedInput-root:hover .MuiOutlinedInput-notchedOutline, & .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline':
        { borderColor: tokens.readOnlyBorder, borderWidth: 1 } }} />;
}
