import { Button, ButtonProps } from '@mui/material';
import Add from '@mui/icons-material/Add';
import Block from '@mui/icons-material/Block';
import CancelOutlined from '@mui/icons-material/CancelOutlined';
import Check from '@mui/icons-material/Check';
import Close from '@mui/icons-material/Close';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import Download from '@mui/icons-material/Download';
import EditOutlined from '@mui/icons-material/EditOutlined';
import Refresh from '@mui/icons-material/Refresh';
import SaveOutlined from '@mui/icons-material/SaveOutlined';
import Send from '@mui/icons-material/Send';
import Upload from '@mui/icons-material/Upload';
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined';
import ArrowBack from '@mui/icons-material/ArrowBack';
import Undo from '@mui/icons-material/Undo';

export const actionIcons = {
  add: Add, save: SaveOutlined, cancel: Close, edit: EditOutlined, confirm: Check,
  refresh: Refresh, delete: DeleteOutlined, submit: Send, upload: Upload, download: Download,
  replace: Refresh, void: Block, reject: CancelOutlined,
  trace: AccountTreeOutlined,
  /** Quay lại (View footer). */ back: ArrowBack,
  /** Thu hồi: warning, reverses the workflow (COMMON-ACTION-STYLE-001). */ recall: Undo,
};

export function ActionButton({ action, startIcon, variant, color, sx, ...props }: Omit<ButtonProps, 'action'> & {
  action: keyof typeof actionIcons;
}) {
  const Icon = actionIcons[action];
  const destructive = action === 'delete' || action === 'void' || action === 'reject' || color === 'error';
  // COMMON-ACTION-STYLE-001 (BA-C3-10): Hủy bỏ/Quay lại are neutral everywhere; Thu hồi is a warning. Other defaults unchanged.
  const navigation = action === 'cancel' || action === 'back';
  const warning = action === 'recall';
  const appearance = variant ?? (destructive || navigation || warning || action === 'refresh' ? 'outlined' : 'contained');
  const outline = destructive ? 'error.main' : warning ? 'warning.main' : navigation ? 'grey.400' : 'primary.main';
  return <Button {...props} color={destructive ? 'error' : warning ? 'warning' : navigation ? 'inherit' : color}
    variant={appearance} sx={[...(appearance === 'outlined' ? [{ bgcolor: 'background.paper', borderColor: outline,
      ...(navigation && { color: 'text.primary', '&:hover': { borderColor: 'grey.600', bgcolor: 'action.hover' } }) }] : []),
      ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}
    startIcon={startIcon ?? <Icon />} />;
}
