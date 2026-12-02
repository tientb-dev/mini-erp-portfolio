import { IconButton, Stack, Tooltip } from '@mui/material';
import ExpandAllIcon from '@mui/icons-material/KeyboardDoubleArrowDown';
import CollapseAllIcon from '@mui/icons-material/KeyboardDoubleArrowUp';

/** COMMON-TREE-VIEW-001 / AO3.2 F31: expand all (chevrons down) then collapse all (chevrons up), 32×32 neutral icon buttons. */
export function ExpandCollapseAll({ expandLabel, collapseLabel, onExpand, onCollapse, disabled }: {
  expandLabel: string; collapseLabel: string; onExpand: () => void; onCollapse: () => void; disabled?: boolean;
}) {
  return (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
      {([[expandLabel, ExpandAllIcon, onExpand], [collapseLabel, CollapseAllIcon, onCollapse]] as const).map(([label, Icon, onClick]) =>
        <Tooltip key={label} title={label}>
          {/* span keeps the tooltip working while the button is disabled */}
          <span>
            <IconButton aria-label={label} onClick={onClick} disabled={disabled}
              sx={{ width: 32, height: 32, borderRadius: 1, color: 'text.secondary' }}><Icon fontSize="small" /></IconButton>
          </span>
        </Tooltip>)}
    </Stack>
  );
}
