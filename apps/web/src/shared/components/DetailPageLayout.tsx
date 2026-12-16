import { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, LinearProgress, Stack, Typography } from '@mui/material';
import { fillMedia, tokens } from '../../config/theme';
import { ErrorAlert } from './ErrorAlert';
import { ErrorPage } from './ErrorPage';
import { ApiError } from '../../services/api-client';
import { PageHeader } from './PageHeader';

/**
 * Document detail skeleton: "<title> <documentNumber>" header with an inline status, optional subtitle, the action group
 * on the right, a notice line (e.g. who the document waits for) and the content (often DetailTabs).
 * `footer` is a decision bar pinned to the bottom of the main area (it stays in the page flow, so it never covers the
 * last content). On screens matching `fillMedia` the page holds the main area's height: header, info and tabs stay put
 * and only a `data-fill-grow` region (DetailTabs → ScrollTable) shrinks and scrolls. While `loading` it shows only the
 * error (if any) or a progress bar.
 */
export function DetailPageLayout({ title, documentNumber, status, subtitle, actions, notice, loading, error, breadcrumbs, backTo, footer, footerAside, children, onBack, backLabel, naturalFlow, compact }: {
  title: string; documentNumber?: string; status?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; notice?: ReactNode;
  loading?: boolean; error?: unknown; children?: ReactNode;
  /** Shown above the title. */ breadcrumbs?: ReactNode; /** Back arrow next to the title, to this route. */ backTo?: string;
  /** Sticky bottom bar for the document's decision (e.g. Chốt hợp đồng). */ footer?: ReactNode;
  /** Short status at the left of the footer (e.g. pending changes), like FormDialog. Needs `footer`. */ footerAside?: ReactNode;
  onBack?: () => void; backLabel?: string;
  /** Use the main scroller when tab panels must sit above independent content such as a line grid. */
  naturalFlow?: boolean;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  // AO3.2 F23: an unknown document is the shared 404 page.
  // COMMON-DOC-REF-001: a reference link to a document the viewer may not read lands on the shared 403 page.
  if (loading && error instanceof ApiError && (error.status === 403 || error.status === 404)) return <ErrorPage kind={error.status} />;
  if (loading) return <>{breadcrumbs}{error ? <ErrorAlert error={error} /> : <LinearProgress aria-label={t('common.loading')} />}</>;
  return (
    // Fills the main scroll area so the footer (mt: auto) rests on its bottom edge when the page is short.
    <Stack data-fill-page={naturalFlow ? undefined : ''} sx={{ flex: '1 0 auto', ...(!naturalFlow && { [fillMedia]: { flex: '1 1 0', minHeight: 0 } }) }}>
      <PageHeader title={documentNumber ? `${title} ${documentNumber}` : title} status={status} subtitle={subtitle} action={actions} breadcrumbs={breadcrumbs} backTo={backTo}
        onBack={onBack} backLabel={backLabel} />
      {notice && <Typography variant="body2" color="text.secondary" sx={{ mt: -1.5, mb: 2 }}>{notice}</Typography>}
      <Stack spacing={naturalFlow || compact ? { xs: 1.25, xl: 2 } : 2}
        sx={{ mb: footer ? naturalFlow || compact ? { xs: 1.25, xl: 3 } : 3 : 0,
          ...(!naturalFlow && { [fillMedia]: { flex: '1 1 0', minHeight: 0, '& > :not([data-fill-grow])': { flexShrink: 0 } } }) }}>
        <ErrorAlert error={error} />
        {children}
      </Stack>
      {footer && (
        <Box
          component="section"
          aria-label={t('common.decision')}
          sx={{
            position: 'sticky', bottom: 0, zIndex: 2, mt: 'auto', mx: { xs: -2, md: -3 }, mb: -3, px: { xs: 2, md: 3 }, py: 0.75,
            // UI-F04: buttons are 36.5px (line-height), so fixed 12px padding made the bar 61.5px; centring inside the
            // token height keeps it exactly tokens.bottomBar, like the sidebar bar, and still grows if the content wraps.
            display: 'flex', flexDirection: 'column', justifyContent: 'center',
            bgcolor: 'background.paper', borderTop: 1, borderColor: 'divider', boxSizing: 'border-box', minHeight: tokens.bottomBar,
          }}
        >
          {/* One structure with or without the aside, so the footer buttons never remount when a note appears. */}
          <Stack direction="row" spacing={footerAside ? 1.5 : 0} sx={{ alignItems: 'center' }}>
            {footerAside && <Typography variant="body2" color="text.secondary" role="status" sx={{ flex: 1, minWidth: 0 }}>{footerAside}</Typography>}
            <Box sx={{ flex: footerAside ? '0 0 auto' : 1, minWidth: 0 }}>{footer}</Box>
          </Stack>
        </Box>
      )}
    </Stack>
  );
}

/**
 * COMMON-DOC-FOOTER-001 (BA-C3-02): the document footer's four groups, right-aligned in a fixed order — navigation
 * (Hủy bỏ / Quay lại), leave (Hủy chứng từ → Thu hồi), compose (Sửa → Lưu → Gửi duyệt / Chốt) and workflow (Từ chối →
 * Xem xét → Duyệt / Tiếp nhận → Xác nhận). Presentation only: the feature decides which buttons exist, their state and
 * the single primary (contained) action; an empty group renders nothing.
 */
export function DocumentFooter({ navigation, leave, compose, workflow }: {
  navigation?: ReactNode; leave?: ReactNode; compose?: ReactNode; workflow?: ReactNode;
}) {
  return <Stack direction="row" spacing={1} useFlexGap sx={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
    {navigation}{leave}{compose}{workflow}
  </Stack>;
}
