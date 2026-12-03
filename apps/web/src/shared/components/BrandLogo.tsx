import { Box, Typography } from '@mui/material';

/** Mini ERP mark (shared SVG in /public/brand, also the favicon) with the product name; `iconOnly` for the collapsed sidebar. */
export function BrandLogo({ iconOnly = false, size = 28 }: { iconOnly?: boolean; size?: number }) {
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
      <Box component="img" src="/brand/mini-erp-mark.svg" alt={iconOnly ? 'Mini ERP' : ''} sx={{ width: size, height: size, display: 'block' }} />
      {!iconOnly && <Typography component="span" sx={{ fontWeight: 700, color: 'primary.main', fontSize: size * 0.6, whiteSpace: 'nowrap' }}>Mini ERP</Typography>}
    </Box>
  );
}
