import { expect } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';

/** AO3.2 F21/F22: opens a single-person Autocomplete by its label and picks the option that starts with `person`. */
export async function choosePerson(field: string, person: string) {
  fireEvent.click(screen.getByRole('button', { name: `Chọn ${field}` }));
  fireEvent.click(await screen.findByRole('option', { name: new RegExp('^' + person) }));
  await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
}
