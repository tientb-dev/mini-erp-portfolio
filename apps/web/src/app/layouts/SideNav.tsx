import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Box, Divider, IconButton, List, ListItemButton, ListItemIcon, ListItemText, Tooltip } from '@mui/material';
import ExpandLess from '@mui/icons-material/ExpandLess';
import ExpandMore from '@mui/icons-material/ExpandMore';
import KeyboardDoubleArrowLeft from '@mui/icons-material/KeyboardDoubleArrowLeft';
import KeyboardDoubleArrowRight from '@mui/icons-material/KeyboardDoubleArrowRight';
import { tokens } from '../../config/theme';
import { pagePath } from '../../shared/navigation';
import { NAV, PageKey, PAGES } from '../routes';

const STORAGE_KEY = 'mini-erp.nav.collapsed';
const MINI_KEY = 'mini-erp.nav.mini';

// Per-browser convenience: storage may be blocked (private mode), so failures fall back to "all open" / expanded.
function readCollapsed(): string[] {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'); } catch { return []; }
}
function writeCollapsed(groups: string[]) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(groups)); } catch { /* not persisted */ }
}
export function readMini() {
  try { return localStorage.getItem(MINI_KEY) === '1'; } catch { return false; }
}
export function writeMini(mini: boolean) {
  try { localStorage.setItem(MINI_KEY, mini ? '1' : '0'); } catch { /* not persisted */ }
}

/**
 * Parent groups with their allowed children only; a group without allowed children is hidden. Every group starts
 * expanded; the user's collapse choice is remembered, and the group holding the current page re-opens on navigation.
 * Group headers stay neutral; only the current page is highlighted. `mini` (desktop): icons only, each with a tooltip.
 */
export function SideNav({ active, allowed, onNavigate, withHeaderGroups = true, mini = false, onToggleMini }: {
  active: PageKey | null; allowed: (k: PageKey) => boolean; onNavigate: () => void;
  /** false on desktop: Master data and System are in the header (AO3.2 F07). */ withHeaderGroups?: boolean;
  mini?: boolean; /** Shows the collapse/expand button (desktop only). */ onToggleMini?: () => void;
}) {
  const { t } = useTranslation();
  const [collapsed, setCollapsed] = useState<string[]>(readCollapsed);
  const activeGroup = NAV.find((g) => active && g.items.includes(active))?.group;
  const save = (next: string[]) => { setCollapsed(next); writeCollapsed(next); };

  // Navigating to a page inside a collapsed group opens that group so the current page is visible.
  useEffect(() => {
    if (!activeGroup) return;
    setCollapsed((c) => {
      if (!c.includes(activeGroup)) return c;
      const next = c.filter((g) => g !== activeGroup);
      writeCollapsed(next);
      return next;
    });
  }, [activeGroup, active]);

  const groups = NAV.filter(g => withHeaderGroups || !g.header)
    .map(g => ({ ...g, visible: g.items.filter(allowed) })).filter(g => g.visible.length);
  const toggleLabel = t(mini ? 'nav.expandSidebar' : 'nav.collapseSidebar');

  return (
    <Box sx={{ width: mini ? tokens.sidebarMiniWidth : tokens.sidebarWidth, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <Box component="nav" aria-label={t('nav.label')} sx={{ flex: 1, minHeight: 0, py: 1, overflowY: 'auto', overflowX: 'hidden' }}>
        <List dense disablePadding>
          {groups.map(({ group, icon: GroupIcon, visible }, index) => {
            const open = mini || !collapsed.includes(group);
            const id = `nav-${group}`;
            return (
              <Box component="li" key={group} sx={{ listStyle: 'none', mt: index ? 1 : 0 }}>
                {mini
                  ? index > 0 && <Divider sx={{ mx: 1.5, mb: 1 }} aria-hidden />
                  : (
                    <ListItemButton
                      aria-expanded={open}
                      aria-controls={id}
                      onClick={() => save(open ? [...collapsed, group] : collapsed.filter((g) => g !== group))}
                      sx={{ mx: 1, color: 'text.secondary' }}
                    >
                      <ListItemIcon sx={{ minWidth: 34, color: 'inherit' }}><GroupIcon fontSize="small" /></ListItemIcon>
                      <ListItemText primary={t(group)}
                        slotProps={{ primary: { sx: { fontWeight: 600, fontSize: 13 } } }} />
                      {open ? <ExpandLess fontSize="small" aria-hidden /> : <ExpandMore fontSize="small" aria-hidden />}
                    </ListItemButton>
                  )}
                {open && (
                  <List id={id} dense disablePadding aria-label={mini ? t(group) : undefined}>
                    {visible.map((k) => {
                      const ItemIcon = PAGES[k][2];
                      const label = t(`nav.${k}`);
                      const selected = k === active;
                      return (
                        <Tooltip key={k} title={mini ? label : ''} placement="right" disableInteractive>
                          <ListItemButton
                            component={RouterLink}
                            to={pagePath(k)}
                            selected={selected}
                            aria-current={selected ? 'page' : undefined}
                            aria-label={mini ? label : undefined}
                            onClick={onNavigate}
                            sx={{ mx: 1, my: 0.25, pl: mini ? 1.5 : 3, pr: mini ? 1.5 : 1, justifyContent: mini ? 'center' : undefined,
                              color: selected ? undefined : 'text.primary' }}
                          >
                            <ListItemIcon sx={{ minWidth: mini ? 0 : 28, color: selected ? 'inherit' : 'text.secondary' }}>
                              <ItemIcon sx={{ fontSize: mini ? 20 : 18 }} />
                            </ListItemIcon>
                            {!mini && <ListItemText primary={label}
                              slotProps={{ primary: { sx: { fontSize: 14, fontWeight: selected ? 600 : 400, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } } }} />}
                          </ListItemButton>
                        </Tooltip>
                      );
                    })}
                  </List>
                )}
              </Box>
            );
          })}
        </List>
      </Box>
      {onToggleMini && (
        <Box sx={{ borderTop: 1, borderColor: 'divider', p: 1, display: 'flex', alignItems: 'center', boxSizing: 'border-box', minHeight: tokens.bottomBar, justifyContent: mini ? 'center' : 'flex-end' }}>
          <Tooltip title={toggleLabel} placement="right">
            <IconButton size="small" aria-label={toggleLabel} aria-pressed={mini} onClick={onToggleMini}>
              {mini ? <KeyboardDoubleArrowRight fontSize="small" /> : <KeyboardDoubleArrowLeft fontSize="small" />}
            </IconButton>
          </Tooltip>
        </Box>
      )}
    </Box>
  );
}
