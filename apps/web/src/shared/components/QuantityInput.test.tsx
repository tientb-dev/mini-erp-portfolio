import { fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { wrap } from '../../test/helpers/api';
import { QuantityInput } from './QuantityInput';

function Field({ serial, initial = '' }: { serial?: boolean; initial?: string }) {
  const [value, setValue] = useState(initial);
  return <><QuantityInput label="Qty" value={value} onChange={setValue} serialTracked={serial} max={3} overText="over" /><span data-testid="v">{value}</span></>;
}

it('QTY-001 input: locale entry, error only after blur, never rounded; SN whole only; over the source is a warning', () => {
  wrap(<Field serial />);
  const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Qty' });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '2,5' } });
  expect(screen.getByTestId('v').textContent).toBe('2.5'); // canonical, not rounded
  expect(input.getAttribute('aria-invalid')).toBe('false'); // no error while typing
  fireEvent.blur(input);
  expect(input.getAttribute('aria-invalid')).toBe('true');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '2' } });
  expect(input.getAttribute('aria-invalid')).toBe('false');
  fireEvent.change(input, { target: { value: '4' } });
  expect(screen.getByText('over')).toBeTruthy();
});

it('non-SN takes 2 decimals and refuses a third, keeping the text', () => {
  wrap(<Field />);
  const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Qty' });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '2,75' } });
  fireEvent.blur(input);
  expect(input.getAttribute('aria-invalid')).toBe('false');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '2,755' } });
  fireEvent.blur(input);
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByTestId('v').textContent).toBe('2.755');
});
