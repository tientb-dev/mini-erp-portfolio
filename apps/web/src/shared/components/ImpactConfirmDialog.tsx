import { ReactNode, useId, useState } from 'react';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import ExpandMore from '@mui/icons-material/ExpandMore';
import { FormDialog } from './FormDialog';
import { actionIcons } from './ActionButton';

export interface ImpactSection {
  key: string;
  title: ReactNode;
  /** Shown after the title, e.g. the number of rows in the block. */
  count?: number;
  content: ReactNode;
  /** Collapsible blocks start open unless `defaultExpanded` is false. */
  collapsible?: boolean;
  defaultExpanded?: boolean;
}

/**
 * OA5 F26: the common layout of a confirmation that explains its consequences — title, target, a summary line, the
 * consequence note, then content blocks (before/after table, lists, collapsible blocks) above Cancel + confirm. Built on FormDialog,
 * so the heading and footer stay fixed while the content scrolls, and closing is blocked while `pending`.
 * Presentation only: the feature computes every number and writes every sentence it shows.
 */
export function ImpactConfirmDialog({ title, target, summary, sections = [], note, noteSeverity = 'info', submitLabel, submitAction = 'confirm',
  pending, error = null, width = 820, onConfirm, onClose }: {
  title: string; target?: ReactNode; summary?: ReactNode[]; sections?: ImpactSection[]; note?: ReactNode; noteSeverity?: 'info' | 'warning';
  submitLabel: string; submitAction?: keyof typeof actionIcons; pending: boolean; error?: unknown; width?: number;
  onConfirm: () => void; onClose: () => void;
}) {
  const items = (summary ?? []).filter(item => item !== null && item !== undefined && item !== false && item !== '');
  return (
    <FormDialog title={title} description={target} width={width} submitLabel={submitLabel} submitAction={submitAction}
      pending={pending} canSubmit error={error} onClose={onClose} onSubmit={onConfirm}>
      {items.length > 0 && <Stack direction="row" useFlexGap data-impact-summary
        sx={{ flexWrap: 'wrap', columnGap: 2, rowGap: 0.5, px: 1.5, py: 1, borderRadius: 1, bgcolor: 'action.hover' }}>
        {items.map((item, index) => <Typography key={index} variant="body2" sx={{ fontWeight: 600 }}>{item}</Typography>)}
      </Stack>}
      {/* The consequence right under the summary, so it is read before the details (and seen without scrolling). */}
      {note && <Alert severity={noteSeverity}>{note}</Alert>}
      {sections.map(section => <ImpactBlock key={section.key} section={section} />)}
    </FormDialog>
  );
}

function ImpactBlock({ section }: { section: ImpactSection }) {
  const [open, setOpen] = useState(section.defaultExpanded ?? true);
  const regionId = useId();
  const heading = <>{section.title}{section.count !== undefined && <Typography component="span" color="text.secondary" sx={{ ml: 0.5 }}>({section.count})</Typography>}</>;
  if (!section.collapsible) {
    return <Box component="section" aria-label={typeof section.title === 'string' ? section.title : undefined}>
      <Typography variant="subtitle2" sx={{ mb: 0.75 }}>{heading}</Typography>
      {section.content}
    </Box>;
  }
  return <Box component="section">
    <Button id={regionId + "-toggle"} size="small" color="inherit" aria-expanded={open} aria-controls={regionId} onClick={() => setOpen(value => !value)}
      startIcon={<ExpandMore sx={{ transform: open ? undefined : 'rotate(-90deg)', transition: 'transform 150ms' }} />}
      sx={{ px: 0.5, fontWeight: 600, textTransform: 'none' }}>
      {heading}
    </Button>
    <Box id={regionId} role="region" aria-labelledby={regionId + "-toggle"} hidden={!open} sx={{ mt: 0.75 }}>{open && section.content}</Box>
  </Box>;
}
