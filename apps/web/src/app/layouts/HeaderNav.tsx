import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Box, Button, ListItemIcon, ListItemText, Menu, MenuItem, Typography } from '@mui/material';
import ExpandMore from '@mui/icons-material/ExpandMore';
import { SearchInput } from '../../shared/components/SearchInput';
import { pagePath } from '../../shared/navigation';
import { NAV, PageKey, PAGES } from '../routes';

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();

/**
 * AO3.2 F07: Master data and System live in the header as dropdowns with a function search; only allowed pages are
 * listed and a group without any is hidden. Routes and permissions are the same as the sidebar's.
 */
export function HeaderNav({ active, allowed }: { active: PageKey | null; allowed: (k: PageKey) => boolean }) {
  const { t } = useTranslation();
  return (
    <Box component="nav" aria-label={t('nav.headerLabel')} sx={{ display: 'flex', gap: 0.5 }}>
      {NAV.filter(g => g.header).map(g => <HeaderGroup key={g.group} group={g.group} items={g.items.filter(allowed)} active={active} />)}
    </Box>
  );
}

function HeaderGroup({ group, items, active }: { group: string; items: PageKey[]; active: PageKey | null }) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [q, setQ] = useState('');
  if (!items.length) return null;
  const shown = items.filter(k => fold(t(`nav.${k}`)).includes(fold(q.trim())));
  const close = () => { setAnchor(null); setQ(''); };
  const id = `header-nav-${group}`;
  return (
    <>
      <Button size="small" endIcon={<ExpandMore />} aria-haspopup="menu" aria-expanded={Boolean(anchor)} aria-controls={anchor ? id : undefined}
        onClick={e => setAnchor(e.currentTarget)}
        sx={{ color: active && items.includes(active) ? 'primary.main' : 'text.secondary', fontWeight: 600 }}>{t(group)}</Button>
      <Menu id={id} anchorEl={anchor} open={Boolean(anchor)} onClose={close} autoFocus={false}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { width: 300, maxHeight: 'min(480px, 70vh)' } }, transition: { onEntered: (node: HTMLElement) => node.querySelector('input')?.focus() }, list: { 'aria-label': t(group), dense: true } }}>
        {/* The search field is not a menu item: typing must not jump focus between items. */}
        <Box sx={{ px: 1.5, pb: 1 }} onKeyDown={e => e.stopPropagation()}>
          <SearchInput label={t('nav.searchFunction')} value={q} onChange={setQ} />
        </Box>
        {shown.map(k => {
          const Icon = PAGES[k][2];
          return (
            <MenuItem key={k} component={RouterLink} to={pagePath(k)} selected={k === active} onClick={close}>
              <ListItemIcon><Icon sx={{ fontSize: 18 }} /></ListItemIcon>
              <ListItemText>{t(`nav.${k}`)}</ListItemText>
            </MenuItem>
          );
        })}
        {!shown.length && <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1 }}>{t('nav.noFunction')}</Typography>}
      </Menu>
    </>
  );
}
