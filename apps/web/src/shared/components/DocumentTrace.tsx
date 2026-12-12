import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Box, Collapse, IconButton, LinearProgress, Link, Paper, Stack, Tooltip, Typography } from '@mui/material';
import ExpandMore from '@mui/icons-material/ExpandMore';
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined';
import ArrowForward from '@mui/icons-material/ArrowForward';
import { Link as RouterLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../services/api-client';
import { formatQuantity } from '../utils/quantity';
import { DocumentWorkflowStepper, type WorkflowStepState } from './DocumentWorkflow';
import { ReadOnlyDocumentDialog } from './ReadOnlyDocumentDialog';
import { ActionButton } from './ActionButton';
import { ErrorAlert } from './ErrorAlert';
import { ApprovalStatusChip, StatusChip } from './StatusChip';
const documentPaths = {
  GI: 'goods-issues', GIR: 'goods-issue-requests', GR: 'goods-receipts', GRR: 'goods-receipt-requests',
  PO: 'purchase-orders', PR: 'purchase-requisitions', SALES_CONTRACT: 'sales-contracts',
};
const documentTitles = {
  GI: 'nav.goodsIssues', GIR: 'nav.goodsIssueRequests', GR: 'nav.goodsReceipts', GRR: 'nav.goodsReceiptRequests',
  PO: 'nav.purchaseOrders', PR: 'nav.purchaseRequisitions', SALES_CONTRACT: 'nav.salesContracts',
};

const workflow = {
  GI: ['CREATE', 'APPROVE'],
  GIR: ['CREATE', 'APPROVE'],
  GR: ['CREATE', 'REVIEW', 'APPROVE'],
  GRR: ['CREATE', 'APPROVE'],
  PO: ['CREATE', 'APPROVE', 'CONFIRM_ORDER'],
  PR: ['CREATE', 'APPROVE', 'RECEIVE'],
  SALES_CONTRACT: ['CREATE', 'ACTIVATE'],
};

type Action = { action: string; actorName: string; createdAt: string; previousStatus?: string | null };
export type TraceNode = {
  kind: keyof typeof documentPaths; documentNumber: string; status: string;
} & ({ readable: false } | {
  readable: true; id: number; actions: Action[]; quantity: string | null; contractItemName?: string;
});

const pending: Record<string, string> = {
  WAITING_FOR_REVIEW: 'REVIEW', WAITING_FOR_APPROVE: 'APPROVE',
  WAITING_FOR_RECEIPT: 'RECEIVE', WAITING_FOR_CONFIRMATION: 'CONFIRM_ORDER',
};

const displayTime = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
});

function TraceWorkflow({ node }: { node: Extract<TraceNode, { readable: true }> }) {
  const { t } = useTranslation();
  const steps = workflow[node.kind].map(key => {
    const activity = node.actions.filter(item => item.action === key || (item.action === 'REJECT' &&
      pending[item.previousStatus ?? 'WAITING_FOR_APPROVE'] === key)).at(-1);
    const state: WorkflowStepState = activity?.action === 'REJECT' ? 'rejected'
      : activity ? 'completed' : pending[node.status] === key ? 'pending' : 'future';
    return { key, state, label: t('inventory.trace.steps.' + key), activity };
  });
  return <>
    <DocumentWorkflowStepper steps={steps} />
    <Stack direction="row">
      {steps.map(({ key, activity }) => <Stack key={key} sx={{ flex: 1, minWidth: 0, textAlign: 'center', px: 0.5 }}>
        {activity && <>
          <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{activity.actorName}</Typography>
          <Typography variant="caption" color="text.secondary">{displayTime.format(new Date(activity.createdAt))}</Typography>
        </>}
      </Stack>)}
    </Stack>
  </>;
}


