import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, IconButton, ListItemText, ListSubheader, Menu, MenuItem } from '@mui/material';
import NotificationsOutlined from '@mui/icons-material/NotificationsOutlined';
import { useTranslation } from 'react-i18next';
import { api } from '../../services/api-client';
import { fmtDate } from '../../shared/utils/format';

interface Notification {
  id: number;
  /** PO4: PR and PO notifications share the bell; `type` picks the read endpoint and the document opened. */
  type: 'pr' | 'po' | 'grr' | 'gr' | 'gir' | 'gi';
  prId?: number;
  poId?: number;
  grrId?: number;
  grId?: number;
  girId?: number;
  giId?: number;
  documentNumber: string;
  action: string;
  createdAt: string;
  reason: string | null;
  readAt: string | null;
  taskStep: string | null;
  resolvedAt: string | null;
}

export function PrNotifications({ userId, openPr, openPo, openGrr, openGr, openGir, openGi }: {
  userId: number; openPr: (id: number) => void; openPo?: (id: number) => void; openGrr?: (id: number) => void;
  openGr?: (id: number) => void; openGir?: (id: number) => void; openGi?: (id: number) => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const key = ['pr-notifications', userId];
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const query = useQuery({
    queryKey: key, refetchInterval: 30_000, queryFn: async () => {
      const [prs, pos, grrs, grs, girs, gis] = await Promise.all([api<Notification[]>('/pr-notifications'), api<Notification[]>('/po-notifications'),
        api<Notification[]>('/grr-notifications'), api<Notification[]>('/gr-notifications'), openGir ? api<Notification[]>('/gir-notifications') : [],
        openGi ? api<Notification[]>('/gi-notifications') : []]);
      return [...prs.map(n => ({ ...n, type: 'pr' as const })), ...pos.map(n => ({ ...n, type: 'po' as const })), ...grrs.map(n => ({ ...n, type: 'grr' as const })),
        ...grs.map(n => ({ ...n, type: 'gr' as const })), ...girs.map(n => ({ ...n, type: 'gir' as const })),
        ...gis.map(n => ({ ...n, type: 'gi' as const }))]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
  });
  const read = useMutation({
    mutationFn: (n: Notification) => api(`/${n.type}-notifications/${n.id}/read`, { method: 'PATCH' }),
    onSuccess: () => void client.invalidateQueries({ queryKey: key }),
  });
  const notifications = query.data ?? [];
  const unread = notifications.filter(n => !n.readAt && !n.resolvedAt).length;
  const openers = { pr: openPr, po: openPo, grr: openGrr, gr: openGr, gir: openGir, gi: openGi };

  return (
    <>
      <IconButton aria-label={t('pr.notifications')} aria-haspopup="menu" aria-expanded={Boolean(anchor)}
        onClick={event => setAnchor(event.currentTarget)}>
        <Badge badgeContent={unread} color="primary"><NotificationsOutlined /></Badge>
      </IconButton>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}
        slotProps={{ paper: { sx: { width: 420, maxWidth: 'calc(100vw - 32px)', maxHeight: 'min(600px, 66dvh)',
          overflowY: 'auto', scrollbarGutter: 'stable', overscrollBehavior: 'contain',
          scrollbarWidth: 'thin', scrollbarColor: (theme) => `${theme.palette.text.disabled} ${theme.palette.background.default}`,
        } }, list: { sx: { pt: 0 } } }}>
        <ListSubheader role="presentation" sx={{ bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider',
          color: 'text.primary', fontWeight: 600 }}>{t('pr.notifications')}</ListSubheader>
        {query.isError && <MenuItem disabled>{query.error.message}</MenuItem>}
        {!notifications.length && !query.isError && <MenuItem disabled>{t('pr.noNotifications')}</MenuItem>}
        {notifications.map(n => (
          <MenuItem key={n.type + n.id} sx={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}
            onClick={() => { setAnchor(null); read.mutate(n); const id = n[`${n.type}Id`]; if (id) openers[n.type]?.(id); }}>
            <ListItemText primary={`${n.documentNumber} · ${t(`${n.type}.notificationAction.${n.action}`, { defaultValue: t(`pr.notificationAction.${n.action}`, { defaultValue: n.action }) })}`}
              secondary={[n.taskStep ? t(n.resolvedAt ? 'pr.taskResolved' : 'pr.taskOpen') : undefined, fmtDate(n.createdAt), n.reason].filter(Boolean).join(' · ')}
              slotProps={{ primary: { sx: { fontWeight: n.readAt || n.resolvedAt ? 'normal' : 600 } } }} />
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
