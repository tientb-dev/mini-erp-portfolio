import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Login } from './Login';

const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
/** Answers /auth/login with `login`; no demo roles configured. */
const serve = (login: () => Response) => vi.spyOn(globalThis, 'fetch').mockImplementation(async input =>
  String(input).endsWith('/auth/demo-accounts') ? new Response('[]', { status: 200 }) : login());

describe('Login', () => {
  it('renders Vietnamese labels by default', () => {
    wrap(<Login onLoggedIn={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Đăng nhập' })).toBeTruthy();
  });

  it('stores the token and calls onLoggedIn on success', async () => {
    serve(() => new Response(JSON.stringify({ accessToken: 'abc' }), { status: 200 }));
    const onLoggedIn = vi.fn();
    wrap(<Login onLoggedIn={onLoggedIn} />);
    fireEvent.change(screen.getByLabelText(/Tên đăng nhập/), { target: { value: 'admin' } });
    fireEvent.change(screen.getByLabelText(/Mật khẩu/), { target: { value: 'pw' } });
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    await waitFor(() => expect(onLoggedIn).toHaveBeenCalled());
    expect(sessionStorage.getItem('mini-erp-token')).toBe('abc');
  });

  it('shows an error on bad credentials', async () => {
    serve(() => new Response(JSON.stringify({ code: 'UNAUTHORIZED' }), { status: 401 }));
    wrap(<Login onLoggedIn={() => {}} />);
    fireEvent.change(screen.getByLabelText(/Tên đăng nhập/), { target: { value: 'admin' } });
    fireEvent.change(screen.getByLabelText(/Mật khẩu/), { target: { value: 'bad' } });
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByText(/Sai tên đăng nhập hoặc mật khẩu/)).toBeTruthy();
  });
});