export function TraceDocumentCard({ node, serial = false }: { node: TraceNode; serial?: boolean }) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(serial);
  const phase = node.status === 'CANCELED' ? null
    : node.kind === 'PR' || node.kind === 'PO' ? 'planned'
    : (node.kind === 'GR' || node.kind === 'GI') && node.status === 'APPROVED' ? 'actual'
    : node.kind === 'SALES_CONTRACT' || (node.kind === 'GIR' && node.status === 'APPROVED') ? 'quantity' : 'processing';
  return <Paper variant="outlined" sx={{ position: 'relative', p: serial ? 1.5 : 1.125,
    pr: !serial && node.readable ? 4.5 : undefined, minWidth: 0 }}>
    {node.readable && <Typography variant="body2" color="text.secondary">{t(documentTitles[node.kind])}</Typography>}
    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
      {node.readable
        ? <Link component={RouterLink} to={`/${documentPaths[node.kind]}/${node.id}`}>{node.documentNumber}</Link>
        : <Typography>{node.documentNumber}</Typography>}
      {node.status === 'ACTIVE'
        ? <StatusChip tone="success" label={t('inventory.trace.activated')} />
        : <ApprovalStatusChip status={node.status} />}
      {!serial && node.readable && node.quantity !== null && phase &&
        <Typography variant="body2" color="text.secondary">{t('inventory.trace.' + phase)} · {formatQuantity(node.quantity, i18n.language)}</Typography>}
      {node.readable && <Tooltip title={t('inventory.trace.workflow')}>
        <IconButton size="small" sx={serial ? { ml: 'auto' } : { position: 'absolute', top: 6, right: 6 }} aria-expanded={expanded}
          aria-label={t('inventory.trace.workflow') + ' ' + node.documentNumber} onClick={() => setExpanded(value => !value)}>
          <ExpandMore fontSize="small" sx={{ transform: expanded ? 'rotate(180deg)' : undefined }} />
        </IconButton>
      </Tooltip>}
    </Stack>
    {node.readable && node.contractItemName && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
      {node.contractItemName}
    </Typography>}
    {node.readable && <Collapse in={expanded} unmountOnExit><TraceWorkflow node={node} /></Collapse>}
  </Paper>;
}

export function TraceTimelineItem({ children, fromPrevious, toNext }: {
  children: React.ReactNode; fromPrevious: boolean; toNext: boolean;
}) {
  return <Box component="li" sx={{ display: 'grid', gridTemplateColumns: '44px minmax(0, 1fr)', pb: 1.5 }}>
    <Box aria-hidden sx={{ position: 'relative', display: 'flex', justifyContent: 'center' }}>
      {fromPrevious && <Box sx={{ position: 'absolute', top: 0, height: 26, borderLeft: 2, borderColor: 'primary.main' }} />}
      {toNext && <Box sx={{ position: 'absolute', top: 26, bottom: -12, borderLeft: 2, borderColor: 'primary.main' }} />}
      <Box sx={{ mt: 1.5, zIndex: 1, width: 28, height: 28, display: 'grid', placeItems: 'center',
        bgcolor: 'background.paper', color: 'primary.main', border: 2, borderColor: 'primary.main', borderRadius: '50%' }}>
        <DescriptionOutlined sx={{ fontSize: 16 }} />
      </Box>
    </Box>
    {children}
  </Box>;
}

type TraceLot = {
  id: number; productId: number; partNumber: string; warehouseId: number; warehouseCode: string; receiptNumber: string;
};
type TraceBranch = {
  node: TraceNode;
  parent: number;
  stock?: (TraceLot & { serials: { id: number; serialNumber: string }[] })[];
  allocations?: (TraceLot & { quantity: string })[];
};
type IndexedBranch = { branch: TraceBranch; index: number };

function TraceTreeItem({ children, last }: { children: React.ReactNode; last: boolean }) {
  return <Box component="li" sx={{ position: 'relative', pl: { xs: 1.75, sm: 2.5 }, pt: 0.75,
    '&::before, &::after': { content: '""', position: 'absolute', left: 0 },
    '&::before': { top: 0, bottom: last ? undefined : 0, height: last ? 28 : undefined, borderLeft: '2px solid', borderLeftColor: 'primary.main' },
    '&::after': { top: 26, width: { xs: 14, sm: 20 }, borderTop: '2px solid', borderTopColor: 'primary.main' },
  }}>{children}</Box>;
}

