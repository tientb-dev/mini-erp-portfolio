import { Link as RouterLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Breadcrumbs, Link, Typography } from '@mui/material';

export type Crumb = { label: string; to?: string; onClick?: () => void };

/**
 * AO3.2 F25: at most three levels, Module → List → Object ("Tạo mới" while creating, else code or name). Only a level
 * with a real destination is clickable: `onClick` for one that must pass the page's dirty guard, `to` otherwise.
 * The last item is the current page. The feature passes only allowed routes and the list URL with its filter/sort/page.
 */
export function PageBreadcrumbs({ items }: { items: Crumb[] }) {
  const { t } = useTranslation();
  return (
    <Breadcrumbs aria-label={t('common.breadcrumbs')} sx={{ fontSize: 14 }}>
      {items.map((x, i) => {
        const last = i === items.length - 1;
        if (!last && x.onClick) return <Link key={i} component="button" type="button" onClick={x.onClick} underline="hover" color="inherit" sx={{ font: 'inherit', verticalAlign: 'baseline' }}>{x.label}</Link>;
        if (!last && x.to) return <Link key={i} component={RouterLink} to={x.to} underline="hover" color="inherit">{x.label}</Link>;
        return <Typography key={i} variant="body2" color={last ? 'text.primary' : 'text.secondary'} aria-current={last ? 'page' : undefined}>{x.label}</Typography>;
      })}
    </Breadcrumbs>
  );
}
