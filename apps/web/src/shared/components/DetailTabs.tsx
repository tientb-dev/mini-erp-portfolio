import { ReactNode, useId, useState } from 'react';
import Box from '@mui/material/Box';
import type { SxProps, Theme } from '@mui/material';
import { fillMedia } from '../../config/theme';
import { Paper, Stack, Tab, Tabs } from '@mui/material';

export interface DetailTab {
  key: string; label: string; content: ReactNode; invalid?: boolean;
  /** Feature-side condition (permission, status); hidden tabs are not rendered. */ hidden?: boolean;
  /** Once opened, stays mounted (hidden while another tab is shown) so a costly tab keeps its state (INV4 follow-up). */
  keepMounted?: boolean;
}

/**
 * Tabs for a document detail. Uncontrolled by default; pass `value`/`onChange` (tab keys) to drive it from outside,
 * e.g. a route later. Only the active tab's content is mounted, except `keepMounted` tabs already opened.
 */
export function DetailTabs({ tabs, value, onChange, below, compact }: {
  tabs: DetailTab[]; value?: string; onChange?: (key: string) => void; below?: ReactNode; compact?: boolean;
}) {
  const id = useId();
  const visible = tabs.filter((x) => !x.hidden);
  const [own, setOwn] = useState(visible[0]?.key);
  const [opened, setOpened] = useState<string[]>([]);
  const wanted = value ?? own;
  const active = visible.find((x) => x.key === wanted) ?? visible[0];
  if (!active) return null;
  if (active.keepMounted && !opened.includes(active.key)) setOpened([...opened, active.key]); // render-time update: no extra frame
  const kept = visible.filter(x => x.keepMounted && (x.key === active.key || opened.includes(x.key)));
  const select = (key: string) => { setOwn(key); onChange?.(key); };
  return (
    // data-fill-grow: on fill screens the tab box takes the remaining height and its panel's table scrolls inside.
    <Paper data-fill-grow sx={{ [fillMedia]: { display: 'flex', flexDirection: 'column', flex: '0 1 auto', minHeight: 0 } }}>
      <Tabs value={active.key} onChange={(_e, k: string) => select(k)} variant="scrollable" sx={{ px: 2, borderBottom: 1, borderColor: 'divider', flexShrink: 0 }}>
        {visible.map((x) => <Tab key={x.key} value={x.key} label={x.invalid ? `${x.label} *` : x.label}
          aria-invalid={x.invalid || undefined} sx={x.invalid ? { color: 'error.main', '&.Mui-selected': { color: 'error.main' } } : undefined}
          id={`${id}-tab-${x.key}`} aria-controls={`${id}-panel-${x.key}`} />)}
      </Tabs>
      <Stack role="tabpanel" id={`${id}-panel-${active.key}`} aria-labelledby={`${id}-tab-${active.key}`} spacing={1.5}
        // On fill pages the panel is the content scroller: header, tabs and footer stay reachable however long the content.
        // A sticky panel header must sit flush with the scroller's top edge: with padding above it, scrolled rows show through.
        sx={{ px: 2, py: compact ? 1.25 : 2, '&:has([data-sticky-panel-header])': { pt: 0 },
          [fillMedia]: { flex: '0 1 auto', minHeight: 0, overflowY: 'auto', '& > :not([data-fill-grow])': { flexShrink: 0 } } }}>
        {!active.keepMounted && active.content}
        {/* display: contents keeps the panel's fill layout as if the content were its direct child. */}
        {kept.map(x => <Box key={x.key} hidden={x.key !== active.key} sx={x.key === active.key ? { display: 'contents' } : undefined}>{x.content}</Box>)}
      </Stack>
      {below}
    </Paper>
  );
}

/**
 * Toolbar that stays at the top of a DetailTabs panel while its content scrolls (COMMON-LIST-TOOLBAR-001). The panel drops
 * its top padding for it (the header carries that space itself), so nothing scrolls above the header.
 */
export function StickyPanelHeader({ children, sx }: { children: ReactNode; sx?: SxProps<Theme> }) {
  return <Stack spacing={1} data-sticky-panel-header sx={[{ position: 'sticky', top: 0, zIndex: 2, pt: 2, pb: 1, bgcolor: 'background.paper',
    // D12 (OA5.5): the panel can start at a fractional y; the scrolled rows and this sticky layer then round that edge
    // differently and a sub-pixel seam of the rows shows above the header. A paper-coloured band above the header closes it
    // (the panel clips it, so nothing outside the panel changes).
    boxShadow: theme => `0 -4px 0 ${theme.palette.background.paper}, 0 1px 0 ${theme.palette.divider}` }, ...(Array.isArray(sx) ? sx : [sx])]}>{children}</Stack>;
}