const traceListStyle = { listStyle: 'none', p: 0, m: 0 };

function LotLink({ lot }: { lot: TraceLot }) {
  const params = new URLSearchParams({
    view: 'lots', lotId: String(lot.id), warehouseId: String(lot.warehouseId), productId: String(lot.productId),
  });
  return <Link component={RouterLink} to={'/inventory?' + params.toString()}>
    {lot.receiptNumber} · {lot.warehouseCode} · {lot.partNumber}
  </Link>;
}

export function LineTraceButton({ entry, id, compact, tabIndex, partNumber, productName, reference }: {
  entry: 'PR' | 'PO' | 'GR' | 'LOT' | 'SN'; id: number; compact?: boolean; tabIndex?: number;
  partNumber: string; productName: string; reference?: string;
}) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: ['line-trace', entry, id],
    queryFn: () => api<TraceBranch[]>(`/inventories/line-trace?entry=${entry}&id=${id}`),
    enabled: open,
  });
  const requisition = query.data?.find(({ node }) => node.kind === 'PR')?.node;
  const children = new Map<number, IndexedBranch[]>();
  query.data?.forEach((branch, index) => {
    const group = children.get(branch.parent) ?? [];
    group.push({ branch, index });
    children.set(branch.parent, group);
  });
  function connectedItems(items: React.ReactElement[]) {
    return <Box component="ul" sx={{ ...traceListStyle, ml: 1 }}>{items.map((item, i) =>
      <TraceTreeItem key={item.key} last={i === items.length - 1}>{item}</TraceTreeItem>
    )}</Box>;
  }
  function renderLanes(index: number, afterContract = false) {
    const descendants = children.get(index) ?? [];
    const issue = descendants.filter(({ branch }) => branch.node.kind === 'GIR');
    const purchase = descendants.filter(({ branch }) => branch.node.kind !== 'GIR');
    const lanes = [{ label: 'purchaseReceipt', entries: purchase }, { label: 'issueBranch', entries: issue }]
      .filter(lane => lane.entries.length > 0);
    if (!lanes.length) return null;
    const fork = lanes.length === 2;
    return <Box sx={{ display: 'grid', gap: 1.5, mt: { xs: 1.5, md: fork ? 3 : 1.5 }, position: 'relative',
      gridTemplateColumns: { xs: '1fr', md: lanes.length === 2 ? 'minmax(0, 1.25fr) minmax(0, 1fr)' : '1fr' },
      ...(fork && { '&::before, &::after': {
        content: '""', display: { xs: 'none', md: 'block' }, position: 'absolute',
      }, '&::before': {
        left: afterContract ? 'calc(77.78% + 2.67px)' : '50%', top: -24, height: 12,
        borderLeft: '2px solid', borderLeftColor: 'primary.main',
      }, '&::after': {
        top: -12, left: 'calc(27.78% - 3.33px)', right: 'calc(22.22% - 4.67px)',
        borderTop: '2px solid', borderTopColor: 'primary.main',
      } }),
    }}>
      {lanes.map(({ label, entries }) => <Box key={label} component="section"
        sx={{ minWidth: 0, bgcolor: 'action.hover', borderRadius: 1, p: 1.25, position: 'relative',
          ...(fork && { '&::before': {
            content: '""', display: { xs: 'none', md: 'block' }, position: 'absolute',
            left: '50%', top: -12, height: 12, borderLeft: '2px solid', borderLeftColor: 'primary.main',
          } }),
        }}>
        <Typography component="h3" variant="subtitle2" sx={{ mb: 0.75, fontWeight: 700 }}>{t('inventory.trace.' + label)}</Typography>
        {connectedItems(entries.map(renderBranch))}
      </Box>)}
    </Box>;
  }
  function renderBranch({ branch, index }: IndexedBranch) {
    const descendants = children.get(index) ?? [];
    const items = [
      ...(branch.stock ?? []).map(lot => <Paper key={'stock' + lot.id} variant="outlined" sx={{ px: 1.5, py: 1 }}>
            <Typography variant="body2">{t('inventory.trace.receivedLot')} · <LotLink lot={lot} /></Typography>
            {lot.serials.length > 0 && <details>
              <summary>{t('inventory.trace.serialCount', { count: lot.serials.length })}</summary>
              <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', py: 0.5 }}>
                {lot.serials.map(serial => <Link key={serial.id} component={RouterLink} to={`/serial-lookup?serialId=${serial.id}`}>
                  {serial.serialNumber}
                </Link>)}
              </Stack>
            </details>}
          </Paper>),
      ...(branch.allocations ?? []).map(lot => <Paper key={'allocation' + lot.id} variant="outlined" sx={{ px: 1.5, py: 1 }}>
          <Typography variant="body2" color="text.secondary">
            {t('inventory.trace.allocatedLot')} · <LotLink lot={lot} /> · {formatQuantity(lot.quantity, i18n.language)}
          </Typography></Paper>),
    ];
    return <Box key={index} sx={{ minWidth: 0 }}>
      <TraceDocumentCard node={branch.node} />
      {branch.node.kind === 'PR'
        ? renderLanes(index)
        : (items.length > 0 || descendants.length > 0) && connectedItems([...items, ...descendants.map(renderBranch)])}
    </Box>;
  }
  function renderRoot(root: IndexedBranch) {
    const descendants = children.get(root.index);
    const pr = descendants?.[0];
    if (root.branch.node.kind !== 'SALES_CONTRACT' || descendants?.length !== 1 || pr?.branch.node.kind !== 'PR') {
      return renderBranch(root);
    }
    return <Box key={root.index}>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'minmax(0, 1fr) 36px minmax(0, 1fr)' } }}>
        <TraceDocumentCard node={root.branch.node} />
        <ArrowForward aria-hidden sx={{ alignSelf: 'center', justifySelf: 'center', color: 'primary.main',
          transform: { xs: 'rotate(90deg)', sm: 'none' } }} />
        <TraceDocumentCard node={pr.branch.node} />
      </Box>
      {renderLanes(pr.index, true)}
    </Box>;
  }
  return <>
    <Tooltip describeChild title={t('inventory.trace.lineHint')}>
      <ActionButton action="trace" variant="outlined" size="small" tabIndex={tabIndex}
        aria-label={t('inventory.trace.line')} onClick={event => { event.stopPropagation(); setOpen(true); }}
        sx={compact ? { minWidth: 34, px: 0.5, '& .MuiButton-startIcon': { m: 0 } } : undefined}>
        {!compact && t('inventory.trace.line')}
      </ActionButton>
    </Tooltip>
    {open && <ReadOnlyDocumentDialog title={t('inventory.trace.line')} maxWidth="lg" onClose={() => setOpen(false)}
      summary={<Box sx={{ px: 3, py: 1.25, borderTop: 1, borderBottom: 1, borderColor: 'divider', overflowWrap: 'anywhere' }}>
        <Typography sx={{ fontWeight: 600 }}>{partNumber} · {productName}</Typography>
        <Typography variant="body2" color="text.secondary">
          {[reference, requisition?.readable ? requisition.documentNumber : undefined].filter(Boolean).join(' · ')}
        </Typography>
      </Box>}>
      <ErrorAlert error={query.error} />
      {query.isLoading && <LinearProgress />}
      {children.has(-1) && <Stack spacing={1}>
        <Typography component="h3" variant="subtitle2" sx={{ fontWeight: 700 }}>{t('inventory.trace.traceRoot')}</Typography>
        {children.get(-1)?.map(renderRoot)}
      </Stack>}
    </ReadOnlyDocumentDialog>}
  </>;
}
