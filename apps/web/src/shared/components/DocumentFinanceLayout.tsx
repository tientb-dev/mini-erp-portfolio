import type { ReactNode } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { DocumentFormCell, DocumentFormGrid } from './DocumentFormGrid';

/**
 * COMMON-PRICE-001: business fields take the free width, the header's finance fields sit in a compact panel on the right
 * (stacked under the business fields on narrow screens). Without `finance` (no VIEW_PRICE) the panel is not rendered and
 * the business fields use the whole width. `footer` holds long text fields spanning both areas.
 * `rows` (INV2.6d, ĐNNK): a wider panel (~60:40) whose children are `DocumentFinanceRow`s (label and value on one line);
 * `status` sits on the panel title row. PR/PO keep the default 264px stacked panel.
 */
export function DocumentFinanceLayout({ business, finance, footer, rows, status }: {
  business: ReactNode; finance?: ReactNode; footer?: ReactNode; rows?: boolean; status?: ReactNode;
}) {
  const { t } = useTranslation();
  return <Stack spacing={1.5}>
    <Box sx={{ display: 'grid', alignItems: 'start', columnGap: 3, rowGap: 2,
      // `rows`: ~60:40 on laptop widths; on very wide screens the panel stops growing (a figure column wider than ~560px only adds gaps).
      gridTemplateColumns: !finance ? 'minmax(0, 1fr)' : rows
        ? { xs: 'minmax(0, 1fr)', md: 'minmax(0, 3fr) minmax(340px, 2fr)', xl: 'minmax(0, 1fr) minmax(400px, 560px)' }
        : { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) 264px' } }}>
      <Box sx={{ minWidth: 0 }}>{business}</Box>
      {finance && <Box component="section" aria-label={t('common.finance')} sx={{ minWidth: 0,
        borderLeft: { md: 1 }, borderTop: { xs: 1, md: 0 }, borderColor: 'divider', pl: { md: 3 }, pt: { xs: 1.5, md: 0 } }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1, minHeight: 24 }}>
          <Typography variant="subtitle2" sx={{ color: 'text.secondary' }}>{t('common.finance')}</Typography>
          {status}
        </Stack>
        {rows ? <Stack spacing={0.75}>{finance}</Stack>
          : <DocumentFormGrid compact><DocumentFormCell><Stack spacing={1.25}>{finance}</Stack></DocumentFormCell></DocumentFormGrid>}
      </Box>}
    </Box>
    {footer}
  </Stack>;
}

/**
 * One finance line in a `rows` panel: label left, value (text or a right-aligned input) right. `total` marks the grand total
 * (top rule, bold, primary); `muted` greys a value that is not a figure (e.g. "Chưa khai báo"); `hint` sits under the label.
 */
export function DocumentFinanceRow({ label, children, hint, total, muted, htmlFor }: {
  label: string; children: ReactNode; hint?: ReactNode; total?: boolean; muted?: boolean; htmlFor?: string;
}) {
  return <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(136px, 46%)', columnGap: 1.5, alignItems: 'center', minHeight: 36,
    ...(total && { borderTop: 1, borderColor: 'divider', pt: 1, mt: 0.5 }) }}>
    <Box sx={{ minWidth: 0 }}>
      <Typography component={htmlFor ? 'label' : 'div'} htmlFor={htmlFor} variant="body2"
        sx={{ color: total ? 'text.primary' : 'text.secondary', fontWeight: total ? 600 : undefined }}>{label}</Typography>
      {hint && <Typography variant="caption" color="text.secondary" component="div">{hint}</Typography>}
    </Box>
    {typeof children === 'string' || typeof children === 'number'
      ? <Typography variant={total ? 'subtitle1' : 'body2'} sx={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere',
        fontWeight: total ? 700 : 500, color: muted ? 'text.disabled' : total ? 'primary.main' : 'text.primary' }}>{children}</Typography>
      : <Box sx={{ minWidth: 0 }}>{children}</Box>}
  </Box>;
}
