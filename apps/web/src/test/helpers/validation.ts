import { expect } from 'vitest';
import { screen, waitFor } from '@testing-library/react';

/** Validation Contract (COMMON-UI-CHECKLIST-001 4a): the field and its tab are invalid and the reason shows at the field. */
export function expectFieldError(field: HTMLElement, tab: string, message: string) {
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByRole('tab', { name: new RegExp('^' + tab) }).getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByText(message)).toBeTruthy();
}

export const expectFocused = (field: HTMLElement) => waitFor(() => expect(document.activeElement).toBe(field));
