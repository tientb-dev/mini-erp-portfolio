import { Box, Tooltip, type TooltipProps } from '@mui/material';
import Warning from '@mui/icons-material/WarningAmberRounded';
import { cloneElement, useCallback, useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';

/**
 * Error of a grid cell (COMMON-EDITABLE-GRID-002). `hint`: neutral context shown in the same tooltip while the cell is
 * valid (e.g. the edit limit); one tooltip for both, so the input underneath never remounts while the user types.
 */
export function ValidationTooltip({ title, hint, children, placement }: Pick<TooltipProps, 'title' | 'children' | 'placement'> & { hint?: string }) {
  const error = Boolean(title);
  // B07: hidden while the user types, so it never covers the cells around the one being edited; back after leaving the cell.
  const [typing, setTyping] = useState(false);
  // A hint must not cover the cell being typed in (UAT R07): hover only, delayed, never catching the pointer. Errors keep focus.
  // Hidden by CSS, never by an empty title: that would remount the input and drop focus mid-typing.
  return <Tooltip title={error ? title : hint ?? ''} placement={placement} arrow describeChild disableInteractive
    disableFocusListener={!error} enterDelay={error ? undefined : 600} enterNextDelay={error ? undefined : 600} slotProps={{
    popper: { sx: typing ? { visibility: 'hidden' } : undefined },
    ...error && {
    tooltip: { sx: { bgcolor: 'background.paper', color: 'error.main', border: 1, borderColor: 'error.main' } },
    arrow: { sx: { color: 'background.paper', '&::before': { border: 1, borderColor: 'error.main' } } },
  } }}>{cloneElement(children, {
    onKeyDownCapture: (event: KeyboardEvent) => { if (event.key.length === 1 || event.key === 'Backspace' || event.key === 'Delete') setTyping(true); },
    onBlurCapture: () => setTyping(false),
  } as Partial<unknown>)}</Tooltip>;
}

export function ValidationMessage({ children, warning }: { children?: ReactNode; warning?: boolean }) {
  return <Box role="status" sx={{ height: 34, px: 1, display: 'flex', alignItems: 'center', gap: 0.75,
    whiteSpace: 'nowrap', overflow: 'hidden', boxSizing: 'border-box', border: '1px solid',
    borderColor: warning ? 'error.main' : 'transparent', color: 'error.main', bgcolor: 'background.paper', borderRadius: 1 }}>
    {warning && <Warning fontSize="small" sx={{ flexShrink: 0 }} />}{children}
  </Box>;
}

export type ValidationAttempt = 'save' | 'submit';

/**
 * FE-VALIDATION-001 orchestration (COM1.3): the last action pressed and "show this field". The feature owns the rules and
 * derives every error from `attempt` + current values, so switching tabs keeps errors and a valid edit clears only its own.
 */
export function useActionValidation(setTab: (key: string) => void) {
  const [attempt, setAttempt] = useState<ValidationAttempt | null>(null);
  const [target, setTarget] = useState<{ id: string }>();
  useEffect(() => {
    if (!target) return;
    const show = (element: HTMLElement) => {
      element.scrollIntoView?.({ block: 'center', inline: 'nearest' });
      element.focus({ preventScroll: true });
    };
    const found = document.getElementById(target.id);
    if (found) { show(found); return; }
    // The tab that holds the field may mount after this commit: wait for the field itself, never for a fixed delay.
    const observer = new MutationObserver(() => {
      const element = document.getElementById(target.id);
      if (element) { observer.disconnect(); show(element); }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [target]);
  const reveal = useCallback((tab: string | undefined, fieldId: string) => {
    if (tab) setTab(tab);
    setTarget({ id: fieldId }); // a new object: the same field is revealed again on the next press
  }, [setTab]);
  return { attempt, begin: setAttempt as (action: ValidationAttempt) => void, reveal };
}
