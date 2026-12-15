// Public surface of the shared UI: business-agnostic building blocks on top of MUI.
export { PageHeader } from './PageHeader';
export { ActiveChip, ApprovalStatusChip, approvalTone, StatusChip } from './StatusChip';
export { ErrorAlert } from './ErrorAlert';
export { DataTable } from './DataTable';
export { FormDialog } from './FormDialog';
export { ImpactConfirmDialog } from './ImpactConfirmDialog';
export type { ImpactSection } from './ImpactConfirmDialog';
export { Field } from './Field';
export { FilterToolbar, FilterToolbarGroup, FilterToolbarItem, StatusFilterSelect } from './FilterToolbar';
export { ListPageLayout } from './ListPageLayout';
export { DetailPageLayout, DocumentFooter } from './DetailPageLayout';
export { DetailTabs, StickyPanelHeader } from './DetailTabs';
export type { DetailTab } from './DetailTabs';
export { PageBreadcrumbs } from './PageBreadcrumbs';
export { ScrollTable, ScrollTableEmpty } from './ScrollTable';

export { DuplicateCodeWarning, findDuplicateCodeRows } from './DuplicateCodeWarning';

export { GridText } from './GridText';
export { ActionResultDialog } from './ActionResultDialog';
export { RowActionMenu, rowActionColumn } from './RowActionMenu';
export type { RowAction } from './RowActionMenu';
export { ExpandCollapseAll } from './ExpandCollapseAll';
