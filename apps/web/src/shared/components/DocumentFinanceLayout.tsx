import type { ReactNode } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { DocumentFormCell, DocumentFormGrid } from './DocumentFormGrid';

/**
 * COMMON-PRICE-001: business fields take the free width, the header's finance fields sit in a compact panel on the right
 * (stacked under the business fields on narrow screens). Without `finance` (no VIEW_PRICE) the panel is not rendered and
 * the business fields use the whole width. `footer` holds long text fields spanning both areas.
 */
export function DocumentFinanceLayout({ business, finance, footer }: { business: ReactNode; finance?: ReactNode; footer?: ReactNode }) {
  const { t } = useTranslation();
  return <Stack spacing={1.5}>
    <Box sx={{ display: 'grid', alignItems: 'start', columnGap: 3, rowGap: 2,
      gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: finance ? 'minmax(0, 1fr) 264px' : 'minmax(0, 1fr)' } }}>
      <Box sx={{ minWidth: 0 }}>{business}</Box>
      {finance && <Box component="section" aria-label={t('common.finance')} sx={{ minWidth: 0,
        borderLeft: { md: 1 }, borderTop: { xs: 1, md: 0 }, borderColor: 'divider', pl: { md: 3 }, pt: { xs: 1.5, md: 0 } }}>
        <Typography variant="subtitle2" sx={{ color: 'text.secondary', mb: 1 }}>{t('common.finance')}</Typography>
        <DocumentFormGrid compact><DocumentFormCell><Stack spacing={1.25}>{finance}</Stack></DocumentFormCell></DocumentFormGrid>
      </Box>}
    </Box>
    {footer}
  </Stack>;
}
