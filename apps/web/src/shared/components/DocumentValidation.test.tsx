import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { DetailTabs } from './DetailTabs';
import { useActionValidation } from './DocumentValidation';

function Later({ id }: { id: string }) {
  const [ready, setReady] = useState(false);
  useEffect(() => { void Promise.resolve().then(() => setReady(true)); }, []);
  return ready ? <input id={id} aria-label="late" /> : null;
}

function Form({ late }: { late?: boolean }) {
  const [tab, setTab] = useState('a');
  const { attempt, begin, reveal } = useActionValidation(setTab);
  return <>
    <button onClick={() => { begin('submit'); reveal('b', 'field-b'); }}>Gửi</button>
    <span data-testid="attempt">{attempt ?? ''}</span>
    <DetailTabs value={tab} onChange={setTab} tabs={[
      { key: 'a', label: 'A', content: <input aria-label="a" /> },
      { key: 'b', label: 'B', content: late ? <Later id="field-b" /> : <input id="field-b" aria-label="b" /> },
    ]} />
  </>;
}

describe('useActionValidation (FE-VALIDATION-001, COM1.3)', () => {
  it('opens a tab that is not mounted yet, then focuses the field once it renders', async () => {
    render(<Form />);
    expect(document.getElementById('field-b')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));
    expect(screen.getByTestId('attempt').textContent).toBe('submit');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('b')));
  });

  it('waits for a field rendered after the tab (no timeout) and reveals it again on the next press', async () => {
    render(<Form late />);
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('late')));
    act(() => screen.getByRole('button', { name: 'Gửi' }).focus());
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('late')));
  });
});
