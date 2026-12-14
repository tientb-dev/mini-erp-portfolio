import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import LockOutlined from '@mui/icons-material/LockOutlined';
import { api } from '../../services/api-client';
import { FormDialog } from '../../shared/components';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import { ActionButton } from '../../shared/components/ActionButton';
import { StatusChip } from '../../shared/components/StatusChip';
import type { Entry } from './catalogs';

type Project = { id: number; code: string; name: string; locked: boolean } | null;

/**
 * WH-GROUP-002/003 (BA O1), FRONTEND OUT-UI-001: the single Project Warehouse Group, shown apart from the catalog list.
 * Changing it needs WAREHOUSE_GROUP.UPDATE and stays possible only while no related inbound/outbound document exists;
 * the API decides (race) and its error is shown in the result dialog.
 */
export function ProjectWarehouseGroup({ canEdit, groups, report }: { canEdit: boolean; groups?: Entry[]; report: (result: ActionResult) => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const project = useQuery({ queryKey: ['warehouse-groups', 'project'], queryFn: () => api<Project>('/warehouse-groups/project') });
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState('');
  const current = project.data;
  const action = t(current ? 'master.projectGroup.change' : 'master.projectGroup.set');
  const options = (groups ?? []).filter(group => group.isActive && group.id !== current?.id);
  const save = useMutation({
    mutationFn: () => api('/warehouse-groups/project', { method: 'PUT', body: JSON.stringify({ warehouseGroupId: Number(choice) }) }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['warehouse-groups'] }),
    onSuccess: () => {
      const group = options.find(item => String(item.id) === choice);
      setOpen(false);
      report({ success: true, title: t('master.resultSuccess', { action }), message: group ? `${group.code} · ${group.name}` : undefined });
    },
    onError: error => { setOpen(false); report({ success: false, error, title: t('master.resultFailure', { action }) }); },
  });
  if (project.isPending || project.error) return null;
  return <Paper variant="outlined" sx={{ px: 2, py: 1.5 }}>
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between' }}>
      {/* The state chip belongs to the setting (title), not the group: the group itself stays editable (INV5.1a BA UAT). */}
      <Stack spacing={0.25} sx={{ minWidth: 0 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, letterSpacing: 0.2 }}>{t('master.projectGroup.title')}</Typography>
          {!current ? <StatusChip label={t('master.projectGroup.notSet')} tone="pending" />
            : current.locked && <StatusChip label={t('master.projectGroup.lockedChip')} tone="muted" />}
        </Stack>
        {current && <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>{current.code} · {current.name}</Typography>}
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'flex-start', color: 'text.secondary', pt: 0.25 }}>
          {current?.locked ? <LockOutlined sx={{ fontSize: 16, mt: '2px' }} /> : <InfoOutlined sx={{ fontSize: 16, mt: '2px' }} />}
          <Typography variant="body2">
            {!current ? t('master.projectGroup.notSetHint') : current.locked ? t('master.projectGroup.locked') : t('master.projectGroup.hint')}
          </Typography>
        </Stack>
        {current?.locked && <Typography variant="body2" color="text.secondary" sx={{ pl: '22px' }}>{t('master.projectGroup.lockedEditable')}</Typography>}
      </Stack>
      {canEdit && !current?.locked && <ActionButton action="edit" variant="outlined" sx={{ flexShrink: 0 }}
        onClick={() => { setChoice(''); save.reset(); setOpen(true); }}>{action}</ActionButton>}
    </Stack>
    {open && <FormDialog title={t('master.projectGroup.dialogTitle')} description={t('master.projectGroup.dialogHint')}
      submitLabel={t('doc.saveEdit')} submitAction="save" pending={save.isPending} canSubmit={Boolean(choice)} error={null}
      dirty={Boolean(choice)} onClose={() => setOpen(false)} onSubmit={() => save.mutate()}>
      <TextField select fullWidth size="small" required label={t('master.projectGroup.field')} value={choice}
        disabled={save.isPending} onChange={event => setChoice(event.target.value)}>
        {options.map(group => <MenuItem key={group.id} value={String(group.id)}>{group.code} · {group.name}</MenuItem>)}
      </TextField>
    </FormDialog>}
  </Paper>;
}
