import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DetailPageLayout, ImpactConfirmDialog } from '.';

const sections = [
  { key: 'diff', title: 'Thay đổi phân quyền', count: 2, content: <table><tbody><tr><td>PR.VIEW</td></tr></tbody></table> },
  { key: 'users', title: 'Người dùng được gán vai trò', count: 1, collapsible: true, content: <ul><li>NV001 · Nguyễn Văn An</li></ul> },
  { key: 'closed', title: 'Giữ nguyên', collapsible: true, defaultExpanded: false, content: <p>NV002</p> },
];

it('renders the target, summary, blocks and note, and confirms or cancels', () => {
  const onConfirm = vi.fn();
  const onClose = vi.fn();
  render(<ImpactConfirmDialog title="Xác nhận lưu vai trò" target="SALES · Sales" summary={['Cấp thêm 2 quyền', false, 'Thu hồi 1 quyền']}
    sections={sections} note="Quyền từ các vai trò khác không thay đổi." submitLabel="Lưu vai trò" submitAction="save"
    pending={false} onConfirm={onConfirm} onClose={onClose} />);
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByText('SALES · Sales')).toBeTruthy();
  const summary = dialog.querySelector('[data-impact-summary]')!;
  expect([...summary.children].map(item => item.textContent)).toEqual(['Cấp thêm 2 quyền', 'Thu hồi 1 quyền']);
  expect(within(dialog).getByRole('region', { name: 'Thay đổi phân quyền' }).textContent).toContain('PR.VIEW');
  expect(within(dialog).getByText('Quyền từ các vai trò khác không thay đổi.')).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu vai trò' }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy bỏ' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('collapses and expands a block, honouring its initial state', () => {
  render(<ImpactConfirmDialog title="T" sections={sections} submitLabel="OK" pending={false} onConfirm={() => undefined} onClose={() => undefined} />);
  const users = screen.getByRole('button', { name: /Người dùng được gán vai trò/ });
  expect(users.getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByText('NV001 · Nguyễn Văn An')).toBeTruthy();
  fireEvent.click(users);
  expect(users.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByText('NV001 · Nguyễn Văn An')).toBeNull();
  const kept = screen.getByRole('button', { name: /Giữ nguyên/ });
  expect(kept.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByText('NV002')).toBeNull();
  fireEvent.click(kept);
  expect(screen.getByText('NV002')).toBeTruthy();
});

it('blocks confirming and closing while pending', () => {
  const onConfirm = vi.fn();
  const onClose = vi.fn();
  render(<ImpactConfirmDialog title="T" submitLabel="Lưu" pending onConfirm={onConfirm} onClose={onClose} />);
  const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Lưu' });
  const cancel = screen.getByRole<HTMLButtonElement>('button', { name: 'Hủy bỏ' });
  expect(save.disabled && cancel.disabled).toBe(true);
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(onClose).not.toHaveBeenCalled();
  expect(onConfirm).not.toHaveBeenCalled();
});

it('keeps long content inside the scrolling dialog content, between the fixed heading and footer', () => {
  const rows = Array.from({ length: 300 }, (_, i) => <li key={i}>Người dùng {i}</li>);
  render(<ImpactConfirmDialog title="Dài" sections={[{ key: 'long', title: 'Danh sách', content: <ul>{rows}</ul> }]}
    submitLabel="Lưu" pending={false} onConfirm={() => undefined} onClose={() => undefined} />);
  const dialog = screen.getByRole('dialog');
  const content = dialog.querySelector('.MuiDialogContent-root')!;
  expect(content.textContent).toContain('Người dùng 299');
  expect(content.contains(screen.getByRole('button', { name: 'Lưu' }))).toBe(false);
  expect(content.contains(screen.getByText('Dài'))).toBe(false);
});

it('shows footerAside at the left of the detail footer and leaves footers without it unchanged', () => {
  const { unmount } = render(<MemoryRouter><DetailPageLayout title="Vai trò" footer={<button>Lưu vai trò</button>} footerAside="Có 3 thay đổi chưa lưu">x</DetailPageLayout></MemoryRouter>);
  const bar = screen.getByRole('region', { name: 'Thao tác quyết định' });
  expect(within(bar).getByRole('status').textContent).toBe('Có 3 thay đổi chưa lưu');
  expect(within(bar).getByRole('button', { name: 'Lưu vai trò' })).toBeTruthy();
  unmount();
  render(<MemoryRouter><DetailPageLayout title="Vai trò" footer={<button>Lưu vai trò</button>}>x</DetailPageLayout></MemoryRouter>);
  const plain = screen.getByRole('region', { name: 'Thao tác quyết định' });
  expect(within(plain).queryByRole('status')).toBeNull();
  expect(within(plain).getByRole('button', { name: 'Lưu vai trò' })).toBeTruthy();
});

it('keeps the footer buttons mounted when footerAside appears or disappears', () => {
  const page = (aside?: string) => <MemoryRouter><DetailPageLayout title="Vai trò" footer={<button>Lưu vai trò</button>} footerAside={aside}>x</DetailPageLayout></MemoryRouter>;
  const { rerender } = render(page());
  const button = screen.getByRole('button', { name: 'Lưu vai trò' });
  rerender(page('Chưa lưu: Cấp thêm 1 quyền'));
  expect(screen.getByRole('button', { name: 'Lưu vai trò' })).toBe(button);
  rerender(page());
  expect(screen.getByRole('button', { name: 'Lưu vai trò' })).toBe(button);
});

it('puts the consequence note right under the summary, before the detail blocks', () => {
  render(<ImpactConfirmDialog title="T" summary={['Cấp thêm 1 quyền']} note="Hậu quả" sections={sections}
    submitLabel="Lưu" pending={false} onConfirm={() => undefined} onClose={() => undefined} />);
  const content = screen.getByRole('dialog').querySelector('.MuiDialogContent-root')!;
  const order = [content.querySelector('[data-impact-summary]'), screen.getByText('Hậu quả').closest('.MuiAlert-root'), screen.getByText('Thay đổi phân quyền')];
  for (let i = 1; i < order.length; i++) expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
